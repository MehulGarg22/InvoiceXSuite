import { useTimedMessage } from './useTimedMessage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, Copy, Download, FilePlus, History, LayoutGrid, List, Search, Trash2, RefreshCw, FileText, FolderOpen, FilePenLine, Send, CircleCheck, SlidersHorizontal } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { defaultTemplate, newDraft, templateIds, type Invoice, type TemplateId } from '../../models/invoice';
import { decimalAmount } from '../../models/amounts';
import { errorText, invoices } from '../../services/api';
import { draftKey } from './useDraftWorkspace';
import { BackupDialog } from './BackupDialog';
import { amountFor, Dialog, formatDate, invoiceDraft, Notice, Status, Tabs } from './Controls';
import { templateNames, useWorkspace } from './Workspace';

const filters = [
  { value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'issued', label: 'Issued' },
  { value: 'paid', label: 'Paid' }, { value: 'void', label: 'Void' }, { value: 'archived', label: 'Archived' },
] as const;
type Filter = (typeof filters)[number]['value'];
type Sort = 'modified' | 'created' | 'issueDate' | 'total' | 'name' | 'company' | 'issueDateOldest';
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
function matches(record: Invoice, query: string) {
  const { metadata, issuer, recipient, lineItems, notes } = record.snapshot;
  const date = metadata.issueDate;
  const text = [record.name, metadata.invoiceNumber, metadata.number, recipient.name, recipient.clientName,
    recipient.organization, issuer.name, issuer.businessName, metadata.reference, date,
    date?.split('-').reverse().join('/'), date?.split('-').reverse().join('.'), date?.split('-').reverse().join('-'), date ? formatDate(date) : '',
    notes, metadata.notes, ...lineItems.map(row => row.partyName)].join('\n').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(word => text.includes(word));
}
function companyName(record: Invoice) {
  const { issuer, recipient } = record.snapshot;
  return recipient.organization || issuer.businessName || issuer.name || recipient.clientName || recipient.name;
}
function compare(a: Invoice, b: Invoice, sort: Sort) {
  switch (sort) {
    case 'company': return collator.compare(companyName(a) || a.name, companyName(b) || b.name);
    case 'name': return collator.compare(a.name, b.name);
    case 'modified': return b.updatedAt.localeCompare(a.updatedAt);
    case 'created': return b.createdAt.localeCompare(a.createdAt);
    case 'issueDate':
    case 'issueDateOldest': {
      const first = a.snapshot.metadata.issueDate, second = b.snapshot.metadata.issueDate;
      if (!first || !second) return first ? -1 : second ? 1 : 0;
      return sort === 'issueDate' ? second.localeCompare(first) : first.localeCompare(second);
    }
    case 'total': {
      if (a.snapshot.metadata.currency !== b.snapshot.metadata.currency) return a.snapshot.metadata.currency.localeCompare(b.snapshot.metadata.currency);
      const aValue = amountFor(a), bValue = amountFor(b);
      return aValue === bValue ? 0 : aValue === null || (bValue !== null && aValue < bValue) ? 1 : -1;
    }
  }
}

export function Dashboard() {
  const { owner, config, setConfig, refreshConfig } = useWorkspace();
  const [documents, setDocuments] = useState<Invoice[]>();
  const [loadFailure, setLoadFailure] = useState('');
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  const [dialog, setDialog] = useState<'new' | 'backup'>();
  const [busy, setBusy] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const statusParam = searchParams.get('status');
  const filter: Filter = filters.some(item => item.value === statusParam) ? statusParam as Filter : 'active';
  function setFilter(value: Filter) { setSearchParams(value === 'active' ? {} : { status: value }); }
  const actionParam = searchParams.get('action');
  useEffect(() => {
    if (actionParam !== 'new' && actionParam !== 'backup') return;
    setDialog(actionParam);
    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [actionParam, searchParams, setSearchParams]);
  const [sort, setSort] = useState<Sort>('modified');
  const [query, setQuery] = useState('');
  const [company, setCompany] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Invoice>();
  const [statusTarget, setStatusTarget] = useState<Invoice>();
  const [nextStatus, setNextStatus] = useState<Invoice['snapshot']['metadata']['status']>('draft');
  function openStatus(item: Invoice) {
    setFailure(''); setStatusTarget(item); setNextStatus(item.snapshot.metadata.status);
  }
  const searchInput = useRef<HTMLInputElement>(null);
  const companies = useMemo(() => [...new Set(documents?.flatMap(item => [item.name, item.snapshot.issuer.businessName,
    item.snapshot.issuer.name, item.snapshot.recipient.organization]).filter(Boolean) ?? [])].sort(collator.compare), [documents]);
  const invalidDates = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const hasFilters = Boolean(query || company || dateFrom || dateTo);
  function resetFilters() { setQuery(''); setCompany(''); setDateFrom(''); setDateTo(''); }

  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    setDocuments(undefined); setLoadFailure('');
    invoices.list().then(items => { if (active) setDocuments(items); }).catch(error => { if (active) setLoadFailure(errorText(error)); });
    return () => { active = false; };
  }, [owner]);
  const shown = useMemo(() => documents?.filter(item =>
    (filter === 'all' || (filter === 'archived' ? item.archived : !item.archived && (filter === 'active' || filter === item.snapshot.metadata.status))) &&
    matches(item, query) && [item.name, item.snapshot.issuer.businessName, item.snapshot.issuer.name, item.snapshot.recipient.organization]
      .some(name => name.toLocaleLowerCase().includes(company.trim().toLocaleLowerCase())) &&
    !invalidDates && (!dateFrom || Boolean(item.snapshot.metadata.issueDate && item.snapshot.metadata.issueDate >= dateFrom)) &&
    (!dateTo || Boolean(item.snapshot.metadata.issueDate && item.snapshot.metadata.issueDate <= dateTo))
  ).sort((a, b) => compare(a, b, sort) || a.id.localeCompare(b.id)), [documents, filter, query, company, dateFrom, dateTo, invalidDates, sort]);
  async function run(action: () => Promise<void>) {
    setFailure(''); setNotice(''); setBusy(true);
    try { await action(); } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
  }
  async function toggleArchive(item: Invoice) {
    const updated = await invoices.update(item.id, item.version, { ...invoiceDraft(item), archived: !item.archived });
    setDocuments(rows => rows?.map(row => row.id === updated.id ? updated : row));
    setNotice(updated.archived ? 'Document archived.' : 'Document returned to Active.');
  }

  return <main className="page dashboard" id="main" tabIndex={-1} onKeyDown={event => {
    if (event.key === '/' && !dialog && !deleteTarget && !statusTarget && !event.ctrlKey && !event.metaKey && !event.altKey &&
        event.target instanceof HTMLElement && !event.target.closest('input, textarea, select, [contenteditable="true"]')) {
      event.preventDefault(); searchInput.current?.focus();
    }
  }}>
    <div className="heading">
      <div><h1>Documents</h1><p className="muted">Create, find, and manage your invoices and expense bills.</p></div>
      <div className="actions">
        <button onClick={() => setDialog('backup')}><Archive size={17} />Backup &amp; restore</button>
        <button className="primary" onClick={() => setDialog('new')}><FilePlus size={17} />New invoice / bill</button>
      </div>
    </div>
    <section className="document-overview" aria-label="Document overview">
      {([
        { value: 'all', label: 'All documents', icon: FolderOpen },
        { value: 'draft', label: 'Drafts', icon: FilePenLine },
        { value: 'issued', label: 'Issued documents', icon: Send },
        { value: 'paid', label: 'Paid documents', icon: CircleCheck },
      ] as const).map(item => <button key={item.value} className="overview-card" aria-pressed={filter === item.value}
        onClick={() => setFilter(item.value)}>
        <span className={'overview-icon overview-' + item.value}><item.icon size={20} /></span>
        <span className="overview-copy"><span>{item.label}</span><strong>{documents ? documents.filter(record => item.value === 'all' || (!record.archived && record.snapshot.metadata.status === item.value)).length : '\u2014'}</strong></span>
      </button>)}
    </section>
    <div className="document-library">
    <div className="panel dashboard-controls">
      <Tabs label="Document status" items={filters} value={filter} select={setFilter} scope="documents" />
      <div className="dashboard-filters">
        <label className="search-control"><Search size={17} /><span className="sr-only">Search documents</span>
          <input ref={searchInput} type="search" placeholder="Search company, number, bill date or notes" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <label className="inline">Sort by<select value={sort} onChange={event => setSort(event.target.value as Sort)}>
          <option value="modified">Last modified</option><option value="created">Date created</option>
          <option value="issueDate">Bill date - newest first</option><option value="issueDateOldest">Bill date - oldest first</option>
          <option value="company">Company A-Z</option><option value="total">Total by currency</option><option value="name">Name</option>
        </select></label>
        <div className="segmented" role="group" aria-label="Document layout">
          <button aria-label="Grid view" aria-pressed={config.layout === 'grid'} disabled={busy} onClick={() =>
            void run(() => setConfig({ ...config, layout: 'grid' }))}><LayoutGrid size={17} /></button>
          <button aria-label="List view" aria-pressed={config.layout === 'list'} disabled={busy} onClick={() =>
            void run(() => setConfig({ ...config, layout: 'list' }))}><List size={17} /></button>
        </div>
      </div>
      <details className="additional-filters"><summary>Company and date filters{(company || dateFrom || dateTo) && <span> - Applied</span>}</summary>
      <div className="dashboard-filters detail-filters">
        <label>Company<input type="search" list="document-companies" placeholder="Type a company name" value={company} onChange={event => setCompany(event.target.value)} /></label>
        <datalist id="document-companies">{companies.map(name => <option key={name} value={name} />)}</datalist>
        <label>Bill date from<input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} /></label>
        <label>Bill date to<input type="date" value={dateTo} min={dateFrom || undefined} onChange={event => setDateTo(event.target.value)} /></label>
      </div>
      {invalidDates && <p className="notice error" role="alert">The end date must be on or after the start date.</p>}
      </details>
      <div className="dashboard-results">
        <p role="status">{documents && `${shown?.length ?? 0} of ${documents.length} documents`}</p>
        {hasFilters && <button className="clear-filters" onClick={resetFilters}>Clear filters</button>}
        <button className="refresh-documents" disabled={busy} onClick={() => void run(async () => { setDocuments(await invoices.list()); setLoadFailure(''); setNotice('Documents refreshed.'); })}><RefreshCw size={16} />Refresh</button>
        <details className="shortcut-help"><summary>Keyboard shortcuts</summary>
          <p>Press / to search. Tab to a document card, then use Enter to open, D to duplicate, A to archive or unarchive,
            H for history, X to export, S to change status, or Delete to review deletion. Shortcuts pause while typing.</p>
        </details>
      </div>
    </div>
    {loadFailure && <p className="notice error" role="alert">{loadFailure} Use Refresh to try again.</p>}
    {((failure && !deleteTarget && !statusTarget) || notice) && (
      <div className="toast-stack">
        {failure && !deleteTarget && !statusTarget && (
          <Notice floating message={failure} kind="error" onDismiss={() => setFailure('')} />
        )}
        {notice && <Notice floating message={notice} onDismiss={() => setNotice('')} />}
      </div>
    )}
    <section id={'documents-panel-' + filter} role="tabpanel" aria-labelledby={'documents-tab-' + filter}>
      {!shown ? <p role="status">{loadFailure ? 'Documents could not be loaded.' : 'Loading documents…'}</p>
        : shown.length === 0 ? <div className="panel empty"><span className="empty-icon" aria-hidden="true"><FolderOpen size={32} /></span><h2>No matching documents</h2>
          <p>{hasFilters ? 'Try a different search or clear the filters.' : filter === 'archived' ? 'Archived documents appear here.' : 'Create an invoice or expense bill to get started.'}</p></div>
        : <ul className={'document-cards ' + config.layout}>
          {shown.map(item => {
            const { metadata, recipient } = item.snapshot;
            const sum = amountFor(item);
            return <li className="panel document-card" key={item.id} tabIndex={0} aria-label={item.name + (item.archived ? ', archived' : '')}
              aria-keyshortcuts="Enter Delete D A H X S" onKeyDown={event => {
                if (event.target !== event.currentTarget || busy || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
                const key = event.key.toLowerCase();
                if (!['enter', 'delete', 'd', 'a', 'h', 'x', 's'].includes(key)) return;
                event.preventDefault();
                if (key === 'delete') { setFailure(''); setDeleteTarget(item); }
                if (key === 'enter') navigate('/invoices/' + item.id);
                if (key === 'd') void run(async () => navigate('/invoices/' + (await invoices.duplicate(item.id)).id));
                if (key === 'a') void run(() => toggleArchive(item));
                if (key === 's') openStatus(item);
                if (key === 'h') navigate('/invoices/' + item.id + '?dialog=history');
                if (key === 'x') navigate('/invoices/' + item.id + '?dialog=export');
              }}>
              <div className="document-heading"><span className="document-glyph" aria-hidden="true"><FileText size={21} /></span><Link to={'/invoices/' + item.id}>{item.name}</Link><Status value={metadata.status} /></div>
              {companyName(item) && <p className="document-company">{companyName(item)}</p>}
              <p className="muted">{recipient.clientName || recipient.name || 'Client pending'}</p>
              <dl>
                <div><dt>Number</dt><dd>{metadata.invoiceNumber || metadata.number || '—'}</dd></div>
                <div><dt>Bill date</dt><dd className="numeric">{formatDate(metadata.issueDate)}</dd></div>
                <div><dt>Total</dt><dd className="numeric">{sum === null ? '—' : metadata.currency + ' ' + decimalAmount(sum)}</dd></div>
              </dl>
              <div className="actions card-actions">
                <Link to={'/invoices/' + item.id} title="Open document (Enter when the card is focused)">Open</Link>
                <Link title="Export (X when the card is focused)" to={'/invoices/' + item.id + '?dialog=export'}><Download size={15} />Quick export</Link>
                <Link title="History (H when the card is focused)" to={'/invoices/' + item.id + '?dialog=history'}><History size={15} />History</Link>
                <button disabled={busy} title="Duplicate (D when the card is focused)" aria-label={'Duplicate ' + item.name} onClick={() =>
                  void run(async () => navigate('/invoices/' + (await invoices.duplicate(item.id)).id))}><Copy size={15} />Duplicate</button>
                <button disabled={busy} title="Archive or unarchive (A when the card is focused)" aria-label={(item.archived ? 'Unarchive ' : 'Archive ') + item.name} onClick={() =>
                  void run(() => toggleArchive(item))}>{item.archived ? 'Unarchive' : 'Archive'}</button>
                <button disabled={busy} aria-label={'Change status for ' + item.name} title="Change status (S when the card is focused)"
                  onClick={() => openStatus(item)}><SlidersHorizontal size={15} />Status</button>
                <button className="danger" disabled={busy} aria-label={'Delete ' + item.name} title="Delete (Delete when the card is focused)" onClick={() => { setFailure(''); setDeleteTarget(item); }}><Trash2 size={15} />Delete</button>
              </div>
            </li>;
          })}
        </ul>}
    </section>
    </div>
    {statusTarget && <Dialog title="Change document status" close={() => setStatusTarget(undefined)} busy={busy}>
      <form className="stack" onSubmit={event => {
        event.preventDefault();
        if (busy || nextStatus === statusTarget.snapshot.metadata.status) return;
        void run(async () => {
          try {
            const updated = await invoices.update(statusTarget.id, statusTarget.version, {
              ...invoiceDraft(statusTarget), snapshot: { ...statusTarget.snapshot,
                metadata: { ...statusTarget.snapshot.metadata, status: nextStatus } },
            });
            setDocuments(rows => rows?.map(row => row.id === updated.id ? updated : row));
            setStatusTarget(undefined); setNotice('Document status updated.');
          } catch (error) {
            if (error instanceof Error && 'status' in error && error.status === 409) {
              const latest = await invoices.get(statusTarget.id);
              setStatusTarget(latest);
              setDocuments(rows => rows?.map(row => row.id === latest.id ? latest : row));
            }
            throw error;
          }
        });
      }}>
        <p className="status-document-name">{statusTarget.name}</p>
        <label>Document status<select autoFocus value={nextStatus} disabled={busy}
          onChange={event => setNextStatus(event.target.value as typeof nextStatus)}>
          <option value="draft">Draft</option><option value="issued">Issued (unpaid)</option>
          <option value="paid">Paid</option><option value="void">Void</option>
        </select></label>
        <p className="muted">Use Issued for a document awaiting payment. This saves the status immediately.</p>
        <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
        <div className="actions dialog-actions">
          <button type="button" disabled={busy} onClick={() => setStatusTarget(undefined)}>Cancel</button>
          <button className="primary" disabled={busy || nextStatus === statusTarget.snapshot.metadata.status}>{busy ? 'Saving…' : 'Save status'}</button>
        </div>
      </form>
    </Dialog>}
    {deleteTarget && <Dialog title="Delete document" close={() => setDeleteTarget(undefined)} busy={busy}>
      <p>Delete {deleteTarget.name} and hide its attachments from the workspace? This action cannot be undone.</p>
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
      <div className="actions dialog-actions">
        <button autoFocus disabled={busy} onClick={() => setDeleteTarget(undefined)}>Cancel</button>
        <button className="danger" disabled={busy} onClick={() => void run(async () => {
          await invoices.delete(deleteTarget.id);
          try { localStorage.removeItem(draftKey(owner, deleteTarget.id)); } catch { /* Browser storage is optional. */ }
          setDocuments(rows => rows?.filter(row => row.id !== deleteTarget.id));
          setDeleteTarget(undefined); setNotice('Document deleted.'); searchInput.current?.focus();
        })}>{busy ? 'Deleting...' : 'Delete document'}</button>
      </div>
    </Dialog>}
    {dialog === 'new' && <NewDialog currency={config.defaultCurrency} close={() => setDialog(undefined)} />}
    {dialog === 'backup' && <BackupDialog close={() => setDialog(undefined)} restored={() => void run(async () => {
      const [documents] = await Promise.all([invoices.list(), refreshConfig()]);
      setDocuments(documents);
    })} />}
  </main>;
}

function NewDialog({ close, currency }: { close: () => void; currency: string }) {
  const [failure, setFailure] = useTimedMessage();
  const navigate = useNavigate();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<{ name: string; template: TemplateId }>({
    defaultValues: { name: '', template: defaultTemplate },
  });
  return <Dialog title="New invoice / bill" close={close} busy={isSubmitting}>
    <form className="stack" onSubmit={handleSubmit(async data => {
      setFailure('');
      const draft = newDraft(data.template);
      draft.snapshot.metadata.currency = currency;
      draft.name = data.name.trim() || draft.name;
      try { navigate('/invoices/' + (await invoices.create(draft)).id); }
      catch (error) { setFailure(errorText(error)); }
    })}>
      <label>Document name<input maxLength={150} autoFocus {...register('name')} /></label>
      <label>Template<select {...register('template')}>
        {templateIds.map(template => <option key={template} value={template}>{templateNames[template]}</option>)}
      </select></label>
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
      <div className="actions dialog-actions"><button type="button" disabled={isSubmitting} onClick={close}>Cancel</button>
        <button className="primary" disabled={isSubmitting}>{isSubmitting ? 'Creating…' : 'Create document'}</button></div>
    </form>
  </Dialog>;
}
