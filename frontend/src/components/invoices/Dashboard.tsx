import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, Copy, Download, FilePlus, History, LayoutGrid, List, Search } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { defaultTemplate, newDraft, templateIds, type Invoice, type TemplateId } from '../../models/invoice';
import { decimalAmount } from '../../models/amounts';
import { errorText, invoices } from '../../services/api';
import { BackupDialog } from './BackupDialog';
import { amountFor, Dialog, formatDate, invoiceDraft, Status, Tabs } from './Controls';
import { templateNames, useWorkspace } from './Workspace';

const filters = [
  { value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'issued', label: 'Issued' },
  { value: 'paid', label: 'Paid' }, { value: 'void', label: 'Void' }, { value: 'archived', label: 'Archived' },
] as const;
type Filter = (typeof filters)[number]['value'];
type Sort = 'modified' | 'created' | 'issueDate' | 'total' | 'name';
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
function matches(record: Invoice, query: string) {
  const { metadata, recipient, lineItems, notes } = record.snapshot;
  const text = [record.name, metadata.invoiceNumber, metadata.number, recipient.name, recipient.clientName,
    recipient.organization, notes, metadata.notes, ...lineItems.map(row => row.partyName)].join('\n').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(word => text.includes(word));
}
function compare(a: Invoice, b: Invoice, sort: Sort) {
  switch (sort) {
    case 'name': return collator.compare(a.name, b.name);
    case 'modified': return b.updatedAt.localeCompare(a.updatedAt);
    case 'created': return b.createdAt.localeCompare(a.createdAt);
    case 'issueDate': return (b.snapshot.metadata.issueDate ?? '').localeCompare(a.snapshot.metadata.issueDate ?? '');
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
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<'new' | 'backup'>();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('active');
  const [sort, setSort] = useState<Sort>('modified');
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    setDocuments(undefined);
    invoices.list().then(items => { if (active) setDocuments(items); }).catch(error => { if (active) setFailure(errorText(error)); });
    return () => { active = false; };
  }, [owner]);
  const shown = useMemo(() => documents?.filter(item =>
    (filter === 'archived' ? item.archived : !item.archived && (filter === 'active' || filter === item.snapshot.metadata.status)) && matches(item, query)
  ).sort((a, b) => compare(a, b, sort) || a.id.localeCompare(b.id)), [documents, filter, query, sort]);
  async function run(action: () => Promise<void>) {
    setFailure(''); setNotice(''); setBusy(true);
    try { await action(); } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
  }
  async function toggleArchive(item: Invoice) {
    const updated = await invoices.update(item.id, item.version, { ...invoiceDraft(item), archived: !item.archived });
    setDocuments(rows => rows?.map(row => row.id === updated.id ? updated : row));
    setNotice(updated.archived ? 'Document archived.' : 'Document returned to Active.');
  }

  return <main className="page dashboard" id="main" tabIndex={-1}>
    <div className="heading">
      <div><h1>Documents</h1><p className="muted">Manage invoices and expense bills.</p></div>
      <div className="actions">
        <button onClick={() => setDialog('backup')}><Archive size={17} />Backup &amp; restore</button>
        <button className="primary" onClick={() => setDialog('new')}><FilePlus size={17} />New invoice / bill</button>
      </div>
    </div>
    <div className="panel dashboard-controls">
      <Tabs label="Document status" items={filters} value={filter} select={setFilter} scope="documents" />
      <div className="dashboard-filters">
        <label className="search-control"><Search size={17} /><span className="sr-only">Search documents</span>
          <input type="search" placeholder="Search number, client, party or notes" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <label className="inline">Sort by<select value={sort} onChange={event => setSort(event.target.value as Sort)}>
          <option value="modified">Last modified</option><option value="created">Date created</option>
          <option value="issueDate">Issue date</option><option value="total">Total by currency</option><option value="name">Name</option>
        </select></label>
        <div className="segmented" role="group" aria-label="Document layout">
          <button aria-label="Grid view" aria-pressed={config.layout === 'grid'} disabled={busy} onClick={() =>
            void run(() => setConfig({ ...config, layout: 'grid' }))}><LayoutGrid size={17} /></button>
          <button aria-label="List view" aria-pressed={config.layout === 'list'} disabled={busy} onClick={() =>
            void run(() => setConfig({ ...config, layout: 'list' }))}><List size={17} /></button>
        </div>
      </div>
    </div>
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <section id={'documents-panel-' + filter} role="tabpanel" aria-labelledby={'documents-tab-' + filter}>
      {!shown ? <p role="status">Loading documents…</p>
        : shown.length === 0 ? <div className="panel empty"><h2>No matching documents</h2>
          <p>{query ? 'Try a different search.' : filter === 'archived' ? 'Archived documents appear here.' : 'Create an invoice or expense bill to get started.'}</p></div>
        : <ul className={'document-cards ' + config.layout}>
          {shown.map(item => {
            const { metadata, recipient } = item.snapshot;
            const sum = amountFor(item);
            return <li className="panel document-card" key={item.id}>
              <div className="document-heading"><Link to={'/invoices/' + item.id}>{item.name}</Link><Status value={metadata.status} /></div>
              <p className="muted">{recipient.clientName || recipient.name || 'Client pending'}</p>
              <dl>
                <div><dt>Number</dt><dd>{metadata.invoiceNumber || metadata.number || '—'}</dd></div>
                <div><dt>Issued</dt><dd className="numeric">{formatDate(metadata.issueDate)}</dd></div>
                <div><dt>Total</dt><dd className="numeric">{sum === null ? '—' : metadata.currency + ' ' + decimalAmount(sum)}</dd></div>
              </dl>
              <div className="actions card-actions">
                <Link to={'/invoices/' + item.id + '?dialog=export'}><Download size={15} />Quick export</Link>
                <Link to={'/invoices/' + item.id + '?dialog=history'}><History size={15} />History</Link>
                <button disabled={busy} aria-label={'Duplicate ' + item.name} onClick={() =>
                  void run(async () => navigate('/invoices/' + (await invoices.duplicate(item.id)).id))}><Copy size={15} />Duplicate</button>
                <button disabled={busy} aria-label={(item.archived ? 'Unarchive ' : 'Archive ') + item.name} onClick={() =>
                  void run(() => toggleArchive(item))}>{item.archived ? 'Unarchive' : 'Archive'}</button>
              </div>
            </li>;
          })}
        </ul>}
    </section>
    {dialog === 'new' && <NewDialog currency={config.defaultCurrency} close={() => setDialog(undefined)} />}
    {dialog === 'backup' && <BackupDialog close={() => setDialog(undefined)} restored={() => void run(async () => {
      const [documents] = await Promise.all([invoices.list(), refreshConfig()]);
      setDocuments(documents);
    })} />}
  </main>;
}

function NewDialog({ close, currency }: { close: () => void; currency: string }) {
  const [failure, setFailure] = useState('');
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
      {failure && <p className="notice error" role="alert">{failure}</p>}
      <div className="actions dialog-actions"><button type="button" disabled={isSubmitting} onClick={close}>Cancel</button>
        <button className="primary" disabled={isSubmitting}>{isSubmitting ? 'Creating…' : 'Create document'}</button></div>
    </form>
  </Dialog>;
}
