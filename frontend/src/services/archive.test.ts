import { strToU8, zipSync } from 'fflate';
import sample from '../models/backend-parity.json';
import { backupSchema } from '../models/invoice';
import { backups, sha256 } from './api';
import { inspectPrivateArchive, restorePrivateArchive } from './archive';

jest.mock('./api', () => ({
  assets: { download: jest.fn() }, originals: { download: jest.fn() }, exportsApi: { download: jest.fn() },
  backups: { stage: jest.fn(), restore: jest.fn() }, sha256: jest.fn(),
}));
const manifest = backupSchema.parse(sample);
const bytes = strToU8('sample');
const entries = {
  'invoice-ledger.json': strToU8(JSON.stringify(manifest)),
  'files/assets/sample': bytes, 'files/exports/invoice-demo/sample': bytes, 'files/originals/invoice-demo/sample': bytes,
};
function asFile(data: Uint8Array) {
  return { size: data.length, arrayBuffer: async () => data.buffer } as Blob;
}

test('checks the saved ZIP content and stage metadata before publishing the restore', async () => {
  (sha256 as jest.Mock).mockResolvedValue('a'.repeat(64));
  (backups.restore as jest.Mock).mockResolvedValue({ restored: 8 });
  const archive = await inspectPrivateArchive(asFile(zipSync(entries)));
  expect(archive.backup.invoices[0].id).toBe('invoice-demo');
  await expect(restorePrivateArchive(archive, 'merge')).resolves.toEqual({ restored: 8 });
  expect(backups.stage).toHaveBeenCalledTimes(3);
  expect(backups.restore).toHaveBeenCalledWith(manifest, 'merge');
  expect((backups.stage as jest.Mock).mock.invocationCallOrder[2]).toBeLessThan(
    (backups.restore as jest.Mock).mock.invocationCallOrder[0],
  );
});

test('rejects paths outside the archive format and invalid checksums before staging', async () => {
  await expect(inspectPrivateArchive(asFile(zipSync({ ...entries, '../private.txt': bytes })))).rejects.toThrow('unexpected');
  (sha256 as jest.Mock).mockResolvedValue('b'.repeat(64));
  await expect(inspectPrivateArchive(asFile(zipSync(entries)))).rejects.toThrow('checksum');
  expect(backups.stage).not.toHaveBeenCalled();
});

test('refuses an archive beyond atomic restore limits before staging', async () => {
  const backup = { ...manifest, invoices: Array.from({ length: 100 }, (_, i) => ({ ...manifest.invoices[0], id: 'draft-' + i })) };
  await expect(restorePrivateArchive({ backup, files: {} }, 'replace')).rejects.toThrow('99 records');
  expect(backups.stage).not.toHaveBeenCalled();
});
