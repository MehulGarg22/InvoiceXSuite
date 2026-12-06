import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, CloudDownload, Download, FileClock, FilePlus2, FileText, LayoutGrid, List, Plus, Search, Upload } from 'lucide-react';
import { all, api, ApiError, downloadBlob, errorText, fileDownload, uploadOriginal } from '../../services/api';
import { TemplateThumbnail } from './design';
import { HistoryDialog } from './history';
import { draftOf, type Export, type Resume, type TemplateId } from '../../models/resume';
import { newDraft, templateFor, templates } from './templates';
import { BackupDialog, ImportDialog } from './transfer';
import { Dialog, SelectField, TextField } from './ui';
import { Header, type AppData } from './WorkspaceLayout';
import { createResume, editableCopy } from './resumeActions';

const formatDate = (time: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(time));
export function Dashboard({ data }: { data: AppData }) {
  const { resumes, reload, settings, updateSettings } = data;
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'updated' | 'created' | 'name'>('updated');
  const [archived, setArchived] = useState(false);
  const [modal, setModal] = useState<'create' | 'import' | 'backup' | ''>('');
  const [history, setHistory] = useState<Resume>();
  const [edit, setEdit] = useState<{ kind: 'rename' | 'duplicate'; resume: Resume; name: string }>();
  const [template, setTemplate] = useState<TemplateId>('classic');
  const [name, setName] = useState('');
  const [files, setFiles] = useState<Export[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    all<Export>('/backup/exports').then(result => {
      if (alive) setFiles(result.filter(item => item.status === 'complete').sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }).catch(error => { if (alive) setError(errorText(error)); });
    return () => { alive = false; };
  }, [resumes, history]);
  const work = async (action: () => Promise<void>) => {
    setBusy(true); setNotice(''); setError('');
    try { await action(); } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  const open = (resume: Resume) => navigate('/resume/' + resume.id);
  const rows = resumes.filter(resume => resume.archived === archived && [resume.name, resume.targetCompany, resume.targetRole].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  rows.sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'created' ? b.createdAt.localeCompare(a.createdAt) : b.updatedAt.localeCompare(a.updatedAt));
  return <><Header data={data} /><main className="dashboard">
    <section className="dashboard-intro">
      <div><h1>Your resumes</h1><p className="muted">Create a master resume and tailor copies for individual roles.</p></div>
      <div className="flex wrap gap">
        <button onClick={() => setModal('import')}><Upload /> Import resume</button>
        <button className="primary" onClick={() => { setName(''); setTemplate('classic'); setModal('create'); }}><Plus /> New resume</button>
      </div>
    </section>
    <section aria-label="Resume library">
      <div className="library-toolbar">
        <div className="tabs filter-tabs">
          <button aria-pressed={!archived} onClick={() => setArchived(false)}>Active <span>{resumes.filter(item => !item.archived).length}</span></button>
          <button aria-pressed={archived} onClick={() => setArchived(true)}>Archived <span>{resumes.filter(item => item.archived).length}</span></button>
        </div>
        <div className="library-actions">
          <label className="search-field"><Search /><span className="sr-only">Search resumes</span><input value={query} placeholder="Search resumes" onChange={event => setQuery(event.target.value)} /></label>
          <select aria-label="Sort resumes" value={sort} onChange={event => setSort(event.target.value as typeof sort)}>
            <option value="updated">Last modified</option><option value="created">Recently created</option><option value="name">Name A–Z</option>
          </select>
          <div className="view-buttons">
            <button className="icon" aria-label="Card view" aria-pressed={settings.layout === 'grid'} onClick={() => void work(() => updateSettings({ ...settings, layout: 'grid' }))}><LayoutGrid /></button>
            <button className="icon" aria-label="List view" aria-pressed={settings.layout === 'list'} onClick={() => void work(() => updateSettings({ ...settings, layout: 'list' }))}><List /></button>
          </div>
        </div>
      </div>
      {error && !edit && <p className="notice error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {rows.length === 0 ? <section className="empty-library">
        <div className="empty-icon"><FileText /></div>
        <h2>{query ? 'No matching resumes' : archived ? 'No archived resumes' : 'Start your first resume'}</h2>
        {!query && !archived && <button onClick={() => { setName(''); setTemplate('classic'); setModal('create'); }}><FilePlus2 /> Create blank resume</button>}
      </section> : <div className={settings.layout === 'grid' ? 'resume-grid' : 'resume-list'}>
        {rows.map(resume => {
          const latest = files.find(file => file.resumeId === resume.id);
          const target = [resume.targetRole, resume.targetCompany].filter(Boolean).join(' · ');
          return <article className="resume-card" key={resume.id}>
            <button className="card-link" onClick={() => open(resume)}>
              <TemplateThumbnail id={resume.snapshot.template} />
              <span className="card-text"><strong>{resume.name}</strong><small>{target || templateFor(resume.snapshot.template).name}</small>
                <small className="muted">Edited {formatDate(resume.updatedAt)}{latest ? ' · PDF ' + formatDate(latest.createdAt) : ''}</small></span>
            </button>
            <div className="card-actions">
              <button className="icon" aria-label={'View history for ' + resume.name} title="History" onClick={() => setHistory(resume)}><FileClock /></button>
              <button className="icon" aria-label={'Download latest PDF for ' + resume.name} title="Download latest PDF" disabled={busy || !latest} onClick={() => void work(async () => {
                if (latest) downloadBlob(await fileDownload('/resumes/' + resume.id + '/exports/' + latest.id + '/download'), latest.filename);
              })}><Download /></button>
              <details className="card-menu"><summary aria-label={'More actions for ' + resume.name}>More</summary>
                <div className="menu-popup">
                  <button onClick={() => setEdit({ kind: 'rename', resume, name: resume.name })}>Rename</button>
                  <button onClick={() => setEdit({ kind: 'duplicate', resume, name: resume.name + ' copy' })}>Duplicate</button>
                  <button disabled={busy} onClick={() => void work(async () => {
                    await api('/resumes/' + resume.id, 'PUT', { version: resume.version, draft: { ...draftOf(resume), archived: !resume.archived } });
                    await reload(); setNotice(resume.archived ? 'Resume restored.' : 'Resume archived.');
                  })}><Archive /> {resume.archived ? 'Restore' : 'Archive'}</button>
                  <button className="danger" onClick={() => {
                    if (confirm('Permanently delete this resume and its saved revisions, PDFs, and original files?')) void work(async () => {
                      await api('/resumes/' + resume.id + '?cascade=true', 'DELETE'); await reload();
                    });
                  }}>Delete</button>
                </div>
              </details>
            </div>
          </article>;
        })}
      </div>}
    </section>
    <footer className="library-footer"><button className="quiet" onClick={() => setModal('backup')}><CloudDownload /> Backup and restore</button></footer>
  </main>
  {modal === 'create' && <Dialog title="Create a resume" close={() => setModal('')}>
    <TextField label="Resume name" value={name} change={setName} hint="You can rename it later." />
    <SelectField label="Template" value={template} options={templates.map(template => ({ value: template.id, label: template.name }))} change={setTemplate} />
    <button className="primary" disabled={busy} onClick={() => void work(async () => {
      const resume = await createResume({ ...newDraft(template), name: name.trim() || 'Untitled resume' }); await reload(); open(resume);
    })}><Plus /> Create resume</button>
    {error && <p className="notice error" role="alert">{error}</p>}
  </Dialog>}
  {modal === 'import' && <ImportDialog close={() => setModal('')} apply={async (content, _replace, source, resumeId) => {
    const draft = newDraft();
    const imported = { ...draft, name: 'Imported resume', snapshot: { ...draft.snapshot, content: { ...draft.snapshot.content, ...content } } };
    const resume = await createResume(imported, resumeId).catch(async error => {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      const saved = await api<Resume>('/resumes/' + resumeId);
      return api<Resume>('/resumes/' + resumeId, 'PUT', { version: saved.version, draft: imported });
    });
    if (source) await uploadOriginal(resume.id, source.file, source.id);
    await reload(); open(resume);
  }} />}
  {modal === 'backup' && <BackupDialog close={() => setModal('')} restored={() => void reload()} />}
  {history && <HistoryDialog resume={history} current={history.snapshot} close={() => setHistory(undefined)} restore={async revision => {
    await api('/resumes/' + history.id + '/revisions/' + revision.id + '/restore?version=' + history.version, 'POST');
    await reload(); setNotice('Revision restored as the working draft.');
  }} branch={async revision => {
    const resume = await editableCopy(history, revision.snapshot, history.name + ' variant', true); await reload(); open(resume);
  }} />}
  {edit && <Dialog title={edit.kind === 'rename' ? 'Rename resume' : 'Duplicate resume'} close={() => setEdit(undefined)}>
    <TextField label="Resume name" value={edit.name} change={name => setEdit({ ...edit, name })} />
    <button className="primary" disabled={busy || !edit.name.trim()} onClick={() => void work(async () => {
      if (edit.kind === 'rename') {
        await api('/resumes/' + edit.resume.id, 'PUT', { version: edit.resume.version, draft: { ...draftOf(edit.resume), name: edit.name.trim() } });
        await reload(); setEdit(undefined);
      } else {
        const resume = await editableCopy(edit.resume, edit.resume.snapshot, edit.name.trim(), false); await reload(); open(resume);
      }
    })}>{edit.kind === 'rename' ? 'Save name' : 'Create copy'}</button>
    {error && <p className="notice error" role="alert">{error}</p>}
  </Dialog>}
  </>;
}

