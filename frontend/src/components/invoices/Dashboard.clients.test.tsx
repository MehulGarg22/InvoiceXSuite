import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { invoiceSchema, newDraft, presetSchema } from '../../models/invoice';
import { invoices, presets } from '../../services/api';
import { Dashboard } from './Dashboard';
import { defaultProfileName } from './defaultProfile';
import { readSavedClients } from './clientDirectory';

jest.mock('../../services/api', () => ({ invoices: { list: jest.fn(), create: jest.fn() }, presets: { list: jest.fn() }, errorText: String }));
jest.mock('./Workspace', () => ({ useWorkspace: () => ({ owner: 'owner-test', config: { layout: 'grid', defaultCurrency: 'INR' }, setConfig: jest.fn(), refreshConfig: jest.fn() }), templateNames: {} }));
jest.mock('./BackupDialog', () => ({ BackupDialog: () => null }));
const source = invoiceSchema.parse({ ...newDraft(), id: 'source', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  snapshot: { recipient: { organization: 'Example Company', email: 'client@example.test' }, metadata: { invoiceNumber: 'VUP-002', status: 'paid' },
    lineItems: [{ id: 'old-row', particular: 'Service', amount: '42.00', customValues: { ref: 'CASE-42' } }], customColumns: [{ id: 'ref', label: 'Reference' }] } });
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
beforeEach(() => {
  jest.clearAllMocks(); localStorage.clear();
  (invoices.list as jest.Mock).mockResolvedValue([source]);
  (invoices.create as jest.Mock).mockImplementation(async draft => ({ ...source, ...draft, id: 'created' }));
  (presets.list as jest.Mock).mockResolvedValue([]);
});
async function open() { render(<MemoryRouter><Dashboard /></MemoryRouter>); await screen.findByRole('listitem', { name: source.name }); }

test('client card shortcut suggests the next number and copies rows only after explicit opt-in', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'New bill for client Example Company' }));
  const dialog = screen.getByRole('dialog', { name: 'New invoice / bill' });
  await waitFor(() => expect((within(dialog).getByRole('button', { name: 'Create document' }) as HTMLButtonElement).disabled).toBe(false));
  expect((within(dialog).getByLabelText('Company client') as HTMLSelectElement).value).toBe('example company');
  expect((within(dialog).getByLabelText('Bill / Invoice number') as HTMLInputElement).value).toBe('VUP-003');
  const copy = within(dialog).getByLabelText("Copy line items from this client's latest bill") as HTMLInputElement;
  expect(copy.checked).toBe(false); fireEvent.click(copy);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create document' }));
  await waitFor(() => expect(invoices.create).toHaveBeenCalledTimes(1));
  const draft = (invoices.create as jest.Mock).mock.calls[0][0];
  expect(draft.snapshot.recipient.email).toBe('client@example.test'); expect(draft.snapshot.metadata.status).toBe('draft');
  expect(draft.snapshot.lineItems[0].id).not.toBe('old-row'); expect(draft.snapshot.customColumns).toEqual(source.snapshot.customColumns);
});

test('new company creation starts at one, saves its directory entry, and applies only the new bill default profile', async () => {
  (presets.list as jest.Mock).mockResolvedValue([presetSchema.parse({ id: 'default', name: defaultProfileName, createdAt: '2026-02-01T00:00:00Z', issuer: { businessName: 'Example Advocate' } })]);
  await open(); fireEvent.click(screen.getByRole('button', { name: 'New invoice / bill' }));
  const dialog = screen.getByRole('dialog');
  expect((within(dialog).getByLabelText('Company client') as HTMLSelectElement).value).toBe('');
  fireEvent.change(within(dialog).getByLabelText('Company client'), { target: { value: '__new__' } });
  fireEvent.change(within(dialog).getByLabelText('New company name'), { target: { value: 'New Example Company' } });
  await waitFor(() => expect((within(dialog).getByRole('button', { name: 'Create document' }) as HTMLButtonElement).disabled).toBe(false));
  expect((within(dialog).getByLabelText('Bill / Invoice number') as HTMLInputElement).value).toBe('1');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create document' }));
  await waitFor(() => expect(readSavedClients('owner-test')).toHaveLength(1));
  const draft = (invoices.create as jest.Mock).mock.calls[0][0];
  expect(draft.snapshot.issuer.businessName).toBe('Example Advocate'); expect(draft.snapshot.recipient.organization).toBe('New Example Company');
  expect(draft.snapshot.metadata.invoiceNumber).toBe('1'); expect(source.snapshot.issuer.businessName).toBe('');
});
