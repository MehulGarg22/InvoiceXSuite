import {NyayDeskMark} from './NyayDeskMark';
import { TrashDialog } from './TrashDialog';
import { PageLoading, RefreshLoading, SectionLoading } from './ContentLoading';
import { ClientDirectoryDialog } from './ClientDirectoryDialog';
import { applyClient, clientName, deleteClient, companyKey, nextBillNumber, saveClient, useSavedClients, type SavedClient } from './clientDirectory';
import { applyDefaultProfile, useDefaultProfile } from './defaultProfile';
import { rememberFont } from '../../services/fontWire';
import { useTimedMessage } from './useTimedMessage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, ArrowUpRight, Copy, FilePlus, History, LayoutGrid, List, MoreHorizontal, Printer, Trash2, RefreshCw, FileText, FolderOpen, FilePenLine, Send, CircleCheck, SlidersHorizontal } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { defaultTemplate, newDraft, recipientSchema, templateIds, type Invoice, type TemplateId } from '../../models/invoice';
import { decimalAmount } from '../../models/amounts';
import { errorText, invoices } from '../../services/api';
import { draftKey } from './useDraftWorkspace';
import { BackupDialog } from './BackupDialog';
import { amountFor, DeleteDialog, Dialog, formatDate, invoiceDraft, Notice, Status, StatusDialog, Tabs } from './Controls';
import { templateNames, useWorkspace } from './Workspace';

const filters = [
  { value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'issued', label: 'Issued' },
  { value: 'paid', label: 'Paid' }, { value: 'void', label: 'Void' }, { value: 'archived', label: 'Archived' },
] as const;
type Filter = (typeof filters)[number]['value'];
type Sort = 'modified' | 'created' | 'issueDate' | 'total' | 'name' | 'company' | 'issueDateOldest';
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const billNumberFormat = new Intl.NumberFormat('en-IN');
function formatBillAmount(amount: bigint, currency: string) {
  const [whole, fraction] = decimalAmount(amount < 0n ? -amount : amount).split('.');
  return currency + ' ' + (amount < 0n ? '-' : '') + billNumberFormat.format(BigInt(whole)) + '.' + fraction;
}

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
  const { organization, clientName, name } = record.snapshot.recipient;
  return organization.trim() || clientName.trim() || name.trim();
}

function summarizeAmounts(records: readonly Invoice[]) {
  const totals = new Map<string, bigint>();
  let missing = 0;
  for (const record of records) {
    const amount = amountFor(record);
    if (amount === null) {
      missing++;
      continue;
    }
    const { currency } = record.snapshot.metadata;
    totals.set(currency, (totals.get(currency) ?? 0n) + amount);
  }
  return { totals: [...totals].sort(([a], [b]) => a.localeCompare(b)), missing };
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
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailure, setLoadFailure] = useState('');
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  const [dialog, setDialog] = useState<'new' | 'backup' | 'clients' | 'trash'>();
  const [initialClient, setInitialClient] = useState('');
  const [clientQuery, setClientQuery] = useState('');
  const [clientToDelete, setClientToDelete] = useState<SavedClient>();
  const [clientDeleteError, setClientDeleteError] = useState('');
  const { clients } = useSavedClients(owner, documents);
  const [busy, setBusy] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const statusParam = searchParams.get('status');
  const filter: Filter = filters.some(item => item.value === statusParam) ? statusParam as Filter : 'active';
  function setFilter(value: Filter) { setSearchParams(value === 'active' ? {} : { status: value }); }
  const actionParam = searchParams.get('action');
  useEffect(() => {
    if (actionParam !== 'new' && actionParam !== 'backup' && actionParam !== 'clients') return;
    if (actionParam === 'clients') setClientQuery('');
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
  const [otherTarget, setOtherTarget] = useState<Invoice>();
  const [deleteTarget, setDeleteTarget] = useState<Invoice>();
  const [statusTarget, setStatusTarget] = useState<Invoice>();
  function openStatus(item: Invoice) {
    setFailure(''); setStatusTarget(item);
  }
  const searchInput = useRef<HTMLInputElement>(null);
  const companies = useMemo(() => {
    const options = new Map<string, string>();
    for (const document of documents ?? []) {
      const name = companyName(document);
      const key = companyKey(name);
      if (key && !options.has(key)) options.set(key, name);
    }
    return options;
  }, [documents]);
  useEffect(() => {
    if (documents && company && !companies.has(company)) setCompany('');
  }, [documents, company, companies]);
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
  const matching = useMemo(() => documents?.filter(item =>
    matches(item, query) && (!company || companyKey(companyName(item)) === company) &&
    !invalidDates && (!dateFrom || Boolean(item.snapshot.metadata.issueDate && item.snapshot.metadata.issueDate >= dateFrom)) &&
    (!dateTo || Boolean(item.snapshot.metadata.issueDate && item.snapshot.metadata.issueDate <= dateTo))
  ), [documents, query, company, dateFrom, dateTo, invalidDates]);
  const shown = useMemo(() => matching?.filter(item =>
    filter === 'all' || (filter === 'archived' ? item.archived : !item.archived && (filter === 'active' || filter === item.snapshot.metadata.status))
  ).sort((a, b) => compare(a, b, sort) || a.id.localeCompare(b.id)), [matching, filter, sort]);
  const overview = useMemo(() => {
    const active = matching?.filter(record => !record.archived) ?? [];
    return {
      all: matching?.length ?? 0,
      draft: active.filter(record => record.snapshot.metadata.status === 'draft'),
      issued: active.filter(record => record.snapshot.metadata.status === 'issued'),
      paid: active.filter(record => record.snapshot.metadata.status === 'paid'),
    };
  }, [matching]);
  async function run(action: () => Promise<void>) {
    setFailure(''); setNotice(''); setBusy(true);
    try { await action(); } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
  }
  async function toggleArchive(item: Invoice) {
    const updated = await invoices.update(item.id, item.version, { ...invoiceDraft(item), archived: !item.archived });
    setDocuments(rows => rows?.map(row => row.id === updated.id ? updated : row));
    setNotice(updated.archived ? 'Document archived.' : 'Document returned to Active.');
  }

  if (!documents && !loadFailure) return <PageLoading kind="bills" />;

  return <main className="page dashboard" id="main" tabIndex={-1} onKeyDown={event => {
    if (event.key === '/' && !dialog && !otherTarget && !deleteTarget && !statusTarget && !event.ctrlKey && !event.metaKey && !event.altKey &&
        event.target instanceof HTMLElement && !event.target.closest('input, textarea, select, [contenteditable="true"]')) {
      event.preventDefault(); searchInput.current?.focus();
    }
  }}>
    <div className="heading">
      <div><h1 className="feature-title"><NyayDeskMark size={22} aria-hidden="true"/><span>Bills &amp; Invoices</span></h1></div>
      <div className="actions">
        <button data-guide="trash" onClick={() => setDialog('trash')}><Trash2 size={17} />Trash</button>
        <button className="primary" onClick={() => { setInitialClient(''); setDialog('new'); }}><FilePlus size={17} />New invoice / bill</button>
      </div>
    </div>
    <section className="document-overview" aria-label="Document overview">
      {([
        { value: 'all', label: 'All bills', icon: FolderOpen },
        { value: 'draft', label: 'Drafts', icon: FilePenLine },
        { value: 'issued', label: 'Issued documents', amountLabel: 'Unpaid', icon: Send },
        { value: 'paid', label: 'Paid documents', amountLabel: 'Paid', icon: CircleCheck },
      ] as const).map(item => {
        const count = item.value === 'all' ? overview.all : overview[item.value].length;
        const amounts = 'amountLabel' in item ? summarizeAmounts(overview[item.value]) : undefined;
        return <button key={item.value} className="overview-card" aria-pressed={filter === item.value}
          onClick={() => setFilter(item.value)}>
          <span className={'overview-icon overview-' + item.value} aria-hidden="true"><item.icon size={20} /></span>
          <span className="overview-copy">
            <span>{item.label}</span><strong>{matching && !invalidDates ? count : '—'}</strong>
            {amounts && 'amountLabel' in item && <span className="overview-amounts">
              <span>{item.amountLabel}</span>
              {matching && !invalidDates ? <>
                {amounts.totals.map(([currency, amount]) => <b key={currency}>{formatBillAmount(amount, currency)}</b>)}
                {!count && <b>{formatBillAmount(0n, config.defaultCurrency)}</b>}
                {amounts.missing > 0 && <small>{amounts.missing} without a total</small>}
              </> : <b>—</b>}
            </span>}
          </span>
        </button>;
      })}
    </section>
    <div className="document-library">
    <div className="panel dashboard-controls">
      <Tabs label="Document status" items={filters} value={filter} select={setFilter} scope="documents" />
      <div className="dashboard-filters">
        <label className="bill-search"><span>Search bills</span>
          <input ref={searchInput} type="search" placeholder="Search company, number, bill date or notes" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
      </div>
      <div className="bill-filter-grid">
        <label>Company<select value={company} onChange={event => setCompany(event.target.value)}>
          <option value="">All companies</option>
          {[...companies].sort(([, a], [, b]) => collator.compare(a, b)).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>Bill date from<input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} /></label>
        <label>Bill date to<input type="date" value={dateTo} min={dateFrom || undefined} onChange={event => setDateTo(event.target.value)} /></label>
        <label>Sort<select value={sort} onChange={event => setSort(event.target.value as Sort)}>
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
      {invalidDates && <p className="notice error" role="alert">The end date must be on or after the start date.</p>}
      <div className="dashboard-results">
        {refreshing ? <RefreshLoading kind="bills" /> : <p role="status">{documents && `${shown?.length ?? 0} of ${documents.length} documents`}</p>}
        {hasFilters && <button className="clear-filters" onClick={resetFilters}>Clear filters</button>}
        <button className="refresh-documents" disabled={busy} onClick={() => void run(async () => {
          setRefreshing(true);
          try { setDocuments(await invoices.list()); setLoadFailure(''); setNotice('Documents refreshed.'); }
          finally { setRefreshing(false); }
        })}><RefreshCw size={16} />Refresh</button>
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
      {!shown ? <p role="status">Documents could not be loaded.</p>
        : shown.length === 0 ? <div className="panel empty"><span className="empty-icon" aria-hidden="true"><FolderOpen size={32} /></span><h2>No matching documents</h2>
          <p>{hasFilters ? 'Try a different search or clear the filters.' : filter === 'archived' ? 'Archived documents appear here.' : 'Create an invoice or expense bill to get started.'}</p></div>
        : <ul className={'document-cards ' + config.layout}>
          {shown.map(item => {
            const { metadata, recipient } = item.snapshot;
            const sum = amountFor(item);
            const organization = recipient.organization.trim();
            const contact = recipient.clientName.trim() || recipient.name.trim();
            const recipientLabel = companyName(item);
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
              <div className="document-identity">
                <div className="document-heading"><span className="document-glyph" aria-hidden="true"><FileText size={21} /></span><Link to={'/invoices/' + item.id}>{item.name}</Link><Status value={metadata.status} /></div>
                {recipientLabel ? <p className="document-company">{recipientLabel}</p> : <p className="muted">No client added. <Link to={'/invoices/' + item.id} title="Open this bill and add a client name or organization in Recipient">Add client details</Link></p>}
                {organization && contact && companyKey(organization) !== companyKey(contact) && <p className="muted">Contact: {contact}</p>}
              </div>
              <dl>
                <div><dt>Number</dt><dd>{metadata.invoiceNumber || metadata.number || '—'}</dd></div>
                <div><dt>Bill date</dt><dd className="numeric">{formatDate(metadata.issueDate)}</dd></div>
                <div><dt>Total</dt><dd className="numeric">{sum === null ? '—' : formatBillAmount(sum, metadata.currency)}</dd></div>
              </dl>
              <div className="card-actions">
                <Link className="card-open" to={'/invoices/' + item.id}>
                  <ArrowUpRight size={16} aria-hidden="true" /><span>Open</span>
                </Link>
                <Link to={'/invoices/' + item.id + '?dialog=export'}>
                  <Printer size={16} aria-hidden="true" /><span>Print PDF</span>
                </Link>
                <button disabled={busy} aria-label={'Change status for ' + item.name}
                  title="Change status (S when the card is focused)" onClick={() => openStatus(item)}>
                  <SlidersHorizontal size={16} aria-hidden="true" /><span>Change status</span>
                </button>
                {clients.some(client => client.key === companyKey(clientName(recipient))) && <button disabled={busy}
                  aria-label={'New bill for client ' + clientName(recipient)} onClick={() => {
                    setInitialClient(companyKey(clientName(recipient))); setDialog('new');
                  }}><FilePlus size={16} aria-hidden="true" /><span>New bill for client</span></button>}
                <button className="danger" disabled={busy} aria-label={'Move to Trash: ' + item.name}
                  title="Move to Trash (Delete when the card is focused)" onClick={() => { setFailure(''); setDeleteTarget(item); }}>
                  <Trash2 size={16} aria-hidden="true" /><span>Move to Trash</span>
                </button>
                <button disabled={busy} aria-haspopup="dialog" aria-label={'Other options for ' + item.name} onClick={() => setOtherTarget(item)}>
                  <MoreHorizontal size={16} aria-hidden="true" /><span>Other options</span>
                </button>
              </div>
            </li>;
          })}
        </ul>}
    </section>
    </div>
    {otherTarget && <Dialog title="Other options" className="case-actions-dialog" close={() => setOtherTarget(undefined)}>
      <div className="stack">
        <p className="case-caption">{otherTarget.name}</p>
        <div className="case-action-list">
          <Link to={'/invoices/' + otherTarget.id + '?dialog=history'}><History size={17} aria-hidden="true" />History</Link>
          <button type="button" onClick={() => {
            setOtherTarget(undefined);
            void run(async () => navigate('/invoices/' + (await invoices.duplicate(otherTarget.id)).id));
          }}><Copy size={17} aria-hidden="true" />Duplicate</button>
          <button type="button" onClick={() => {
            setOtherTarget(undefined);
            void run(() => toggleArchive(otherTarget));
          }}>
            {otherTarget.archived ? <ArchiveRestore size={17} aria-hidden="true" /> : <Archive size={17} aria-hidden="true" />}
            {otherTarget.archived ? 'Unarchive' : 'Archive'}
          </button>
        </div>
      </div>
    </Dialog>}
    {statusTarget && <StatusDialog
      name={statusTarget.name}
      currentStatus={statusTarget.snapshot.metadata.status}
      busy={busy}
      error={failure}
      clearError={() => setFailure('')}
      close={() => setStatusTarget(undefined)}
      onSave={nextStatus => run(async () => {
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
      })}
    />}
    {deleteTarget && <DeleteDialog name={deleteTarget.name}
      unavailableReason={process.env.REACT_APP_TRASH_ENABLED!=='true' ? 'Your bill has been kept. Recoverable Trash is temporarily unavailable while the update finishes. Please try again after the update.' : undefined}
      reversible pendingLabel="Moving…" title="Move bill to Trash" confirmLabel="Move to Trash" description="You can restore this bill from Trash for 30 days."
      close={() => setDeleteTarget(undefined)} busy={busy} error={failure} clearError={() => setFailure('')}
      onConfirm={() => run(async () => {
        await invoices.delete(deleteTarget.id, deleteTarget.version);
        try { localStorage.removeItem(draftKey(owner, deleteTarget.id)); } catch { /* Browser storage is optional. */ }
        setDocuments(rows => rows?.filter(row => row.id !== deleteTarget.id));
        setDeleteTarget(undefined); setNotice('Bill moved to Trash for 30 days.'); searchInput.current?.focus();
      })} />}
    {dialog === 'clients' && <ClientDirectoryDialog key={owner} owner={owner} close={() => { setClientToDelete(undefined); setClientQuery(''); setDialog(undefined); }}>
      <div className="stack"><p className="muted">Contacts are combined from your bills and the client entries saved on this device.</p>
        <label>Search saved clients<input type="search" value={clientQuery} onChange={event => setClientQuery(event.target.value)} /></label>
        <ul className="client-directory">{clients.filter(client => [client.name, client.recipient.email, client.recipient.mobile].join(' ').toLowerCase().includes(clientQuery.trim().toLowerCase())).map(client => <li key={client.key}>
          <div><h3>{client.name}</h3><p className="muted">{[client.recipient.email, client.recipient.mobile].filter(Boolean).join(' · ') || 'Contact details not yet added'}</p></div>
          <div className="actions client-directory-actions">
            <button onClick={() => { setInitialClient(client.key); setDialog('new'); }}><FilePlus size={16} />New bill for client</button>
            <button type="button" className="danger" aria-label={'Delete client ' + client.name} onClick={() => {
              setClientDeleteError(''); setClientToDelete(client);
            }}><Trash2 size={16} />Delete client</button>
          </div>
        </li>)}</ul>
        {clientToDelete && <DeleteDialog title="Delete saved client" name={clientToDelete.name} confirmLabel="Delete client"
          description="Remove this client from the saved directory and client selectors on this browser. Existing bills and their recipient details will be kept. You can add the client again later."
          close={() => setClientToDelete(undefined)} error={clientDeleteError} clearError={() => setClientDeleteError('')}
          onConfirm={async () => {
            setClientDeleteError('');
            try { deleteClient(owner, clientToDelete.key); setClientToDelete(undefined); }
            catch (error) { setClientDeleteError(errorText(error)); }
          }} />}
        {!clients.length && <p>No saved clients yet. Add a company when creating a bill, or use Save client in Recipient.</p>}
        <button className="primary" onClick={() => { setInitialClient('__new__'); setDialog('new'); }}>New company client</button>
      </div>
    </ClientDirectoryDialog>}
    {dialog === 'new' && <NewDialog owner={owner} clients={clients} documents={documents ?? []} initialClient={initialClient} currency={config.defaultCurrency} close={() => { setDialog(undefined); setInitialClient(''); }} />}
    {dialog === 'backup' && <BackupDialog close={() => setDialog(undefined)} restored={() => void run(async () => {
      const [documents] = await Promise.all([invoices.list(), refreshConfig()]);
      setDocuments(documents);
    })} />}
  {dialog === 'trash' && <TrashDialog close={() => setDialog(undefined)} restored={() => { invoices.list().then(setDocuments).catch(error => setFailure(errorText(error))); }} />}
    </main>;
}

function NewDialog({ close, currency, owner, clients, documents, initialClient }: {
  close: () => void; currency: string; owner: string; clients: SavedClient[]; documents: Invoice[]; initialClient: string;
}) {
  const [failure, setFailure] = useTimedMessage();
  const navigate = useNavigate();
  const profile = useDefaultProfile(owner);
  const { register, handleSubmit, watch, setValue, formState: { isSubmitting, dirtyFields } } = useForm<{
    name: string; template: TemplateId; company: string; newCompany: string; number: string; copyItems: boolean;
  }>({ defaultValues: { name: '', template: defaultTemplate, company: initialClient, newCompany: '',
    number: initialClient ? nextBillNumber(initialClient, documents) : '', copyItems: false } });
  const company = watch('company'), newCompany = watch('newCompany');
  const selectedKey = company === '__new__' ? companyKey(newCompany) : company;
  const selected = clients.find(client => client.key === selectedKey);
  useEffect(() => {
    setValue('number', selectedKey ? nextBillNumber(selectedKey, documents) : ''); setValue('copyItems', false);
  }, [selectedKey, documents, setValue]);
  useEffect(() => {
    if (profile.profile && !dirtyFields.template) setValue('template', profile.profile.template);
  }, [profile.profile, dirtyFields.template, setValue]);
  return <Dialog title="New invoice / bill" close={close} busy={isSubmitting}>
    {profile.loading ? <SectionLoading label="Loading default profile…" /> : <form className="stack" onSubmit={handleSubmit(async data => {
      setFailure('');
      try {
        if (profile.loading) throw new Error('Wait for your default profile to load.');
        if (profile.failure) throw new Error('Retry loading your default profile before creating this document.');
        let draft = applyDefaultProfile(newDraft(data.template), profile.profile);
        draft.snapshot.template = data.template;
        draft.snapshot.metadata.currency = currency;
        draft.name = data.name.trim() || draft.name;
        const newName = data.newCompany.trim();
        if (data.company === '__new__' && !newName) throw new Error('Enter the new company name.');
        const key = data.company === '__new__' ? companyKey(newName) : data.company;
        const client = clients.find(item => item.key === key);
        const recipient = client?.recipient ?? recipientSchema.parse(data.company === '__new__' ? { organization: newName } : {});
        draft = applyClient(draft, recipient, data.number, data.copyItems ? client?.latestBill : undefined);
        const created = await invoices.create(draft);
        rememberFont(owner,'invoice',created.id,draft.snapshot.design.font);
        if (data.company === '__new__' && !client) {
          try { saveClient(owner, recipient); } catch { /* The new bill itself preserves the client and will seed the directory. */ }
        }
        navigate('/invoices/' + created.id);
      } catch (error) { setFailure(errorText(error)); }
    })}>
      <label>Document name<input maxLength={150} autoFocus {...register('name')} /></label>
      <label>Company client<select {...register('company')}><option value="">Manual / no saved client</option>
        {clients.map(client => <option key={client.key} value={client.key}>{client.name}</option>)}<option value="__new__">Add a new company</option>
      </select></label>
      {company === '__new__' && <label>New company name<input maxLength={300} required {...register('newCompany')} /></label>}
      <label>Bill / Invoice number<input maxLength={300} {...register('number')} aria-describedby="company-number-help" /></label>
      <p className="muted form-hint" id="company-number-help">Company numbers are suggested from existing bills. You can edit the number before creating.</p>
      {Boolean(selected?.latestBill?.snapshot.lineItems.length) && <label className="check"><input type="checkbox" {...register('copyItems')} />
        Copy bill entries from this client's latest bill
      </label>}
      <label>Template<select {...register('template')}>
        {templateIds.map(template => <option key={template} value={template}>{templateNames[template]}</option>)}
      </select></label>
      {profile.failure && <div className="stack"><Notice kind="error" message={profile.failure} /><button type="button" onClick={profile.retry}>Retry default profile</button></div>}
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
      <div className="actions dialog-actions"><button type="button" disabled={isSubmitting} onClick={close}>Cancel</button>
        <button className="primary" disabled={isSubmitting || profile.loading || Boolean(profile.failure)}>{isSubmitting ? 'Creating…' : 'Create document'}</button></div>
    </form>}
  </Dialog>;
}
