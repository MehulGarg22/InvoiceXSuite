import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { backupSchema, type Backup } from '../models/invoice';
import { assets, backups, exportsApi, originals, sha256 } from './api';

const MANIFEST = 'invoice-ledger.json';
const MAX_ARCHIVE = 64 * 1024 * 1024;
const MAX_MANIFEST = 2 * 1024 * 1024;
const PATH = /^files\/(?:assets\/[A-Za-z0-9_-]{1,80}|(?:exports|originals)\/[A-Za-z0-9_-]{1,80}\/[A-Za-z0-9_-]{1,80})$/;
export const collections = ['invoices', 'revisions', 'exports', 'originals', 'assets', 'presets'] as const;
export type PrivateArchive = { backup: Backup; files: Record<string, Uint8Array> };
const asBlob = (bytes: Uint8Array, type: string) => new Blob([new Uint8Array(bytes).buffer], { type });

function filesFor(backup: Backup) {
  return [
    ...backup.assets.map(meta => ({ key: 'files/assets/' + meta.id, meta,
      download: () => assets.download(meta.id),
      stage: (blob: Blob) => backups.stage({ asset: {
        id: meta.id, checksum: meta.checksum, size: meta.size, mime: meta.mime, kind: meta.kind,
      } }, blob) })),
    ...backup.exports.map(meta => ({ key: 'files/exports/' + meta.invoiceId + '/' + meta.id, meta,
      download: () => exportsApi.download(meta.invoiceId, meta.id),
      stage: (blob: Blob) => backups.stage({ invoiceId: meta.invoiceId, export: {
        id: meta.id, checksum: meta.checksum, size: meta.size, mime: meta.mime, label: meta.label,
        revisionId: meta.revisionId, filename: meta.filename, pageCount: meta.pageCount,
        templateVersion: meta.templateVersion, rendererVersion: meta.rendererVersion,
      } }, blob) })),
    ...backup.originals.map(meta => ({ key: 'files/originals/' + meta.invoiceId + '/' + meta.id, meta,
      download: () => originals.download(meta.invoiceId, meta.id),
      stage: (blob: Blob) => backups.stage({ invoiceId: meta.invoiceId, original: {
        id: meta.id, checksum: meta.checksum, size: meta.size, mime: meta.mime, filename: meta.filename,
      } }, blob) })),
  ];
}

export function recordCount(backup: Backup) {
  return collections.reduce((sum, key) => sum + backup[key].length, 0);
}
function verifyInventory(backup: Backup) {
  const expected = filesFor(backup);
  if (new Set(expected.map(item => item.key)).size !== expected.length) throw new Error('The backup lists a file more than once.');
  if (expected.some(item => item.meta.status !== 'complete')) throw new Error('The archive contains an incomplete file.');
  return expected;
}
function withinRestoreLimit(backup: Backup) {
  if (recordCount(backup) > 99 || strToU8(JSON.stringify({ backup, mode: 'replace', confirmed: true })).length > MAX_MANIFEST) {
    throw new Error('This archive exceeds the server’s limit of 99 records and 2 MiB of restore metadata.');
  }
}

export async function exportPrivateArchive() {
  const [manifest, invoices, revisions, exports, originals, assets, presets] = await Promise.all([
    backups.manifest(), backups.collection('invoices'), backups.collection('revisions'), backups.collection('exports'),
    backups.collection('originals'), backups.collection('assets'), backups.collection('presets'),
  ]);
  const backup = backupSchema.parse({ ...manifest, invoices, revisions, exports, originals, assets, presets });
  const files = verifyInventory(backup);
  const metadata = strToU8(JSON.stringify(backup));
  if (files.length > 5000 || metadata.length > MAX_MANIFEST || files.reduce((sum, item) => sum + item.meta.size, metadata.length) > MAX_ARCHIVE) {
    throw new Error('This workspace exceeds the supported archive size.');
  }
  const entries: Record<string, Uint8Array> = { [MANIFEST]: metadata };
  for (const item of files) {
    const blob = await item.download();
    if (blob.size !== item.meta.size || await sha256(blob) !== item.meta.checksum) throw new Error('A file changed during export. Retry the backup.');
    entries[item.key] = new Uint8Array(await blob.arrayBuffer());
  }
  return asBlob(zipSync(entries, { level: 1 }), 'application/zip');
}

export async function inspectPrivateArchive(blob: Blob): Promise<PrivateArchive> {
  if (!blob.size || blob.size > MAX_ARCHIVE) throw new Error('Select an InvoiceLedger ZIP up to 64 MiB.');
  const paths = new Set<string>();
  let size = 0;
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), { filter: item => {
    if (paths.has(item.name) || paths.size >= 5001 || (item.name !== MANIFEST && !PATH.test(item.name))) {
      throw new Error('The ZIP contains unexpected or duplicate entries.');
    }
    paths.add(item.name);
    size += item.originalSize;
    if (size > MAX_ARCHIVE || item.originalSize > (item.name === MANIFEST ? MAX_MANIFEST : 8 * 1024 * 1024)) {
      throw new Error('The ZIP expands beyond the supported size.');
    }
    return true;
  } });
  if (!files[MANIFEST]) throw new Error('This ZIP has no InvoiceLedger manifest.');
  const backup = backupSchema.parse(JSON.parse(strFromU8(files[MANIFEST])));
  const expected = verifyInventory(backup);
  if (paths.size !== expected.length + 1) throw new Error('The manifest and archive contents differ.');
  for (const item of expected) {
    const bytes = files[item.key];
    if (!bytes || bytes.length !== item.meta.size || await sha256(asBlob(bytes, item.meta.mime)) !== item.meta.checksum) {
      throw new Error('An archived file is missing or its checksum does not match.');
    }
  }
  return { backup, files };
}

export async function restorePrivateArchive(archive: PrivateArchive, mode: 'merge' | 'replace') {
  withinRestoreLimit(archive.backup);
  for (const item of filesFor(archive.backup)) await item.stage(asBlob(archive.files[item.key], item.meta.mime));
  return backups.restore(archive.backup, mode);
}
