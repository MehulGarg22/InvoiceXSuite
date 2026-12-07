import { useEffect, useState } from 'react';
import { Download, Plus, Printer, RefreshCw, Scale } from 'lucide-react';
import { asScaled } from '../../models/invoice';
import { downloadBlob, errorText } from '../../services/api';
import { useWorkspace } from '../invoices/Workspace';
import { DeleteDialog, Notice } from '../invoices/Controls';
import { useTimedMessage } from '../invoices/useTimedMessage';
import { CaseFormDialog } from './CaseFormDialog';
import { CaseBackupDialog } from './CaseBackupDialog';
import { caseApi } from './caseApi';
import { activeCase, allClients, csvFor, filterCases, inr, stages, totalFor, type CaseFilters, type CaseRecord } from './model';
const empty: CaseFilters = { query: '', client: '', court: '', district: '', stage: '', priority: false, sort: 'serial' };
const day = (date: string | null) => date ? date.split('-').reverse().join('.') : '—';
function Hearings({ row, start, end }: { row: CaseRecord; start: number; end?: number }) {
  const today = new Date(), local = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  const hearings = row.hearings.slice(start, end);
  return hearings.length ? <>{hearings.map(h => <p key={h.id} className={activeCase(row) && h.date >= local ? 'case-upcoming' : ''}><time dateTime={h.date}>{day(h.date)}</time>{h.note && <span className="case-order">{h.note}</span>}</p>)}</> : <>—</>;
}
export function CaseRegister() {
  const { owner } = useWorkspace();
  return <Register key={owner} owner={owner} />;
}
function Register({ owner }: { owner: string }) {
  const [rows, setRows] = useState<CaseRecord[]>([]), [loading, setLoading] = useState(true), [failure, setFailure] = useState('');
  const [notice, setNotice] = useTimedMessage(), [filters, setFilters] = useState(empty);
  const [editing, setEditing] = useState<{ row?: CaseRecord; quick?: boolean }>(), [deleting, setDeleting] = useState<CaseRecord>(), [backup, setBackup] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  async function load() { setLoading(true); setFailure(''); try { setRows(await caseApi.list()); } catch (e) { setFailure(errorText(e)); } finally { setLoading(false); } }
  useEffect(() => { let active = true; setRows([]); setLoading(true); caseApi.list().then(value => { if (active) setRows(value); }).catch(e => { if (active) setFailure(errorText(e)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [owner]);
  const shown = filterCases(rows, filters), patch = (value: Partial<CaseFilters>) => setFilters(f => ({ ...f, ...value }));
  const sums = shown.reduce((sum, row) => ({ principal: sum.principal + asScaled(row.principal, 2)!, interest: sum.interest + asScaled(row.interest, 2)!, total: sum.total + totalFor(row), recovered: sum.recovered + asScaled(row.recoveredAmount, 2)! }), { principal: 0n, interest: 0n, total: 0n, recovered: 0n });
  function actions(row: CaseRecord) { return <div className="actions case-row-actions"><button onClick={() => setEditing({ row })}>Edit</button><button onClick={() => setEditing({ row, quick: true })}>+ Hearing / Stage</button><button className="danger" aria-label={'Delete case ' + row.serialNo} onClick={() => { setDeleteError(''); setDeleting(row); }}>Delete</button></div>; }
  return <main className="page case-register" id="main" tabIndex={-1}>
    <div className="heading case-toolbar"><div><p className="eyebrow"><Scale size={16} /> ADVOCATE WORKSPACE</p><h1>MSME Petitions</h1><p className="muted">Your clients, petitions, hearings and recoveries in one register.</p></div>
      <div className="actions"><button disabled={loading} onClick={() => void load()}><RefreshCw size={16} />Refresh</button><button onClick={() => setBackup(true)}>Backup &amp; restore</button>
        <button disabled={loading || !shown.length} onClick={() => downloadBlob(new Blob([csvFor(shown)], { type: 'text/csv;charset=utf-8' }), 'msmepetitions-register.csv')}><Download size={16} />Download spreadsheet (CSV)</button>
        <button disabled={loading || !shown.length} onClick={() => window.print()}><Printer size={16} />Print register</button><button className="primary" onClick={() => setEditing({})}><Plus size={16} />New petition</button></div></div>
    <Notice kind="error" message={failure} onDismiss={() => setFailure('')} /><Notice message={notice} onDismiss={() => setNotice('')} />
    {filters.client && <section className="case-kpis" aria-label="Filtered case summary">{[
      ['Cases', shown.length], ['Active', shown.filter(activeCase).length], ['Arbitration', shown.filter(r => r.stage === 'arbitration').length],
      ['Principal · INR', inr(sums.principal)], ['Interest · INR', inr(sums.interest)], ['Total · INR', inr(sums.total)], ['Recovered · INR', inr(sums.recovered)],
    ].map(([label, value]) => <div className={'panel' + (label === 'Interest · INR' ? ' case-kpi-interest' : '')} key={label}><span className="muted">{label}</span><strong>{value}</strong></div>)}</section>}
    <section className="panel stack case-filters" aria-label="Case filters"><label>Search cases<input type="search" placeholder="Client, opposite party, notice or hearing remarks" value={filters.query} onChange={e => patch({ query: e.target.value })} /></label>
      <div className="case-filter-grid">{(['client', 'court', 'district', 'stage'] as const).map(key => {
        const values = key === 'stage' ? [...stages] : [...new Set(rows.map(r => key === 'client' ? r.clientName : key === 'court' ? r.courtName : r.district))].filter(Boolean).sort();
        return <label key={key}>{key === 'client' ? 'Client' : key[0].toUpperCase() + key.slice(1)}<select value={filters[key]} onChange={e => patch({ [key]: e.target.value })}><option value="">{key === 'client' ? 'Select a client...' : 'All'}</option>{key === 'client' && <option value={allClients}>All Clients</option>}{values.map(value => <option key={value}>{value}</option>)}</select></label>;
      })}<label>Sort<select value={filters.sort} onChange={e => patch({ sort: e.target.value })}><option value="serial">S. No.</option><option value="client">Client</option><option value="updated">Recently updated</option></select></label>
        <label className="check"><input type="checkbox" checked={filters.priority} onChange={e => patch({ priority: e.target.checked })} />Priority only</label></div>
      <div className="actions"><p role="status">{loading ? 'Loading petitions…' : !filters.client ? 'Select a client to view petitions.' : shown.length + ' of ' + rows.length + ' cases'}</p><button onClick={() => setFilters(empty)}>Clear filters</button></div>
    </section>
    {!loading && !filters.client && <div className="panel empty case-client-prompt"><Scale size={30} aria-hidden="true" /><h2>Choose a client</h2><p>Select a client above, or choose All Clients to see every petition.</p></div>}
    {!loading && Boolean(filters.client) && !shown.length && <div className="panel empty"><Scale size={30} /><h2>No matching petitions</h2><p>Use New petition to add a case, or Backup &amp; restore to bring back saved cases. If you used filters, try Clear filters.</p></div>}
    {shown.length > 0 && <><div className="case-table-scroll" role="region" aria-label="Petition register table" tabIndex={0}><table className="case-table"><caption>MSME Petitions · {filters.client === allClients ? 'All Clients' : filters.client} · INR</caption><thead><tr>{['S. No.', 'Court', 'Client V/S Opposite Party', 'District', 'Filing Date', 'Notice Issue', '1st Hearing', '2nd Hearing', '3rd+ Hearing', 'Arbitration', 'Amt.', 'Int.', 'Total', 'Stage / Actions'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{shown.map(row => <tr key={row.id}><td>{row.highlighted ? '★ ' : ''}{row.serialNo}</td><td>{row.courtName}</td><th scope="row">{row.clientName}<span className="case-order muted">V/S</span>{row.oppositeParty}</th><td>{row.district || '—'}</td><td>{day(row.filingDate)}</td><td>{row.noticeNumber || '—'}<span className="case-order">{day(row.noticeDate)}</span></td>
        <td><Hearings row={row} start={0} end={1} /></td><td><Hearings row={row} start={1} end={2} /></td><td><Hearings row={row} start={2} /></td><td>{row.arbitrationNotes || '—'}</td><td className="numeric">{inr(asScaled(row.principal, 2)!)}</td><td className="numeric">{inr(asScaled(row.interest, 2)!)}</td><td className="numeric"><strong>{inr(totalFor(row))}</strong><span className="case-order">Recovered {inr(asScaled(row.recoveredAmount, 2)!)}</span></td><td><span className="case-stage">{row.stage}</span>{actions(row)}</td></tr>)}</tbody></table></div>
      <ul className="case-mobile-cards">{shown.map(row => <li className="panel stack" key={row.id}><div className="heading"><strong>#{row.serialNo}{row.highlighted ? ' · Priority' : ''}</strong><span className="case-stage">{row.stage}</span></div><h2>{row.clientName}<span className="case-order muted">V/S</span>{row.oppositeParty}</h2><p>{row.courtName} · {row.district || 'District pending'}</p><p>Filed {day(row.filingDate)} · Notice {row.noticeNumber || '—'} ({day(row.noticeDate)})</p>
        <div><h3>Hearings &amp; orders</h3><Hearings row={row} start={0} /></div>{row.arbitrationNotes && <p>Arbitration: {row.arbitrationNotes}</p>}<p className="case-total">Total INR {inr(totalFor(row))}<span>Recovered INR {inr(asScaled(row.recoveredAmount, 2)!)}</span></p>{actions(row)}</li>)}</ul></>}
    {editing && <CaseFormDialog owner={owner} rows={rows} record={editing.row} quick={editing.quick} close={() => setEditing(undefined)} saved={row => { setRows(current => [...current.filter(r => r.id !== row.id), row]); if (!editing.row && !filters.client) setFilters({ ...empty, client: row.clientName }); setNotice('Petition saved.'); }} />}
    {deleting && <DeleteDialog title="Delete petition" name={deleting.clientName + ' V/S ' + deleting.oppositeParty} description="This petition, its hearing history and recovery details will be permanently deleted."
      confirmLabel="Delete petition" close={() => setDeleting(undefined)} error={deleteError} clearError={() => setDeleteError('')} onConfirm={async () => { try { await caseApi.delete(deleting); setRows(current => current.filter(r => r.id !== deleting.id)); setDeleting(undefined); setNotice('Petition deleted.'); } catch (e) { setDeleteError(errorText(e)); } }} />}
    {backup && <CaseBackupDialog close={() => setBackup(false)} restored={load} />}
  </main>;
}
