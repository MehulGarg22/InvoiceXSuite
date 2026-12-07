import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import sample from './case-parity.json';
import { allClients, caseSchema } from './model';
import { CaseRegister } from './CaseRegister';
import { caseApi } from './caseApi';
jest.mock('../invoices/Workspace', () => ({ useWorkspace: () => ({ owner: 'synthetic-owner' }) }));
jest.mock('./CaseFormDialog', () => ({ CaseFormDialog: ({ saved, close }: { saved: (row: any) => void; close: () => void }) =>
  <button onClick={() => { saved({ ...require('./case-parity.json'), id: 'new-example', clientName: 'New Example Client' }); close(); }}>Save synthetic petition</button> }));
jest.mock('./CaseBackupDialog', () => ({ CaseBackupDialog: () => null }));
jest.mock('./caseApi', () => ({ caseApi: { list: jest.fn(), delete: jest.fn() } }));
const row = caseSchema.parse(sample);
beforeEach(() => { (caseApi.list as jest.Mock).mockResolvedValue([row, { ...row, id: 'other', clientName: 'Other Example' }]); });
async function open() { render(<CaseRegister />); await screen.findByRole('heading', { name: 'Choose a client' }); }

test('starts with an unselected Client and hides every case and summary until explicit selection', async () => {
  await open();
  expect((screen.getByLabelText('Client') as HTMLSelectElement).value).toBe('');
  expect(screen.getByRole('option', { name: 'Select a client...' })).toBeTruthy();
  expect(screen.getByRole('option', { name: 'All Clients' })).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Filtered case summary' })).toBeNull();
  expect((screen.getByRole('button', { name: 'Print register' }) as HTMLButtonElement).disabled).toBe(true);
});
test('selects one Client, keeps the on-screen interest summary, and explicitly switches to All Clients', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  expect(screen.getByRole('status').textContent).toContain('1 of 2');
  expect(screen.getByRole('table')).toBeTruthy();
  expect(screen.getByText('Interest · INR').parentElement?.classList.contains('case-kpi-interest')).toBe(true);
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: allClients } });
  expect(screen.getByRole('status').textContent).toContain('2 of 2');
  expect(screen.getByRole('table').textContent).toContain('MSME Petitions · All Clients');
});
test('search remains effective and Clear filters returns to the client chooser', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'nonexistent synthetic phrase' } });
  expect(screen.getByRole('heading', { name: 'No matching petitions' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByRole('heading', { name: 'Choose a client' })).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});
test('saving a new petition with no selected Client selects its client and shows the new case', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'unrelated old search' } });
  fireEvent.click(screen.getByRole('button', { name: 'New petition' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save synthetic petition' }));
  await waitFor(() => expect((screen.getByLabelText('Client') as HTMLSelectElement).value).toBe('New Example Client'));
  expect((screen.getByLabelText('Search cases') as HTMLInputElement).value).toBe('');
  expect(screen.getAllByRole('status').some(node => node.textContent?.includes('1 of 3'))).toBe(true);
  expect(screen.getByRole('table').textContent).toContain('New Example Client');
});
