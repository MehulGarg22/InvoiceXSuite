import { lazy, Suspense, useEffect, useState } from 'react';
import type { CaseRecord } from '../cases/model';
import type { RecoveryRecord } from '../recoveries/model';
import { totalFor } from '../cases/model';
import { totalsFor } from '../recoveries/model';
import { asScaled } from '../../models/invoice';
import { decimalAmount } from '../../models/amounts';
import { assets, downloadBlob, errorText } from '../../services/api';
import { Dialog, Notice } from '../invoices/Controls';
import { useDefaultProfile } from '../invoices/defaultProfile';
import { localDay, periodRange, within, type Period } from './period';
import type { PdfEntry } from './RegisterPdf';
const Viewer = lazy(() => import('../invoices/preview').then(module => ({default:module.PdfViewer})));
const money = (value: string) => decimalAmount(asScaled(value,2)!);
const imageData = (blob: Blob) => new Promise<string>((resolve,reject) => {
  const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob);
});
export function RegisterPrintDialog({owner,cases,recoveries,includeFees=false,scope,close}: {
  owner:string; cases?:CaseRecord[]; recoveries?:RecoveryRecord[]; includeFees?:boolean; scope:string; close:()=>void;
}) {
  const profile = useDefaultProfile(owner);
  const [period,setPeriod] = useState<Period>('all'), [anchor,setAnchor] = useState(localDay);
  const [name,setName] = useState(true), [advocate,setAdvocate] = useState(true), [logo,setLogo] = useState(false);
  const [blob,setBlob] = useState<Blob>(), [url,setUrl] = useState(''), [busy,setBusy] = useState(false), [failure,setFailure] = useState('');
  useEffect(() => { if (!blob) return; const value=URL.createObjectURL(blob);setUrl(value);return()=>URL.revokeObjectURL(value); },[blob]);
  let rangeLabel = '';
  try { const range=periodRange(period,anchor); rangeLabel=range?range.start+' to '+range.end:'All dates'; } catch { rangeLabel='Choose a valid date'; }
  async function generate() {
    setBusy(true);setFailure('');
    try {
      const range=periodRange(period,anchor), entries:PdfEntry[]=[];
      for (const row of cases ?? []) if (within(row.filingDate,range)) entries.push({id:row.id,petition:row});
      for (const row of recoveries ?? []) {
        const payments=row.recoveries.filter(payment=>within(payment.recoveryDate,range));
        if (range && !within(row.petitionDate,range) && !payments.length) continue;
        const totals=totalsFor(row);
        entries.push({id:row.id,recovery:row,payments});
      }
      if (!entries.length) throw new Error('No matching records in this period. Choose another period.');
      const saved=profile.profile, issuer=saved?.issuer;
      if ((name || logo) && profile.failure) throw new Error(profile.failure);
      const title=cases?'MSME Petitions':'MSME Recovery';
      const logoId=saved?.logoAssetId ?? issuer?.logoAssetId;
      if (logo && !logoId) throw new Error('Save a logo in My Default Profile, or untick Logo.');
      const heading=name?(issuer?.businessName||issuer?.name||''):'';
      if(name && !heading) throw new Error('Save your name in My Default Profile, or untick Name.');
      const {renderRegister}=await import('./RegisterPdf');
      setBlob(await renderRegister(title,scope+' · '+entries.length+(entries.length===1?' record · ':' records · ')+(range?range.start+' to '+range.end:'All dates')+' · '+(cases?'Selected by filing date':'Selected by petition or payment date. Balances are lifetime totals.')+(recoveries?(includeFees?' · Office copy':' · Client copy'):''),entries,{
        name:heading,advocate,logo:logo && logoId?await imageData(await assets.download(logoId)):undefined,
      },{includeFees}));
    } catch(error) {setFailure(errorText(error));}finally{setBusy(false);}
  }
  return <Dialog title={blob?'Final PDF preview':'Prepare register PDF'} close={close} busy={busy} className="register-pdf-dialog">
    {!blob?<div className="stack">
      <p>{scope}. Choose the period and letterhead before reviewing your PDF.</p>
      <label>Statement period<select value={period} onChange={e=>setPeriod(e.target.value as Period)}><option value="all">All dates</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option></select></label>
      {period!=='all' && <label>Date within the period<input type="date" value={anchor} onChange={e=>setAnchor(e.target.value)} /></label>}
      <p role="status">{rangeLabel}</p>
      <p className="muted">Weeks run Monday to Sunday. Petitions use the filing date. Recoveries include petition or payment activity in the period and show lifetime balances.</p>
      <fieldset className="stack"><legend>Include in letterhead</legend>
        <label className="check"><input type="checkbox" checked={name} onChange={e=>setName(e.target.checked)} />Name</label>
        <label className="check"><input type="checkbox" checked={advocate} onChange={e=>setAdvocate(e.target.checked)} />Advocate</label>
        <label className="check"><input type="checkbox" checked={logo} onChange={e=>setLogo(e.target.checked)} />Logo</label>
      </fieldset>
      {profile.loading && <p role="status">Loading your saved letterhead…</p>}
      {profile.failure && <button onClick={profile.retry}>Retry letterhead</button>}
      <button className="primary" disabled={busy || profile.loading} onClick={()=>void generate()}>{busy?'Preparing PDF…':'Preview PDF'}</button>
    </div>:<div className="stack">
      <Suspense fallback={<p role="status">Opening PDF…</p>}><Viewer blob={blob} pending={false} error="" /></Suspense>
      <div className="actions"><button onClick={()=>setBlob(undefined)}>Change options</button><button onClick={()=>downloadBlob(blob,'msme-register.pdf')}>Download PDF</button>
        <a className="button" href={url} target="_blank" rel="noreferrer">Open PDF to print</a></div>
      <p className="muted">Use Print in the opened PDF viewer to print the exact document shown here.</p>
    </div>}
    <Notice kind="error" message={failure} onDismiss={()=>setFailure('')} />
  </Dialog>;
}
