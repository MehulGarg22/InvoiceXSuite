import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {RegisterPrintDialog} from './RegisterPrintDialog';
import {renderRegister} from './RegisterPdf';
import {registerTable} from './registerLayout';
import {caseSchema} from '../cases/model';
import {recoverySchema} from '../recoveries/model';
import caseSample from '../cases/case-parity.json';
import recoverySample from '../recoveries/recovery-parity.json';
jest.mock('../invoices/defaultProfile',()=>({useDefaultProfile:()=>({loading:false,profile:{issuer:{businessName:'Example Advocate',mobile:'9000000000'}},retry:jest.fn()})}));
jest.mock('./RegisterPdf',()=>({renderRegister:jest.fn()}));
jest.mock('../invoices/preview',()=>({PdfViewer:()=> <p>Rendered PDF pages</p>}));
jest.mock('../../services/api',()=>({assets:{download:jest.fn()},downloadBlob:jest.fn(),errorText:String}));
beforeAll(()=>{
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
  URL.createObjectURL=jest.fn(()=>'blob:synthetic-pdf');URL.revokeObjectURL=jest.fn();
});
beforeEach(()=>{jest.clearAllMocks();(URL.createObjectURL as jest.Mock).mockReturnValue('blob:synthetic-pdf');(renderRegister as jest.Mock).mockResolvedValue(new Blob(['pdf']));});
test('renders the PDF before providing download and print links',async()=>{
  render(<RegisterPrintDialog owner="example" cases={[caseSchema.parse(caseSample)]} scope="Selected petitions" close={()=>{}} />);
  expect((screen.getByLabelText('Logo') as HTMLInputElement).checked).toBe(true);
  expect((screen.getByLabelText('Mobile number') as HTMLInputElement).checked).toBe(true);
  expect(renderRegister).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:'Download PDF'})).toBeNull();
  fireEvent.click(screen.getByLabelText('Logo')); // This fixture has no saved logo.
  fireEvent.click(screen.getByRole('button',{name:'Preview PDF'}));
  await screen.findByText('Rendered PDF pages');
  expect(screen.getByRole('link',{name:'Open PDF to print'}).getAttribute('href')).toBe('blob:synthetic-pdf');
  expect(renderRegister).toHaveBeenCalledWith('MSME Petitions',expect.stringContaining('Selected petitions'),expect.arrayContaining([expect.objectContaining({id:caseSample.id})]),{name:'Example Advocate',advocate:true,logo:undefined,mobile:'9000000000'},{includeFees:false,columns:expect.arrayContaining(['S. No.','Client V/S Opposite Party'])});
});
test('client recovery PDF excludes advocate fees and preserves payment amounts',async()=>{
  const row=recoverySchema.parse(recoverySample);
  render(<RegisterPrintDialog owner="example" recoveries={[row]} scope="Filtered register" close={()=>{}} />);
  fireEvent.click(screen.getByLabelText('Logo')); // This fixture has no saved logo.
  fireEvent.click(screen.getByRole('button',{name:'Preview PDF'}));
  await waitFor(()=>expect(renderRegister).toHaveBeenCalled());
  const call=(renderRegister as jest.Mock).mock.calls[0];
  expect(call[1]).toContain('Client copy');
  expect(call[1]).not.toMatch(/Filtered register|All dates|Selected by/);
  expect(JSON.stringify(registerTable(call[2],call[4].includeFees))).not.toMatch(/Advocate Fee|Fee Balance|Less Part Payment/);
});
test('office recovery PDF includes fee details only when explicitly requested',async()=>{
  render(<RegisterPrintDialog owner="example" recoveries={[recoverySchema.parse(recoverySample)]} includeFees scope="Filtered register" close={()=>{}} />);
  fireEvent.click(screen.getByLabelText('Logo')); // This fixture has no saved logo.
  fireEvent.click(screen.getByRole('button',{name:'Preview PDF'}));
  await waitFor(()=>expect(renderRegister).toHaveBeenCalled());
  const call=(renderRegister as jest.Mock).mock.calls[0];expect(call[4].includeFees).toBe(true);expect(JSON.stringify(registerTable(call[2],true))).toContain('Advocate Fee');
});

 test('column chooser keeps one column and sends only checked columns to the renderer',async()=>{
 render(<RegisterPrintDialog owner="example" cases={[caseSchema.parse(caseSample)]} scope="Filtered register" close={()=>{}}/>);
 const choices=screen.getByRole('group',{name:'PDF columns'}).querySelectorAll('input');
 Array.from(choices).slice(1).forEach(choice=>fireEvent.click(choice));fireEvent.click(choices[0]);
 expect((choices[0] as HTMLInputElement).checked).toBe(true);expect(screen.getByText('Keep at least one column selected.')).toBeTruthy();
 fireEvent.click(screen.getByLabelText('Logo')); // This fixture has no saved logo.
 fireEvent.click(screen.getByLabelText('Mobile number'));
  fireEvent.click(screen.getByRole('button',{name:'Preview PDF'}));
 await waitFor(()=>expect(renderRegister).toHaveBeenCalled());expect((renderRegister as jest.Mock).mock.calls[0][4].columns).toEqual(['S. No.']);expect((renderRegister as jest.Mock).mock.calls[0][3].mobile).toBeUndefined();
 });
 test('client copy offers no office-only column choices',()=>{
 render(<RegisterPrintDialog owner="example" recoveries={[recoverySchema.parse(recoverySample)]} scope="Client copy" close={()=>{}}/>);
 expect(screen.queryByLabelText('Advocate Fee')).toBeNull();expect(screen.queryByLabelText('Fee Balance')).toBeNull();expect(screen.queryByLabelText('Less Part Payment')).toBeNull();
 });
