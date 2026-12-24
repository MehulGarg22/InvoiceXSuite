import { PageLoading } from './ContentLoading';
import { useAutosave } from './useAutosave';
import { useTimedMessage } from './useTimedMessage';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Menu, MenuButton, MenuHeading, MenuItem, MenuItems, MenuSection } from '@headlessui/react';
import { Check, ChevronDown, Copy, Download, Eye, FileInput, FileText, History, Image, ListChecks, Minus, Move, Paintbrush, PencilLine, Plus, Redo2, RotateCcw, Save, SlidersHorizontal, Table2, Trash2, Undo2 } from 'lucide-react';
import { assetFields, designSchema, draftSchema, snapshotSchema, type Asset, type AssetKind, type Draft, type Preset, type Snapshot } from '../../models/invoice';
import { assets, createAsset, errorText, invoices, presets } from '../../services/api';
import { envelopeSenderPresetName } from '../../models/invoice';
import { useBranding } from './branding';
import { useSavedClients } from './clientDirectory';
import { Checks } from './Checks';
import { DeleteDialog, Dialog, Notice, Status, StatusDialog } from './Controls';
import { ExportDialog } from './ExportDialog';
import { BrandAssetControls, changeBranding, Fields, kinds, type AssetControlsProps } from './Fields';
import { DocumentCanvas } from './DocumentCanvas';
import { BillDetails, BillNumberField, useCompactBillHeader } from './BillDetails';
import { BillLayoutEditor } from './BillLayout';
import { profiles, resetTemplateLayout } from './documentLayout';
import { cloudLayoutEnabled, writeLocalLayout } from '../../services/layoutWire';
import { fontOnDevice, rememberFont } from '../../services/fontWire';
import { InlineText } from './InlineText';
import { HistoryDialog } from './HistoryDialog';
import { ImportDialog } from './ImportDialog';
import { PdfViewer, usePreview } from './preview';
import { draftKey, useDraftWorkspace } from './useDraftWorkspace';
import { templateNames, useWorkspace } from './Workspace';

const tools = [
  {value:'design',label:'Style & Template',Icon:Paintbrush},
  {value:'options',label:'Page options',Icon:Table2},
  {value:'branding',label:'Logo & Stamp',Icon:Image},
  {value:'checks',label:'Check Bill',Icon:ListChecks},
] as const;
type Inspector = (typeof tools)[number]['value'];
const editorDialogs = ['import', 'export', 'history', 'status', 'conflict', 'delete'] as const;
type EditorDialog = (typeof editorDialogs)[number];

export function InvoiceEditor() {
  const { invoiceId = '' } = useParams();
  const { owner } = useWorkspace();
  return <Editor key={draftKey(owner, invoiceId)} invoiceId={invoiceId} owner={owner} />;
}

function Editor({ invoiceId, owner }: { invoiceId: string; owner: string }) {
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
  const [inspector, setInspector] = useState<Inspector>();
  const [assetKind, setAssetKind] = useState<AssetKind>();
  const [showPdf, setShowPdf] = useState(false);
  const compactHeader = useCompactBillHeader();
  const [editorZoom,setEditorZoom] = useState('fit');
  const [layoutMode,setLayoutMode] = useState(false);
  const editorArea = useRef<HTMLDivElement>(null);
  const actionDock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = editorArea.current, dock = actionDock.current;
    const editor = area?.parentElement;
    if (!area || !dock || !editor) return;
    function clearActionDock() {
      if (!area || !dock || !editor) return;
      const areaBounds = area.getBoundingClientRect(), dockBounds = dock.getBoundingClientRect();
      const beside = window.matchMedia('(min-width:601px) and (max-height:570px)').matches;
      const clearance = beside ? Math.max(0,areaBounds.right - dockBounds.left + 6)
        : Math.max(0,areaBounds.bottom - dockBounds.top + 6);
      editor.style.setProperty('--bill-scroll-clearance',(beside ? 0 : clearance) + 'px');
      editor.style.setProperty('--bill-dock-side',(beside ? clearance : 0) + 'px');
    }
    const observer = new ResizeObserver(clearActionDock);
    observer.observe(area); observer.observe(dock);
    window.addEventListener('resize',clearActionDock);
    clearActionDock();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize',clearActionDock);
      editor.style.removeProperty('--bill-scroll-clearance');
      editor.style.removeProperty('--bill-dock-side');
    };
  }, [opened,showPdf]);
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
      if (items.status === 'fulfilled') setBrandPresets(items.value.filter(preset=>preset.name!==envelopeSenderPresetName)
        .map(preset=>fontOnDevice(preset,owner,'preset',preset.id)));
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
  const finalPreview = preview.shown?.snapshot === validated?.data ? preview.shown : undefined;
  const blankPages = finalPreview?.blankPages ?? [];
  const pageStatus = validated && !validated.success ? 'Review bill details' : branding.error || preview.error ? 'PDF preview unavailable'
    : !finalPreview ? 'Updating PDF' : blankPages.length ? 'Check blank PDF pages'
    : finalPreview.pageCount + (finalPreview.pageCount === 1 ? ' PDF page' : ' PDF pages');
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
    rememberFont(owner,'preset',result.id,s.design.font);
    setBrandPresets(items => [...items, fontOnDevice(result,owner,'preset',result.id)]);
  }
  function applyPreset(preset: Preset) {
    draft.change(current => {
      let next: typeof current.snapshot = { ...current.snapshot, template: preset.template, design: {...preset.design,
          blockLayouts:preset.design.blockLayouts ? {...current.snapshot.design.blockLayouts,...preset.design.blockLayouts} : current.snapshot.design.blockLayouts},
        issuer: preset.issuer ?? current.snapshot.issuer,
        columns: preset.columns, columnLabels: preset.columnLabels, fields: preset.fields,
        logoSize: preset.logoSize, signatureSize: preset.signatureSize, stampSize: preset.stampSize };
      for (const kind of kinds) next = changeBranding(next, kind, preset[assetFields[kind]]);
      return { ...current, snapshot: next };
    });
    setNotice('Brand preset applied.');
  }
  function copyLocalDesign(id: string, source: Snapshot) {
    rememberFont(owner,'invoice',id,source.design.font);
    try {
      if (!cloudLayoutEnabled && source.design.blockLayouts) writeLocalLayout(owner,id,source.design.blockLayouts);
    } catch { setFailure('The copy was saved, but this browser could not store its local formatting.'); }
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
  const assetControls: AssetControlsProps = {
    value:snapshot, change:setSnapshot, images:branding.images, catalogue, busy,
    removed:id => setCatalogue(items => items.filter(item => item.id !== id)),
    upload:(file,kind) => void run(async () => {
      const asset = await createAsset(file,kind);
      setCatalogue(items => [...items,asset]);
      draft.change(current => ({...current,snapshot:changeBranding(current.snapshot,kind,asset.id)}));
    }, 'Branding asset uploaded.'),
  };
  const {fontScale}=snapshot.design;
  const fontScales=[...new Set([85,90,95,100,105,110,115,120,fontScale])].sort((a,b)=>a-b);
  const updateDesign=(patch:Partial<Snapshot['design']>)=>setSnapshot({...snapshot,design:{...snapshot.design,...patch}});
  const status = draft.saving ? 'Saving…' : busy ? 'Working…' : draft.conflict ? 'Save conflict' : draft.offline ? 'Offline • edits stored locally'
    : draft.dirty ? 'Unsaved changes' : 'Saved';
  return <main className="page editor" data-bill-view={showPdf ? "preview" : "edit"} id="main" tabIndex={-1} onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!busy && !dialog && !inspector && !assetKind) save();
    }
  }}>
    <header className="bill-editor-toolbar" role="group" aria-label="Bill toolbar">
      <div className="bill-editor-heading">
        <div className="bill-editor-identity">
          <span className="bill-editor-icon"><FileText size={20} aria-hidden="true" /></span>
          <h1 aria-label={state.draft.name || 'Untitled document'}>
            <InlineText label="Document name" value={state.draft.name} title={state.draft.name} wrap="off" maxLength={150} disabled={busy}
              placeholder="Untitled document" change={name=>draft.change(current=>({...current,name}))} />
          </h1>
          {!showPdf&&!compactHeader&&<BillNumberField value={snapshot} change={setSnapshot} busy={busy} />}
          <div className="bill-editor-state">
            <span className="document-status-pair">
              <Status value={snapshot.metadata.status} />
              <span className="save-state nd-tabular-nums muted" title="Unsaved changes are automatically saved every two minutes while online."
                data-state={draft.dirty || draft.conflict || draft.offline ? 'pending' : 'saved'} role="status">{status}</span>
            </span>
            <span className="bill-page-status" role="status" data-warning={!!blankPages.length}>{pageStatus}</span>
          </div>
        </div>
        <Menu as="div" className="bill-options">
          <MenuButton id="bill-more-options" type="button">More options <ChevronDown size={16} aria-hidden="true" /></MenuButton>
          <MenuItems modal={false} anchor="bottom end" className="bill-options-menu">
            <MenuSection>
              <MenuHeading>Customize &amp; check</MenuHeading>
              {tools.map(({value,label,Icon})=><MenuItem key={value} disabled={busy}>
                <button type="button" aria-haspopup="dialog" onClick={()=>setInspector(value)}><Icon size={16} aria-hidden="true" />{label}</button>
              </MenuItem>)}
              {layoutMode&&<MenuItem disabled={busy}>
                <button type="button" onClick={()=>setSnapshot(resetTemplateLayout(snapshot))}>
                  <RotateCcw size={16} aria-hidden="true" />Reset layout
                </button>
              </MenuItem>}
            </MenuSection>
            <MenuSection>
              <MenuHeading>Document actions</MenuHeading>
              <MenuItem disabled={busy}><button type="button" aria-haspopup="dialog" onClick={()=>setDialog('import')}>
                <FileInput size={16} aria-hidden="true" />Import
              </button></MenuItem>
              <MenuItem disabled={busy}><button type="button" aria-haspopup="dialog" onClick={()=>{setFailure('');setDialog('status');}}>
                <SlidersHorizontal size={16} aria-hidden="true" />Status
              </button></MenuItem>
              <MenuItem disabled={busy}><button type="button" aria-haspopup="dialog" onClick={()=>setDialog('history')}>
                <History size={16} aria-hidden="true" />History
              </button></MenuItem>
              <MenuItem disabled={busy}><button type="button" title="Duplicate saved document" onClick={()=>void run(async ()=>{
                const copy=await invoices.duplicate(invoiceId);
                copyLocalDesign(copy.id,state.record.snapshot);
                navigate('/invoices/'+copy.id);
              })}><Copy size={16} aria-hidden="true" />Duplicate</button></MenuItem>
              <MenuItem disabled={busy || draft.saving}><button type="button" className="danger" aria-haspopup="dialog" onClick={()=>setDialog('delete')}>
                <Trash2 size={16} aria-hidden="true" />Move to Trash
              </button></MenuItem>
            </MenuSection>
          </MenuItems>
        </Menu>
      </div>
      <div className="bill-editor-controls">
        <div className="bill-editor-undo" role="group" aria-label="Edit history">
          <button type="button" className="icon" aria-label="Undo" title="Undo" disabled={busy || !state.past.length} onClick={draft.undo}>
            <Undo2 size={18} aria-hidden="true" />
          </button>
          <button type="button" className="icon" aria-label="Redo" title="Redo" disabled={busy || !state.future.length} onClick={draft.redo}>
            <Redo2 size={18} aria-hidden="true" />
          </button>
        </div>
        {!showPdf&&<div className="bill-format-tools" role="group" aria-label="Bill formatting">
          <select data-bill-inline aria-label="Editor zoom" title="Editor zoom" value={editorZoom}
            onChange={event=>setEditorZoom(event.target.value)}>
            <option value="fit">Fit width</option>
            <option value="0.75">75%</option>
            <option value="1">100%</option>
            <option value="1.25">125%</option>
            <option value="1.5">150%</option>
          </select>
          <select data-bill-inline aria-label="Bill font" title="Bill font" value={snapshot.design.font} disabled={busy}
            onChange={event=>updateDesign({font:designSchema.shape.font.parse(event.target.value)})}>
            {designSchema.shape.font.unwrap().options.map(font=><option key={font}>{font}</option>)}
          </select>
          <div className="bill-font-size" role="group" aria-label="Bill text size">
            <button type="button" title="Decrease bill font size" aria-label="Decrease bill font size"
              disabled={busy||fontScale<=85} onClick={()=>updateDesign({fontScale:Math.max(85,fontScale-5)})}><Minus size={16} aria-hidden="true" /></button>
            <select data-bill-inline aria-label="Bill font size" title="Bill body font size" value={fontScale} disabled={busy}
              onChange={event=>updateDesign({fontScale:Number(event.target.value)})}>
              {fontScales.map(scale=><option key={scale} value={scale}>{profiles[snapshot.template].size*scale/100} pt</option>)}
            </select>
            <button type="button" title="Increase bill font size" aria-label="Increase bill font size"
              disabled={busy||fontScale>=120} onClick={()=>updateDesign({fontScale:Math.min(120,fontScale+5)})}><Plus size={16} aria-hidden="true" /></button>
          </div>
        </div>}
        {!showPdf&&<>
          <button type="button" className="bill-layout-toggle" aria-pressed={layoutMode} disabled={busy}
            onClick={()=>setLayoutMode(value=>!value)}>
            {layoutMode?<Check size={16} aria-hidden="true" />:<Move size={16} aria-hidden="true" />}
            {layoutMode?'Done':'Edit Layout'}
          </button>
          <BillDetails value={snapshot} change={setSnapshot} busy={busy} compact={compactHeader} />
        </>}
      </div>
    </header>
    {!dialog && !inspector && !assetKind && (failure || draft.failure || notice || draft.notice) && (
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
    {draft.conflict && <div className="notice error conflict" role="alert">
      <span>This document changed elsewhere. Your edits are still available.</span>
      <button onClick={() => setDialog('conflict')}>Resolve conflict</button>
    </div>}
    <div ref={editorArea} id="bill-editor-workspace" className="bill-editor-workspace">
      <div className="bill-sheet-scroll" hidden={showPdf} data-fixed-zoom={editorZoom!=='fit' ? '' : undefined}
        style={editorZoom!=='fit' ? {'--bill-editor-zoom':editorZoom} as CSSProperties : undefined}>
        <Notice message={branding.error ?? ''} kind="error" />
        <fieldset disabled={busy} className="bill-sheet-fields">
          <BillLayoutEditor enabled={layoutMode&&!showPdf} snapshot={snapshot} change={setSnapshot}>
            <DocumentCanvas owner={owner} clients={clients} clientFailure={clientFailure} value={snapshot} change={setSnapshot}
              images={branding.images} editBranding={setAssetKind} layoutMode={layoutMode&&!showPdf}
              onClientNotice={(message,kind)=>{ if(kind==='error') setFailure(message); else setNotice(message); }} />
          </BillLayoutEditor>
        </fieldset>
      </div>
      {showPdf && <section className="preview-panel bill-pdf-preview" aria-label="Generated PDF">
        {validated && !validated.success && <p className="notice error" role="alert">{errorText(validated.error)}</p>}
        {!!blankPages.length && <p className="notice error" role="alert">Blank PDF pages: {blankPages.join(', ')}</p>}
        <PdfViewer blob={finalPreview?.blob} pending={preview.pending && !branding.error} error={branding.error || preview.error} />
      </section>}
    </div>
    <div ref={actionDock} className="floating-editor-actions" role="region" aria-label="Bill actions">
      <button type="button" id="workspace-pane-tab-preview" data-guide="preview" className="floating-action-btn"
        aria-controls="bill-editor-workspace" aria-pressed={showPdf} onClick={()=>{setShowPdf(value=>!value);setLayoutMode(false);}}>
        {showPdf?<PencilLine size={17} aria-hidden="true" />:<Eye size={17} aria-hidden="true" />}
        <span>{showPdf?'Edit Bill':'Preview PDF'}</span>
      </button>
      <button type="button" className="primary floating-action-btn" disabled={busy || draft.saving} aria-busy={draft.saving} onClick={save}>
        <Save size={17} /><span>Save</span>
      </button>
      <button type="button" className="floating-action-btn" disabled={busy} onClick={() => void openExport()}>
        <Download size={17} /><span>Export</span>
      </button>
    </div>
    {inspector && <Dialog title={tools.find(tool => tool.value === inspector)!.label}
      close={() => setInspector(undefined)} busy={busy} className="bill-inspector">
      {inspector === 'checks' ? <Checks snapshot={snapshot} blankPages={blankPages} /> : <>
        <fieldset className="editor-form stack" disabled={busy}><Fields {...assetControls} tab={inspector} /></fieldset>
        {inspector === 'design' && <PresetPanel values={brandPresets} busy={busy} apply={applyPreset}
          save={name => void run(() => savePreset(name,snapshotSchema.parse(snapshot)), 'Brand preset saved.')}
          remove={async preset => {
            await presets.delete(preset.id);
            setBrandPresets(items => items.filter(item => item.id !== preset.id));
            rememberFont(owner,'preset',preset.id);
            setNotice('Brand preset deleted.');
          }} />}
      </>}
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
    </Dialog>}
    {assetKind && <Dialog title={'Edit ' + assetKind} close={() => setAssetKind(undefined)} busy={busy} className="bill-inspector">
      <fieldset className="editor-form" disabled={busy}><BrandAssetControls {...assetControls} kind={assetKind} /></fieldset>
      <Notice message={failure} kind="error" onDismiss={() => setFailure('')} />
    </Dialog>}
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
      close={() => setDialog()} restored={record => draft.accept(record,false,false)} />}
    {dialog === 'export' && <ExportDialog invoiceId={invoiceId} name={state.draft.name}
      beforeExport={draft.save} preview={finalPreview} snapshot={validated?.data} images={branding.images} ready={branding.ready} close={() => setDialog()} />}
    {dialog === 'conflict' && draft.conflict && <Dialog title="Resolve save conflict" close={() => setDialog()} busy={busy}>
      <div className="stack">
        <p>The server has version {draft.conflict.version} of {draft.conflict.name}.</p>
        <button onClick={() => { if (draft.conflict) draft.accept(draft.conflict, true); setDialog(); }}>
          Keep my edits and review before saving</button>
        <button onClick={() => { if (draft.conflict) draft.accept(draft.conflict); setDialog(); }}>Load latest version</button>
        <button onClick={() => void run(async () => {
          const copy = await invoices.create(draftSchema.parse({ ...state.draft, archived: false,
            name: state.draft.name.slice(0, 145) + ' copy' } satisfies Draft));
          copyLocalDesign(copy.id,state.draft.snapshot);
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
