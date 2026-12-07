import { act, fireEvent, render, screen } from '@testing-library/react';
import { ReportFilePreview } from './ReportFilePreview';
import { renderClientReport } from './ClientReportPdf';
import { buildDossier } from './dossier';
import { options, sources } from './reportFixtures';
const mockViewer=jest.fn();
jest.mock('../invoices/preview',()=>({PdfViewer:({blob}:any)=>{mockViewer(blob);return <section aria-label="PDF preview" data-testid="file-viewer" data-size={blob.size}/>;}}));
jest.mock('./ClientReportPdf',()=>({renderClientReport:jest.fn()}));
const data=(client='Example Client')=>buildDossier({client,month:'2026-12',options,sources:sources()});
beforeEach(()=>{jest.useFakeTimers();jest.clearAllMocks();(renderClientReport as jest.Mock).mockResolvedValue(new Blob(['preview-file']));});
afterEach(()=>{jest.useRealTimers();});
async function tick(){await act(async()=>{jest.advanceTimersByTime(250);});}
test('generates the actual file through the report renderer and supplies its Blob to the shared viewer',async()=>{
  const report=data();render(<ReportFilePreview dossier={report} size="A4"/>);
  expect(screen.queryByRole('region',{name:'PDF preview'})).toBeNull();await tick();
  expect(renderClientReport).toHaveBeenCalledWith(report,'A4',undefined);expect(mockViewer.mock.calls[0][0]).toBeInstanceOf(Blob);
  expect(screen.getByText('nyaydesk-client-statement-example-client-2026-12.pdf')).toBeTruthy();
});
test('never displays a stale client file when an earlier render finishes after the selection changes',async()=>{
  let finish!:(blob:Blob)=>void;(renderClientReport as jest.Mock).mockImplementationOnce(()=>new Promise<Blob>(resolve=>{finish=resolve;})).mockResolvedValue(new Blob(['new-client-file']));
  const view=render(<ReportFilePreview dossier={data()} size="A4"/>);await tick();
  view.rerender(<ReportFilePreview dossier={data('Other Secret Client')} size="A4"/>);
  await act(async()=>{finish(new Blob(['old']));});expect(mockViewer).not.toHaveBeenCalled();await tick();
  expect(screen.getByTestId('file-viewer').getAttribute('data-size')).toBe(String(new Blob(['new-client-file']).size));
});
test('a page-size change removes the previous preview immediately and regenerates the correct file',async()=>{
  const report=data(),view=render(<ReportFilePreview dossier={report} size="A4"/>);await tick();
  view.rerender(<ReportFilePreview dossier={report} size="LETTER"/>);expect(screen.queryByRole('region',{name:'PDF preview'})).toBeNull();await tick();
  expect((renderClientReport as jest.Mock).mock.calls[1][1]).toBe('LETTER');
});
test('preview errors provide a retry and canceled previews never mount their late result',async()=>{
  (renderClientReport as jest.Mock).mockRejectedValueOnce(new Error('Synthetic renderer failure'));
  const report=data(),view=render(<ReportFilePreview dossier={report} size="A4"/>);await tick();expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Retry PDF preview'}));await tick();expect(screen.getByRole('region',{name:'PDF preview'})).toBeTruthy();
  let finish!:(blob:Blob)=>void;(renderClientReport as jest.Mock).mockImplementationOnce(()=>new Promise<Blob>(resolve=>{finish=resolve;}));
  view.rerender(<ReportFilePreview dossier={report} size="LETTER"/>);await tick();mockViewer.mockClear();view.unmount();await act(async()=>{finish(new Blob(['late']));});expect(mockViewer).not.toHaveBeenCalled();
});
