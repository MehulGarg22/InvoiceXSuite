import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import sample from './case-parity.json';
import { allClients, caseSchema } from './model';
import { CaseRegister } from './CaseRegister';
import { caseApi } from '../../services/caseApi';
jest.mock('../invoices/Workspace', () => ({ useWorkspace: () => ({ owner: 'synthetic-owner', config: { version: 0 }, setConfig: jest.fn() }) }));
jest.mock('./CaseFormDialog', () => ({ CaseFormDialog: ({ saved, close, mode }: { saved: (row: any) => void; close: () => void; mode?: string }) =>
  <button onClick={() => { saved({ ...require('./case-parity.json'), id: 'new-example', clientName: 'New Example Client' }); close(); }}>{mode === 'hearings' ? 'Save synthetic hearing' : mode === 'stage' ? 'Review synthetic stage' : 'Save synthetic petition'}</button> }));
jest.mock('./CaseBackupDialog', () => ({ CaseBackupDialog: () => <div role="dialog" aria-label="Synthetic backup">Backup file options</div> }));
jest.mock('../../services/caseApi', () => ({ caseApi: { list: jest.fn(), delete: jest.fn() } }));
const row = caseSchema.parse(sample);
beforeEach(() => { (caseApi.list as jest.Mock).mockResolvedValue([row, { ...row, id: 'other', clientName: 'Other Example' }]); });
async function open() { render(<MemoryRouter><CaseRegister /></MemoryRouter>); await screen.findByRole('heading', { name: 'Choose a client' }); }

test('starts with an unselected Client and hides every case and summary until explicit selection', async () => {
  await open();
  expect((screen.getByLabelText('Client') as HTMLSelectElement).value).toBe('');
  expect(screen.getByRole('option', { name: 'Select a client...' })).toBeTruthy();
  expect(screen.getByRole('option', { name: 'All Clients' })).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Filtered case summary' })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Print register' }).every(button => (button as HTMLButtonElement).disabled)).toBe(true);
});
test('selects one Client, keeps the on-screen interest summary, and explicitly switches to All Clients', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  expect(screen.getByRole('status').textContent).toContain('1 of 2');
  expect(screen.getByRole('table')).toBeTruthy();
  expect(within(screen.getByRole('region', { name: 'Filtered case summary' })).getByText('Interest · INR').parentElement?.classList.contains('case-kpi-interest')).toBe(true);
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

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
test('More exposes every secondary action and opens backup after closing its action dialog', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'More petition actions' }));
  const dialog = screen.getByRole('dialog', { name: 'Petition actions' });
  for (const name of ['Refresh', 'Petition backups', 'Download spreadsheet (CSV)']) expect(within(dialog).getByRole('button', { name })).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Petition backups' }));
  expect(screen.queryByRole('dialog', { name: 'Petition actions' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Synthetic backup' })).toBeTruthy();
});
test('Print opens PDF options without printing the page', async () => {
  const print=jest.spyOn(window,'print').mockImplementation(()=>{});
  await open();
  const primary=screen.getByRole('button',{name:'Print register'}) as HTMLButtonElement;
  expect(primary.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Client'),{target:{value:row.clientName}});
  fireEvent.click(primary);
  expect(await screen.findByRole('dialog',{name:'Prepare register PDF'})).toBeTruthy();
  expect(print).not.toHaveBeenCalled();
  print.mockRestore();
});

test('mobile cards separate parties, dates, hearing history and financial details without changing the table', async () => {
  await open(); fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  const cards = within(screen.getByRole('list', { name: 'Mobile petitions' }));
  const card = cards.getByRole('listitem');
  expect(within(card).getByText('Client')).toBeTruthy();
  expect(within(card).getByText('Opposite Party')).toBeTruthy();
  expect(within(card).getByRole('heading', { name: row.oppositeParty })).toBeTruthy();
  for (const label of ['Court', 'District', 'Filed on', 'File No.', 'Notice date', 'Principal · INR', 'Interest · INR', 'Total · INR', 'Recovered · INR']) {
    expect(within(card).getByText(label)).toBeTruthy();
  }
  const history = within(card).getByText('Hearings & orders (1)').closest('details')!;
  expect(history.open).toBe(false); fireEvent.click(within(card).getByText('Hearings & orders (1)'));
  expect(within(history).getByText('Example order')).toBeTruthy();
  for (const name of ['Edit', 'View details for case 1', 'Hearings', 'Change stage', 'Delete petition']) expect(within(card).getByRole('button', { name })).toBeTruthy();
  expect(within(screen.getByRole('table')).getByText('Interest')).toBeTruthy();
});


test('print report identifies the selected client, report date and active filters without changing totals', async () => {
  await open();
  expect(screen.queryByLabelText('Printed report heading')).toBeNull();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  const report = screen.getByLabelText('Printed report heading');
  expect(within(report).getByText(row.clientName)).toBeTruthy();
  expect(within(report).getByText('1 petition · All amounts in INR')).toBeTruthy();
  expect(report.querySelector('time')?.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'Example' } });
  fireEvent.change(screen.getByLabelText('Court'), { target: { value: row.courtName } });
  expect(report.textContent).toContain('Search: Example · Court: ' + row.courtName);
  jest.useFakeTimers('modern');
  try {
    jest.setSystemTime(new Date(2027, 0, 2));
    fireEvent(window, new Event('beforeprint'));
    expect(report.querySelector('time')?.getAttribute('datetime')).toBe('2027-01-02');
  } finally { jest.useRealTimers(); }
  expect(within(screen.getByRole('region', { name: 'Filtered case summary' })).getByText('Interest · INR')).toBeTruthy();
  expect(within(screen.getByRole('table')).getByText('Interest')).toBeTruthy();
});

test('All Clients report includes only matching petitions and disappears for empty results', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: allClients } });
  const report = screen.getByLabelText('Printed report heading');
  expect(within(report).getByText('All Clients')).toBeTruthy();
  expect(within(report).getByText('2 petitions · All amounts in INR')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'nonexistent synthetic phrase' } });
  expect(screen.queryByLabelText('Printed report heading')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
});


test.each([
  ['Edit', 'Save synthetic petition'],
  ['Hearings', 'Save synthetic hearing'],
  ['Change stage', 'Review synthetic stage'],
])('desktop row action %s opens the existing editor flow directly', async (action, expected) => {
  await open(); fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  const table = screen.getByRole('table');
  const group = within(table).getByRole('group', { name: 'Actions for case 1' });
  expect(within(group).getAllByRole('button')).toHaveLength(5);
  fireEvent.click(within(group).getByRole('button', { name: action }));
  expect(screen.getByRole('button', { name: expected })).toBeTruthy();
});

test('compact desktop Delete keeps the existing confirmation and cancellation behavior', async () => {
  await open(); fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  const table = screen.getByRole('table');
  expect(within(table).getByRole('rowheader').textContent).toContain(row.oppositeParty);
  fireEvent.click(within(table).getByRole('button', { name: 'Delete petition' }));
  const confirmation = screen.getByRole('alertdialog', { name: 'Delete petition' });
  expect(confirmation.textContent).toContain('This action cannot be undone.');
  expect(caseApi.delete).not.toHaveBeenCalled();
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.getByRole('table')).toBeTruthy();
  expect(caseApi.delete).not.toHaveBeenCalled();
});

test('shows a preparation card before petitions arrive without flashing the empty state', async () => {
  let finish!: (value: typeof row[]) => void;
  (caseApi.list as jest.Mock).mockImplementationOnce(() => new Promise<typeof row[]>(resolve => { finish = resolve; }));
  render(<MemoryRouter><CaseRegister /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Preparing your petition register' })).toBeTruthy();
  expect(screen.queryByLabelText('Client')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Choose a client' })).toBeNull();
  await act(async () => { finish([row]); });
  await screen.findByRole('heading', { name: 'Choose a client' });
  expect(screen.queryByRole('heading', { name: 'Preparing your petition register' })).toBeNull();
});


test('Monthly Client PDF shortcut is available only for a single selected client', async () => {
  await open(); expect(screen.queryByRole('link', { name: 'Monthly Client PDF' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  expect(screen.getByRole('link', { name: 'Monthly Client PDF' }).getAttribute('href')).toBe('/reports?client=' + encodeURIComponent(row.clientName));
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: '__ALL__' } });
  expect(screen.queryByRole('link', { name: 'Monthly Client PDF' })).toBeNull();
});

test('optional selection changes the print action without hiding unselected rows',async()=>{
  await open();
  fireEvent.change(screen.getByLabelText('Client'),{target:{value:allClients}});
  fireEvent.click(screen.getByLabelText('Select petitions for PDF'));
  const choices=screen.getAllByLabelText('Select petition '+row.serialNo);
  fireEvent.click(choices[0]);
  expect(screen.getByRole('button',{name:'Print selected'})).toBeTruthy();
  expect(screen.getByRole('table').textContent).toContain('Other Example');
  fireEvent.click(screen.getByRole('button',{name:'Clear selection'}));
  expect(screen.getByRole('button',{name:'Print register'})).toBeTruthy();
});

test('summary details retain every hearing and note without changing the selected register',async()=>{
 const detailed={...row,arbitrationNotes:'Synthetic arbitration details',notes:'Synthetic case notes',customFields:[{id:'judge',label:'Judge',value:'Example Judge'}]};
 (caseApi.list as jest.Mock).mockResolvedValueOnce([detailed]);await open();fireEvent.change(screen.getByLabelText('Client'),{target:{value:row.clientName}});
 const card=within(screen.getByRole('list',{name:'Mobile petitions'}));expect(card.getByText('Arbitration notes').closest('details')?.open).toBe(false);
 fireEvent.click(within(screen.getByRole('table')).getByRole('button',{name:'View details for case 1'}));
 const dialog=screen.getByRole('dialog',{name:'Petition details · 1'});
 for(const text of ['Example order','Synthetic arbitration details','Synthetic case notes','Example Judge',row.noticeNumber])expect(within(dialog).getByText(text)).toBeTruthy();
 fireEvent.click(within(dialog).getByRole('button',{name:'Close dialog'}));expect(screen.queryByRole('dialog')).toBeNull();expect(screen.getByRole('table').textContent).toContain(row.oppositeParty);
});
