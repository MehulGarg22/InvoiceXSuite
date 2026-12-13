import { render, screen } from '@testing-library/react';
import { pdf } from '@react-pdf/renderer';
import { ClientReportPdf, renderClientReport } from './ClientReportPdf';
import { buildDossier } from './dossier';
import { options, sources } from './reportFixtures';
jest.mock('../invoices/fonts',()=>({}));
jest.mock('@react-pdf/renderer',()=>{
  const React=require('react');
  const Part=({children,render:renderText}:any)=>React.createElement('div',null,renderText?renderText({pageNumber:1,totalPages:3}):children);
  return {Document:Part,Page:Part,Text:Part,View:Part,Image:()=>null,pdf:jest.fn()};
});
const data=()=>buildDossier({client:'Example Client',month:'2026-12',options,sources:sources(),preparedOn:'2026-12-08'});
beforeEach(()=>{jest.clearAllMocks();(pdf as jest.Mock).mockReturnValue({toBlob:jest.fn().mockResolvedValue(new Blob(['synthetic-pdf'],{type:'application/pdf'}))});});
test('renders client-safe section content, principal-only amounts and a confidentiality/page footer',()=>{
  const {container}=render(<ClientReportPdf dossier={data()}/>);const output=container.textContent||'';
  expect(output).toContain('Client Case & Recovery Statement');expect(output).toContain('Claim Amount (Principal');expect(output).toContain('Page 1 / 3');
  for(const secret of ['Other Secret','PRIVATE','88777.99','89,777.99','Advocate Fee','Fee Balance','paid-secret','draft-secret'])expect(output).not.toContain(secret);
  expect(output).toContain('Not included in recovery total');
});
test('renders through pdf.toBlob and rejects forbidden input before invoking the renderer',async()=>{
  await expect(renderClientReport(data(),'LETTER')).resolves.toBeInstanceOf(Blob);expect(pdf).toHaveBeenCalledTimes(1);
  (pdf as jest.Mock).mockClear();await expect(renderClientReport({...data(),interest:'1'} as any,'A4')).rejects.toThrow();expect(pdf).not.toHaveBeenCalled();
});
test('rejects empty PDF output and non-local branding URLs',async()=>{
  (pdf as jest.Mock).mockReturnValue({toBlob:jest.fn().mockResolvedValue(new Blob([]))});await expect(renderClientReport(data(),'A4')).rejects.toThrow('empty');
  (pdf as jest.Mock).mockClear();await expect(renderClientReport(data(),'A4','https://example.test/private.png')).rejects.toThrow('letterhead');expect(pdf).not.toHaveBeenCalled();
});


test('serializes preview and download rendering requests and recovers after a failed render',async()=>{
  let finish!:(blob:Blob)=>void;
  const firstBlob=new Promise<Blob>(resolve=>{finish=resolve;});
  (pdf as jest.Mock).mockReturnValueOnce({toBlob:()=>firstBlob}).mockReturnValueOnce({toBlob:()=>Promise.resolve(new Blob(['second']))});
  const first=renderClientReport(data(),'A4'),second=renderClientReport(data(),'LETTER');
  await Promise.resolve();await Promise.resolve();expect(pdf).toHaveBeenCalledTimes(1);
  finish(new Blob(['first']));await first;await second;expect(pdf).toHaveBeenCalledTimes(2);
  (pdf as jest.Mock).mockReturnValueOnce({toBlob:()=>Promise.reject(new Error('Synthetic render failure'))}).mockReturnValueOnce({toBlob:()=>Promise.resolve(new Blob(['recovered']))});
  await expect(renderClientReport(data(),'A4')).rejects.toThrow('Synthetic render failure');
  await expect(renderClientReport(data(),'A4')).resolves.toBeInstanceOf(Blob);
});

test.each([['Vidya Prakashan',[1,3,4,6,7]],['University',[2,5]]] as const)('statement PDF prints sequential row cells for %s', (client,serials)=>{
 const input=sources(),p=input.petitions[0],r=input.recoveries[0];
 input.petitions=serials.map(serialNo=>({...p,id:'p-'+serialNo,serialNo,clientName:client,oppositeParty:'Petition party '+serialNo}));
 input.recoveries=serials.map(serialNo=>({...r,id:'r-'+serialNo,serialNo,clientName:client,partyName:'Recovery party '+serialNo}));
 const dossier=buildDossier({client,month:'2026-12',options,sources:input});render(<ClientReportPdf dossier={dossier}/>);
 serials.forEach((serial,index)=>{
 expect(screen.getByText('Petition party '+serial).parentElement?.firstElementChild?.textContent).toBe(String(index+1));
 for(const cell of screen.getAllByText('Recovery party '+serial))expect(cell.parentElement?.firstElementChild?.textContent).toBe(String(index+1));
 });
});
