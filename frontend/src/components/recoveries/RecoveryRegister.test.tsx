import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import sample from './recovery-parity.json';
import { recoverySchema } from './model';
import { RecoveryRegister } from './RecoveryRegister';
import { recoveryApi } from '../../services/recoveryApi';
import { downloadBlob } from '../../services/api';
jest.mock('../invoices/Workspace', () => ({ useWorkspace: () => ({ owner: 'synthetic-owner', config: { version: 0, universalRecoveryFields: [{ id: 'contact', label: 'Payment contact' }] }, setConfig: jest.fn() }) }));
jest.mock('../../services/api', () => ({ errorText: (e: Error) => e.message, downloadBlob: jest.fn() }));
jest.mock('../../services/recoveryApi', () => ({ recoveryApi: { list: jest.fn(), delete: jest.fn() } }));
jest.mock('./RecoveryFormDialog', () => ({ RecoveryFormDialog: ({ mode, saved, close }: any) => mode ? <div role="dialog" aria-label={mode === 'payments' ? 'Payments' : 'Change recovery status'} /> : <button onClick={() => { saved({ ...require('./recovery-parity.json'), id: 'new', clientName: 'New Example Client' }); close(); }}>Save synthetic recovery</button> }));
jest.mock('./RecoveryBackupDialog', () => ({ RecoveryBackupDialog: () => <div role="dialog" aria-label="Synthetic recovery backup" /> }));
const row = recoverySchema.parse(sample);
beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); }; HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); }; });
beforeEach(() => { (recoveryApi.list as jest.Mock).mockResolvedValue([row, { ...row, id: 'other', clientName: 'Other Example' }]); });
async function open() { render(<MemoryRouter><RecoveryRegister /></MemoryRouter>); await screen.findByRole('heading', { name: 'Choose a client' }); }
test('starts unselected with no table or totals, then permits a client and All Clients', async () => {
  await open(); expect((screen.getByLabelText('Client') as HTMLSelectElement).value).toBe(''); expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Recovery summary' })).toBeNull();
  expect((screen.getByRole('button', { name: 'Print register' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  expect(screen.getByRole('status').textContent).toBe('1 of 2 parties');
  expect(screen.getByRole('list', { name: 'Mobile recoveries' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: '__ALL__' } }); expect(screen.getByRole('status').textContent).toBe('2 of 2 parties');
});
test('new recovery auto-selects its client and resets an unrelated previous search', async () => {
  await open(); fireEvent.change(screen.getByLabelText('Search recoveries'), { target: { value: 'unrelated search' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'New recovery' })[0]); fireEvent.click(screen.getByRole('button', { name: 'Save synthetic recovery' }));
  expect((screen.getByLabelText('Client') as HTMLSelectElement).value).toBe('New Example Client');
  expect((screen.getByLabelText('Search recoveries') as HTMLInputElement).value).toBe('');
});
test('client copy is the default and the explicit fee choice controls exported CSV', async () => {
  await open(); fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  const choice = screen.getByLabelText('Include 10% Advocate Fee & Balance in Print / CSV') as HTMLInputElement;
  expect(choice.checked).toBe(false); expect(document.querySelector('.recovery-register')?.getAttribute('data-include-fees')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: 'Download spreadsheet (CSV)' }));
  const blob = (downloadBlob as jest.Mock).mock.calls.slice(-1)[0][0] as Blob;
  const text = await new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(blob); });
  expect(text).not.toContain('Advocate Fee');
  fireEvent.click(choice);
  expect(choice.checked).toBe(false);
  const confirmation = screen.getByRole('alertdialog', { name: 'Include advocate fees in exports?' });
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Yes, include fee details' }));
  expect(choice.checked).toBe(true);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(document.querySelector('.recovery-register')?.getAttribute('data-include-fees')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Download spreadsheet (CSV)' }));
  const officeBlob = (downloadBlob as jest.Mock).mock.calls.slice(-1)[0][0] as Blob;
  const officeText = await new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(officeBlob); });
  expect(officeText).toContain('Advocate Fee');
  expect(screen.getByText('Office copy')).toBeTruthy();
});
test('More closes before backup opens and deletion requires confirmation', async () => {
  await open(); fireEvent.click(screen.getByRole('button', { name: 'More recovery actions' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Recovery actions' })).getByRole('button', { name: 'Recovery backups' }));
  expect(screen.queryByRole('dialog', { name: 'Recovery actions' })).toBeNull(); expect(screen.getByRole('dialog', { name: 'Synthetic recovery backup' })).toBeTruthy();
});
test('delete failure keeps the confirmation and record available', async () => {
  await open(); fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  (recoveryApi.delete as jest.Mock).mockRejectedValue(new Error('The record changed. Reload before deleting.'));
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete recovery 1' })[0]);
  expect(recoveryApi.delete).not.toHaveBeenCalled();
  const dialog = screen.getByRole('alertdialog', { name: 'Delete recovery' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete recovery' }));
  await waitFor(() => expect(within(dialog).getByRole('alert')).toBeTruthy()); expect(screen.getByRole('table')).toBeTruthy();
});


test('canceling or dismissing fee confirmation keeps client copies, and disabling fees needs no confirmation', async () => {
  await open();
  const choice = screen.getByLabelText('Include 10% Advocate Fee & Balance in Print / CSV') as HTMLInputElement;
  const dialog = () => screen.getByRole('alertdialog', { name: 'Include advocate fees in exports?' });
  fireEvent.click(choice);
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
  expect(choice.checked).toBe(false); expect(screen.queryByRole('alertdialog')).toBeNull();
  fireEvent.click(choice); fireEvent(dialog(), new Event('cancel', { bubbles: false, cancelable: true }));
  expect(choice.checked).toBe(false); expect(screen.queryByRole('alertdialog')).toBeNull();
  fireEvent.click(choice); fireEvent.click(within(dialog()).getByRole('button', { name: 'Close dialog' }));
  expect(choice.checked).toBe(false); expect(screen.queryByRole('alertdialog')).toBeNull();
  fireEvent.click(choice); fireEvent.click(within(dialog()).getByRole('button', { name: 'Yes, include fee details' }));
  expect(choice.checked).toBe(true);
  fireEvent.click(choice);
  expect(choice.checked).toBe(false); expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(document.querySelector('.recovery-register')?.getAttribute('data-include-fees')).toBe('false');
  fireEvent.click(choice); expect(dialog()).toBeTruthy(); expect(choice.checked).toBe(false);
});

test('shows a preparation card before recoveries arrive without flashing the empty state', async () => {
  let finish!: (value: typeof row[]) => void;
  (recoveryApi.list as jest.Mock).mockImplementationOnce(() => new Promise<typeof row[]>(resolve => { finish = resolve; }));
  render(<MemoryRouter><RecoveryRegister /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Preparing your recovery register' })).toBeTruthy();
  expect(screen.queryByLabelText('Client')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Choose a client' })).toBeNull();
  await act(async () => { finish([row]); });
  await screen.findByRole('heading', { name: 'Choose a client' });
  expect(screen.queryByRole('heading', { name: 'Preparing your recovery register' })).toBeNull();
});


test('Monthly Client PDF shortcut is available only for a single selected client', async () => {
  await open(); expect(screen.queryByRole('link', { name: 'Monthly Client PDF' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  expect(screen.getByRole('link', { name: 'Monthly Client PDF' }).getAttribute('href')).toBe('/reports?client=' + encodeURIComponent(row.clientName));
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: '__ALL__' } });
  expect(screen.queryByRole('link', { name: 'Monthly Client PDF' })).toBeNull();
});

 test('left-side selection mirrors across desktop/mobile and clears when selection mode closes',async()=>{
 await open();fireEvent.change(screen.getByLabelText('Client'),{target:{value:row.clientName}});
 const selection = screen.getByRole('region', { name: 'Recovery register PDF selection' });
 expect(screen.getByRole('region', { name: 'Recovery filters' }).contains(selection)).toBe(false);
 fireEvent.click(within(selection).getByLabelText('Select recoveries for PDF'));
 const choices=screen.getAllByLabelText('Select recovery 1');expect(choices).toHaveLength(2);fireEvent.click(choices[0]);
 expect((choices[1] as HTMLInputElement).checked).toBe(true);expect(screen.getByRole('button',{name:'Print selected'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Clear selection'}));expect(screen.getByRole('button',{name:'Print register'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Select displayed'}));expect((choices[0] as HTMLInputElement).checked).toBe(true);
 fireEvent.click(screen.getByLabelText('Select recoveries for PDF'));expect(screen.queryByLabelText('Select recovery 1')).toBeNull();expect(screen.getByRole('button',{name:'Print register'})).toBeTruthy();
 });

test('summary details retain the complete payment history and distinguish excluded payments',async()=>{
 await open();fireEvent.change(screen.getByLabelText('Client'),{target:{value:row.clientName}});
 fireEvent.click(within(screen.getByRole('table')).getByRole('button',{name:'View details for recovery 1'}));
 const dialog=screen.getByRole('dialog',{name:'Recovery details · 1'});expect(within(dialog).getByRole('list',{name:'Payment history'}).children).toHaveLength(row.recoveries.length);
 expect(within(dialog).getByText('SYNTHETIC-REF')).toBeTruthy();expect(within(dialog).getByText('Not included in total')).toBeTruthy();
 fireEvent.click(within(dialog).getByRole('button',{name:'Close dialog'}));expect(screen.queryByRole('dialog')).toBeNull();expect((screen.getByLabelText('Include 10% Advocate Fee & Balance in Print / CSV') as HTMLInputElement).checked).toBe(false);
});

test.each([['Payments', 'Payments'], ['Change status', 'Change recovery status']])(
  '%s opens directly from the recovery row and is also visible on mobile', async (button, title) => {
    await open();
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
    const name = 'Actions for recovery 1';
    const mobile = screen.getByRole('list', { name: 'Mobile recoveries' });
    expect(within(within(mobile).getByRole('group', { name })).getByRole('button', { name: button })).toBeTruthy();
    fireEvent.click(within(within(screen.getByRole('table')).getByRole('group', { name })).getByRole('button', { name: button }));
    expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
  },
);

test('finds shared and local custom fields and shows both only in internal details', async () => {
  const customFields = [{ id: 'office', label: 'Office reference', value: 'Internal Example Ref' }];
  const universalFieldValues = [{ id: 'contact', label: 'Previous label', value: 'Example Contact' }];
  (recoveryApi.list as jest.Mock).mockResolvedValueOnce([recoverySchema.parse({ ...row, customFields, universalFieldValues })]);
  await open();
  fireEvent.change(screen.getByLabelText('Client'), { target: { value: row.clientName } });
  fireEvent.change(screen.getByLabelText('Search recoveries'), { target: { value: 'Internal Example Ref' } });
  expect(document.querySelector('.recovery-print-header')?.textContent).not.toContain('Internal Example Ref');
  fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'View details for recovery 1' }));
  const details = within(screen.getByRole('dialog', { name: 'Recovery details · 1' }));
  for (const text of ['Payment contact', 'Example Contact', 'Office reference', 'Internal Example Ref']) {
    expect(details.getByText(text)).toBeTruthy();
  }
});
