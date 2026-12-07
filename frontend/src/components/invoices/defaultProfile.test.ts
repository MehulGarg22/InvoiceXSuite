import { newDraft, presetSchema, snapshotSchema } from '../../models/invoice';
import { presets } from '../../services/api';
import { applyDefaultProfile, defaultProfileName, loadDefaultProfile, saveDefaultProfile, selectDefaultProfile } from './defaultProfile';

jest.mock('../../services/api', () => ({ presets: { list: jest.fn(), create: jest.fn() } }));
const profile = (id: string, date: string) => presetSchema.parse({ id, name: defaultProfileName, createdAt: date,
  template: 'advocate-expense-bill', issuer: { businessName: 'Example Advocate', name: 'Example Advocate', designation: 'Advocate', logoAssetId: 'logo' }, logoAssetId: 'logo' });
beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); });

test('discovers the latest named default on another device, even with a stale local preference', async () => {
  const old = profile('old', '2026-01-01T00:00:00Z'), latest = profile('latest', '2026-02-01T00:00:00Z');
  (presets.list as jest.Mock).mockResolvedValue([old, latest]);
  expect(selectDefaultProfile([old, latest], old.id)?.id).toBe('latest');
  expect((await loadDefaultProfile('owner-a'))?.id).toBe('latest');
});

test('applies letterhead and branding to a fresh draft without changing existing snapshots or client metadata', () => {
  const saved = profile('default', '2026-01-01T00:00:00Z'), draft = newDraft();
  draft.snapshot.recipient.organization = 'Example Client'; const before = JSON.stringify(draft);
  const result = applyDefaultProfile(draft, saved);
  expect(result.snapshot.issuer.designation).toBe('Advocate'); expect(result.snapshot.logoAssetId).toBe('logo'); expect(result.snapshot.issuer.logoAssetId).toBe('logo');
  expect(result.snapshot.recipient.organization).toBe('Example Client'); expect(JSON.stringify(draft)).toBe(before);
  expect(snapshotSchema.safeParse(result.snapshot).success).toBe(true);
});

test('saves the default with the existing preset contract and stores only this owner preference', async () => {
  (presets.create as jest.Mock).mockImplementation(async data => presetSchema.parse({ ...data, id: 'saved', createdAt: '2026-01-01T00:00:00Z' }));
  const snapshot = newDraft().snapshot; snapshot.issuer.businessName = 'Example Advocate';
  await saveDefaultProfile('owner-a', snapshot);
  expect(presets.create).toHaveBeenCalledWith(expect.objectContaining({ name: defaultProfileName, issuer: snapshot.issuer, template: snapshot.template }));
  expect(localStorage.getItem('invoice-ledger:default-profile:owner-a')).toBe('saved'); expect(localStorage.getItem('invoice-ledger:default-profile:owner-b')).toBeNull();
});
