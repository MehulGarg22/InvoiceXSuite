import { loadDefaultProfile } from '../invoices/defaultProfile';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ClientReports } from './ClientReports';
import { invoices, downloadBlob } from '../../services/api';
import { caseApi } from '../../services/caseApi';
import { recoveryApi } from '../../services/recoveryApi';
import { renderClientReport } from './ClientReportPdf';
import { sources } from './reportFixtures';
import { dossierSchema } from './dossier';
jest.mock('../invoices/Workspace',()=>({useWorkspace:()=>({owner:'synthetic-owner'})}));
jest.mock('../../services/api',()=>({invoices:{list:jest.fn()},assets:{download:jest.fn()},downloadBlob:jest.fn()}));
jest.mock('../../services/caseApi',()=>({caseApi:{list:jest.fn()}}));
jest.mock('../../services/recoveryApi',()=>({recoveryApi:{list:jest.fn()}}));
jest.mock('../invoices/defaultProfile',()=>({loadDefaultProfile:jest.fn().mockResolvedValue(undefined)}));
jest.mock('../invoices/preview',()=>({PdfViewer:()=> <section aria-label="PDF preview">Synthetic PDF pages</section>}));
jest.mock('./ClientReportPdf',()=>({renderClientReport:jest.fn()}));
beforeEach(()=>{jest.clearAllMocks();(loadDefaultProfile as jest.Mock).mockResolvedValue(undefined);const input=sources();(invoices.list as jest.Mock).mockResolvedValue(input.bills);(caseApi.list as jest.Mock).mockResolvedValue(input.petitions);(recoveryApi.list as jest.Mock).mockResolvedValue(input.recoveries);(renderClientReport as jest.Mock).mockResolvedValue(new Blob(['synthetic-pdf'],{type:'application/pdf'}));});
async function open(prefill=true){const view=render(<MemoryRouter initialEntries={[prefill?'/reports?client=Example%20Client':'/reports']}><ClientReports/></MemoryRouter>);fireEvent.change(await screen.findByLabelText('Statement month'),{target:{value:'2026-12'}});return view;}
const download=()=>screen.getByRole('button',{name:'Download Client Summary PDF'}) as HTMLButtonElement;
test('requires one client, provides no All Clients option, and supports URL prefill',async()=>{
  await open(false);expect(download().disabled).toBe(true);expect(screen.queryByRole('option',{name:'All Clients'})).toBeNull();
  fireEvent.change(screen.getByLabelText('Client / Organisation'),{target:{value:'example client'}});
  expect(download().disabled).toBe(false);expect(screen.getByRole('region',{name:'Client-safe report preview'})).toBeTruthy();
});
test('preview and PDF contain only sanitized selected-client records and defaults exclude paid/draft bills',async()=>{
  await open();const preview=screen.getByRole('region',{name:'Client-safe report preview'});
  expect(preview.textContent).toContain('Example Client');
  for(const value of ['Other Secret','OTHER-SECRET','PRIVATE','88777.99','89,777.99','93817.23','paid-secret','draft-secret'])expect(preview.textContent).not.toContain(value);
  fireEvent.change(screen.getByLabelText('PDF page size'),{target:{value:'LETTER'}});fireEvent.click(download());
  await waitFor(()=>expect(downloadBlob).toHaveBeenCalledTimes(1));
  const [data,size]=(renderClientReport as jest.Mock).mock.calls[0];expect(dossierSchema.safeParse(data).success).toBe(true);expect(size).toBe('LETTER');
  expect(JSON.stringify(data)).not.toContain('Other Secret');expect(JSON.stringify(data)).not.toContain('feeAmount');
  expect((downloadBlob as jest.Mock).mock.calls[0][1]).toBe('nyaydesk-client-statement-example-client-2026-12.pdf');
});
test('failed selected source blocks download until retried or explicitly excluded',async()=>{
  (caseApi.list as jest.Mock).mockRejectedValue(new Error('Synthetic source unavailable'));
  await open();expect(screen.getByRole('alert').textContent).toContain('Petitions');expect(download().disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('Include MSME Petitions'));expect(download().disabled).toBe(false);fireEvent.click(download());
  await waitFor(()=>expect(downloadBlob).toHaveBeenCalledTimes(1));expect((renderClientReport as jest.Mock).mock.calls[0][0].petitions).toEqual([]);
  (caseApi.list as jest.Mock).mockResolvedValue(sources().petitions);fireEvent.click(screen.getByRole('button',{name:'Retry loading records'}));
  fireEvent.click(await screen.findByLabelText('Include MSME Petitions'));expect(download().disabled).toBe(false);
});
test('all sections off blocks generation; drafts require explicit opt-in',async()=>{
  await open();fireEvent.click(screen.getByLabelText('Include Draft Bills'));expect(screen.getByRole('region',{name:'Client-safe report preview'}).textContent).toContain('draft-secret');
  for(const label of ['Include MSME Petitions','Include MSME Recoveries','Include Pending Bills'])fireEvent.click(screen.getByLabelText(label));
  expect(download().disabled).toBe(true);expect(screen.getByRole('alert').textContent).toContain('at least one');expect(renderClientReport).not.toHaveBeenCalled();
});
test('empty client sections are explained and an invalid client link cannot generate a PDF',async()=>{
  (caseApi.list as jest.Mock).mockResolvedValue([]);await open();expect(screen.getByRole('region',{name:'Client-safe report preview'}).textContent).toContain('No matching petitions');
  fireEvent.change(screen.getByLabelText('Client / Organisation'),{target:{value:''}});expect(download().disabled).toBe(true);
});
test('generation failure surfaces a retryable message and never downloads a partial file',async()=>{
  (renderClientReport as jest.Mock).mockRejectedValue(new Error('Synthetic renderer failure'));await open();fireEvent.click(download());
  await screen.findByRole('alert');expect(downloadBlob).not.toHaveBeenCalled();await waitFor(()=>expect(download().disabled).toBe(false));
});
test('navigation away during rendering prevents a late download',async()=>{
  let finish!:(blob:Blob)=>void;(renderClientReport as jest.Mock).mockImplementation(()=>new Promise<Blob>(resolve=>{finish=resolve;}));
  const view=await open();fireEvent.click(download());expect((screen.getByLabelText('Client / Organisation') as HTMLSelectElement).matches(':disabled')).toBe(true);
  view.unmount();await act(async()=>{finish(new Blob(['synthetic-pdf']));});expect(downloadBlob).not.toHaveBeenCalled();
});


test.each([['bills','Include Pending Bills'],['recoveries','Include MSME Recoveries']])('a failed %s source cannot silently produce an incomplete selected section',async(source,label)=>{
  const api=source==='bills'?invoices:recoveryApi;(api.list as jest.Mock).mockRejectedValue(new Error('Synthetic failure'));await open();expect(download().disabled).toBe(true);fireEvent.click(screen.getByLabelText(label));expect(download().disabled).toBe(false);
});

test('an unknown client link stays unselected and blocks export',async()=>{
  render(<MemoryRouter initialEntries={['/reports?client=Unknown%20Example']}><ClientReports/></MemoryRouter>);
  await screen.findByRole('alert');expect(screen.getByRole('alert').textContent).toContain('not found');expect(download().disabled).toBe(true);
});

test('unavailable optional letterhead uses a safe heading and does not block the report',async()=>{
  (loadDefaultProfile as jest.Mock).mockRejectedValue(new Error('Synthetic profile failure'));await open();expect(screen.getByText(/default profile could not be loaded/)).toBeTruthy();expect(download().disabled).toBe(false);
});


test('the entire section card toggles its checkbox while retaining the client-safe PDF data',async()=>{
  await open();
  const choice=screen.getByLabelText('Include MSME Recoveries') as HTMLInputElement;
  fireEvent.click(choice.closest('label')!);
  expect(choice.checked).toBe(false);
  const preview=screen.getByRole('region',{name:'Client-safe report preview'});
  expect(preview.textContent).not.toContain('MSME Recoveries');
  expect(preview.textContent).toContain('Not included');
  fireEvent.click(download());
  await waitFor(()=>expect(downloadBlob).toHaveBeenCalledTimes(1));
  const data=(renderClientReport as jest.Mock).mock.calls[0][0];
  expect(data.sections.recoveries).toBe(false);expect(data.recoveries).toEqual([]);
});

test('the optional period label remains editable without changing the month or calculations',async()=>{
  await open();
  fireEvent.click(screen.getByText('Change the period label'));
  fireEvent.change(screen.getByLabelText('Statement period label (optional)'),{target:{value:'Example monthly review'}});
  expect(screen.getByRole('region',{name:'Client-safe report preview'}).textContent).toContain('Example monthly review');
  fireEvent.click(download());await waitFor(()=>expect(downloadBlob).toHaveBeenCalledTimes(1));
  const data=(renderClientReport as jest.Mock).mock.calls[0][0];expect(data.periodLabel).toBe('Example monthly review');expect(data.month).toBe('2026-12');expect(data.summary.recovered).toBe('100.00');
});


test('PDF file tab previews the sanitized report without downloading and can return to details',async()=>{
  await open();
  fireEvent.click(screen.getByRole('tab',{name:'PDF file'}));
  await screen.findByRole('region',{name:'PDF preview'});
  expect(screen.getByRole('tab',{name:'PDF file'}).getAttribute('aria-selected')).toBe('true');
  expect(downloadBlob).not.toHaveBeenCalled();
  const data=(renderClientReport as jest.Mock).mock.calls[0][0];
  expect(dossierSchema.safeParse(data).success).toBe(true);expect(JSON.stringify(data)).not.toContain('Other Secret');expect(JSON.stringify(data)).not.toContain('feeAmount');
  fireEvent.click(screen.getByRole('tab',{name:'Report details'}));
  expect(screen.getByRole('region',{name:'Client-safe report preview'})).toBeTruthy();expect(screen.queryByRole('region',{name:'PDF preview'})).toBeNull();
});

test('a failed selected source also blocks the PDF file preview',async()=>{
  (caseApi.list as jest.Mock).mockRejectedValue(new Error('Synthetic failure'));await open();
  fireEvent.click(screen.getByRole('tab',{name:'PDF file'}));expect(screen.queryByRole('region',{name:'PDF preview'})).toBeNull();expect(renderClientReport).not.toHaveBeenCalled();
});

test('keeps the entire report view loading until both records and letterhead settle', async () => {
  let finishRecords!: (value: ReturnType<typeof sources>['recoveries']) => void;
  let finishLetterhead!: (value: undefined) => void;
  (recoveryApi.list as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finishRecords = resolve; }));
  (loadDefaultProfile as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finishLetterhead = resolve; }));
  render(<MemoryRouter initialEntries={['/reports?client=Example%20Client']}><ClientReports /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Preparing your client report' })).toBeTruthy();
  expect(screen.queryByLabelText('Client / Organisation')).toBeNull();
  await waitFor(() => expect(typeof finishLetterhead).toBe('function'));
  await act(async () => { finishRecords(sources().recoveries); });
  expect(screen.getByRole('heading', { name: 'Preparing your client report' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Download Client Summary PDF' })).toBeNull();
  await act(async () => { finishLetterhead(undefined); });
  expect(await screen.findByLabelText('Client / Organisation')).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Preparing your client report' })).toBeNull();
});
