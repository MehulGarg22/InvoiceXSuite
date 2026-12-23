import { AccordionActions } from './AccordionActions';
import { PageLoading } from './ContentLoading';
import { useAutosave } from './useAutosave';
import { useTimedMessage } from './useTimedMessage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Copy, Download, FileInput, History, Redo2, Save, SlidersHorizontal, Trash2, Undo2 } from 'lucide-react';
import { assetFields, draftSchema, snapshotSchema, type Asset, type Draft, type Preset, type Snapshot } from '../../models/invoice';
import { assets, createAsset, errorText, invoices, presets } from '../../services/api';
import { envelopeSenderPresetName } from '../../models/invoice';
import { useBranding } from './branding';
import { useSavedClients } from './clientDirectory';
import { Checks } from './Checks';
import { DeleteDialog, Dialog, Notice, Status, StatusDialog, Tabs } from './Controls';
import { ExportDialog } from './ExportDialog';
import { changeBranding, Fields, kinds } from './Fields';
import { HistoryDialog } from './HistoryDialog';
import { ImportDialog } from './ImportDialog';
import { PdfViewer, usePreview } from './preview';
import { draftKey, useDraftWorkspace } from './useDraftWorkspace';
import { templateNames, useWorkspace } from './Workspace';

const tabs = [{ value: 'content', label: 'Content' }, { value: 'design', label: 'Design' }, { value: 'columns', label: 'Fields & columns' }, { value: 'branding', label: 'Branding' }, { value: 'checks', label: 'Checks' }] as const;
const panes = [{ value: 'editor', label: 'Editor' }, { value: 'preview', label: 'Preview' }] as const;
type Tab = (typeof tabs)[number]['value'];
type Pane = (typeof panes)[number]['value'];
const editorDialogs = ['import', 'export', 'history', 'status', 'conflict', 'delete'] as const;
type EditorDialog = (typeof editorDialogs)[number];

export function InvoiceEditor() {
  const { invoiceId = '' } = useParams();
  const { owner } = useWorkspace();
  return <Editor key={draftKey(owner, invoiceId)} invoiceId={invoiceId} owner={owner} />;
}

function Editor({ invoiceId, owner }: { invoiceId: string; owner: string }) {
  const sections = useRef<HTMLDivElement>(null);
  const draft = useDraftWorkspace(owner, invoiceId);
  const state = draft.state;
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [opened, setOpened] = useState(false);
  const { clients, failure: clientFailure, loading: clientsLoading } = useSavedClients(owner, undefined, true);
  const [catalogue, setCatalogue] = useState<Asset[]>([]);
  const [brandPresets, setBrandPresets] = useState<Preset[]>([]);
  const [failure, setFailure] = useTimedMessage();
  const [notice, setNotice] = useTimedMessage();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('content');
  const [pane, setPane] = useState<Pane>('editor');
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const requested = search.get('dialog');
  const dialog = editorDialogs.find(value => value === requested);
  const setDialog = (value?: EditorDialog) => setSearch(value ? { dialog: value } : {}, { replace: true });
  useEffect(() => {
    let active = true;
    void Promise.allSettled([assets.list(), presets.list()]).then(([files, items]) => {
      if (!active) return;
      if (files.status === 'fulfilled') setCatalogue(files.value);
      if (items.status === 'fulfilled') setBrandPresets(items.value.filter(preset=>preset.name!==envelopeSenderPresetName));
      const rejected = [files, items].find(result => result.status === 'rejected');
      if (rejected && navigator.onLine) setFailure(errorText(rejected.reason));
      setCatalogueLoading(false);
    });
    return () => { active = false; };
  }, [owner, setFailure]);

  const snapshot = state?.draft.snapshot;
  const validated = useMemo(() => snapshot && snapshotSchema.safeParse(snapshot), [snapshot]);
  const branding = useBranding(owner, validated?.data);
  const initialDataReady = !!state && !catalogueLoading && !clientsLoading && (branding.ready || !!branding.error);
  useEffect(() => { if (initialDataReady) setOpened(true); }, [initialDataReady]);
  const preview = usePreview(validated?.data, branding.images, branding.ready);
  const blankPages = preview.shown && preview.shown.snapshot === validated?.data ? preview.shown.blankPages : [];
  const setSnapshot = (value: Snapshot) => draft.change(current => ({ ...current, snapshot: value }));

  async function run(action: () => Promise<void>, message?: string) {
    setBusy(true); setFailure(''); setNotice('');
    try { await action(); if (message) setNotice(message); }
    catch (error) { setFailure(errorText(error)); }
    finally { setBusy(false); }
  }
  async function savePreset(name: string, s: Snapshot) {
    const result = await presets.create({ name, issuer: s.issuer, design: s.design,
      template: s.template, columns: s.columns, columnLabels: s.columnLabels, fields: s.fields,
      logoAssetId: s.logoAssetId, signatureAssetId: s.signatureAssetId, stampAssetId: s.stampAssetId,
      logoSize: s.logoSize, signatureSize: s.signatureSize, stampSize: s.stampSize });
    setBrandPresets(items => [...items, result]);
  }
  function applyPreset(preset: Preset) {
    draft.change(current => {
      let next: typeof current.snapshot = { ...current.snapshot, template: preset.template, design: preset.design,
        issuer: preset.issuer ?? current.snapshot.issuer,
        columns: preset.columns, columnLabels: preset.columnLabels, fields: preset.fields,
        logoSize: preset.logoSize, signatureSize: preset.signatureSize, stampSize: preset.stampSize };
      for (const kind of kinds) next = changeBranding(next, kind, preset[assetFields[kind]]);
      return { ...current, snapshot: next };
    });
    setNotice('Brand preset applied.');
  }
  function save() {
    if (draft.conflict) { setDialog('conflict'); return; }
    void run(async () => { await draft.save(); });
  }

  useAutosave(() => {
    if (draft.dirty && !busy && !draft.saving && !dialog && !draft.conflict && !draft.offline && validated?.success) {
      void draft.save().catch(error => setFailure(errorText(error)));
    }
  });
  async function openExport() {
    setBusy(true); setFailure('');
    try { await draft.save(); setDialog('export'); }
    catch (error) { setFailure(errorText(error)); }
    finally { setBusy(false); }
  }

  if (draft.failure && !state) return <main className="page" id="main" tabIndex={-1}>
    <p role="alert" className="notice error">{draft.failure}</p>
  </main>;
  if (!state || !snapshot || (!opened && !initialDataReady)) return <PageLoading kind="document" />;
  const status = draft.saving ? 'Saving…' : busy ? 'Working…' : draft.conflict ? 'Save conflict' : draft.offline ? 'Offline • edits stored locally'
    : draft.dirty ? 'Unsaved changes' : 'Saved';
  return <main className="page editor" id="main" tabIndex={-1} onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!busy && !dialog) save();
    }
  }}>
    <div className="heading editor-heading">
      <div>
        <div className="title-row"><h1>{state.draft.name || 'Untitled document'}</h1><span className="document-status-pair"><Status value={snapshot.metadata.status} /><span className="save-state nd-tabular-nums muted" title="Unsaved changes are automatically saved every two minutes while online." data-state={draft.dirty || draft.conflict || draft.offline ? "pending" : "saved"} role="status">{status}</span></span></div>
      </div>
      <div className="actions">
        <button className="icon" aria-label="Undo" title="Undo" disabled={busy || !state.past.length} onClick={draft.undo}><Undo2 size={18} /></button>
        <button className="icon" aria-label="Redo" title="Redo" disabled={busy || !state.future.length} onClick={draft.redo}><Redo2 size={18} /></button>
        <button data-guide="import" disabled={busy} onClick={() => setDialog('import')}><FileInput size={17} />Import</button>
        <button disabled={busy} onClick={() => { setFailure(''); setDialog('status'); }}><SlidersHorizontal size={17} />Status</button>
        <button data-guide="history" disabled={busy} onClick={() => setDialog('history')}><History size={17} />History</button>
        <button disabled={busy} title="Duplicate saved document" onClick={() => void run(async () => {
          const copy = await invoices.duplicate(invoiceId); navigate('/invoices/' + copy.id);
        })}><Copy size={17} />Duplicate</button>
        <button disabled={busy || draft.saving} className="danger" title="Move bill to Trash" onClick={() => setDialog('delete')}>
          <Trash2 size={17} />Move to Trash
        </button>
      </div>
    </div>
    {!dialog && (failure || draft.failure || notice || draft.notice) && (
      <div className="toast-stack">
        {(failure || draft.failure) && (
          <Notice
            floating
            message={failure || draft.failure}
            kind="error"
            onDismiss={() => { setFailure(''); draft.clearFailure(); }}
          />
        )}
        {(notice || draft.notice) && (
          <Notice
            floating
            message={notice || draft.notice}
            onDismiss={() => { setNotice(''); draft.clearNotice(); }}
          />
        )}
      </div>
    )}
    <div className="floating-editor-actions" role="region" aria-label="Save and export">
      <button type="button" className="primary floating-action-btn" disabled={busy || draft.saving} aria-busy={draft.saving} onClick={save}>
        <Save size={17} /><span>Save</span>
      </button>
      <button type="button" className="floating-action-btn" disabled={busy} onClick={() => void openExport()}>
        <Download size={17} /><span>Export</span>
      </button>
    </div>
    {draft.conflict && <div className="notice error conflict" role="alert">
      <span>This document changed elsewhere. Your edits are still available.</span>
      <button onClick={() => setDialog('conflict')}>Resolve conflict</button>
    </div>}
    <div className="mobile-tabs"><Tabs label="Workspace pane" items={panes} value={pane} select={setPane} scope="workspace-pane" /></div>
    <div className="editor-grid" data-pane={pane} ref={sections}>
      <section id="workspace-pane-panel-editor" className="panel editor-fields" aria-label="Document editor">
        <div className="editor-pane-controls"><Tabs label="Document editor sections" items={tabs} value={tab} select={setTab} scope="document" /><AccordionActions target={sections} /></div>
        <div className="editor-form-scroll" role="region" aria-label="Bill form fields" tabIndex={0}>
        {tabs.map(item => <div id={'document-panel-' + item.value} aria-labelledby={'document-tab-' + item.value}
          role="tabpanel" key={item.value} hidden={item.value !== tab}>
          {item.value === tab && (tab === 'checks' ? <Checks snapshot={snapshot} blankPages={blankPages} /> : <>
            <fieldset className="editor-form" disabled={busy}>
              {tab === 'content' && <label>Document name<input maxLength={150} value={state.draft.name} onChange={event => {
                const name = event.target.value;
                draft.change(current => ({ ...current, name }));
              }} /></label>}
              <Fields owner={owner} clients={clients} clientFailure={clientFailure} value={snapshot} change={setSnapshot} tab={tab} images={branding.images} catalogue={catalogue}
                busy={busy} removed={id => setCatalogue(items => items.filter(item => item.id !== id))} upload={(file, kind) => void run(async () => {
                  const asset = await createAsset(file, kind);
                  setCatalogue(items => [...items, asset]);
                  draft.change(current => ({ ...current, snapshot: changeBranding(current.snapshot, kind, asset.id) }));
                }, 'Branding asset uploaded.')} />
            </fieldset>
            {tab === 'design' && <PresetPanel values={brandPresets} busy={busy} apply={applyPreset} save={name => void run(
              () => savePreset(name, snapshotSchema.parse(snapshot)), 'Brand preset saved.'
            )} remove={async preset => {
              await presets.delete(preset.id); setBrandPresets(items => items.filter(item => item.id !== preset.id));
              setNotice('Brand preset deleted.');
            }} />}
          </>)}
        </div>)}
        </div>
      </section>
      <div id="workspace-pane-panel-preview" className="preview-panel" data-guide="preview">
        {validated && !validated.success && <p className="notice error" role="alert">{errorText(validated.error)}</p>}
        {!!blankPages.length && <p className="notice error" role="alert">Blank PDF pages: {blankPages.join(', ')}</p>}
        <PdfViewer blob={preview.shown?.blob} pending={preview.pending && !branding.error} error={branding.error || preview.error} />
      </div>
    </div>
    {dialog === 'import' && <ImportDialog invoiceId={invoiceId} snapshot={snapshot} close={() => setDialog()} apply={(value, importedAssets) => {
      setCatalogue(items => [...items.filter(item => !importedAssets.some(asset => asset.id === item.id)), ...importedAssets]);
      setSnapshot(value); setNotice('Reviewed fields applied to the draft.');
    }} />}
    {dialog === 'status' && <StatusDialog
      name={state.draft.name || 'Untitled document'}
      currentStatus={snapshot.metadata.status}
      busy={busy || draft.saving}
      error={failure}
      clearError={() => setFailure('')}
      close={() => setDialog()}
      onSave={nextStatus => run(async () => {
        await draft.applyAndSave(current => ({
          ...current,
          snapshot: { ...current.snapshot, metadata: { ...current.snapshot.metadata, status: nextStatus } },
        }));
        setDialog();
      }, 'Document status updated.')}
    />}
    {dialog === 'history' && <HistoryDialog owner={owner} record={state.record} current={snapshot}
      close={() => setDialog()} restored={record => draft.accept(record)} />}
    {dialog === 'export' && <ExportDialog invoiceId={invoiceId} name={state.draft.name}
      beforeExport={draft.save} snapshot={validated?.data} images={branding.images} ready={branding.ready} close={() => setDialog()} />}
    {dialog === 'conflict' && draft.conflict && <Dialog title="Resolve save conflict" close={() => setDialog()} busy={busy}>
      <div className="stack">
        <p>The server has version {draft.conflict.version} of {draft.conflict.name}.</p>
        <button onClick={() => { if (draft.conflict) draft.accept(draft.conflict, true); setDialog(); }}>
          Keep my edits and review before saving</button>
        <button onClick={() => { if (draft.conflict) draft.accept(draft.conflict); setDialog(); }}>Load latest version</button>
        <button onClick={() => void run(async () => {
          const copy = await invoices.create(draftSchema.parse({ ...state.draft, archived: false,
            name: state.draft.name.slice(0, 145) + ' copy' } satisfies Draft));
          navigate('/invoices/' + copy.id);
        })}>Save my edits as a copy</button>
        <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
      </div>
    </Dialog>}
    {dialog === 'delete' && <DeleteDialog name={state.record.name}
      unavailableReason={process.env.REACT_APP_TRASH_ENABLED!=='true' ? 'Your bill has been kept. Recoverable Trash is temporarily unavailable while the update finishes. Please try again after the update.' : undefined}
      reversible pendingLabel="Moving…" title="Move bill to Trash" confirmLabel="Move to Trash" description="You can restore this bill from Trash for 30 days. After that it cannot be recovered from Trash."
      close={() => setDialog()} busy={busy} error={failure} clearError={() => setFailure('')}
      onConfirm={() => run(async () => {
        await invoices.delete(invoiceId, state.record.version);
        try { localStorage.removeItem(draftKey(owner, invoiceId)); } catch { /* Browser storage is optional. */ }
        navigate('/dashboard');
      })} />}
  </main>;
}

export function PresetPanel({ values, busy, apply, save, remove }: {
  values: Preset[]; busy: boolean; apply: (value: Preset) => void; save: (name: string) => void; remove: (value: Preset) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<Preset>();
  const [deleteError, setDeleteError] = useState('');
  return <details open><summary>Brand presets</summary>
    <div className="stack">
      <form className="field-grid" onSubmit={event => { event.preventDefault(); if (name.trim()) save(name.trim()); }}>
        <label>Preset name<input maxLength={150} value={name} onChange={event => setName(event.target.value)} /></label>
        <button disabled={busy || !name.trim()}>Save brand preset</button>
      </form>
      {values.map(item => <div className="attachment" key={item.id}><strong>{item.name}</strong><div className="actions">
        <button type="button" disabled={busy} onClick={() => apply(item)}>Apply</button>
        <button type="button" disabled={busy} aria-label={'Delete preset ' + item.name} onClick={() => { setDeleteError(''); setRemoving(item); }}>Delete</button>
      </div></div>)}
      {removing && <DeleteDialog title="Delete brand preset" name={removing.name} confirmLabel="Delete preset"
        description="The saved preset will be removed. Documents that already use it will keep their current settings."
        busy={busy} close={() => setRemoving(undefined)} error={deleteError} clearError={() => setDeleteError('')}
        onConfirm={async () => {
          setDeleteError('');
          try { await remove(removing); setRemoving(undefined); }
          catch (error) { setDeleteError(errorText(error)); }
        }} />}
    </div>
  </details>;
}
