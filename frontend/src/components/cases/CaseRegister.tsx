import { RegisterSummaryTable } from '../registers/RegisterSummaryTable';
import { CaseDates, CaseDetails, Hearings } from './CaseDetails';
import { numberByClient, selectedForPrint } from '../registers/numbering';
import { RegisterSelection } from '../registers/RegisterSelection';
import { NyayDeskMark } from '../invoices/NyayDeskMark';
import { RegisterPrintDialog } from '../registers/RegisterPrintDialog';
import { Link } from 'react-router-dom';
import { PageLoading, RefreshLoading } from '../invoices/ContentLoading';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CalendarPlus, Download, ListPlus, MoreHorizontal, Pencil, Plus, Printer, RefreshCw, Workflow, Trash2 } from 'lucide-react';
import { asScaled } from '../../models/invoice';
import { downloadBlob, errorText } from '../../services/api';
import { useWorkspace } from '../invoices/Workspace';
import { DeleteDialog, Dialog, Notice } from '../invoices/Controls';
import { useTimedMessage } from '../invoices/useTimedMessage';
import { CaseFormDialog, type CaseEditMode } from './CaseFormDialog';
import { UniversalFieldsDialog } from './UniversalFieldsDialog';
import { CaseBackupDialog } from './CaseBackupDialog';
import { caseApi } from '../../services/caseApi';
import { activeCase, allClients, csvFor, filterCases, inr, stages, totalFor, type CaseFilters, type CaseRecord } from './model';
const empty: CaseFilters = { query: '', client: '', court: '', district: '', stage: '', priority: false, sort: 'serial' };
const day = (date: string | null) => date ? date.split('-').reverse().join('.') : '—';
export function CaseRegister() {
  const { owner } = useWorkspace();
  return <Register key={owner} owner={owner} />;
}
function Register({ owner }: { owner: string }) {
  const sectionRef = useRef<HTMLElement>(null);
  const { config, setConfig } = useWorkspace();
  const definitions = config.universalPetitionFields ?? [];
  const [manageFields, setManageFields] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [inspecting, setInspecting] = useState<CaseRecord>();
  const [selecting, setSelecting] = useState(false), [selected, setSelected] = useState<Set<string>>(new Set());
  function toggleSelection(id: string) { setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
  const [rows, setRows] = useState<CaseRecord[]>([]), [loading, setLoading] = useState(true), [initialLoad, setInitialLoad] = useState(true), [failure, setFailure] = useState('');
  const [notice, setNotice] = useTimedMessage(), [filters, setFilters] = useState(empty);
  const [editing, setEditing] = useState<{ row?: CaseRecord; mode?: CaseEditMode }>(), [deleting, setDeleting] = useState<CaseRecord>(), [backup, setBackup] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [actionsOpen, setActionsOpen] = useState(false);
  const [reportDate, setReportDate] = useState(() => new Date());
  useEffect(() => {
    const updateDate = () => flushSync(() => setReportDate(new Date()));
    window.addEventListener('beforeprint', updateDate);
    return () => window.removeEventListener('beforeprint', updateDate);
  }, []);
  const pendingAction = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!actionsOpen && pendingAction.current) {
      const action = pendingAction.current; pendingAction.current = null;
      try { action(); } catch (error) { setFailure(errorText(error)); }
    }
  }, [actionsOpen]);
  function chooseAction(action: () => void) {
    if (actionsOpen) { pendingAction.current = action; setActionsOpen(false); }
    else { try { action(); } catch (error) { setFailure(errorText(error)); } }
  }
  async function load() { setLoading(true); setFailure(''); try { setRows(await caseApi.list()); } catch (e) { setFailure(errorText(e)); } finally { setLoading(false); } }
  useEffect(() => { let active = true; setRows([]); setLoading(true); caseApi.list().then(value => { if (active) setRows(value); }).catch(e => { if (active) setFailure(errorText(e)); }).finally(() => { if (active) { setLoading(false); setInitialLoad(false); } }); return () => { active = false; }; }, [owner]);
  const shown = filterCases(rows, filters, definitions), patch = (value: Partial<CaseFilters>) => setFilters(f => ({ ...f, ...value }));
  const numbers = numberByClient(shown);
  const printRows = selectedForPrint(shown, selecting, selected), hasSelection = selecting && shown.some(row => selected.has(row.id));
  const sums = shown.reduce((sum, row) => ({ principal: sum.principal + asScaled(row.principal, 2)!, interest: sum.interest + asScaled(row.interest, 2)!, total: sum.total + totalFor(row), recovered: sum.recovered + asScaled(row.recoveredAmount, 2)! }), { principal: 0n, interest: 0n, total: 0n, recovered: 0n });
  const reportScope = [filters.query.trim() && 'Search: ' + filters.query.trim(), filters.court && 'Court: ' + filters.court,
  filters.district && 'District: ' + filters.district, filters.stage && 'Stage: ' + filters.stage, filters.priority && 'Priority cases only'].filter(Boolean).join(' · ');
  function actions(row: CaseRecord) {
    return <div className="petition-row-tools" role="group" aria-label={'Actions for case ' + numbers.get(row.id)}>
      <button type="button" onClick={() => setEditing({ row })}><Pencil size={16} aria-hidden="true" />Edit</button>
      <button type="button" aria-label={'View details for case ' + numbers.get(row.id)} onClick={() => setInspecting(row)}>View details</button>
      <button type="button" onClick={() => setEditing({ row, mode: 'hearings' })}>
        <CalendarPlus size={16} aria-hidden="true" /><span>Hearings</span>
      </button>
      <button type="button" onClick={() => setEditing({ row, mode: 'stage' })}>
        <Workflow size={16} aria-hidden="true" /><span>Change stage</span>
      </button>
      <button type="button" className="danger" onClick={() => { setDeleteError(''); setDeleting(row); }}>
        <Trash2 size={16} aria-hidden="true" /><span>Delete petition</span>
      </button>
    </div>;
  }
  const secondaryActions = (includePrint = true) => <>
    <button disabled={loading} onClick={() => chooseAction(() => { void load(); })}><RefreshCw size={17} />Refresh</button>
    <button onClick={() => chooseAction(() => setManageFields(true))}><ListPlus size={17} aria-hidden="true" />Manage custom fields</button>
    <button onClick={() => chooseAction(() => setBackup(true))}>Petition backups</button>
    <button disabled={loading || !shown.length} onClick={() => chooseAction(() => downloadBlob(new Blob([csvFor(shown)], { type: 'text/csv;charset=utf-8' }), 'msmepetitions-register.csv'))}><Download size={17} />Download spreadsheet (CSV)</button>
  </>;
  if (initialLoad) return <PageLoading kind="petitions" />;

  return <main className="page case-register" id="main" tabIndex={-1} ref={sectionRef}>
    <div className="heading case-toolbar"><div><h1 className="feature-title"><NyayDeskMark size={22} aria-hidden="true" /><span>MSME Petitions</span></h1></div>
      <div className="actions case-toolbar-actions">
        <button className="case-mobile-more" aria-label="More petition actions" aria-haspopup="dialog" aria-expanded={actionsOpen} onClick={() => setActionsOpen(true)}><MoreHorizontal size={19} />More</button>
        <div className="case-desktop-actions">{secondaryActions()}</div>
      </div></div>
    <div className="floating-register-actions" role="region" aria-label="Register actions">
      <button className="primary" onClick={() => setEditing({})}><Plus size={17} />New petition</button>
      <button disabled={loading || !shown.length} onClick={() => chooseAction(() => setPrintOpen(true))}><Printer size={17} />Print {hasSelection ? 'selected' : 'register'}</button>
    </div>
    <Notice kind="error" message={failure} onDismiss={() => setFailure('')} /><Notice message={notice} onDismiss={() => setNotice('')} />
    {shown.length > 0 && <header className="case-print-header" aria-label="Printed report heading">
      <div className="case-print-title"><p className="case-print-eyebrow">Client case register</p><h2>MSME Petitions</h2>
        <p className="case-print-client">{filters.client === allClients ? 'All Clients' : filters.client}</p>
      </div>
      <div className="case-print-meta"><p>Prepared on <time dateTime={reportDate.getFullYear() + '-' + String(reportDate.getMonth() + 1).padStart(2, '0') + '-' + String(reportDate.getDate()).padStart(2, '0')}>{reportDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</time></p>
        <p>{shown.length} {shown.length === 1 ? 'petition' : 'petitions'} · All amounts in INR</p>
      </div>
      <p className="case-print-scope">{reportScope || 'Petitions, hearings and recoveries'}</p>
    </header>}
    {filters.client && <section className="case-kpis" aria-label="Filtered case summary">{[
      ['Cases', shown.length, 'count'], ['Active', shown.filter(activeCase).length, 'count'], ['Arbitration', shown.filter(r => r.stage === 'arbitration').length, 'count'],
      ['Principal · INR', inr(sums.principal), 'money'], ['Interest · INR', inr(sums.interest), 'money'], ['Total · INR', inr(sums.total), 'money'], ['Recovered · INR', inr(sums.recovered), 'money'],
    ].map(([label, value, kind]) => <div className={'panel case-kpi-' + kind + (label === 'Interest · INR' ? ' case-kpi-interest' : '') + (label === 'Total · INR' ? ' case-kpi-total' : '') + (label === 'Recovered · INR' ? ' case-kpi-recovered' : '')} key={label}><span className="muted">{label}</span><strong>{value}</strong></div>)}</section>}
    <section className="panel stack case-filters" aria-label="Case filters">
      <label>Search cases<input type="search" placeholder="Client, party, file number, hearing or custom field" value={filters.query} onChange={e => patch({ query: e.target.value })} /></label>
      <div className="case-filter-grid">{(['client', 'court', 'district', 'stage'] as const).map(key => {
        const values = key === 'stage' ? [...stages] : [...new Set(rows.map(r => key === 'client' ? r.clientName : key === 'court' ? r.courtName : r.district))].filter(Boolean).sort();
        return <label key={key}>{key === 'client' ? 'Client' : key[0].toUpperCase() + key.slice(1)}<select value={filters[key]} onChange={e => patch({ [key]: e.target.value })}><option value="">{key === 'client' ? 'Select a client...' : 'All'}</option>{key === 'client' && <option value={allClients}>All Clients</option>}{values.map(value => <option key={value}>{value}</option>)}</select></label>;
      })}<label>Sort<select value={filters.sort} onChange={e => patch({ sort: e.target.value })}><option value="serial">S. No.</option><option value="client">Client</option><option value="updated">Recently updated</option></select></label>
        <label className="check"><input type="checkbox" checked={filters.priority} onChange={e => patch({ priority: e.target.checked })} />Priority only</label></div>
      <div className="actions">{loading ? <RefreshLoading kind="petitions" /> : <p role="status">{!filters.client ? 'Select a client to view petitions.' : shown.length + ' of ' + rows.length + ' cases'}</p>}<button onClick={() => setFilters(empty)}>Clear filters</button>{filters.client && filters.client !== allClients && <Link className="report-shortcut" to={'/reports?client=' + encodeURIComponent(filters.client)}>Monthly Client PDF</Link>}</div>
    </section>
    {!loading && !failure && !filters.client && <div className="panel empty case-client-prompt"><NyayDeskMark size={30} aria-hidden="true" /><h2>Choose a client</h2><p>Select a client above, or choose All Clients to see every petition.</p></div>}
    {!loading && !failure && Boolean(filters.client) && !shown.length && <div className="panel empty"><NyayDeskMark size={30} /><h2>No matching petitions</h2><p>Use New petition to add a case, or Petition backups to bring back saved cases. If you used filters, try Clear filters.</p></div>}
    {shown.length > 0 && <>
      <section className="panel case-register-selection" aria-label="Petition register PDF selection">
        <RegisterSelection kind="petitions" rows={shown} selecting={selecting} selected={selected} changeMode={setSelecting} changeSelection={setSelected} />
      </section>
      <RegisterSummaryTable title="Petition register" scope={(filters.client === allClients ? 'All Clients' : filters.client) + ' · ' + shown.length + (shown.length === 1 ? ' case' : ' cases')} kind="petition" rows={shown} numbers={numbers} selecting={selecting} selected={selected} setSelected={setSelected} toggleSelection={toggleSelection} headings={['Client V/S Opposite Party', 'Dates / File', 'Amounts · INR', 'Stage / Actions']}>
        {row => <><th scope="row" className="register-parties"><span className="register-client">{row.clientName}</span><span className="register-versus">V/S</span><strong>{row.oppositeParty}</strong><span className="register-context">{row.courtName}{row.district ? ' · ' + row.district : ''}</span></th><td><CaseDates row={row} /></td><td><dl className="register-key-values register-amounts">{[['Principal', inr(asScaled(row.principal, 2)!)], ['Interest', inr(asScaled(row.interest, 2)!)], ['Total', inr(totalFor(row))], ['Recovered', inr(asScaled(row.recoveredAmount, 2)!)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></td><td className="register-summary-actions"><span className="case-stage" data-stage={row.stage}>{row.stage}</span>{actions(row)}</td></>}
      </RegisterSummaryTable><div className="case-table-frame register-print-table" style={{ display: 'none' }}><div className="case-table-display-heading">
        <div><h2>Petition register</h2><p>{filters.client === allClients ? 'All Clients' : filters.client} · {shown.length} {shown.length === 1 ? 'case' : 'cases'}</p></div><span>Amounts in INR</span>
      </div><div className="case-table-scroll" role="region" aria-label="Petition register table" tabIndex={0}><table className="case-table"><caption><span className="case-screen-only">MSME Petitions · {filters.client === allClients ? 'All Clients' : filters.client} · INR</span><span className="case-print-only">Petition details</span></caption><thead><tr>{['S. No.', 'Court', 'Client V/S Opposite Party', 'District', 'Filing Date', 'File No. / Notice Date', '1st Hearing', '2nd Hearing', '3rd+ Hearing', 'Arbitration', 'Amt.', 'Int.', 'Total', 'Stage / Actions'].map((h, i) => <th key={h} scope="col" style={{ width: ['3.5rem', '4.5rem', '18rem', '7rem', '7rem', '7rem', '7rem', '7rem', '8rem', '8rem', '8rem', '8rem', '9rem', '12rem'][i] }}>{h === 'Stage / Actions' ? <><span className="case-screen-only">{h}</span><span className="case-print-only">Stage</span></> : h}</th>)}</tr></thead>
        <tbody>{shown.map(row => <tr key={row.id}><td>{row.highlighted ? '★ ' : ''}{numbers.get(row.id)}</td><td>{row.courtName}</td><th scope="row"><span className="case-table-client">{row.clientName}</span><span className="case-order muted case-table-versus">V/S</span><span className="case-table-party">{row.oppositeParty}</span></th><td>{row.district || '—'}</td><td>{day(row.filingDate)}</td><td>{row.noticeNumber || '—'}<span className="case-order">{day(row.noticeDate)}</span></td>
          <td><Hearings row={row} start={0} end={1} /></td><td><Hearings row={row} start={1} end={2} /></td><td><Hearings row={row} start={2} /></td><td>{row.arbitrationNotes || '—'}</td><td className="numeric">{inr(asScaled(row.principal, 2)!)}</td><td className="numeric">{inr(asScaled(row.interest, 2)!)}</td><td className="numeric"><strong>{inr(totalFor(row))}</strong><span className="case-order">Recovered {inr(asScaled(row.recoveredAmount, 2)!)}</span></td><td><span className="case-stage" data-stage={row.stage}>{row.stage}</span></td></tr>)}</tbody></table></div></div>
      <ul className="case-mobile-cards" aria-label="Mobile petitions">{shown.map(row => <li className="panel case-mobile-card" data-selectable={selecting} key={row.id}>{selecting && <label className="check selection-target case-card-selection"><input type="checkbox" aria-label={'Select petition ' + numbers.get(row.id)} checked={selected.has(row.id)} onChange={() => toggleSelection(row.id)} /></label>}
        <header className="case-card-heading"><span className="case-card-number">Case #{numbers.get(row.id)}{row.highlighted && <span className="case-card-priority">Priority</span>}</span><span className="case-stage">{row.stage}</span></header>
        <div className="case-card-parties"><div><span className="case-card-label">Client</span><p>{row.clientName}</p></div>
          <span className="case-card-versus" aria-label="versus">V/S</span>
          <div><span className="case-card-label">Opposite Party</span><h2>{row.oppositeParty}</h2></div>
        </div>
        <dl className="case-card-details">
          <div><dt>Court</dt><dd>{row.courtName}</dd></div><div><dt>District</dt><dd>{row.district || 'Not added'}</dd></div>
          <div><dt>Filed on</dt><dd>{day(row.filingDate)}</dd></div><div><dt>Notice date</dt><dd>{day(row.noticeDate)}</dd></div>
          <div className="case-card-notice"><dt>File No.</dt><dd>{row.noticeNumber || 'Not added'}</dd></div>
        </dl>
        {row.hearings.length > 0 ? <details className="case-card-hearings"><summary>Hearings &amp; orders ({row.hearings.length})</summary><div className="case-card-hearing-list"><Hearings row={row} start={0} /></div></details>
          : <p className="case-card-empty">No hearings added yet.</p>}
        {row.arbitrationNotes && <details className="case-card-note"><summary>Arbitration notes</summary><p>{row.arbitrationNotes}</p></details>}
        <dl className="case-card-amounts" aria-label="Amounts in Indian rupees">
          <div><dt>Principal · INR</dt><dd>{inr(asScaled(row.principal, 2)!)}</dd></div><div><dt>Interest · INR</dt><dd>{inr(asScaled(row.interest, 2)!)}</dd></div>
          <div className="case-card-total"><dt>Total · INR</dt><dd>{inr(totalFor(row))}</dd></div><div><dt>Recovered · INR</dt><dd>{inr(asScaled(row.recoveredAmount, 2)!)}</dd></div>
        </dl>
        {actions(row)}
      </li>)}</ul></>}
    {inspecting && <CaseDetails definitions={definitions} row={inspecting} number={numbers.get(inspecting.id) ?? 1} close={() => setInspecting(undefined)} />}
    {actionsOpen && <Dialog title="Petition actions" className="case-actions-dialog" close={() => setActionsOpen(false)}>
      <div className="case-action-list">{secondaryActions(false)}</div>
    </Dialog>}
    {manageFields && <UniversalFieldsDialog config={config} save={setConfig} close={() => setManageFields(false)} />}
    {editing && <CaseFormDialog definitions={definitions} owner={owner} rows={rows} record={editing.row} mode={editing.mode} close={() => setEditing(undefined)} saved={row => { setRows(current => [...current.filter(r => r.id !== row.id), row]); if (!editing.row && !filters.client) setFilters({ ...empty, client: row.clientName }); setNotice('Petition saved.'); }} />}
    {deleting && <DeleteDialog title="Delete petition" name={deleting.clientName + ' V/S ' + deleting.oppositeParty} description="This petition, its hearing history and recovery details will be permanently deleted."
      confirmLabel="Delete petition" close={() => setDeleting(undefined)} error={deleteError} clearError={() => setDeleteError('')} onConfirm={async () => { try { await caseApi.delete(deleting); setRows(current => current.filter(r => r.id !== deleting.id)); setDeleting(undefined); setNotice('Petition deleted.'); } catch (e) { setDeleteError(errorText(e)); } }} />}
    {backup && <CaseBackupDialog close={() => setBackup(false)} restored={load} />}
    {printOpen && <RegisterPrintDialog owner={owner} cases={printRows} scope={(filters.client === allClients ? 'All Clients' : filters.client) + ' · ' + (hasSelection ? 'Selected petitions' : 'Filtered register') + (reportScope ? ' · ' + reportScope : '')} close={() => setPrintOpen(false)} />}
  </main>;
}
