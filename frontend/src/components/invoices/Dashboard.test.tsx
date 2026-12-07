import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { invoiceSchema, newDraft, type Invoice } from '../../models/invoice';
import { invoices } from '../../services/api';
import { Dashboard } from './Dashboard';

jest.mock('../../services/api', () => ({ invoices: { list: jest.fn(), delete: jest.fn(), duplicate: jest.fn(), update: jest.fn() }, errorText: String }));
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
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Delete early' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete document' }));
  await waitFor(() => expect(screen.queryByRole('listitem', { name: 'early' })).toBeNull());
  expect(invoices.delete).toHaveBeenCalledTimes(1);
  expect(invoices.delete).toHaveBeenCalledWith('early');
});
test('failed deletion keeps the document and explains the error in the dialog', async () => {
  (invoices.delete as jest.Mock).mockRejectedValue(new Error('Retry this request.'));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Delete early' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete document' }));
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

test('overview shortcuts include archived records and sidebar status URLs select their tab', async () => {
  render(<MemoryRouter initialEntries={['/dashboard?status=archived']}><Dashboard /></MemoryRouter>);
  await screen.findByRole('listitem', { name: 'archived, archived' });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'All documents 4' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
});
test('create navigation opens the existing dialog and consumes the action URL', async () => {
  render(<MemoryRouter initialEntries={['/dashboard?action=new']}><Dashboard /></MemoryRouter>);
  const dialog = await screen.findByRole('dialog', { name: 'New invoice / bill' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
