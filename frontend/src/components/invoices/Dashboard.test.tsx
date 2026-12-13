import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { invoiceSchema, newDraft, type Invoice } from '../../models/invoice';
import { invoices } from '../../services/api';
import { Dashboard } from './Dashboard';

jest.mock('../../services/api', () => ({ invoices: { list: jest.fn(), get: jest.fn(), delete: jest.fn(), duplicate: jest.fn(), update: jest.fn() }, errorText: String }));
jest.mock('./Workspace', () => ({
  useWorkspace: () => ({ owner: 'test-owner', config: { layout: 'grid', defaultCurrency: 'INR' }, setConfig: jest.fn(), refreshConfig: jest.fn() }),
  templateNames: {},
}));
jest.mock('./BackupDialog', () => ({ BackupDialog: () => null }));
function record(id: string, company: string, date: string | null, archived = false): Invoice {
  const draft = newDraft();
  draft.name = id;
  draft.snapshot.issuer.businessName = company;
  draft.snapshot.metadata.issueDate = date;
  return invoiceSchema.parse({ ...draft, id, archived, version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
}
const rows = [record('early', 'Alpha Company', '2026-11-01'), record('late', 'Beta Company', '2026-11-27'), record('undated', 'Alpha Company', null), record('archived', 'Alpha Company', '2026-11-27', true)];
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
beforeEach(() => {
  jest.clearAllMocks();
  (invoices.list as jest.Mock).mockResolvedValue(rows);
  (invoices.delete as jest.Mock).mockResolvedValue(undefined);
});
async function open() {
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByRole('listitem', { name: 'early' });
}
test('filters companies, typed bill dates and inclusive date ranges across all statuses', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'alpha' } });
  expect(screen.queryByRole('listitem', { name: 'late' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Bill date from'), { target: { value: '2026-11-27' } });
  fireEvent.change(screen.getByLabelText('Bill date to'), { target: { value: '2026-11-27' } });
  expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  fireEvent.click(screen.getByRole('tab', { name: 'All' }));
  expect(screen.getByRole('listitem', { name: 'archived, archived' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search documents' }), { target: { value: '27/11/2026' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
});
test('sorts bill dates in both directions with undated bills last', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'issueDateOldest' } });
  expect(screen.getAllByRole('listitem').map(node => node.getAttribute('aria-label'))).toEqual(['early', 'late', 'undated']);
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'issueDate' } });
  expect(screen.getAllByRole('listitem').map(node => node.getAttribute('aria-label'))).toEqual(['late', 'early', 'undated']);
});
test('card Delete requires confirmation and shortcuts do not fire while typing', async () => {
  await open();
  const search = screen.getByRole('searchbox', { name: 'Search documents' });
  fireEvent.keyDown(search, { key: 'd' });
  expect(invoices.duplicate).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('listitem', { name: 'early' }), { key: 'Delete' });
  expect(invoices.delete).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Delete early' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Move to Trash' }));
  await waitFor(() => expect(screen.queryByRole('listitem', { name: 'early' })).toBeNull());
  expect(invoices.delete).toHaveBeenCalledTimes(1);
  expect(invoices.delete).toHaveBeenCalledWith('early', expect.any(Number));
});
test('failed deletion keeps the document and explains the error in the dialog', async () => {
  (invoices.delete as jest.Mock).mockRejectedValue(new Error('Retry this request.'));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Delete early' }));
  const dialog = screen.getByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move to Trash' }));
  await within(dialog).findByRole('alert');
  expect(screen.getByRole('listitem', { name: 'early' })).toBeTruthy();
});

test('company sorting uses document titles when company fields are empty', async () => {
  const zulu = { ...record('a', '', null), name: 'Zulu Company' };
  const alpha = { ...record('z', '', null), name: 'Alpha Company' };
  (invoices.list as jest.Mock).mockResolvedValue([zulu, alpha]);
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByRole('listitem', { name: 'Zulu Company' });
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'company' } });
  expect(screen.getAllByRole('listitem').map(node => node.getAttribute('aria-label'))).toEqual(['Alpha Company', 'Zulu Company']);
  fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'zulu' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

test('bill overview keeps archived records and existing status URLs intact', async () => {
  render(<MemoryRouter initialEntries={['/dashboard?status=archived']}><Dashboard /></MemoryRouter>);
  await screen.findByRole('listitem', { name: 'archived, archived' });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Bills & Invoices' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'All bills 4' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
});
test('create navigation opens the existing dialog and consumes the action URL', async () => {
  render(<MemoryRouter initialEntries={['/dashboard?action=new']}><Dashboard /></MemoryRouter>);
  const dialog = await screen.findByRole('dialog', { name: 'New invoice / bill' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('card status action saves only the chosen status with the current version', async () => {
  const updated = { ...rows[0], version: 2, snapshot: { ...rows[0].snapshot, metadata: { ...rows[0].snapshot.metadata, status: 'paid' } } };
  (invoices.update as jest.Mock).mockResolvedValue(updated);
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Change status for early' }));
  const dialog = screen.getByRole('dialog', { name: 'Change document status' });
  fireEvent.change(within(dialog).getByLabelText('Document status'), { target: { value: 'paid' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save status' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(invoices.update).toHaveBeenCalledWith('early', 1, {
    schemaVersion: rows[0].schemaVersion, name: rows[0].name, archived: rows[0].archived, snapshot: updated.snapshot,
  });
  expect(within(screen.getByRole('listitem', { name: 'early' })).getByText('Paid')).toBeTruthy();
});

test('status shortcut allows cancellation and never fires while typing', async () => {
  await open();
  fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Search documents' }), { key: 's' });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(screen.getByRole('listitem', { name: 'early' }), { key: 's' });
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(invoices.update).not.toHaveBeenCalled();
});

test('failed status changes preserve the document and keep the dialog available for retry', async () => {
  (invoices.update as jest.Mock).mockRejectedValue(new Error('Try again.'));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Change status for early' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Document status'), { target: { value: 'issued' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save status' }));
  await within(dialog).findByRole('alert');
  expect(within(screen.getByRole('listitem', { name: 'early' })).getByText('Draft')).toBeTruthy();
});

test('a status conflict refreshes the document before retrying with its latest version', async () => {
  const latest = { ...rows[0], name: 'Renamed elsewhere', version: 2 };
  const conflict = Object.assign(new Error('Reload and try again.'), { status: 409 });
  (invoices.update as jest.Mock).mockRejectedValueOnce(conflict).mockResolvedValueOnce({ ...latest, version: 3 });
  (invoices.get as jest.Mock).mockResolvedValue(latest);
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Change status for early' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Document status'), { target: { value: 'paid' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save status' }));
  await within(dialog).findByRole('alert');
  expect(screen.getByRole('listitem', { name: latest.name })).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save status' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(invoices.update).toHaveBeenLastCalledWith('early', 2, expect.objectContaining({ name: latest.name }));
});

test('shows a preparation card while bills load and replaces it with saved results', async () => {
  let finish!: (value: Invoice[]) => void;
  (invoices.list as jest.Mock).mockImplementationOnce(() => new Promise<Invoice[]>(resolve => { finish = resolve; }));
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Preparing your bills' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'No matching documents' })).toBeNull();
  await act(async () => { finish(rows); });
  await screen.findByRole('listitem', { name: 'early' });
  expect(screen.queryByRole('heading', { name: 'Preparing your bills' })).toBeNull();
});

test('failed bill loading retains the error and retry guidance without a stuck preparation card', async () => {
  (invoices.list as jest.Mock).mockRejectedValueOnce(new Error('Synthetic network failure'));
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  expect((await screen.findByRole('alert')).textContent).toContain('Use Refresh to try again');
  expect(screen.queryByRole('heading', { name: 'Preparing your bills' })).toBeNull();
});


test('recognizes organization-only clients without suggesting anything is pending', async () => {
  const bill = record('company-client', '', null);
  bill.snapshot.recipient.organization = 'Example Company';
  (invoices.list as jest.Mock).mockResolvedValue([bill]);
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  const card = await screen.findByRole('listitem', { name: 'company-client' });
  expect(within(card).getByText('Example Company')).toBeTruthy();
  expect(within(card).queryByText('Client pending')).toBeNull();
  expect(within(card).queryByRole('link', { name: 'Add client details' })).toBeNull();
});

test('avoids duplicate client names and explains how to add a missing client', async () => {
  const company = record('named-client', '', null), missing = record('missing-client', '', null);
  company.snapshot.recipient.organization = 'Example Company'; company.snapshot.recipient.clientName = 'Example Company';
  (invoices.list as jest.Mock).mockResolvedValue([company, missing]);
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  const card = await screen.findByRole('listitem', { name: 'named-client' });
  expect(within(card).getAllByText('Example Company')).toHaveLength(1);
  const missingCard = screen.getByRole('listitem', { name: 'missing-client' });
  expect(within(missingCard).getByText(/No client added/)).toBeTruthy();
  expect(within(missingCard).getByRole('link', { name: 'Add client details' }).getAttribute('href')).toBe('/invoices/missing-client');
});

test('shows a distinct contact separately from the client organization', async () => {
  const bill = record('company-contact', '', null);
  bill.snapshot.recipient.organization = 'Example Company'; bill.snapshot.recipient.clientName = 'Example Contact';
  (invoices.list as jest.Mock).mockResolvedValue([bill]);
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  const card = await screen.findByRole('listitem', { name: 'company-contact' });
  expect(within(card).getByText('Contact: Example Contact')).toBeTruthy();
});
