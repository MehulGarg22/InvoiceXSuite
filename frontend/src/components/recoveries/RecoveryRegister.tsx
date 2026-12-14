import {RegisterSummaryTable} from '../registers/RegisterSummaryTable';
import {LastPayment,PaymentHistory,Remaining,RecoveryDetails} from './RecoveryDetails';
import {numberByClient, selectedForPrint} from '../registers/numbering';
import {RegisterSelection} from '../registers/RegisterSelection';
import {NyayDeskMark} from '../invoices/NyayDeskMark';
import { RegisterPrintDialog } from '../registers/RegisterPrintDialog';
import { Link } from 'react-router-dom';
import { PageLoading, RefreshLoading } from '../invoices/ContentLoading';
import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Banknote, Download, ListPlus, MoreHorizontal, Pencil, Plus, Printer, RefreshCw, Trash2, Workflow } from 'lucide-react';
import { asScaled } from '../../models/invoice';
import { downloadBlob, errorText } from '../../services/api';
import { useWorkspace } from '../invoices/Workspace';
import { DeleteDialog, Dialog, Notice } from '../invoices/Controls';
import { useTimedMessage } from '../invoices/useTimedMessage';
import { allClients, csvFor, emptyFilters, filterRecoveries, inr, modes, statuses, statusNames, totalsFor, type RecoveryFilters, type RecoveryRecord } from './model';
import { recoveryApi } from '../../services/recoveryApi';
import { RecoveryFormDialog, type RecoveryEditMode } from './RecoveryFormDialog';
import { UniversalFieldsDialog } from '../cases/UniversalFieldsDialog';
import { RecoveryBackupDialog } from './RecoveryBackupDialog';
const day = (s: string | null) => s ? s.split('-').reverse().join('.') : '—';
export function RecoveryRegister() { const { owner } = useWorkspace(); return <Register key={owner} owner={owner} />; }
function Register({ owner }: { owner: string }) {
  const { config, setConfig } = useWorkspace();
  const definitions = config.universalRecoveryFields ?? [];
  const [manageFields, setManageFields] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [inspecting,setInspecting] = useState<RecoveryRecord>();
  const [selecting,setSelecting] = useState(false), [selected,setSelected] = useState<Set<string>>(new Set());
  const toggleSelection = (id:string) => setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});
  const [rows, setRows] = useState<RecoveryRecord[]>([]), [loading, setLoading] = useState(true), [initialLoad, setInitialLoad] = useState(true), [failure, setFailure] = useState('');
  const feeConfirmationDescription = useId();
  const [confirmFees, setConfirmFees] = useState(false);
  const [filters, setFilters] = useState<RecoveryFilters>(emptyFilters), [includeFees, setIncludeFees] = useState(false), [reportDate, setReportDate] = useState(() => new Date());
  const [editing, setEditing] = useState<{ record?: RecoveryRecord; mode?: RecoveryEditMode }>(), [deleting, setDeleting] = useState<RecoveryRecord>(), [deleteError, setDeleteError] = useState(''), [backup, setBackup] = useState(false), [more, setMore] = useState(false);
  const [notice, setNotice] = useTimedMessage(), pending = useRef<(() => void) | null>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { const update = () => flushSync(() => setReportDate(new Date())); window.addEventListener('beforeprint', update); return () => window.removeEventListener('beforeprint', update); }, []);
  useEffect(() => { if (!more && pending.current) { const work = pending.current; pending.current = null; try { work(); } catch (e) { setFailure(errorText(e)); } } }, [more]);
  function choose(work: () => void) { if (more) { pending.current = work; setMore(false); } else { try { work(); } catch (e) { setFailure(errorText(e)); } } }
  async function load() { setLoading(true); setFailure(''); try { const result = await recoveryApi.list(); if (alive.current) setRows(result); } catch (e) { if (alive.current) setFailure(errorText(e)); } finally { if (alive.current) setLoading(false); } }
  useEffect(() => { let active = true; recoveryApi.list().then(value => { if (active) setRows(value); }).catch(e => { if (active) setFailure(errorText(e)); }).finally(() => { if (active) { setLoading(false); setInitialLoad(false); } }); return () => { active = false; }; }, []);
  const patch = (value: Partial<RecoveryFilters>) => setFilters(f => ({ ...f, ...value })), shown = filterRecoveries(rows, filters, definitions);
  const numbers = numberByClient(shown);
  const printRows = selectedForPrint(shown, selecting, selected), hasSelection = selecting && shown.some(row=>selected.has(row.id));
  const sums = shown.reduce((sum, row) => { const t = totalsFor(row); return { due: sum.due + asScaled(row.dueAmount, 2)!, recovered: sum.recovered + t.totalRecovered,
    remaining: sum.remaining + (t.remainingDue > 0n ? t.remainingDue : 0n), overpaid: sum.overpaid + (t.remainingDue < 0n ? -t.remainingDue : 0n), fee: sum.fee + t.feeAmount, feeBalance: sum.feeBalance + t.feeBalance }; }, { due: 0n, recovered: 0n, remaining: 0n, overpaid: 0n, fee: 0n, feeBalance: 0n });
  const scope = [filters.district && 'District: ' + filters.district, filters.status && 'Status: ' + statusNames[filters.status as RecoveryRecord['status']], filters.mode && 'Payment mode: ' + filters.mode, filters.priority && 'Priority only'].filter(Boolean).join(' · ');
  function actions(row: RecoveryRecord) {
    const number = numbers.get(row.id);
    return <div className="recovery-register-row-tools" role="group" aria-label={'Actions for recovery ' + number}>
      <button type="button" onClick={() => setEditing({ record: row })}><Pencil size={16} aria-hidden="true" />Edit</button>
      <button type="button" aria-label={'View details for recovery ' + number} onClick={() => setInspecting(row)}>View details</button>
      <button type="button" onClick={() => setEditing({ record: row, mode: 'payments' })}>
        <Banknote size={16} aria-hidden="true" /><span>Payments</span>
      </button>
      <button type="button" onClick={() => setEditing({ record: row, mode: 'status' })}>
        <Workflow size={16} aria-hidden="true" /><span>Change status</span>
      </button>
      <button type="button" className="danger" aria-label={'Delete recovery ' + number}
        onClick={() => { setDeleteError(''); setDeleting(row); }}>
        <Trash2 size={16} aria-hidden="true" /><span>Delete recovery</span>
      </button>
    </div>;
  }
  const secondary = <><button disabled={loading} onClick={() => choose(() => { void load(); })}><RefreshCw size={17} />Refresh</button><button onClick={() => choose(() => setBackup(true))}>Recovery backups</button>
    <button onClick={() => choose(() => setManageFields(true))}><ListPlus size={17} aria-hidden="true" />Manage custom fields</button>
    <button disabled={loading || !shown.length} onClick={() => choose(() => downloadBlob(new Blob([csvFor(shown, includeFees)], { type: 'text/csv;charset=utf-8' }), 'msme-recovery-register.csv'))}><Download size={17} />Download spreadsheet (CSV)</button></>;
  if (initialLoad) return <PageLoading kind="recoveries" />;

  return <main className="page recovery-register" id="main" tabIndex={-1} ref={sectionRef} data-include-fees={includeFees}>
    <div className="heading recovery-toolbar"><div><h1 className="feature-title"><NyayDeskMark size={22} aria-hidden="true"/><span>MSME Recovery</span></h1></div><div className="actions recovery-toolbar-actions">
      <div className="recovery-desktop-actions">{secondary}</div>
      <button className="recovery-more" aria-label="More recovery actions" aria-expanded={more} aria-haspopup="dialog" onClick={() => setMore(true)}><MoreHorizontal size={18} />More</button>
    </div></div>
    <div className="floating-register-actions" role="region" aria-label="Register actions">
      <button className="primary" onClick={() => setEditing({})}><Plus size={17} />New recovery</button>
      <button disabled={loading || !shown.length} onClick={() => choose(() => setPrintOpen(true))}><Printer size={17} />Print {hasSelection?'selected':'register'}</button>
    </div>
    <Notice kind="error" message={failure} onDismiss={() => setFailure('')} /><Notice message={notice} onDismiss={() => setNotice('')} />
    {!!shown.length && <header className="recovery-print-header"><div><p>Recovery of MSME cases</p><h2>MSME Recovery</h2><h3>{filters.client === allClients ? 'All Clients' : filters.client}</h3></div>
      <div><p>Prepared on {reportDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p><p>{shown.length} {shown.length === 1 ? 'party' : 'parties'} · All amounts in INR</p><strong>{includeFees ? 'Office copy' : 'Client copy'}</strong></div>{scope && <p className="recovery-print-scope">{scope}</p>}</header>}
    {!!filters.client && <section className="recovery-kpis" aria-label="Recovery summary">{[
      ['Parties', String(shown.length), false], ['Due Amount · INR', inr(sums.due), false], ['Total Recovered · INR', inr(sums.recovered), false], ['Client Remaining Balance · INR', inr(sums.remaining), false],
      ...(sums.overpaid > 0n ? [['Overpayments · INR', inr(sums.overpaid), false]] : []), ['Advocate fees · INR', inr(sums.fee), true], ['Fee balance · INR', inr(sums.feeBalance), true]
    ].map(([label, value, internal]) => <div key={String(label)} className={'panel' + (internal ? ' recovery-internal' : '')}><span>{label}</span><strong>{value}</strong>{!!internal && <small>Office only</small>}</div>)}</section>}
    <section className="panel stack recovery-filters" aria-label="Recovery filters"><label>Search recoveries<input type="search" value={filters.query} placeholder="Client, party, payment or custom field" onChange={e => patch({ query: e.target.value })} /></label>
      <div className="recovery-filter-grid"><label>Client<select value={filters.client} onChange={e => patch({ client: e.target.value })}><option value="">Select a client...</option><option value={allClients}>All Clients</option>{[...new Set(rows.map(r => r.clientName))].sort().map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Status<select value={filters.status} onChange={e => patch({ status: e.target.value })}><option value="">All statuses</option>{statuses.map(status => <option key={status} value={status}>{statusNames[status]}</option>)}</select></label>
        <label>District<select value={filters.district} onChange={e => patch({ district: e.target.value })}><option value="">All districts</option>{[...new Set(rows.map(r => r.district))].filter(Boolean).sort().map(district => <option key={district}>{district}</option>)}</select></label>
        <label>Payment Mode<select value={filters.mode} onChange={e => patch({ mode: e.target.value })}><option value="">All payment modes</option>{modes.map(mode => <option key={mode}>{mode}</option>)}</select></label>
        <label>Sort<select value={filters.sort} onChange={e => patch({ sort: e.target.value })}><option value="serial">S. No.</option><option value="client">Client</option><option value="remaining">Highest Remaining Due</option><option value="updated">Recently Updated</option></select></label>
        <label className="check"><input type="checkbox" checked={filters.priority} onChange={e => patch({ priority: e.target.checked })} />Priority Only</label></div>
      <label className="check recovery-print-choice"><input type="checkbox" checked={includeFees} onChange={e => { if (e.target.checked) setConfirmFees(true); else setIncludeFees(false); }} />Include 10% Advocate Fee &amp; Balance in Print / CSV</label><p className="muted">Off creates a client copy. On also includes the fee percentage, advocate fee, part payment and fee balance. Your payment history stays unchanged.</p>
      <div className="actions">{loading ? <RefreshLoading kind="recoveries" /> : <p role="status">{!filters.client ? 'Choose a client to view recoveries.' : shown.length + ' of ' + rows.length + ' parties'}</p>}<button onClick={() => setFilters(emptyFilters)}>Clear filters</button>{filters.client && filters.client !== allClients && <Link className="report-shortcut" to={'/reports?client=' + encodeURIComponent(filters.client)}>Monthly Client PDF</Link>}</div>
    </section>
    {!loading && !failure && !filters.client && <div className="panel empty recovery-empty"><Banknote size={30} aria-hidden="true" /><h2>Choose a client</h2><p>Select a client above, or choose All Clients to view every recovery.</p></div>}
    {!loading && !failure && !!filters.client && !shown.length && <div className="panel empty recovery-empty"><h2>No matching recoveries</h2><p>Try another search or add a new recovery. Payments can be entered even without a linked petition.</p><button onClick={() => setEditing({})}>New recovery</button></div>}
    {!!shown.length && <>
    <section className="panel recovery-register-selection" aria-label="Recovery register PDF selection">
      <RegisterSelection kind="recoveries" rows={shown} selecting={selecting} selected={selected} changeMode={setSelecting} changeSelection={setSelected}/>
    </section>
    <RegisterSummaryTable title="Recovery register" scope={(filters.client===allClients?'All Clients':filters.client)+' · '+shown.length+(shown.length===1?' party':' parties')} kind="recovery" rows={shown} numbers={numbers} selecting={selecting} selected={selected} setSelected={setSelected} toggleSelection={toggleSelection} headings={['Client / Party','Latest payment','Amounts · INR','Status / Actions']}>
      {row=>{const t=totalsFor(row);return <><th scope="row" className="register-parties"><span className="register-client">{row.clientName}</span><strong>{row.partyName}</strong><span className="register-context">{row.district||'District not added'}</span><span className="register-context">Petition {day(row.petitionDate)}</span></th><td><LastPayment row={row}/></td><td><dl className="register-key-values register-amounts"><div><dt>Due</dt><dd>{inr(asScaled(row.dueAmount,2)!)}</dd></div><div><dt>Recovered</dt><dd>{inr(t.totalRecovered)}</dd></div><div><dt>{t.remainingDue<0n?'Overpaid':'Balance'}</dt><dd>{inr(t.remainingDue<0n?-t.remainingDue:t.remainingDue)}</dd></div></dl></td><td className="register-summary-actions"><span className="recovery-status" data-status={row.status}>{statusNames[row.status]}</span>{actions(row)}</td></>;}}
    </RegisterSummaryTable><div className="recovery-table-scroll register-print-table" style={{display:'none'}} role="region" aria-label="Recovery register table" tabIndex={0}><table className="recovery-table"><caption>Recovery details · INR</caption><thead><tr>
      <th scope="col">S. No.</th><th scope="col" className="recovery-party-column">Client / Party Name</th><th scope="col">District / Petition Date</th><th scope="col" className="numeric">Due Amount</th><th scope="col" className="recovery-payments-column">Recovery Date · Mode / Particulars · Recover Amount</th><th scope="col" className="numeric">Total Recovery Till Date</th><th scope="col" className="numeric">Client Remaining Balance</th><th scope="col">Status</th>
      <th scope="col" className="recovery-internal numeric">Advocate Fee</th><th scope="col" className="recovery-internal numeric">Less Part Payment Petition Time</th><th scope="col" className="recovery-internal numeric">Fee Balance</th>
    </tr></thead><tbody>{shown.map(row => { const t = totalsFor(row); return <tr key={row.id}><td>{numbers.get(row.id)}{row.highlighted && ' ★'}</td><th scope="row" className="recovery-party-column"><span className="recovery-client-name">{row.clientName}</span>{row.partyName}</th><td>{row.district || '—'}<span className="recovery-particulars">{day(row.petitionDate)}</span></td><td className="numeric">{inr(asScaled(row.dueAmount, 2)!)}</td><td><PaymentHistory row={row} /></td><td className="numeric"><strong>{inr(t.totalRecovered)}</strong></td><td className="numeric"><Remaining value={t.remainingDue} /></td><td><span className="recovery-status" data-status={row.status}>{statusNames[row.status]}</span></td>
      <td className="recovery-internal numeric">{inr(t.feeAmount)}<span className="recovery-particulars">{row.feePercent}%{row.feeOverride !== null ? ' · adjusted' : ''}</span></td><td className="recovery-internal numeric">{inr(asScaled(row.lessPartPayment, 2)!)}</td><td className="recovery-internal numeric">{row.feeSettled ? 'Settled' : inr(t.feeBalance)}</td>
    </tr>; })}</tbody></table></div>
    <ul className="recovery-mobile-cards" aria-label="Mobile recoveries">{shown.map(row => { const t = totalsFor(row); return <li className="panel recovery-mobile-card" data-selectable={selecting} key={row.id}>{selecting&&<label className="check selection-target recovery-card-selection"><input type="checkbox" aria-label={'Select recovery '+numbers.get(row.id)} checked={selected.has(row.id)} onChange={()=>toggleSelection(row.id)}/></label>}<header><span>Recovery #{numbers.get(row.id)}{row.highlighted ? ' · Priority' : ''}</span><span className="recovery-status" data-status={row.status}>{statusNames[row.status]}</span></header>
      <p className="recovery-client-name">{row.clientName}</p><h2>{row.partyName}</h2><dl className="recovery-card-meta"><div><dt>District</dt><dd>{row.district || 'Not added'}</dd></div><div><dt>Petition submitted</dt><dd>{day(row.petitionDate)}</dd></div></dl>
      <dl className="recovery-card-totals"><div><dt>Due Amount · INR</dt><dd>{inr(asScaled(row.dueAmount, 2)!)}</dd></div><div><dt>Total Recovered · INR</dt><dd>{inr(t.totalRecovered)}</dd></div><div className="recovery-card-remaining"><dt>Client Remaining Balance</dt><dd><Remaining value={t.remainingDue} /></dd></div></dl>
      <details className="recovery-payment-details"><summary>Payment history ({row.recoveries.length})</summary><PaymentHistory row={row} /></details>
      <details className="recovery-internal recovery-fee-details"><summary>Advocate fee · Office only</summary><dl className="recovery-card-totals"><div><dt>Advocate Fee ({row.feePercent}%)</dt><dd>INR {inr(t.feeAmount)}</dd></div><div><dt>Part payment at petition time</dt><dd>INR {inr(asScaled(row.lessPartPayment, 2)!)}</dd></div><div><dt>Fee Balance</dt><dd>{row.feeSettled ? 'Settled' : 'INR ' + inr(t.feeBalance)}</dd></div></dl></details>{actions(row)}
    </li>; })}</ul></>}
    {inspecting && <RecoveryDetails definitions={definitions} row={inspecting} number={numbers.get(inspecting.id)??1} close={()=>setInspecting(undefined)}/>}
    {confirmFees && <Dialog title="Include advocate fees in exports?" role="alertdialog" describedBy={feeConfirmationDescription} close={() => setConfirmFees(false)}>
      <div className="stack">
        <p id={feeConfirmationDescription}>Print / PDF and CSV copies will include the fee percentage, advocate fee, part payment and fee balance. Only include these details if you want the person receiving the copy to see them.</p>
        <p className="muted">Your payment history stays unchanged. You can turn this option off at any time.</p>
        <div className="actions dialog-actions">
          <button type="button" autoFocus onClick={() => setConfirmFees(false)}>Cancel</button>
          <button type="button" className="primary" onClick={() => { setIncludeFees(true); setConfirmFees(false); }}>Yes, include fee details</button>
        </div>
      </div>
    </Dialog>}
    {more && <Dialog title="Recovery actions" close={() => setMore(false)} className="case-actions-dialog"><div className="case-action-list">{secondary}</div></Dialog>}
    {manageFields && <UniversalFieldsDialog kind="recovery" config={config} save={setConfig} close={() => setManageFields(false)} />}
    {editing && <RecoveryFormDialog definitions={definitions} mode={editing.mode} owner={owner} rows={rows} record={editing.record} close={() => setEditing(undefined)} saved={row => { setRows(current => [...current.filter(r => r.id !== row.id), row]); if (!editing.record && !filters.client) setFilters({ ...emptyFilters, client: row.clientName }); setNotice('Recovery saved.'); }} />}
    {deleting && <DeleteDialog title="Delete recovery" name={deleting.partyName} description="This recovery record, its payment history and advocate fee details will be permanently deleted." confirmLabel="Delete recovery" error={deleteError} clearError={() => setDeleteError('')} close={() => setDeleting(undefined)} onConfirm={async () => { try { await recoveryApi.delete(deleting); setRows(current => current.filter(row => row.id !== deleting.id)); setDeleting(undefined); setNotice('Recovery deleted.'); } catch (e) { setDeleteError(errorText(e)); } }} />}
    {backup && <RecoveryBackupDialog close={() => setBackup(false)} restored={load} />}
    {printOpen && <RegisterPrintDialog owner={owner} recoveries={printRows} includeFees={includeFees} scope={(filters.client===allClients?'All Clients':filters.client)+(hasSelection?' · Selected recoveries':' · Filtered register')+(scope?' · '+scope:'')} close={()=>setPrintOpen(false)} />}
  </main>;
}
