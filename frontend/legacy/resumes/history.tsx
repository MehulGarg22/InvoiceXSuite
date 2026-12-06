import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Download, FileClock } from 'lucide-react';
import { all, api, downloadBlob, errorText, fileDownload, pdfName, sha256, uploadExport, uploadOriginal } from '../../services/api';
import { id, type Export, type Original, type Resume, type Revision, type Snapshot } from '../../models/resume';
import { PdfViewer, type Capture } from './preview';
import { Dialog, TextField, Toggle } from './ui';

const stamp = (date: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
export async function photoData(snapshot: Snapshot) {
  const content = snapshot.content;
  if (!content.photoId || content.hiddenFields.includes('photo') || snapshot.design.header.photo === 'none') return;
  const blob = await fileDownload('/assets/' + content.photoId + '/download');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The saved photo could not be read.'));
    reader.readAsDataURL(blob);
  });
}
export async function saveRevision(resume: string, snapshot: Snapshot, name: string, notes: string, revisionId = id()) {
  return api<Revision>('/resumes/' + resume + '/revisions', 'POST', { id: revisionId, snapshot, name, notes });
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}';
  return JSON.stringify(value);
}
export function ExportDialog({ initial, capture, save, resume, close }: {
  initial: string; capture: () => Promise<Capture>; save: () => Promise<Resume>; resume: string; close: () => void;
}) {
  const { register, handleSubmit, formState } = useForm({ defaultValues: { name: pdfName(initial), history: true } });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState('');
  const [retry, setRetry] = useState<{ exact: Capture; filename: string; exportId: string; revisionId: string; linked?: string }>();
  const record = async (work: NonNullable<typeof retry>) => {
    await save();
    const path = '/resumes/' + resume + '/revisions';
    if (!work.linked) {
      const revisions = await all<Revision>(path);
      const match = revisions.find(revision => canonical(revision.snapshot) === canonical(work.exact.snapshot));
      work.linked = (match ?? await saveRevision(resume, work.exact.snapshot, 'PDF export', '', work.revisionId)).id;
    }
    await uploadExport(resume, {
      id: work.exportId, revisionId: work.linked, filename: work.filename, label: work.filename,
      pageCount: work.exact.pageCount, checksum: await sha256(work.exact.blob), size: work.exact.blob.size,
      mime: 'application/pdf', templateVersion: work.exact.snapshot.templateVersion, rendererVersion: work.exact.snapshot.rendererVersion,
    }, work.exact.blob);
    setRetry(undefined);
    setStatus('PDF downloaded. A verified copy is saved in PDF history.');
  };
  return <Dialog title="Download resume" close={() => { if (!busy) close(); }}>
    <form className="panel-stack" onSubmit={handleSubmit(async values => {
      setBusy(true); setStatus(''); setProblem('');
      try {
        const exact = await capture();
        const filename = pdfName(values.name);
        downloadBlob(exact.blob, filename);
        setStatus('PDF downloaded.');
        if (values.history) {
          const work = { exact, filename, exportId: id(), revisionId: id() };
          setRetry(work);
          setStatus('PDF downloaded. Saving its exact bytes to history…');
          await record(work);
        } else if (navigator.onLine) {
          await save().catch(() => setStatus('PDF downloaded. The working draft still has unsaved changes.'));
        }
      } catch (error) { setProblem(errorText(error)); } finally { setBusy(false); }
    })}>
      <label className="field">PDF filename<input {...register('name', { required: true, maxLength: 300 })} maxLength={300} /></label>
      {formState.errors.name && <small className="invalid">Enter a filename.</small>}
      <label className="toggle"><input type="checkbox" {...register('history')} /> Save exact PDF to history</label>
      <button className="primary" type="submit" disabled={busy}><Download /> Download PDF</button>
    </form>
    {retry && !busy && <button onClick={async () => {
      setBusy(true); setProblem('');
      try { await record(retry); } catch (error) { setProblem(errorText(error)); } finally { setBusy(false); }
    }}>Retry saving this same PDF</button>}
    {status && <p role="status">{status}</p>}
    {problem && <p className="notice error" role="alert">{problem}</p>}
  </Dialog>;
}

function snapshotChanges(before: unknown, after: unknown, prefix = ''): { path: string; before: unknown; after: unknown }[] {
  if (canonical(before) === canonical(after)) return [];
  if (before && after && typeof before === 'object' && typeof after === 'object' && !Array.isArray(before) && !Array.isArray(after)) {
    const a = before as Record<string, unknown>;
    const b = after as Record<string, unknown>;
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(key => snapshotChanges(a[key], b[key], prefix ? prefix + ' › ' + key : key));
  }
  return [{ path: prefix, before, after }];
}
const inspect = (value: unknown) => typeof value === 'string' ? value : value === undefined ? '—' : JSON.stringify(value, null, 2);
export function HistoryDialog({ resume, current, close, restore, branch, initialTab = 'exports' }: {
  resume: Resume; current: Snapshot; close: () => void; restore: (revision: Revision) => Promise<void> | void;
  branch: (revision: Revision) => Promise<void> | void; initialTab?: 'exports' | 'revisions' | 'originals';
}) {
  const [tab, setTab] = useState(initialTab);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [exports, setExports] = useState<Export[]>([]);
  const [originals, setOriginals] = useState<Original[]>([]);
  const [source, setSource] = useState<{ file: File; id: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState<Revision>();
  const [pdf, setPdf] = useState<Blob>();
  const [rename, setRename] = useState<{ id: string; text: string }>();
  const root = '/resumes/' + resume.id;
  const originalPath = root + '/originals';
  const loadOriginals = async () => {
    const records = await all<Original>(originalPath);
    setOriginals(records.filter(item => item.status === 'complete').sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  };
  const load = async () => {
    const [revs, files] = await Promise.all([all<Revision>(root + '/revisions'), all<Export>(root + '/exports')]);
    setRevisions(revs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setExports(files.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  };
  useEffect(() => { void load().catch(error => setError(errorText(error))); }, [resume.id]);
  useEffect(() => {
    if (tab === 'originals') void loadOriginals().catch(error => setError(errorText(error)));
  }, [tab, resume.id]);
  const work = async (task: () => Promise<unknown> | unknown) => {
    setBusy(true); setError('');
    try { await task(); } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  const openPdf = (file: Export) => fileDownload(root + '/exports/' + file.id + '/download');
  return <Dialog title={resume.name + ' history'} close={close} wide>
    <div className="tabs wrap">
      <button aria-pressed={tab === 'exports'} onClick={() => { setTab('exports'); setCompare(undefined); setPdf(undefined); }}>Saved PDFs</button>
      <button aria-pressed={tab === 'revisions'} onClick={() => { setTab('revisions'); setPdf(undefined); }}>Revisions</button>
      <button aria-pressed={tab === 'originals'} onClick={() => { setTab('originals'); setCompare(undefined); setPdf(undefined); setError(''); }}>Original files</button>
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
    {tab === 'exports' && <div className="panel-stack">
      {!exports.length && <p className="muted">This resume has no saved PDFs.</p>}
      {exports.map(file => <article className="history-row" key={file.id}>
        <div><strong>{file.label || file.filename}</strong><small className="muted">{stamp(file.createdAt)} · {file.pageCount} pages · {Math.ceil(file.size / 1024)} KiB · {file.status}</small></div>
        {file.status === 'complete' && <div className="flex wrap gap">
          <button disabled={busy} onClick={() => void work(async () => downloadBlob(await openPdf(file), file.filename))}>Download</button>
          <button disabled={busy} onClick={() => void work(async () => setPdf(await openPdf(file)))}>View PDF</button>
          <button disabled={busy} onClick={() => setRename({ id: file.id, text: file.label })}>Rename label</button>
          <button disabled={busy} onClick={() => { setTab('revisions'); setPdf(undefined); setCompare(revisions.find(item => item.id === file.revisionId)); }}>View revision</button>
          <button disabled={busy} onClick={() => void work(() => {
            const revision = revisions.find(item => item.id === file.revisionId);
            if (!revision) throw new Error('The original revision is unavailable.');
            return branch(revision);
          })}>Editable copy</button>
        </div>}
        {rename?.id === file.id && <div className="flex wrap gap">
          <TextField label="PDF label" value={rename.text} change={text => setRename({ ...rename, text })} />
          <button disabled={busy} onClick={() => void work(async () => {
            await api(root + '/exports/' + file.id, 'PATCH', { label: rename.text.trim() }); setRename(undefined); await load();
          })}>Save label</button>
        </div>}
        <button className="quiet danger" disabled={busy} onClick={() => {
          if (confirm('Permanently delete this saved PDF?')) void work(async () => { await api(root + '/exports/' + file.id, 'DELETE'); setPdf(undefined); await load(); });
        }}>Delete saved PDF</button>
      </article>)}
    </div>}
    {tab === 'revisions' && <div className="panel-stack">
      {!revisions.length && <p className="muted">No saved revisions yet. Use Save revision in the editor to name a snapshot.</p>}
      {revisions.map(revision => <article className="history-row" key={revision.id}>
        <div><strong>{revision.name || 'Unnamed revision'}</strong><small className="muted">{stamp(revision.createdAt)}</small>{revision.notes && <p>{revision.notes}</p>}</div>
        <div className="flex wrap gap">
          <button onClick={() => { setCompare(revision); setPdf(undefined); }}>Compare with current</button>
          <button disabled={busy} onClick={() => void work(async () => {
            const { capturePdf } = await import('./preview');
            setPdf((await capturePdf(revision.snapshot, await photoData(revision.snapshot))).blob);
          })}>Preview revision</button>
          <button disabled={busy} onClick={() => {
            if (confirm('Restore this snapshot to the working draft? Saved revisions and PDFs will remain available.')) void work(async () => { await restore(revision); close(); });
          }}>Restore draft</button>
          <button disabled={busy} onClick={() => void work(() => branch(revision))}>Branch variant</button>
        </div>
      </article>)}
    </div>}
    {tab === 'originals' && <div className="panel-stack">
      <form className="flex wrap gap" onSubmit={event => {
        event.preventDefault();
        if (!source) return;
        const form = event.currentTarget;
        void work(async () => {
          await uploadOriginal(resume.id, source.file, source.id);
          setSource(undefined); form.reset(); await loadOriginals();
        });
      }}>
        <label className="field">Original PDF or DOCX<input type="file" accept=".pdf,.docx" disabled={busy} onChange={event => {
          const file = event.target.files?.[0];
          setSource(file ? { file, id: id() } : undefined);
        }} /></label>
        <button disabled={busy || !source}>Save original</button>
      </form>
      {!originals.length && <p className="muted">This resume has no saved original files.</p>}
      {originals.map(file => <article className="history-row" key={file.id}>
        <div><strong>{file.filename}</strong><small className="muted">{stamp(file.createdAt)} · {Math.ceil(file.size / 1024)} KiB</small></div>
        <div className="flex wrap gap">
          <button disabled={busy} onClick={() => void work(async () => {
            const blob = await fileDownload(originalPath + '/' + file.id + '/download');
            if (blob.size !== file.size || await sha256(blob) !== file.checksum) throw new Error('The original did not match its saved checksum.');
            downloadBlob(blob, file.filename);
          })}>Download original</button>
          <button className="quiet danger" disabled={busy} onClick={() => {
            if (confirm('Permanently delete this original file?')) void work(async () => {
              await api(originalPath + '/' + file.id, 'DELETE'); await loadOriginals();
            });
          }}>Delete original</button>
        </div>
      </article>)}
    </div>}
    {compare && <section className="panel-stack">
      <h3>Changes since {compare.name}</h3>
      {snapshotChanges(compare.snapshot, current).map(change => <details className="nested" key={change.path}>
        <summary>{change.path}</summary><div className="comparison">
          <div><strong>Revision</strong><pre>{inspect(change.before)}</pre></div>
          <div><strong>Working draft</strong><pre>{inspect(change.after)}</pre></div>
        </div>
      </details>)}
      {canonical(compare.snapshot) === canonical(current) && <p>No differences.</p>}
    </section>}
    {pdf && <div className="history-preview"><PdfViewer blob={pdf} /></div>}
  </Dialog>;
}
export function RevisionDialog({ close, save }: { close: () => void; save: (name: string, notes: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Dialog title="Save a named revision" close={close}>
    <TextField label="Revision name" value={name} change={setName} />
    <TextField label="Revision notes" value={notes} change={setNotes} type="textarea" max={4000} />
    <button className="primary" disabled={busy || !name.trim()} onClick={async () => {
      setBusy(true); setError('');
      try { await save(name.trim(), notes); close(); } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
    }}><FileClock /> Save revision</button>
    {error && <p className="notice error" role="alert">{error}</p>}
  </Dialog>;
}
export function CopyDialog({ resumes, original, close, copy }: {
  resumes: Resume[]; original: Snapshot; close: () => void; copy: (source: Resume, selected: string[]) => Promise<void>;
}) {
  const [source, setSource] = useState<Resume>();
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <Dialog title="Review sections to copy" close={close} wide>
    <label className="field">Source resume<select value={source?.id ?? ''} onChange={event => {
      setSource(resumes.find(item => item.id === event.target.value)); setSelected([]);
    }}><option value="">Choose a source</option>{resumes.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
    {source?.snapshot.content.sections.map(section => {
      const existing = original.content.sections.find(item => item.id === section.id);
      return <details className="nested" key={section.id}><summary>{section.title} <span className="muted">{existing ? 'Replaces matching section' : 'Adds a section'}</span></summary>
        <div className="detail-body">
          <Toggle name="Include section" checked={selected.includes(section.id)} change={enabled => setSelected(items => enabled ? [...items, section.id] : items.filter(item => item !== section.id))} />
          <div className="comparison"><div><strong>Current</strong><pre>{inspect(existing)}</pre></div><div><strong>Source</strong><pre>{inspect(section)}</pre></div></div>
        </div>
      </details>;
    })}
    <button className="primary" disabled={busy || !source || !selected.length} onClick={async () => {
      if (!source || !confirm('Apply the selected sections to this working draft?')) return;
      setBusy(true);
      try { await copy(source, selected); close(); } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
    }}>Copy selected sections</button>
    {error && <p className="notice error" role="alert">{error}</p>}
  </Dialog>;
}
