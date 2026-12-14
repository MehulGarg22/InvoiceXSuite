import { verifyCurrentPassword } from '../loginAuth/auth';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { invoiceSchema, newDraft, presetSchema } from '../../models/invoice';
import { invoices, presets } from '../../services/api';
import { Dashboard } from './Dashboard';
import { defaultProfileName } from './defaultProfile';
import { readSavedClients } from './clientDirectory';

jest.mock('../loginAuth/auth', () => ({ verifyCurrentPassword: jest.fn() }));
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
  (verifyCurrentPassword as jest.Mock).mockResolvedValue(undefined);
  (invoices.list as jest.Mock).mockResolvedValue([source]);
  (invoices.create as jest.Mock).mockImplementation(async draft => ({ ...source, ...draft, id: 'created' }));
  (presets.list as jest.Mock).mockResolvedValue([]);
});
async function unlockDirectory() {
  const directory = await screen.findByRole('dialog', { name: 'Saved Company Clients' });
  fireEvent.click(within(directory).getByRole('button', { name: 'Show client list' }));
  fireEvent.change(within(directory).getByLabelText('Sign-in password'), { target: { value: 'synthetic-password' } });
  fireEvent.submit(within(directory).getByRole('form', { name: 'Unlock saved clients' }));
  await within(directory).findByLabelText('Search saved clients');
  return directory;
}
async function open() { render(<MemoryRouter><Dashboard /></MemoryRouter>); await screen.findByRole('listitem', { name: source.name }); }

test('client card shortcut suggests the next number and copies rows only after explicit opt-in', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'New bill for client Example Company' }));
  const dialog = screen.getByRole('dialog', { name: 'New invoice / bill' });
  await waitFor(() => expect((within(dialog).getByRole('button', { name: 'Create document' }) as HTMLButtonElement).disabled).toBe(false));
  expect((within(dialog).getByLabelText('Company client') as HTMLSelectElement).value).toBe('example company');
  expect((within(dialog).getByLabelText('Bill / Invoice number') as HTMLInputElement).value).toBe('VUP-003');
  const copy = within(dialog).getByLabelText("Copy bill entries from this client's latest bill") as HTMLInputElement;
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
  expect((await within(dialog).findByLabelText('Company client') as HTMLSelectElement).value).toBe('');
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

test('deletes a bill-derived client only after confirmation and keeps it absent after reload', async () => {
  const rendered = render(<MemoryRouter initialEntries={['/dashboard?action=clients']}><Dashboard /></MemoryRouter>);
  await screen.findByRole('listitem', { name: source.name });
  await unlockDirectory();
  fireEvent.click(screen.getByRole('button', { name: 'Delete client Example Company' }));
  expect(screen.getByRole('alertdialog').textContent).toContain('Existing bills');
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Delete client Example Company' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Delete client Example Company' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete client' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.queryByRole('button', { name: 'Delete client Example Company' })).toBeNull();
  expect(screen.getByRole('listitem', { name: source.name })).toBeTruthy();
  rendered.unmount();
  render(<MemoryRouter initialEntries={['/dashboard?action=clients']}><Dashboard /></MemoryRouter>);
  await unlockDirectory();
  expect(screen.queryByRole('button', { name: 'Delete client Example Company' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  fireEvent.click(screen.getByRole('button', { name: 'New invoice / bill' }));
  await waitFor(() => expect((screen.getByRole('button', { name: 'Create document' }) as HTMLButtonElement).disabled).toBe(false));
  const selector = screen.getByLabelText('Company client') as HTMLSelectElement;
  expect(Array.from(selector.options).map(option => option.value)).not.toContain('example company');
  expect(invoices.create).not.toHaveBeenCalled();
});

test('client deletion storage failure stays open for retry', async () => {
  render(<MemoryRouter initialEntries={['/dashboard?action=clients']}><Dashboard /></MemoryRouter>);
  await screen.findByRole('listitem', { name: source.name });
  await unlockDirectory();
  fireEvent.click(screen.getByRole('button', { name: 'Delete client Example Company' }));
  const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage blocked'); });
  try {
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete client' }));
    expect((await within(screen.getByRole('alertdialog')).findByRole('alert')).textContent).toContain('could not be deleted');
  } finally { write.mockRestore(); }
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete client' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.queryByRole('button', { name: 'Delete client Example Company' })).toBeNull();
});


test('shared client navigation opens the existing directory without a duplicate dashboard action', async () => {
  render(<MemoryRouter initialEntries={['/dashboard?action=clients']}><Dashboard /></MemoryRouter>);
  const directory = await unlockDirectory();
  expect(screen.queryByRole('button', { name: 'Saved Company Clients' })).toBeNull();
  expect(within(directory).getByLabelText('Search saved clients')).toBeTruthy();
  expect(within(directory).getByRole('button', { name: 'New company client' })).toBeTruthy();
  fireEvent.click(within(directory).getByRole('button', { name: 'Close dialog' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'New invoice / bill' }));
  expect(await screen.findByRole('dialog', { name: 'New invoice / bill' })).toBeTruthy();
});
