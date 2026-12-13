import { UniversalFieldsDialog } from './UniversalFieldsDialog';
import { settingsSchema } from '../../models/invoice';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import sample from './case-parity.json';
import { caseSchema } from './model';
import { CaseFormDialog } from './CaseFormDialog';
import { caseApi } from '../../services/caseApi';
jest.mock('../invoices/clientDirectory', () => ({ useSavedClients: () => ({ clients: [{ name: 'Example Publishing Ltd' }] }) }));
jest.mock('../../services/caseApi', () => ({ caseApi: { create: jest.fn(), update: jest.fn() } }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
test('saves a petition with selected Client, exact money and dynamic hearing history', async () => {
  const saved = jest.fn(), close = jest.fn();
  (caseApi.create as jest.Mock).mockResolvedValue(caseSchema.parse(sample));
  render(<CaseFormDialog owner="synthetic-owner" rows={[]} definitions={[{ id: 'judge', label: 'Judge' }]} saved={saved} close={close} />);
  expect((screen.getByLabelText('Judge') as HTMLInputElement).value).toBe('');
  fireEvent.change(screen.getByLabelText('Saved Client'), { target: { value: 'Example Publishing Ltd' } });
  fireEvent.change(screen.getByLabelText('Opposite Party'), { target: { value: 'Example Trading Ltd' } });
  fireEvent.change(screen.getByLabelText('Amt.'), { target: { value: '₹ 1,234.50' } });
  fireEvent.change(screen.getByLabelText('Int.'), { target: { value: '65.25' } });
  fireEvent.click(screen.getByRole('button', { name: '+ Add hearing' }));
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-02-01' } });
  fireEvent.change(screen.getByLabelText('Order / remarks'), { target: { value: 'Example order' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save petition' }));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(caseApi.create).toHaveBeenCalledWith(expect.objectContaining({ clientName: 'Example Publishing Ltd', principal: '1234.50',
    hearings: [expect.objectContaining({ date: '2026-02-01', note: 'Example order' })] }));
  expect(close).toHaveBeenCalledTimes(1);
});
test('retains edits and explains a concurrent version conflict instead of overwriting', async () => {
  const saved = jest.fn(), close = jest.fn();
  (caseApi.update as jest.Mock).mockRejectedValue(new Error('The case changed. Reload before saving.'));
  render(<CaseFormDialog owner="synthetic-owner" rows={[]} record={caseSchema.parse(sample)} saved={saved} close={close} mode="stage" />);
  (caseApi.update as jest.Mock).mockClear();
  fireEvent.change(screen.getByLabelText('New stage'), { target: { value: 'arbitration' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review stage change' }));
  expect(caseApi.update).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'Confirm stage change' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
  expect(caseApi.update).not.toHaveBeenCalled();
  expect((screen.getByLabelText('New stage') as HTMLSelectElement).value).toBe('arbitration');
  fireEvent.click(screen.getByRole('button', { name: 'Review stage change' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm stage change' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Reload');
  expect(saved).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
  expect(caseApi.update).toHaveBeenCalledWith(expect.objectContaining({ stage: 'arbitration', principal: '1234.50' }), 1);
});

test('new petition suggests client-specific order and an automatic gap-free display number',()=>{
 const row=caseSchema.parse(sample),rows=[1,3,4,6,7].map(serialNo=>({...row,id:'p-'+serialNo,serialNo})).concat([{...row,id:'other',serialNo:99,clientName:'Other client'}]);
 render(<CaseFormDialog owner="synthetic-owner" rows={rows} saved={jest.fn()} close={jest.fn()}/>);
 fireEvent.change(screen.getByLabelText('Saved Client'),{target:{value:row.clientName}});
 expect((screen.getByLabelText('Order within client') as HTMLInputElement).value).toBe('8');expect(screen.getByText('S. No. 6 · Assigned automatically for each client.')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Client',{exact:true}),{target:{value:'New client'}});expect((screen.getByLabelText('Order within client') as HTMLInputElement).value).toBe('1');
});

test('edits shared and one-off fields together using the existing petition version', async () => {
  const row = caseSchema.parse({ ...sample, universalFieldValues: [{ id: 'judge', label: 'Judge', value: 'Example Judge' }], customFields: [{ id: 'room', label: 'Room', value: 'Room 1' }] }), saved = jest.fn();
  (caseApi.update as jest.Mock).mockResolvedValueOnce(row);
  render(<CaseFormDialog owner="synthetic-owner" rows={[row]} record={row} definitions={[{ id: 'judge', label: 'Presiding judge' }, { id: 'bench', label: 'Bench' }]} saved={saved} close={jest.fn()} />);
  expect(screen.queryByLabelText('Stage')).toBeNull();
  expect((screen.getByLabelText('Presiding judge') as HTMLInputElement).value).toBe('Example Judge');
  expect((screen.getByLabelText('Bench') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('Value') as HTMLInputElement).value).toBe('Room 1');
  fireEvent.change(screen.getByLabelText('Bench'), { target: { value: 'Bench A' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save petition' }));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(row));
  expect(caseApi.update).toHaveBeenLastCalledWith(expect.objectContaining({
    principal: row.principal, hearings: row.hearings,
    customFields: row.customFields,
    universalFieldValues: expect.arrayContaining([expect.objectContaining({ id: 'bench', value: 'Bench A' })]),
  }), row.version);
});

test('shared field changes save in order only after confirming removal', async () => {
  const config = settingsSchema.parse({ version: 3, universalPetitionFields: [{ id: 'judge', label: 'Judge' }, { id: 'bench', label: 'Bench' }] });
  const save = jest.fn().mockResolvedValue(undefined);
  render(<UniversalFieldsDialog config={config} save={save} close={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('Field 1'), { target: { value: 'Presiding judge' } });
  fireEvent.click(screen.getByRole('button', { name: 'Move field 2 up' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Keep field' }));
  expect((screen.getByLabelText('Field 1') as HTMLInputElement).value).toBe('Bench');
  fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Add shared field' }));
  fireEvent.change(screen.getByLabelText('Field 2'), { target: { value: 'Courtroom' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save shared fields' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith({
    ...config,
    universalPetitionFields: [{ id: 'judge', label: 'Presiding judge' }, { id: expect.any(String), label: 'Courtroom' }],
  }));
});
