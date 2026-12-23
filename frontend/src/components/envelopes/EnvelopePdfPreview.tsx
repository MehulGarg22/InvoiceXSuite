import {useEffect,useMemo,useState} from 'react';
import {Download} from 'lucide-react';
import {downloadBlob} from '../../services/files';
import {Dialog,Notice} from '../invoices/Controls';
import {PdfViewer} from '../invoices/preview';
import {DEFAULT_PRINT_TEXT_SIZE,LABEL_COLUMNS,LABEL_ROWS,makeLabels,sheetCount,verifyLabels} from './labelsPdf';
import {PRINT_TEXT_SIZES,type Address,type LabelLayout,type LabelPaperSize,type PrintTextSize,type Recipient} from './model';
import {reason} from './useEnvelopeDrafts';

export function EnvelopePdfPreview({sender,entries,layout,changeLayout,close,downloaded}: {
  sender: Address;
  entries: Recipient[];
  layout: LabelLayout;
  changeLayout: (layout: LabelLayout) => void;
  close: () => void;
  downloaded: () => void;
}) {
  const {rows,columns,fontSize=DEFAULT_PRINT_TEXT_SIZE,paperSize='a4'}=layout;
  const direct=paperSize==='envelope-4x9';
  const request=useMemo(()=>({sender,entries,rows,columns,fontSize,paperSize}),[sender,entries,rows,columns,fontSize,paperSize]);
  const [output,setOutput]=useState<{request: typeof request; blob?: Blob; error?: string}>();
  const current=output?.request===request?output:undefined;

  useEffect(()=>{
    let cancelled=false;
    async function generate() {
      try {
        const pdf=await makeLabels(request.sender,request.entries,request);
        if(cancelled)return;
        await verifyLabels(pdf.bytes,pdf.expected,request.paperSize);
        if(!cancelled)setOutput({request,blob:new Blob([Uint8Array.from(pdf.bytes)],{type:'application/pdf'})});
      } catch(error) {
        if(!cancelled)setOutput({request,error:reason(error)});
      }
    }
    const timer=window.setTimeout(()=>void generate(),150);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[request]);

  const sheets=sheetCount(entries.length,layout);

  return <Dialog title="Envelope labels preview" close={close} className="envelope-preview">
    <div className="envelope-layout">
      <label>Print on<select value={paperSize} onChange={event=>changeLayout({...layout,paperSize:event.target.value as LabelPaperSize})}>
        <option value="envelope-4x9">4 &times; 9 in envelope</option>
        <option value="a4">A4 label sheet</option>
      </select></label>
      {!direct&&<>
        <label>Columns per sheet<select value={columns} onChange={event=>changeLayout({...layout,columns:Number(event.target.value)})}>
          {LABEL_COLUMNS.map(count=><option key={count} value={count}>{count}</option>)}
        </select></label>
        <label>Rows per sheet<select value={rows} onChange={event=>changeLayout({...layout,rows:Number(event.target.value)})}>
          {LABEL_ROWS.map(count=><option key={count} value={count}>{count}</option>)}
        </select></label>
      </>}
      <label>Print text size<select value={fontSize} onChange={event=>changeLayout({...layout,fontSize:Number(event.target.value) as PrintTextSize})}>
        {PRINT_TEXT_SIZES.map(size=><option key={size} value={size}>{size} pt</option>)}
      </select></label>
      <p className="muted envelope-layout-count" role="status">{direct
        ? <>{sheets} {sheets===1?'envelope':'envelopes'} &middot; One per page</>
        : <>Up to {rows*columns} {rows*columns===1?'label':'labels'} per sheet &middot; {sheets} {sheets===1?'sheet':'sheets'}</>}
      </p>
    </div>
    {current?.error?<Notice message={current.error} kind="error"/>:<PdfViewer blob={current?.blob} pending={!current}/>}
    <div className="envelope-preview-footer">
      <p className="muted">{direct
        ? 'Set the paper size to 9 in wide by 4 in high. Print at Actual Size / 100%.'
        : 'Print on A4 landscape at Actual Size / 100%.'}</p>
      <button type="button" className="primary" disabled={!current?.blob} onClick={()=>{
        if(!current?.blob)return;
        downloadBlob(current.blob,direct?'envelopes-4x9.pdf':'envelope-labels.pdf');
        downloaded();
      }}><Download size={17}/>Download PDF</button>
    </div>
  </Dialog>;
}