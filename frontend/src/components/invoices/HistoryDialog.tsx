import { useTimedMessage } from './useTimedMessage';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { id, snapshotSchema, type Export, type Invoice, type Original, type Revision, type Snapshot } from '../../models/invoice';
import { downloadBlob, errorText, exportsApi, invoices, originals, revisions } from '../../services/api';
import { fontOnDevice, rememberFont } from '../../services/fontWire';
import { useBranding } from './branding';
import { SectionLoading } from './ContentLoading';
import { DeleteDialog, Dialog, formatDate, Notice } from './Controls';
import { PdfViewer, usePreview } from './preview';

const compareFields = ['issuer', 'recipient', 'metadata', 'lineItems', 'design', 'template', 'columns', 'customColumns', 'fields'] as const;

export function HistoryDialog({ owner, record, current, close, restored }: {
  owner: string; record: Invoice; current: Snapshot; close: () => void; restored: (invoice: Invoice) => void;
}) {
  const [loadFailure, setLoadFailure] = useState('');
  const [items, setItems] = useState<Revision[]>();
  const [exports, setExports] = useState<Export[]>([]);
  const [sources, setSources] = useState<Original[]>([]);
  const [selected, setSelected] = useState<Revision>();
  const [showPreview, setShowPreview] = useState(false);
  const [removing, setRemoving] = useState<{ type: 'export' | 'source'; id: string; name: string }>();
  const [renaming, setRenaming] = useState<{ id: string; label: string }>();
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  const [busy, setBusy] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    setLoadFailure('');
    void Promise.allSettled([revisions.list(record.id), exportsApi.list(record.id), originals.list(record.id)]).then(([history, pdfs, attached]) => {
      if (!active) return;
      if (history.status === 'rejected' || pdfs.status === 'rejected' || attached.status === 'rejected') {
        setLoadFailure('Document history could not be loaded. Close this window and try again.');
        return;
      }
      const sorted = history.value.map(item=>({...item,snapshot:fontOnDevice(item.snapshot,owner,'revision',item.id)})).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setItems(sorted); setSelected(sorted[0]);
      setExports(pdfs.value.filter(file => file.status === 'complete')); setSources(attached.value.filter(file => file.status === 'complete'));
    });
    return () => { active = false; };
  }, [record.id, owner, setFailure]);
  const branding = useBranding(owner, showPreview ? selected?.snapshot : undefined);
  const preview = usePreview(showPreview ? selected?.snapshot : undefined, branding.images, branding.ready);
  const parsedCurrent = snapshotSchema.safeParse(current);
  const changed = selected ? compareFields.filter(field => JSON.stringify(selected.snapshot[field]) !== JSON.stringify(current[field])) : [];
  async function run(action: () => Promise<void>) {
    setBusy(true); setFailure(''); setNotice('');
    try { await action(); } catch (error) { setFailure(errorText(error)); } finally { setBusy(false); }
  }
  if (!items) return <Dialog title="Document history" close={close}>
    {loadFailure ? <Notice kind="error" message={loadFailure} /> : <SectionLoading label="Loading history…" />}
  </Dialog>;
  return <Dialog title="Document history" close={close} busy={busy}>
    <div className="stack">
      <section className="stack">
        <div className="heading history-section-heading">
          <h3>Immutable revisions</h3>
          <button
            type="button"
            disabled={busy || !items || !parsedCurrent.success}
            title={parsedCurrent.success ? 'Save a permanent read-only snapshot in History' : 'Fix document validation errors before saving a revision'}
            onClick={() => void run(async () => {
              const revision = await revisions.create(record.id, {
                id: id(),
                name: 'Revision ' + new Date().toLocaleString(),
                snapshot: parsedCurrent.data!,
              });
              rememberFont(owner,'revision',revision.id,parsedCurrent.data!.design.font);
              const created = {...revision,snapshot:fontOnDevice(revision.snapshot,owner,'revision',revision.id)};
              setItems(list => list ? (list.some(item => item.id === created.id) ? list : [created, ...list]) : [created]);
              setSelected(created);
              setConfirmRestore(false);
              setNotice('Revision saved.');
            })}
          >
            <Plus size={16} />Save revision
          </button>
        </div>
        {items.length === 0 ? <p>No revisions yet.</p> :
          <label>Revision<select value={selected?.id ?? ''} onChange={event => {
            setSelected(items.find(item => item.id === event.target.value)); setConfirmRestore(false);
          }}>{items.map(item => <option key={item.id} value={item.id}>{item.name} • {formatDate(item.createdAt)}</option>)}</select></label>}
        {selected && <>
          <p>Compared with the current draft: {changed.length ? changed.map(field => field.replace(/([a-z])([A-Z])/g, '$1 $2')).join(', ') + ' changed.' : 'No changes in document content.'}</p>
          {changed.length > 0 && <details><summary>View changed values</summary>
            {changed.map(field => <div key={field} className="compare-row">
              <h4>{field}</h4>
              <div><strong>Revision</strong><pre>{JSON.stringify(selected.snapshot[field], null, 2)}</pre></div>
              <div><strong>Current draft</strong><pre>{JSON.stringify(current[field], null, 2)}</pre></div>
            </div>)}
          </details>}
          <div className="actions">
            <button onClick={() => setShowPreview(value => !value)}>{showPreview ? 'Hide revision preview' : 'Preview revision'}</button>
            <button disabled={busy} onClick={() => setConfirmRestore(true)}>Restore revision</button>
            <button disabled={busy} onClick={() => void run(async () => {
              const snapshot = { ...selected.snapshot, metadata: { ...selected.snapshot.metadata, number: '', invoiceNumber: '', status: 'draft' as const } };
              const copy = await invoices.create({ schemaVersion: 1, archived: false, name: record.name.slice(0, 143) + ' branch', snapshot }, id());
              rememberFont(owner,'invoice',copy.id,snapshot.design.font);
              navigate('/invoices/' + copy.id);
            })}>Branch as new draft</button>
          </div>
          {confirmRestore && <div className="notice stack">
            <p>Restore the selected revision over the current draft?</p>
            <button className="primary" disabled={busy} onClick={() => void run(async () => {
              const restoredRecord = await revisions.restore(record.id, selected.id, record.version);
              rememberFont(owner,'invoice',record.id,selected.snapshot.design.font);
              restored({...restoredRecord,snapshot:fontOnDevice(restoredRecord.snapshot,owner,'invoice',record.id)}); close();
            })}>Confirm revision restore</button>
          </div>}
          {showPreview && <PdfViewer blob={preview.shown?.snapshot === selected.snapshot ? preview.shown.blob : undefined}
            pending={preview.pending} error={branding.error || preview.error} />}
        </>}
      </section>
      <section className="stack"><h3>Archived PDFs</h3>
        {exports.length === 0 && <p>No archived PDFs.</p>}
        {exports.map(file => <div className="attachment" key={file.id}><div><strong>{file.label || file.filename}</strong>
          <p className="muted numeric">{file.filename} · {file.pageCount} pages</p></div>
          <div className="actions">
            <button disabled={busy} onClick={() => void run(async () =>
              downloadBlob(await exportsApi.download(record.id, file.id), file.filename))}>Download PDF</button>
            <button disabled={busy} onClick={() => setRenaming({ id: file.id, label: file.label })}>Rename</button>
            <button disabled={busy} onClick={() => setRemoving({ type: 'export', id: file.id, name: file.filename })}>Delete PDF</button>
          </div>
        </div>)}
      </section>
      <section className="stack"><h3>Original attachments</h3>
        {sources.length === 0 && <p>No original attachments.</p>}
        {sources.map(file => <div className="attachment" key={file.id}><strong>{file.filename}</strong>
          <div className="actions">
            <button disabled={busy} onClick={() => void run(async () =>
              downloadBlob(await originals.download(record.id, file.id), file.filename))}>Download original</button>
            <button disabled={busy} onClick={() => setRemoving({ type: 'source', id: file.id, name: file.filename })}>Delete original</button>
          </div>
        </div>)}
      </section>
      {renaming && <form className="notice stack" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const updated = await exportsApi.rename(record.id, renaming.id, renaming.label);
          setExports(items => items.map(item => item.id === updated.id ? updated : item));
          setRenaming(undefined); setNotice('PDF archive label updated.');
        });
      }}>
        <label>New archive label<input value={renaming.label} maxLength={300}
          onChange={event => setRenaming({ ...renaming, label: event.target.value })} /></label>
        <div className="actions"><button type="button" onClick={() => setRenaming(undefined)}>Cancel rename</button>
          <button disabled={busy}>Save label</button></div>
      </form>}
      {removing && <DeleteDialog title={removing.type === 'export' ? 'Delete archived PDF' : 'Delete original attachment'}
        name={removing.name} confirmLabel="Delete file" description="The selected file will be permanently deleted."
        close={() => setRemoving(undefined)} busy={busy} error={failure} clearError={() => setFailure('')}
        onConfirm={() => run(async () => {
          if (removing.type === 'export') {
            await exportsApi.delete(record.id, removing.id);
            setExports(items => items.filter(item => item.id !== removing.id));
          } else {
            await originals.delete(record.id, removing.id);
            setSources(items => items.filter(item => item.id !== removing.id));
          }
          setRemoving(undefined); setNotice('File deleted.');
        })} />}
      <Notice message={removing ? '' : failure} kind="error" onDismiss={() => setFailure('')} />
      <Notice message={notice} onDismiss={() => setNotice('')} />
    </div>
  </Dialog>;
}
