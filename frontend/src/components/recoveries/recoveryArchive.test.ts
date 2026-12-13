import { strToU8, zipSync } from 'fflate';
import sample from './recovery-parity.json';
import { recoveryBackupSchema, recoverySchema } from './model';
import { exportRecoveryArchive, inspectRecoveryArchive, restoreBatches, restoreRecoveryArchive } from './recoveryArchive';
import { recoveryApi } from '../../services/recoveryApi';
import { sha256 } from '../../services/api';
jest.mock('../../services/recoveryApi', () => ({ recoveryApi: { restore: jest.fn() } }));
jest.mock('../../services/api', () => ({ sha256: jest.fn() }));
const row = recoverySchema.parse(sample), backup = recoveryBackupSchema.parse({ schemaVersion: 1, createdAt: sample.createdAt, recoveries: [row] });
const file = (bytes: Uint8Array) => ({ size: bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer }) as Blob;
beforeEach(() => { jest.clearAllMocks(); (sha256 as jest.Mock).mockResolvedValue('a'.repeat(64)); });
test('exports a ZIP and validates schema and checksum before restore', async () => {
  expect((await exportRecoveryArchive([row])).type).toBe('application/zip');
  const zip = zipSync({ 'msmepetitions-recovery-backup.json': strToU8(JSON.stringify(backup)), 'msmepetitions-recovery-sha256.txt': strToU8('a'.repeat(64)) });
  expect(await inspectRecoveryArchive(file(zip))).toEqual(backup);
  (recoveryApi.restore as jest.Mock).mockResolvedValue({ restored: 1, skipped: 0 });
  await expect(restoreRecoveryArchive(backup, 'merge', () => {})).resolves.toEqual({ restored: 1, skipped: 0 });
  expect(recoveryApi.restore).toHaveBeenCalledWith([row], 'merge');
  await restoreRecoveryArchive(backup, 'replace', () => {});
  expect(recoveryApi.restore).toHaveBeenLastCalledWith([row], 'replace');
});
test('rejects unsafe ZIP paths, missing hashes, and corrupt checksums', async () => {
  await expect(inspectRecoveryArchive(file(zipSync({ '../unsafe.json': strToU8('{}') })))).rejects.toThrow('not a valid');
  await expect(inspectRecoveryArchive(file(zipSync({ 'msmepetitions-recovery-backup.json': strToU8('{}') })))).rejects.toThrow('missing');
  const zip = file(zipSync({ 'msmepetitions-recovery-backup.json': strToU8(JSON.stringify(backup)), 'msmepetitions-recovery-sha256.txt': strToU8('b'.repeat(64)) }));
  await expect(inspectRecoveryArchive(zip)).rejects.toThrow('damaged');
});
test('preflights bounded batches and reports partial failures honestly', async () => {
  const large = { ...backup, recoveries: Array.from({ length: 101 }, (_, i) => ({ ...row, id: 'case-' + i })) };
  expect(restoreBatches(large).map(batch => batch.length)).toEqual([100, 1]);
  (recoveryApi.restore as jest.Mock).mockResolvedValueOnce({ restored: 100, skipped: 0 }).mockRejectedValueOnce(new Error('Conflict'));
  await expect(restoreRecoveryArchive(large, 'merge', () => {})).rejects.toThrow('after 100 recoveries');
});
