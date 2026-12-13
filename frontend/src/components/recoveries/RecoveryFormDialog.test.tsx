import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import sample from './recovery-parity.json';
import petition from '../cases/case-parity.json';
import { recoverySchema } from './model';
import { RecoveryFormDialog } from './RecoveryFormDialog';
import { recoveryApi } from '../../services/recoveryApi';
import { caseApi } from '../../services/caseApi';
jest.mock('../invoices/clientDirectory', () => ({ useSavedClients: () => ({ clients: [{ name: 'Example Client Ltd' }] }) }));
jest.mock('../../services/caseApi', () => ({ caseApi: { list: jest.fn() } }));
jest.mock('../../services/recoveryApi', () => ({ recoveryApi: { create: jest.fn(), update: jest.fn() } }));
beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); }; HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); }; });
beforeEach(() => { (caseApi.list as jest.Mock).mockResolvedValue([petition]); });
test('standalone recovery accepts an undated payment and an excluded returned cheque', async () => {
  const saved = jest.fn(); (recoveryApi.create as jest.Mock).mockResolvedValue(recoverySchema.parse(sample));
  render(<RecoveryFormDialog owner="synthetic" rows={[]} close={jest.fn()} saved={saved} />);
  await waitFor(() => expect(caseApi.list).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText('Saved client'), { target: { value: 'Example Client Ltd' } });
  fireEvent.change(screen.getByLabelText('Party Name'), { target: { value: 'Fictional Supply House' } });
  fireEvent.change(screen.getByLabelText('Due Amount · INR'), { target: { value: '₹ 1,234.50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add payment' }));
  const payment = screen.getByRole('group', { name: 'Payment 1' });
  fireEvent.change(within(payment).getByLabelText('Mode'), { target: { value: 'Return' } });
  fireEvent.click(within(payment).getByLabelText('Include in total'));
  fireEvent.click(screen.getByRole('button', { name: 'Save recovery' }));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(recoveryApi.create).toHaveBeenCalledWith(expect.objectContaining({ dueAmount: '1234.50', linkedCaseId: null, feePercent: '10',
    recoveries: [expect.objectContaining({ recoveryDate: null, mode: 'Return', amount: '0', countsTowardRecovery: false })] }));
});
test('prefills one petition without changing its data or replacing existing payments', async () => {
  render(<RecoveryFormDialog owner="synthetic" rows={[]} record={recoverySchema.parse(sample)} close={jest.fn()} saved={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Pre-fill from MSME Petition' }));
  await within(screen.getByLabelText('Choose a petition')).findByRole('option', { name: /Example Publishing Ltd/ });
  fireEvent.change(screen.getByLabelText('Choose a petition'), { target: { value: petition.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Use petition details' }));
  expect((screen.getByLabelText('Party Name') as HTMLInputElement).value).toBe(petition.oppositeParty);
  expect((screen.getByLabelText('Due Amount · INR') as HTMLInputElement).value).toBe(petition.principal);
  expect(screen.getAllByRole('group', { name: /Payment \d/ })).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Remove link' })).toBeTruthy();
  expect((caseApi as any).update).toBeUndefined();
});
test('keeps entered payments visible after version conflict and blocks invalid fee input', async () => {
  const saved = jest.fn(), close = jest.fn();
  (recoveryApi.update as jest.Mock).mockRejectedValue(new Error('The recovery changed. Reload before saving.'));
  render(<RecoveryFormDialog owner="synthetic" rows={[]} record={recoverySchema.parse(sample)} close={close} saved={saved} />);
  fireEvent.change(screen.getByLabelText('Fee percentage'), { target: { value: '101' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recovery' }));
  expect(recoveryApi.update).not.toHaveBeenCalled(); expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Fee percentage'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recovery' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Reload');
  expect(saved).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
  expect(recoveryApi.update).toHaveBeenCalledWith(expect.objectContaining({ partyName: sample.partyName }), 1);
});

test('new recovery suggests client-specific order without inheriting another client’s number',async()=>{
 const row=recoverySchema.parse(sample),rows=[1,3,4,6,7].map(serialNo=>({...row,id:'r-'+serialNo,serialNo})).concat([{...row,id:'other',serialNo:99,clientName:'Other client'}]);
 render(<RecoveryFormDialog owner="synthetic" rows={rows} close={jest.fn()} saved={jest.fn()}/>);
 await waitFor(()=>expect(caseApi.list).toHaveBeenCalled());
 fireEvent.change(screen.getByLabelText('Client / Organisation Name'),{target:{value:row.clientName}});
 expect((screen.getByLabelText('Order within client') as HTMLInputElement).value).toBe('8');expect(screen.getByText('S. No. 6 · Assigned automatically for each client.')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Client / Organisation Name'),{target:{value:'New client'}});expect((screen.getByLabelText('Order within client') as HTMLInputElement).value).toBe('1');
});

test('status requires explicit confirmation and preserves payment history and custom fields', async () => {
  jest.clearAllMocks();
  const row = recoverySchema.parse({ ...sample, status: 'pending', customFields: [{ id: 'office', label: 'Office contact', value: 'Example' }] });
  (recoveryApi.update as jest.Mock).mockResolvedValue({ ...row, status: 'partial', version: 2 });
  render(<RecoveryFormDialog owner="synthetic" rows={[row]} record={row} mode="status" close={jest.fn()} saved={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'partial' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review status change' }));
  expect(screen.getByText('Confirm the new status').parentElement?.textContent).toContain('No Recovery Yet');
  expect(screen.getByText('Confirm the new status').parentElement?.textContent).toContain('Partial Recovery');
  expect(recoveryApi.update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
  expect(recoveryApi.update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Review status change' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm status change' }));
  await waitFor(() => expect(recoveryApi.update).toHaveBeenCalledTimes(1));
  expect(recoveryApi.update).toHaveBeenCalledWith(expect.objectContaining({
    status: 'partial', recoveries: row.recoveries, customFields: row.customFields,
  }), row.version);
});

test('Payments saves added payments through the existing versioned update', async () => {
  jest.clearAllMocks();
  const row = recoverySchema.parse(sample);
  (recoveryApi.update as jest.Mock).mockResolvedValue(row);
  render(<RecoveryFormDialog owner="synthetic" rows={[row]} record={row} mode="payments" close={jest.fn()} saved={jest.fn()} />);
  expect(screen.queryByLabelText('Party Name')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add payment' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save payments' }));
  await waitFor(() => expect(recoveryApi.update).toHaveBeenCalledTimes(1));
  expect(recoveryApi.update).toHaveBeenCalledWith(expect.objectContaining({
    status: row.status, feePercent: row.feePercent,
    recoveries: [...row.recoveries, expect.objectContaining({ amount: '0' })],
  }), row.version);
});

test('Edit recovery saves a shared value alongside record-specific fields', async () => {
  jest.clearAllMocks();
  const row = recoverySchema.parse(sample);
  (recoveryApi.update as jest.Mock).mockResolvedValue(row);
  render(<RecoveryFormDialog owner="synthetic" rows={[row]} record={row}
    definitions={[{ id: 'contact', label: 'Payment contact' }]} close={jest.fn()} saved={jest.fn()} />);
  await waitFor(() => expect(caseApi.list).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText('Payment contact'), { target: { value: 'Example Contact' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add custom field' }));
  const custom = within(screen.getByRole('group', { name: 'Custom field 1' }));
  fireEvent.change(custom.getByLabelText('Field name'), { target: { value: 'Office reference' } });
  fireEvent.change(custom.getByLabelText('Value'), { target: { value: 'Private Example' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recovery' }));
  await waitFor(() => expect(recoveryApi.update).toHaveBeenCalledWith(expect.objectContaining({
    universalFieldValues: [{ id: 'contact', label: 'Payment contact', value: 'Example Contact' }],
    customFields: [expect.objectContaining({ label: 'Office reference', value: 'Private Example' })],
  }), row.version));
});
