import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, Download, FileClock, Plus, Redo2, Save, Undo2, Upload } from 'lucide-react';
import { api, development, errorText, uploadOriginal } from '../../services/api';
import { ContentEditor } from './content';
import { DesignEditor } from './design';
import { CopyDialog, ExportDialog, HistoryDialog, photoData, RevisionDialog, saveRevision } from './history';
import type { Content, Draft, Resume, Snapshot } from '../../models/resume';
import { PdfViewer, usePreview } from './preview';
import { checks } from './quality';
import { ImportDialog } from './transfer';
import { Dialog, TextField } from './ui';
import { useAuth } from '../loginAuth/authContext';
import { useDraft } from './useDraft';
import { Screen, Header, type AppData } from './WorkspaceLayout';
import { editableCopy } from './resumeActions';

export function EditorRoute({ data }: { data: AppData }) {
  const { resumeId } = useParams();
  const [state, setState] = useState<{ resume?: Resume; error?: string }>({});
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    setState({});
    api<Resume>('/resumes/' + resumeId).then(resume => { if (active) setState({ resume }); })
      .catch(error => { if (active) setState({ error: errorText(error) }); });
    return () => { active = false; };
  }, [resumeId]);
  if (!state.resume) return <Screen title={state.error || 'Opening resume…'}><button onClick={() => navigate('/dashboard')}>Back to resumes</button></Screen>;
  return <Editor key={state.resume.id} initial={state.resume} data={data} />;
}
function Editor({ initial, data }: { initial: Resume; data: AppData }) {
  const navigate = useNavigate();
  const { reauthenticate } = useAuth();
  const state = useDraft(initial, data.owner);
  const { draft } = state;
  const [tab, setTab] = useState<'content' | 'design' | 'quality'>('content');
  const [mobile, setMobile] = useState<'editor' | 'preview'>('editor');
  const [modal, setModal] = useState<'revision' | 'history' | 'download' | 'copy' | 'import' | 'variant' | ''>('');
  const [photo, setPhoto] = useState<{ id: string; url?: string; error?: string }>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const { snapshot } = draft;
  const photoId = snapshot.design.header.photo !== 'none' && !snapshot.content.hiddenFields.includes('photo') ? snapshot.content.photoId : null;
  useEffect(() => {
    let active = true;
    if (photoId) photoData(snapshot).then(url => { if (active) setPhoto({ id: photoId, url }); }).catch(error => {
      if (active) setPhoto({ id: photoId, error: errorText(error) });
    });
    return () => { active = false; };
  }, [photoId]);
  const matchingPhoto = photo?.id === photoId ? photo : undefined;
  const preview = usePreview(snapshot, matchingPhoto?.url, !photoId || Boolean(matchingPhoto?.url));
  const renderError = matchingPhoto?.error || preview.error;
  const issues = checks(snapshot, preview.shown, renderError);
  const group = draft.masterId ?? initial.id;
  const variants = data.resumes.filter(resume => resume.id === group || resume.masterId === group);
  const updateSnapshot = (snapshot: Snapshot) => state.change({ ...draft, snapshot });
  const back = async (destination: string) => {
    if (state.dirty()) {
      try { await state.save(); }
      catch { if (!confirm('Your changes are in this browser’s draft recovery. Leave the editor?')) return; }
    }
    void data.reload().catch(() => undefined);
    navigate(destination);
  };
  const capture = async () => {
    const image = photoId ? matchingPhoto?.url ?? await photoData(snapshot) : undefined;
    return preview.capture(snapshot, image);
  };
  const patch = (values: Partial<Draft>) => state.change({ ...draft, ...values });
  return <>
    <Header data={data} />
    <main className="editor-shell">
      <div className="editor-toolbar">
        <div className="editor-identity">
          <button className="icon" title="Back to resumes" aria-label="Back to resumes" onClick={() => void back('/dashboard')}><ArrowLeft /></button>
          <input className="resume-name" aria-label="Resume name" maxLength={300} value={draft.name} onChange={event => patch({ name: event.target.value })} />
          <select aria-label="Switch resume variant" value={initial.id} onChange={event => void back('/resume/' + event.target.value)}>
            {variants.map(resume => <option key={resume.id} value={resume.id}>{resume.id === group ? 'Master · ' : ''}{resume.name}</option>)}
            {!variants.some(item => item.id === initial.id) && <option value={initial.id}>{draft.name}</option>}
          </select>
        </div>
        <div className="editor-actions">
          <span className={'save-status ' + state.status.toLowerCase()} role="status">{state.status}</span>
          <button className="icon" disabled={!state.past} aria-label="Undo" title="Undo" onClick={state.undo}><Undo2 /></button>
          <button className="icon" disabled={!state.future} aria-label="Redo" title="Redo" onClick={state.redo}><Redo2 /></button>
          <button aria-label="Save draft" title="Save draft" onClick={() => void state.save().catch(error => setError(errorText(error)))}><Save /><span>Save</span></button>
          <button aria-label="Save named revision" title="Save named revision" onClick={() => setModal('revision')}><FileClock /><span>Revision</span></button>
          <button className="primary" onClick={() => setModal('download')}><Download /><span>Download</span></button>
        </div>
      </div>
      {(state.message || error || notice) && <div className="editor-notice">
        <p className={'notice' + (error || state.status === 'Conflict' ? ' error' : '')} role={error || state.status === 'Conflict' ? 'alert' : 'status'}>{state.message || error || notice}</p>
        {!development && /sign in/i.test(state.message || error) && <button onClick={reauthenticate}>Sign in again</button>}
        {state.status === 'Conflict' && <div className="flex wrap gap">
          <button onClick={() => { if (confirm('Replace browser edits with the copy currently saved in the cloud?')) void state.resolve(false).catch(error => setError(errorText(error))); }}>Use cloud draft</button>
          <button onClick={() => { if (confirm('Overwrite the newer cloud draft with your current browser edits?')) void state.resolve(true).catch(error => setError(errorText(error))); }}>Keep my edits</button>
        </div>}
      </div>}
      <div className="mobile-tabs tabs">
        <button aria-pressed={mobile === 'editor'} onClick={() => setMobile('editor')}>Editor</button>
        <button aria-pressed={mobile === 'preview'} onClick={() => setMobile('preview')}>Preview</button>
      </div>
      <div className={'editor-split show-' + mobile}>
        <section className="editor-panel" aria-label="Resume editor">
          <div className="editor-tabs tabs">
            <button aria-pressed={tab === 'content'} onClick={() => setTab('content')}>Content</button>
            <button aria-pressed={tab === 'design'} onClick={() => setTab('design')}>Design</button>
            <button aria-pressed={tab === 'quality'} onClick={() => setTab('quality')}>Checks <span>{issues.length}</span></button>
          </div>
          <div className="editor-scroll panel-stack">
            {tab === 'content' && <>
              <div className="editor-panel-heading"><h1>Resume content</h1>
                <button className="quiet" onClick={() => setModal('import')}><Upload /> Import</button>
              </div>
              <ContentEditor content={snapshot.content} change={content => updateSnapshot({ ...snapshot, content })}
                changePhoto={photoId => state.change(current => ({
                  ...current, snapshot: { ...current.snapshot, content: { ...current.snapshot.content, photoId } },
                }))} />
              <details className="disclosure"><summary>Variant and filing details</summary><div className="detail-body">
                <div className="field-grid">
                  <TextField label="Target role" value={draft.targetRole} change={targetRole => patch({ targetRole })} />
                  <TextField label="Target company" value={draft.targetCompany} change={targetCompany => patch({ targetCompany })} />
                </div>
                <TextField label="Job description" value={draft.jobDescription} change={jobDescription => patch({ jobDescription })} type="textarea" max={4000} />
                <TextField label="Internal notes" value={draft.notes} change={notes => patch({ notes })} type="textarea" max={4000} />
                <TextField label="Preferred PDF filename" value={draft.filename} change={filename => patch({ filename })} />
                <div className="flex wrap gap">
                  <button onClick={() => { setName(draft.name + ' variant'); setModal('variant'); }}><Plus /> Create variant</button>
                  <button onClick={() => setModal('copy')}><Copy /> Copy sections</button>
                  <button onClick={() => setModal('history')}><FileClock /> Open history</button>
                </div>
              </div></details>
              <p className="muted recovery-note">Unsaved edits can be recovered in this browser. Recovery copies may contain personal information and are cleared on sign-out.</p>
            </>}
            {tab === 'design' && <><h1>Resume design</h1><DesignEditor snapshot={snapshot} change={updateSnapshot} resumes={data.resumes.filter(resume => resume.id !== initial.id)} /></>}
            {tab === 'quality' && <>
              <h1>Document checks</h1>
              {issues.length ? <ul className="quality-list">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : <p className="notice">No issues detected in the current draft.</p>}
            </>}
          </div>
        </section>
        <div className="preview-panel"><PdfViewer blob={preview.shown?.blob} pending={preview.pending && !renderError} error={renderError} /></div>
      </div>
    </main>
    {modal === 'download' && <ExportDialog initial={draft.filename || draft.name} capture={capture} save={state.save} resume={initial.id} close={() => setModal('')} />}
    {modal === 'revision' && <RevisionDialog close={() => setModal('')} save={async (name, notes) => {
      await state.save(); await saveRevision(initial.id, snapshot, name, notes); setNotice('Revision saved.');
    }} />}
    {modal === 'history' && <HistoryDialog resume={{ ...initial, ...draft }} current={snapshot} close={() => setModal('')}
      restore={async revision => {
        const latest = await state.save();
        const next = await api<Resume>('/resumes/' + initial.id + '/revisions/' + revision.id + '/restore?version=' + latest.version, 'POST');
        state.replace(next); setNotice('Revision restored as the working draft.');
      }} branch={async revision => {
        const saved = await state.save();
        const branch = await editableCopy(saved, revision.snapshot, saved.name + ' variant', true); await data.reload();
        setModal(''); navigate('/resume/' + branch.id);
      }} />}
    {modal === 'copy' && <CopyDialog resumes={data.resumes.filter(resume => resume.id !== initial.id)} original={snapshot} close={() => setModal('')}
      copy={async (source, selected) => {
        const latest = await state.save();
        state.replace(await api<Resume>('/resumes/' + initial.id + '/copy-sections', 'POST', {
          version: latest.version, sourceId: source.id, sourceVersion: source.version, sectionIds: selected,
        })); setNotice('Sections copied.');
      }} />}
    {modal === 'import' && <ImportDialog existing close={() => setModal('')} apply={async (content: Partial<Content>, replace, source) => {
      const merged = replace ? { ...snapshot.content, ...content } : {
        ...snapshot.content, personal: { ...content.personal, ...Object.fromEntries(Object.entries(snapshot.content.personal).filter(([, value]) => value.trim())) },
        sections: [...snapshot.content.sections, ...(content.sections ?? [])],
      };
      if (merged.sections.length > 40) throw new Error('Remove sections or select fewer before importing.');
      if (source) await uploadOriginal(initial.id, source.file, source.id);
      updateSnapshot({ ...snapshot, content: merged });
    }} />}
    {modal === 'variant' && <Dialog title="Create independent variant" close={() => setModal('')}>
      <TextField label="Variant name" value={name} change={setName} />
      <button className="primary" disabled={!name.trim()} onClick={async () => {
        try {
          const saved = await state.save();
          const variant = await editableCopy(saved, saved.snapshot, name.trim(), true);
          await data.reload(); setModal(''); navigate('/resume/' + variant.id);
        } catch (error) { setError(errorText(error)); }
      }}>Create variant</button>
      {error && <p className="notice error" role="alert">{error}</p>}
    </Dialog>}
  </>;
}

