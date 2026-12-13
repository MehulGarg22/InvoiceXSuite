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
  render(<CaseFormDialog owner="synthetic-owner" rows={[]} saved={saved} close={close} />);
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
  render(<CaseFormDialog owner="synthetic-owner" rows={[]} record={caseSchema.parse(sample)} saved={saved} close={close} quick />);
  fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'arbitration' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save petition' }));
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
