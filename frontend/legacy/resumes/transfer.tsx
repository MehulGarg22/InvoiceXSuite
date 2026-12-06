import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { useState } from 'react';
import { all, api, downloadBlob, errorText, fileDownload, sendFile, sha256, type Upload } from '../../services/api';
import { type Asset, type Backup, type Content, type Export, type Original, type SectionKind, type Settings, backupSchema, id, kinds, newEntry, newParagraph, newSection } from '../../models/resume';
import { Dialog, SelectField, TextField, Toggle } from './ui';

type Imported = { kind: SectionKind; title: string; lines: string[]; dates: string[] };
type Review = { personal: Record<string, string>; sections: Imported[]; unclassified: string[]; warnings: string[] };
type SourceFile = { file: File; id: string };
export function ImportDialog({ close, apply, existing }: {
  close: () => void;
  apply: (content: Partial<Content>, replace: boolean, source: SourceFile | undefined, resumeId: string) => Promise<void> | void;
  existing?: boolean;
}) {
  const [text, setText] = useState('');
  const [review, setReview] = useState<Review>();
  const [source, setSource] = useState<SourceFile>();
  const [resumeId] = useState(id);
  const [selected, setSelected] = useState<number[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [keepUnclassified, setUnclassified] = useState(true);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async (file?: File) => {
    setBusy(true); setError('');
    try {
      let body: FormData | { text: string } = { text };
      if (file) {
        if (file.size > 2 * 1024 * 1024) throw new Error('Import files must be 2 MiB or smaller.');
        body = new FormData();
        body.append('document', file);
      }
      const next = await api<Review>('/import/' + (file ? 'file' : 'text'), 'POST', body);
      setSource(file ? { file, id: id() } : undefined);
      setReview(next); setSelected(next.sections.map((_, index) => index)); setPeople(Object.keys(next.personal));
    } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  const accept = async () => {
    if (replace && !confirm('Replace this resume’s content with the selected import?')) return;
    if (!review) return;
    setBusy(true); setError('');
    try {
      const personal = Object.fromEntries(Object.entries(review.personal).filter(([field]) => people.includes(field)));
      const groups = review.sections.filter((_, index) => selected.includes(index));
      if (keepUnclassified && review.unclassified.length) groups.push({ kind: 'custom', title: 'Unclassified text', lines: review.unclassified, dates: [] });
      if (groups.length > 40) throw new Error('Select up to 40 sections per import.');
      const sections = groups.map(group => {
        const section = newSection(group.kind);
        section.title = group.title.slice(0, 300);
        const entries = group.lines.flatMap(line => line.match(/[\s\S]{1,4000}/g) ?? []);
        if (entries.length > 100) throw new Error('Split long imported sections into smaller sections before importing.');
        const entry = newEntry();
        if (group.kind === 'skills') {
          const items = group.lines.join('\n');
          if (items.length > 4000) throw new Error('Shorten the skills section before importing.');
          entry.fields.items = items;
        } else {
          entry.paragraphs = entries.map(line => newParagraph(/^[•▪–*-]\s+/.test(line) ? 'bullet' : 'paragraph', line.replace(/^[•▪–*-]\s+/, '')));
          if (group.dates.length === 2 && ['experience', 'education', 'projects'].includes(group.kind)) {
            [entry.fields.start, entry.fields.end] = group.dates;
          }
        }
        section.entries = [entry];
        return section;
      });
      await apply({ personal, sections }, replace, source, resumeId);
      close();
    } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  return <Dialog title={review ? 'Review imported content' : 'Import a resume'} close={() => { if (!busy) close(); }} wide>
    {!review ? <>
      <p className="muted">Choose a text-based PDF or DOCX up to 2 MiB, or paste resume text. Applying the import saves the uploaded file in the resume’s Original files tab.</p>
      <label className="field">Resume file<input type="file" accept=".pdf,.docx" disabled={busy} onChange={event => {
        const file = event.target.files?.[0]; if (file) void load(file);
      }} /></label>
      <TextField label="Paste resume text" value={text} change={setText} type="textarea" max={70000} />
      <button disabled={busy || !text.trim()} onClick={() => void load()}>Review pasted text</button>
    </> : <>
      {review.warnings.map(warning => <p key={warning} className="notice">{warning}</p>)}
      {Object.entries(review.personal).map(([key, value]) => <div className="review-row" key={key}>
        <Toggle name={'Include ' + key} checked={people.includes(key)} change={enabled => setPeople(enabled ? [...people, key] : people.filter(item => item !== key))} />
        <TextField label={'Detected ' + key} value={value} change={value => setReview({ ...review, personal: { ...review.personal, [key]: value } })} />
      </div>)}
      {review.sections.map((section, index) => <details className="nested" key={index}>
        <summary>{section.title} <span className="muted">{section.lines.length} lines</span></summary>
        <div className="detail-body">
          <Toggle name="Include this section" checked={selected.includes(index)} change={enabled => setSelected(enabled ? [...selected, index] : selected.filter(item => item !== index))} />
          <SelectField label="Map to section" options={kinds} value={section.kind} change={kind => setReview({ ...review, sections: review.sections.map((item, i) => i === index ? { ...item, kind } : item) })} />
          <TextField label="Section title" value={section.title} change={title => setReview({ ...review, sections: review.sections.map((item, i) => i === index ? { ...item, title } : item) })} />
          <TextField label="Extracted lines" value={section.lines.join('\n')} type="textarea" max={70000} change={value => setReview({ ...review, sections: review.sections.map((item, i) => i === index ? { ...item, lines: value.split('\n'), dates: [] } : item) })} />
        </div>
      </details>)}
      {review.unclassified.length > 0 && <details className="nested"><summary>Unclassified text</summary><div className="detail-body">
        <Toggle name="Keep as a custom section" checked={keepUnclassified} change={setUnclassified} />
        <TextField label="Unclassified lines" type="textarea" value={review.unclassified.join('\n')} max={70000}
          change={value => setReview({ ...review, unclassified: value.split('\n') })} />
      </div></details>}
      {existing && <Toggle name="Replace existing content" checked={replace} change={setReplace} />}
    <div className="flex gap"><button disabled={busy} onClick={() => setReview(undefined)}>Start over</button>
        <button className="primary" disabled={busy} onClick={() => void accept()}>Apply selected content</button></div>
    </>}
    {busy && <p role="status">Working…</p>}
    {error && <p role="alert" className="notice error">{error}</p>}
  </Dialog>;
}

const MAX_ARCHIVE = 64 * 1024 * 1024;
const MAX_EXPANDED = 96 * 1024 * 1024;
const MAX_MANIFEST = 1_750_000;
const MAX_RESTORE = 85;
const manifestPath = 'ddg-manifest.json';
const filePath = (record: Asset | Export | Original) => {
  if ('kind' in record) return 'originals/' + record.resumeId + '/' + record.id + (record.mime === 'application/pdf' ? '.pdf' : '.docx');
  if ('resumeId' in record) return 'pdfs/' + record.resumeId + '/' + record.id + '.pdf';
  return 'photos/' + record.id + (record.mime === 'image/png' ? '.png' : '.jpg');
};
const list = ['resumes', 'revisions', 'exports', 'originals', 'assets', 'presets'] as const;
type SettingsSummary = { version: 1; createdAt: string; settings: Settings };
function filesOf(backup: Backup) { return [...backup.exports, ...backup.originals, ...backup.assets]; }
const restoreCount = (backup: Backup) => list.reduce((count, key) => count + backup[key].length, 0);
async function makeBackup(progress: (message: string) => void) {
  const manifest = await api<SettingsSummary>('/backup/manifest');
  const pages = await Promise.all(list.map(name => all<unknown>('/backup/' + name)));
  const backup = backupSchema.parse({ ...manifest, ...Object.fromEntries(list.map((key, index) => [key, pages[index]])) });
  backup.exports = backup.exports.filter(item => item.status === 'complete');
  backup.originals = backup.originals.filter(item => item.status === 'complete');
  backup.assets = backup.assets.filter(item => item.status === 'complete');
  const manifestBytes = strToU8(JSON.stringify(backup));
  if (manifestBytes.length > MAX_MANIFEST || restoreCount(backup) > MAX_RESTORE) throw new Error('This workspace exceeds the portable backup record or manifest limit.');
  const data: Record<string, Uint8Array> = { [manifestPath]: manifestBytes };
  let total = manifestBytes.length;
  for (const [index, record] of filesOf(backup).entries()) {
    progress('Retrieving backup file ' + (index + 1) + '…');
    const path = 'resumeId' in record ? '/resumes/' + record.resumeId + ('kind' in record ? '/originals/' : '/exports/') + record.id + '/download'
      : '/assets/' + record.id + '/download';
    const blob = await fileDownload(path);
    if (blob.size !== record.size || await sha256(blob) !== record.checksum) throw new Error('A saved file did not match its checksum. The backup was not created.');
    total += blob.size;
    if (total > MAX_EXPANDED) throw new Error('The backup exceeds the expanded size limit.');
    data[filePath(record)] = new Uint8Array(await blob.arrayBuffer());
  }
  const archive = zipSync(data, { level: 1 });
  if (archive.length > MAX_ARCHIVE) throw new Error('The backup exceeds the ZIP size limit.');
  downloadBlob(new Blob([archive as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'ddg-backup-' + new Date().toISOString().slice(0, 10) + '.zip');
}
async function readBackup(archive: File) {
  if (archive.size > MAX_ARCHIVE) throw new Error('Backup ZIP files are limited to 64 MiB.');
  let total = 0;
  const names = new Set<string>();
  const data = unzipSync(new Uint8Array(await archive.arrayBuffer()), { filter: entry => {
    total += entry.originalSize;
    if (total > MAX_EXPANDED || names.size > MAX_RESTORE || names.has(entry.name)) throw new Error('Invalid ZIP expansion or duplicate file.');
    if (entry.name === manifestPath ? entry.originalSize > MAX_MANIFEST
      : !/^(pdfs\/[\w-]{1,80}\/[\w-]{1,80}\.pdf|originals\/[\w-]{1,80}\/[\w-]{1,80}\.(pdf|docx)|photos\/[\w-]{1,80}\.(png|jpg))$/.test(entry.name) || entry.originalSize > 8 * 1024 * 1024) {
      throw new Error('The ZIP contains an unexpected path or oversized file.');
    }
    names.add(entry.name);
    return true;
  } });
  if (!data[manifestPath]) throw new Error('The backup is missing its versioned manifest.');
  const backup = backupSchema.parse(JSON.parse(strFromU8(data[manifestPath])));
  if (restoreCount(backup) > MAX_RESTORE) throw new Error('The archive contains too many records.');
  for (const record of filesOf(backup)) {
    const bytes = data[filePath(record)];
    if (!bytes || record.status !== 'complete' || bytes.length !== record.size || await sha256(bytes) !== record.checksum) throw new Error('A backup file is missing or failed its checksum.');
  }
  if (new Set(filesOf(backup).map(filePath)).size + 1 !== names.size) throw new Error('The ZIP contains unlisted files.');
  return { backup, data };
}
export function BackupDialog({ close, restored }: { close: () => void; restored: () => void }) {
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof readBackup>>>();
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const work = async (f: () => Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try { await f(); } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
  };
  return <Dialog title="Backup and restore" close={() => { if (!busy) close(); }}>
    <p className="muted">The backup ZIP contains your resume data, including saved PDFs, original files, and photos. Keep it in a private location.</p>
    <button disabled={busy} onClick={() => void work(async () => { await makeBackup(setMessage); setMessage('Backup ZIP downloaded.'); })}>Download data backup</button>
    <label className="field">Choose a DDG backup ZIP<input type="file" accept=".zip" disabled={busy} onChange={event => {
      const file = event.target.files?.[0]; if (!file) return;
      setPlan(undefined);
      void work(async () => setPlan(await readBackup(file)));
    }} /></label>
    {plan && <>
      <p className="notice">{plan.backup.resumes.length} resumes, {plan.backup.revisions.length} revisions, {plan.backup.exports.length} PDFs, {plan.backup.originals.length} originals, {plan.backup.assets.length} photos, and {plan.backup.presets.length} presets verified.</p>
      <SelectField label="When a record already exists" options={[{ value: 'merge', label: 'Keep existing records' }, { value: 'replace', label: 'Replace matching drafts and settings' }]} value={mode} change={setMode} />
      <button className="primary" disabled={busy} onClick={() => {
        if (!confirm('Restore the verified backup with the selected collision behavior?')) return;
        void work(async () => {
          for (const [index, record] of filesOf(plan.backup).entries()) {
            setMessage('Staging verified file ' + (index + 1) + '…');
            const { upload } = await api<{ upload: Upload }>('/backup/stage', 'POST', {
              id: record.id, mime: record.mime, checksum: record.checksum, size: record.size,
              ...('resumeId' in record ? { resumeId: record.resumeId } : {}),
              ...('kind' in record ? { kind: record.kind } : {}),
            });
            await sendFile(upload, new Blob([Uint8Array.from(plan.data[filePath(record)]).buffer], { type: record.mime }));
          }
          const result = await api<{ restored: number }>('/backup/restore', 'POST', { mode, backup: plan.backup, confirmed: true });
          setMessage(result.restored + ' records restored.'); setPlan(undefined); restored();
        });
      }}>Restore backup</button>
    </>}
    <button className="quiet" disabled={busy} onClick={() => {
      if (confirm('Remove abandoned uploads older than 24 hours?')) void work(async () => {
        const result = await api<{ removed: number }>('/maintenance/abandoned-uploads', 'POST');
        setMessage(result.removed + ' abandoned uploads removed.');
      });
    }}>Clean up abandoned uploads</button>
    {message && <p role="status">{message}</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
  </Dialog>;
}
