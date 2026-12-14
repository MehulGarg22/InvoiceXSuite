import { useEffect, useState } from 'react';
import { PdfViewer } from '../invoices/preview';
import { SectionLoading } from '../invoices/ContentLoading';
import { Notice } from '../invoices/Controls';
import { renderClientReport, type ReportPageSize } from './ClientReportPdf';
import { statementFilename, type Dossier } from './dossier';

type Preview = { dossier:Dossier; size:ReportPageSize; logo?:string; blob?:Blob; failure?:string };
export function ReportFilePreview({dossier,size,logo}:{dossier:Dossier;size:ReportPageSize;logo?:string}) {
  const [shown,setShown]=useState<Preview>(),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    setShown(undefined);
    const timer=window.setTimeout(()=>{
      void renderClientReport(dossier,size,logo).then(blob=>{
        if(active)setShown({dossier,size,logo,blob});
      }).catch(()=>{
        if(active)setShown({dossier,size,logo,failure:'The PDF preview could not be prepared. Try again, or use Download Client Summary PDF.'});
      });
    },250);
    return()=>{active=false;window.clearTimeout(timer);};
  },[dossier,size,logo,retry]);
  // Never display the previous client's file or an outdated version while refreshing.
  const current=shown?.dossier===dossier&&shown?.size===size&&shown?.logo===logo?shown:undefined;
  return <div className="report-file-preview">
    <p className="report-file-name"><strong>PDF file</strong><span>{statementFilename(dossier)}</span></p>
    {current?.failure?<div className="stack report-file-loading"><Notice kind="error" message={current.failure}/><button type="button" onClick={()=>setRetry(v=>v+1)}>Retry PDF preview</button></div>
      :current?.blob?<PdfViewer blob={current.blob}/>:<div className="report-file-loading"><SectionLoading label="Preparing the report PDF…" /></div>}
    <p className="muted report-help">This file uses the same report details and page size as your download. Use the page arrows and zoom controls to review it.</p>
  </div>;
}
