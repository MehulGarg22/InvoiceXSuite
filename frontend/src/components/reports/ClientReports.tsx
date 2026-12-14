import {NyayDeskMark} from '../invoices/NyayDeskMark';
import { ReportFilePreview } from './ReportFilePreview';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileBarChart2, ShieldCheck, Banknote, FileText, ChevronDown } from 'lucide-react';
import { invoices, assets, downloadBlob } from '../../services/api';
import { caseApi } from '../../services/caseApi';
import { recoveryApi } from '../../services/recoveryApi';
import { companyKey } from '../invoices/clientDirectory';
import { loadDefaultProfile } from '../invoices/defaultProfile';
import { useWorkspace } from '../invoices/Workspace';
import { Notice, Tabs } from '../invoices/Controls';
import { PageLoading } from '../invoices/ContentLoading';
import { renderClientReport, type ReportPageSize } from './ClientReportPdf';
import { buildDossier, clientChoices, displayDate, displayMoney, localDay, monthLabel, safeChamber, statementFilename, type Dossier, type ReportOptions, type ReportSources } from './dossier';

const empty:ReportSources={bills:[],petitions:[],recoveries:[]};
const names={bills:'Bills',petitions:'Petitions',recoveries:'Recoveries'};
type SourceState=Record<keyof ReportSources,'loading'|'ready'|'failed'>;
export function ClientReports() { const {owner}=useWorkspace(); return <Reports key={owner} owner={owner}/>; }
function Reports({owner}:{owner:string}) {
  const [sources,setSources]=useState<ReportSources>(empty),[states,setStates]=useState<SourceState>({bills:'loading',petitions:'loading',recoveries:'loading'}),[version,setVersion]=useState(0);
  const [options,setOptions]=useState<ReportOptions>({petitions:true,recoveries:true,bills:true,drafts:false});
  const [month,setMonth]=useState(()=>localDay().slice(0,7)),[label,setLabel]=useState(''),[size,setSize]=useState<ReportPageSize>('A4');
  const [chamber,setChamber]=useState(safeChamber()),[logo,setLogo]=useState<string>(),[letterheadNotice,setLetterheadNotice]=useState('');
  const [letterheadLoading,setLetterheadLoading]=useState(true);
  const [previewMode,setPreviewMode]=useState<'details'|'file'>('details');
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[notice,setNotice]=useState('');
  const [params,setParams]=useSearchParams(),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{
    let active=true;setStates({bills:'loading',petitions:'loading',recoveries:'loading'});
    void Promise.allSettled([Promise.resolve().then(()=>invoices.list()),Promise.resolve().then(()=>caseApi.list()),Promise.resolve().then(()=>recoveryApi.list())]).then(([bills,petitions,recoveries])=>{
      if(!active)return;
      setSources({bills:bills.status==='fulfilled'?bills.value:[],petitions:petitions.status==='fulfilled'?petitions.value:[],recoveries:recoveries.status==='fulfilled'?recoveries.value:[]});
      setStates({bills:bills.status==='fulfilled'?'ready':'failed',petitions:petitions.status==='fulfilled'?'ready':'failed',recoveries:recoveries.status==='fulfilled'?'ready':'failed'});
    });return()=>{active=false;};
  },[version,owner]);
  useEffect(()=>{
    let active=true;
    void Promise.resolve().then(()=>loadDefaultProfile(owner)).then(async profile=>{
      if(!active)return;setChamber(safeChamber(profile));
      const assetId=profile?.logoAssetId||profile?.issuer?.logoAssetId;
      if(!assetId||profile?.fields.logo===false||typeof assets?.download!=='function')return;
      try {
        const blob=await assets.download(assetId);
        if(blob.size>2*1024*1024||!['image/png','image/jpeg'].includes(blob.type))throw new Error('Unsupported logo');
        const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Unreadable logo'));reader.readAsDataURL(blob);});
        if(active)setLogo(data);
      }catch{if(active)setLetterheadNotice('Your logo could not be loaded. The PDF will use your text letterhead.');}
    }).catch(()=>{if(active)setLetterheadNotice('Your default profile could not be loaded. The PDF will use the NyayDesk heading.');})
      .finally(()=>{if(active)setLetterheadLoading(false);});
    return()=>{active=false;};
  },[owner]);
  const choices=useMemo(()=>clientChoices(sources),[sources]),selected=companyKey(params.get('client')||'');
  const loading=letterheadLoading || Object.values(states).some(state=>state==='loading');
  const failed=(Object.keys(states) as (keyof ReportSources)[]).filter(key=>states[key]==='failed');
  const blocked=(Object.keys(states) as (keyof ReportSources)[]).some(key=>options[key]&&states[key]!=='ready');
  const anySection=options.petitions||options.recoveries||options.bills;
  const report=useMemo(()=>{
    if(!selected||!anySection)return undefined;
    try{return buildDossier({client:selected,month,periodLabel:label,options,sources,chamber});}catch{return undefined;}
  },[selected,month,label,options,sources,chamber,anySection]);
  function choose(value:string){const next=new URLSearchParams(params);if(value)next.set('client',choices.find(c=>c.value===value)?.label||value);else next.delete('client');setParams(next,{replace:true});setFailure('');setNotice('');}
  if (loading) return <PageLoading kind="reports" />;

  return <main id="main" tabIndex={-1} className="page client-reports">
    <div className="heading"><div><h1 className="feature-title"><NyayDeskMark size={22} aria-hidden="true"/><span>Client Reports</span></h1></div></div>
    <Notice kind="error" message={failure} onDismiss={()=>setFailure('')}/><Notice message={notice} onDismiss={()=>setNotice('')}/>
    {!!failed.length&&<div className="report-source-warning" role="alert"><div><strong>Some records could not be loaded</strong><p>{failed.map(key=>names[key]).join(', ')}: retry, or turn off the matching section before downloading. A selected section must load successfully.</p></div><button type="button" disabled={busy} onClick={()=>setVersion(v=>v+1)}>Retry loading records</button></div>}
    {letterheadNotice&&<Notice message={letterheadNotice}/>}
    <fieldset className="report-controls" disabled={busy}>
      <legend className="report-sr-only">Prepare a client report</legend>
      <div className="report-setup-column">
      <section className="panel stack report-step report-client-step"><div className="report-step-heading"><span aria-hidden="true">1</span><div><h2>Choose your client</h2></div></div>
        <div className="report-section-scroll" role="region" aria-label="Client setup" tabIndex={0}>
        <div className="report-input-grid"><label>Client / Organisation<select aria-label="Client / Organisation" value={choices.some(c=>c.value===selected)?selected:''} onChange={e=>choose(e.target.value)}><option value="">Select a client...</option>{choices.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          <label>Statement month<input type="month" value={month} onChange={e=>setMonth(e.target.value)} required/></label>
          <details className="report-label-options"><summary>Change the period label</summary><label>Statement period label (optional)<input maxLength={150} value={label} placeholder={/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month)?monthLabel(month):'Choose a month'} onChange={e=>setLabel(e.target.value)}/></label></details>
        </div><p className="muted report-help">Includes earlier records and payments through the end of this month, plus undated entries. Statuses reflect the latest saved details.</p>
        {!choices.length&&<p>No client records were found. Add a bill, petition or recovery for your client, then return here.</p>}
        {selected&&!choices.some(c=>c.value===selected)&&<p role="alert">The client in this link was not found. Please choose a client from the list.</p>}
        </div>
      </section>
      <section className="panel stack report-step report-options-step"><div className="report-step-heading"><span aria-hidden="true">2</span><div><h2>Choose what to include</h2></div></div>
        <div className="report-section-scroll" role="region" aria-label="Report options" tabIndex={0}>
        <div className="report-section-choices">{([
          ['petitions','Include MSME Petitions','Filings, notices and hearings',NyayDeskMark],
          ['recoveries','Include MSME Recoveries','Received payments and balances',Banknote],
          ['bills','Include Pending Bills','Unpaid invoices and expense bills',FileText],
        ] as const).map(([key,title,description,Icon])=><label className="report-section-card" data-selected={options[key]} key={key}><span className="report-section-icon"><Icon size={20} aria-hidden="true"/></span><span><strong>{title}</strong><small>{description}</small></span><input aria-label={title} type="checkbox" checked={options[key]} onChange={e=>setOptions({...options,[key]:e.target.checked})}/></label>)}
          <label className="check report-draft-choice"><input type="checkbox" disabled={!options.bills} checked={options.drafts} onChange={e=>setOptions({...options,drafts:e.target.checked})}/>Include Draft Bills</label>
          <label className="report-paper-choice">PDF page size<select value={size} onChange={e=>setSize(e.target.value as ReportPageSize)}><option value="A4">A4</option><option value="LETTER">Letter</option></select></label>
        </div>
        {!anySection&&<p role="alert">Choose at least one section for your report.</p>}
        </div>
      </section>
      </div>
      <section className="panel stack report-step report-preview-panel" aria-label="Statement preview">
        <div className="report-preview-toolbar"><span><FileBarChart2 size={18} aria-hidden="true"/>Statement preview</span><span className="report-paper-badge">{size==='LETTER'?'Letter':'A4'} · Landscape PDF</span></div>
        <div className="report-privacy"><ShieldCheck size={19} aria-hidden="true"/><p>Privacy check active: Other clients, interest amounts, and advocate fees are excluded.</p></div>
        <Tabs label="Report preview" scope="client-report-preview" items={[{value:'details',label:'Report details'},{value:'file',label:'PDF file'}] as const} value={previewMode} select={setPreviewMode}/>
        <div id={'client-report-preview-panel-'+previewMode} role="tabpanel" aria-labelledby={'client-report-preview-tab-'+previewMode} className="report-preview-content" tabIndex={0}>
        {blocked?<p>Select Retry above or turn off the section that could not load to review your report.</p>:report?previewMode==='file'?<ReportFilePreview dossier={report} size={size} logo={logo}/>:<ReportPreview data={report}/>:<div className="report-empty"><FileBarChart2 size={30} aria-hidden="true"/><h3>Your client statement will appear here</h3><p>Choose one client and a valid statement month to begin.</p></div>}
        </div>
      </section>
      <section className="panel report-step report-download"><div className="report-step-heading"><span aria-hidden="true">3</span><div><h2>Download your statement</h2><p className="muted">Letterhead: {chamber.name}. Your saved records stay unchanged.</p></div></div><button type="button" className="primary" disabled={busy||!report||blocked||!anySection} onClick={()=>{
        if(!report||blocked||busy)return;const safe=report;setBusy(true);setFailure('');setNotice('');
        void renderClientReport(safe,size,logo).then(blob=>{if(alive.current){downloadBlob(blob,statementFilename(safe));setNotice('Your client summary PDF is ready.');}}).catch(()=>{if(alive.current)setFailure('The PDF could not be prepared. Please try again.');}).finally(()=>{if(alive.current)setBusy(false);});
      }}><Download size={18} aria-hidden="true"/>{busy?'Preparing PDF…':'Download Client Summary PDF'}</button></section>
    </fieldset>
  </main>;
}
function ReportPreview({data}:{data:Dossier}) {
  return <section className="report-preview stack" aria-label="Client-safe report preview"><header><span className="eyebrow">PREPARED FOR</span><h3>{data.clientName}</h3><p>{data.periodLabel} · Records through {displayDate(data.throughDate)}</p></header>
    <dl className="report-snapshot"><div data-included={data.sections.petitions}><dt><NyayDeskMark size={16} aria-hidden="true"/>Active petitions</dt><dd>{data.sections.petitions?data.summary.activePetitions:'Not included'}</dd></div><div data-included={data.sections.recoveries}><dt><Banknote size={16} aria-hidden="true"/>Recovery received · INR</dt><dd>{data.sections.recoveries?displayMoney(data.summary.recovered):'Not included'}</dd></div><div data-included={data.sections.recoveries}><dt><Banknote size={16} aria-hidden="true"/>Remaining balance · INR</dt><dd>{data.sections.recoveries?displayMoney(data.summary.remaining):'Not included'}</dd></div><div data-included={data.sections.bills}><dt><FileText size={16} aria-hidden="true"/>Open bills</dt><dd>{!data.sections.bills?'Not included':data.summary.openBills.length?data.summary.openBills.map(t=><span key={t.currency}>{t.currency} {displayMoney(t.amount)}{t.unknownCount?' + '+t.unknownCount+' amount(s) not entered':''}</span>):'No open bills'}</dd></div></dl>
    {data.summary.overpaid!=='0.00'&&<p>Overpayments recorded separately: INR {displayMoney(data.summary.overpaid)}</p>}
    {data.sections.petitions&&<details><summary aria-label={'MSME Petitions ('+data.petitions.length+')'}><NyayDeskMark size={18} aria-hidden="true"/><span>MSME Petitions</span><span className="report-section-count">{data.petitions.length}</span><ChevronDown size={17} className="report-section-chevron" aria-hidden="true"/></summary>{data.petitions.length?<ul>{data.petitions.map((r,i)=><li key={i}><strong>{r.party}</strong><p>{r.court} · {r.district||'District not entered'} · {r.stage}</p><p>Principal claim: INR {displayMoney(r.principal)} · Filed {displayDate(r.filingDate)}</p><p>File No. {r.noticeNumber||'not entered'} · Latest hearing {displayDate(r.latestHearing)}</p></li>)}</ul>:<p>No matching petitions in this statement.</p>}</details>}
    {data.sections.recoveries&&<details><summary aria-label={'MSME Recoveries ('+data.recoveries.length+')'}><Banknote size={18} aria-hidden="true"/><span>MSME Recoveries</span><span className="report-section-count">{data.recoveries.length}</span><ChevronDown size={17} className="report-section-chevron" aria-hidden="true"/></summary>{data.recoveries.length?<ul>{data.recoveries.map((r,i)=><li key={i}><strong>{r.party}</strong><p>Due INR {displayMoney(r.dueAmount)} · Recovered INR {displayMoney(r.totalRecovered)} · Remaining INR {displayMoney(r.remainingDue)}</p>{r.payments.map((p,j)=><p key={j}>{displayDate(p.date)} · {p.mode} · {p.particulars} · INR {displayMoney(p.amount)}{!p.included?' · Not included in recovery total':''}</p>)}</li>)}</ul>:<p>No matching recoveries in this statement.</p>}</details>}
    {data.sections.bills&&<details><summary aria-label={'Pending / Open Bills ('+data.bills.length+')'}><FileText size={18} aria-hidden="true"/><span>Pending / Open Bills</span><span className="report-section-count">{data.bills.length}</span><ChevronDown size={17} className="report-section-chevron" aria-hidden="true"/></summary>{data.bills.length?<ul>{data.bills.map((r,i)=><li key={i}><strong>{r.number||'Not numbered'} · {r.title}</strong><p>{displayDate(r.issueDate)} · {r.status==='draft'?'Draft':'Unpaid'} · {r.amount===null?'Amount not entered':r.currency+' '+displayMoney(r.amount)}</p>{r.reference&&<p>{r.reference}</p>}</li>)}</ul>:<p>No pending bills in this statement.</p>}</details>}
  </section>;
}
