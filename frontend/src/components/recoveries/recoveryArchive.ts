import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { sha256 } from '../../services/api';
import { recoveryBackupSchema, type RecoveryBackup, type RecoveryRecord } from './model';
import { recoveryApi } from '../../services/recoveryApi';
const MANIFEST = 'msmepetitions-recovery-backup.json', HASH = 'msmepetitions-recovery-sha256.txt', MAX = 16 * 1024 * 1024;
const blobFor = (data: Uint8Array, type: string) => new Blob([new Uint8Array(data).buffer], { type });
export async function exportRecoveryArchive(records: RecoveryRecord[]) {
  const backup = recoveryBackupSchema.parse({ schemaVersion: 1, createdAt: new Date().toISOString(), recoveries: records });
  const bytes = strToU8(JSON.stringify(backup));
  if (bytes.length > MAX) throw new Error('The recovery backup exceeds 16 MiB.');
  return blobFor(zipSync({ [MANIFEST]: bytes, [HASH]: strToU8(await sha256(blobFor(bytes, 'application/json'))) }, { level: 6 }), 'application/zip');
}
export async function inspectRecoveryArchive(blob: Blob): Promise<RecoveryBackup> {
  if (!blob.size || blob.size > MAX) throw new Error('Select a recovery ZIP up to 16 MiB.');
  const seen = new Set<string>(); let total = 0;
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), { filter: entry => {
    if (![MANIFEST, HASH].includes(entry.name) || seen.has(entry.name) || !Number.isSafeInteger(entry.originalSize) || entry.originalSize < 0) throw new Error('This is not a valid recovery backup. Choose a file downloaded from MSME Recovery.');
    seen.add(entry.name); total += entry.originalSize;
    if (total > MAX || (entry.name === HASH && entry.originalSize !== 64)) throw new Error('This backup file is too large to open safely.');
    return true;
  } });
  if (seen.size !== 2 || !files[MANIFEST] || !files[HASH]) throw new Error('The backup file is missing required information. Choose another copy.');
  const digest = strFromU8(files[HASH]);
  if (!/^[a-f0-9]{64}$/.test(digest) || await sha256(blobFor(files[MANIFEST], 'application/json')) !== digest) throw new Error('The backup file is damaged or has changed. Choose another copy.');
  return recoveryBackupSchema.parse(JSON.parse(strFromU8(files[MANIFEST])));
}
export function restoreBatches(backup: RecoveryBackup) {
  const rows = recoveryBackupSchema.parse(backup).recoveries, batches: RecoveryRecord[][] = [];
  let batch: RecoveryRecord[] = [], size = 0;
  for (const row of rows) {
    const length = strToU8(JSON.stringify(row)).length;
    if (length > 320 * 1024) throw new Error('A recovery exceeds the 320 KiB storage limit.');
    if (batch.length === 100 || size + length > 1800000) { batches.push(batch); batch = []; size = 0; }
    batch.push(row); size += length + 1;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
export async function restoreRecoveryArchive(backup: RecoveryBackup, mode: 'merge' | 'replace', progress: (done: number) => void) {
  const batches = restoreBatches(backup); let done = 0, restored = 0, skipped = 0;
  for (const batch of batches) {
    try { const result = await recoveryApi.restore(batch, mode); restored += result.restored; skipped += result.skipped; }
    catch (error) { throw new Error('Restore stopped after ' + done + ' recoveries. Cases already restored remain saved. ' + (error instanceof Error ? error.message : 'Retry from the archive.')); }
    done += batch.length; progress(done);
  }
  return { restored, skipped };
}
