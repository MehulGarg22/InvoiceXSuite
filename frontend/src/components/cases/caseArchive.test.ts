import { strToU8, zipSync } from 'fflate';
import sample from './case-parity.json';
import { caseBackupSchema, caseSchema } from './model';
import { exportCaseArchive, inspectCaseArchive, restoreBatches, restoreCaseArchive } from './caseArchive';
import { caseApi } from '../../services/caseApi';
import { sha256 } from '../../services/api';
jest.mock('../../services/caseApi', () => ({ caseApi: { restore: jest.fn() } }));
jest.mock('../../services/api', () => ({ sha256: jest.fn() }));
const row = caseSchema.parse(sample), backup = caseBackupSchema.parse({ schemaVersion: 1, createdAt: sample.createdAt, cases: [row] });
const file = (bytes: Uint8Array) => ({ size: bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer }) as Blob;
beforeEach(() => { jest.clearAllMocks(); (sha256 as jest.Mock).mockResolvedValue('a'.repeat(64)); });
test('exports a ZIP and validates schema and checksum before restore', async () => {
  expect((await exportCaseArchive([row])).type).toBe('application/zip');
  const zip = zipSync({ 'msmepetitions-backup.json': strToU8(JSON.stringify(backup)), 'msmepetitions-sha256.txt': strToU8('a'.repeat(64)) });
  expect(await inspectCaseArchive(file(zip))).toEqual(backup);
  (caseApi.restore as jest.Mock).mockResolvedValue({ restored: 1, skipped: 0 });
  await expect(restoreCaseArchive(backup, 'merge', () => {})).resolves.toEqual({ restored: 1, skipped: 0 });
  expect(caseApi.restore).toHaveBeenCalledWith([row], 'merge');
  await restoreCaseArchive(backup, 'replace', () => {});
  expect(caseApi.restore).toHaveBeenLastCalledWith([row], 'replace');
});
test('rejects unsafe ZIP paths, missing hashes, and corrupt checksums', async () => {
  await expect(inspectCaseArchive(file(zipSync({ '../unsafe.json': strToU8('{}') })))).rejects.toThrow('not a valid');
  await expect(inspectCaseArchive(file(zipSync({ 'msmepetitions-backup.json': strToU8('{}') })))).rejects.toThrow('missing');
  const zip = file(zipSync({ 'msmepetitions-backup.json': strToU8(JSON.stringify(backup)), 'msmepetitions-sha256.txt': strToU8('b'.repeat(64)) }));
  await expect(inspectCaseArchive(zip)).rejects.toThrow('damaged');
});
test('preflights bounded batches and reports partial failures honestly', async () => {
  const large = { ...backup, cases: Array.from({ length: 101 }, (_, i) => ({ ...row, id: 'case-' + i })) };
  expect(restoreBatches(large).map(batch => batch.length)).toEqual([100, 1]);
  (caseApi.restore as jest.Mock).mockResolvedValueOnce({ restored: 100, skipped: 0 }).mockRejectedValueOnce(new Error('Conflict'));
  await expect(restoreCaseArchive(large, 'merge', () => {})).rejects.toThrow('after 100 cases');
});
