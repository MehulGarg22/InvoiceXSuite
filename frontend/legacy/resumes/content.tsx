import { useState } from 'react';
import { Eye, EyeOff, Plus, Trash2, Upload } from 'lucide-react';
import { createPhoto, errorText } from '../../services/api';
import { type Content, type Entry, type Section, type SectionKind, type Span, id, kinds, newEntry, newParagraph, newSection, newSpan, safeUrl, sectionTitle } from '../../models/resume';
import { entryFields, type Field, personalFields } from './fields';
import { Reorder, SelectField, TextField, Toggle } from './ui';

export function fieldProblem(value: string, type?: string) {
  if (!value.trim()) return;
  if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter an email such as name@example.com.';
  if (type === 'tel' && (!/^\+?[0-9() .-]+$/.test(value) || value.replace(/\D/g, '').length < 7)) return 'Enter a phone number with at least seven digits.';
  if (type === 'url' && !safeUrl(value)) return 'Enter a URL that starts with https:// or http://.';
  if (type === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return 'Enter a valid month and year.';
}
function visibility(items: string[], field: string) {
  return items.includes(field) ? items.filter(item => item !== field) : [...items, field];
}
function FieldEditor({ field: [key, label, type], values, hidden, update, toggle }: {
  field: Field; values: Record<string, string>; hidden: string[]; update: (key: string, value: string) => void; toggle: (key: string) => void;
}) {
  const value = values[key] ?? '';
  const excluded = hidden.includes(key);
  return <div className="field-with-visibility">
    {type === 'flag' ? <Toggle name={label} checked={value === 'true'} change={next => update(key, next ? 'true' : '')} />
      : <TextField label={label} value={value} type={type} max={type === 'textarea' ? 4000 : 300} change={next => update(key, next)} problem={
        key === 'end' && values.start && value && value < values.start ? 'The end date must follow the start date.' : fieldProblem(value, type)
      } />}
    <button className="icon visibility" aria-label={(excluded ? 'Show ' : 'Hide ') + label} title={(excluded ? 'Show ' : 'Hide ') + label} onClick={() => toggle(key)}>{excluded ? <EyeOff /> : <Eye />}</button>
  </div>;
}
function RichSpan({ span, index, change, remove }: { span: Span; index: number; change: (span: Span) => void; remove: () => void }) {
  return <div className="rich-span">
    <TextField label={'Text segment ' + (index + 1)} value={span.text} type="textarea" max={4000} change={text => change({ ...span, text })} />
    <div className="flex wrap gap">
      <Toggle name="Bold" checked={span.bold} change={bold => change({ ...span, bold })} />
      <Toggle name="Italic" checked={span.italic} change={italic => change({ ...span, italic })} />
      <Toggle name="Underline" checked={span.underline} change={underline => change({ ...span, underline })} />
      <button className="quiet" onClick={remove}>Remove segment</button>
    </div>
    <TextField label="Link URL" value={span.href} type="url" change={href => change({ ...span, href })} problem={fieldProblem(span.href, 'url')} />
  </div>;
}
function EntryEditor({ entry, kind, change }: { entry: Entry; kind: SectionKind; change: (entry: Entry) => void }) {
  const update = (key: string, value: string) => change({ ...entry, fields: { ...entry.fields, [key]: value } });
  const append = (form: 'paragraph' | 'bullet') => change({ ...entry, paragraphs: [...entry.paragraphs, newParagraph(form)] });
  return <>
    <Toggle name="Hide entry from PDF" checked={entry.hidden} change={hidden => change({ ...entry, hidden })} />
    <div className="field-grid">{entryFields(kind).map(field => <FieldEditor key={field[0]} field={field} values={entry.fields} hidden={entry.hiddenFields}
      update={update} toggle={key => change({ ...entry, hiddenFields: visibility(entry.hiddenFields, key) })} />)}</div>
    <Reorder items={entry.paragraphs} label={(block, index) => block.kind + ' ' + (index + 1)} change={paragraphs => change({ ...entry, paragraphs })}
      render={(block, index) => {
        const updateBlock = (next: typeof block) => change({ ...entry, paragraphs: entry.paragraphs.map(item => item.id === next.id ? next : item) });
        return <details className="nested" open={undefined}>
          <summary>{block.kind === 'bullet' ? 'Bullet' : 'Paragraph'} {index + 1}<span className="truncate muted">{block.spans.map(item => item.text).join(' ')}</span></summary>
          <div className="detail-body">
            <SelectField label="Paragraph type" value={block.kind} options={['paragraph', 'bullet']} change={kind => updateBlock({ ...block, kind })} />
            {block.spans.map((span, index) => <RichSpan key={index} index={index} span={span}
              change={next => updateBlock({ ...block, spans: block.spans.map((item, i) => i === index ? next : item) })}
              remove={() => updateBlock({ ...block, spans: block.spans.filter((_, i) => i !== index) })} />)}
            <div className="flex wrap gap">
              <button onClick={() => updateBlock({ ...block, spans: [...block.spans, newSpan()] })} disabled={block.spans.length >= 20}>Add formatted segment</button>
              <button className="danger quiet" onClick={() => {
                if (confirm('Remove this paragraph? You can undo the change.')) change({ ...entry, paragraphs: entry.paragraphs.filter(item => item.id !== block.id) });
              }}>Remove paragraph</button>
            </div>
          </div>
        </details>;
      }} />
    <div className="flex wrap gap">
      <button disabled={entry.paragraphs.length >= 100} onClick={() => append('paragraph')}><Plus /> Paragraph</button>
      <button disabled={entry.paragraphs.length >= 100} onClick={() => append('bullet')}><Plus /> Bullet</button>
    </div>
  </>;
}
function SectionEditor({ section, change, remove }: { section: Section; change: (section: Section) => void; remove: () => void }) {
  return <details className="disclosure">
    <summary>{section.title || sectionTitle(section.kind)} <span className="muted">{section.hidden ? 'Hidden' : section.entries.length + ' entries'}</span></summary>
    <div className="detail-body">
      <TextField label="Section title" value={section.title} change={title => change({ ...section, title })} />
      <Toggle name="Hide section from PDF" checked={section.hidden} change={hidden => change({ ...section, hidden })} />
      {section.kind === 'skills' && <SelectField label="Skills display" value={section.mode} options={['inline', 'list', 'grouped']} change={mode => change({ ...section, mode })} />}
      <Reorder items={section.entries} label={(entry, index) => entry.fields.title || 'entry ' + (index + 1)} change={entries => change({ ...section, entries })} render={(entry, index) =>
        <details className="nested" open={section.kind === 'summary' ? true : undefined}>
          <summary>{entry.fields.title || entry.fields.organization || (section.kind === 'summary' ? 'Summary text' : 'Entry ' + (index + 1))}{entry.hidden && <span className="muted">Hidden</span>}</summary>
          <div className="detail-body">
            <EntryEditor entry={entry} kind={section.kind} change={next => change({ ...section, entries: section.entries.map(item => item.id === next.id ? next : item) })} />
            <button className="danger quiet" onClick={() => {
              if (confirm('Remove this entry? You can undo the change.')) change({ ...section, entries: section.entries.filter(item => item.id !== entry.id) });
            }}><Trash2 /> Remove entry</button>
          </div>
        </details>} />
      <div className="flex wrap gap">
        <button onClick={() => change({ ...section, entries: [...section.entries, newEntry()] })} disabled={section.entries.length >= 75}><Plus /> Add entry</button>
        <button className="danger quiet" onClick={() => { if (confirm('Remove this section? You can undo the change.')) remove(); }}><Trash2 /> Remove section</button>
      </div>
    </div>
  </details>;
}
export function ContentEditor({ content, change, changePhoto }: {
  content: Content; change: (content: Content) => void; changePhoto: (photoId: string | null) => void;
}) {
  const [kind, setKind] = useState<SectionKind>('custom');
  const [photoState, setPhotoState] = useState('');
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  return <div className="panel-stack">
    <details className="disclosure" open>
      <summary>Personal information</summary>
      <div className="detail-body">
        <div className="field-grid">
          {personalFields.map(field => <FieldEditor key={field[0]} field={field} values={content.personal} hidden={content.hiddenFields}
            update={(key, value) => change({ ...content, personal: { ...content.personal, [key]: value } })}
            toggle={key => change({ ...content, hiddenFields: visibility(content.hiddenFields, key) })} />)}
        </div>
        <div className="link-list">
          {content.links.map((link, index) => {
            const update = (next: typeof link) => change({ ...content, links: content.links.map(item => item.id === next.id ? next : item) });
            return <div className="link-entry" key={link.id}>
              <TextField label={'Link ' + (index + 1) + ' label'} value={link.label} change={label => update({ ...link, label })} />
              <TextField label={'Link ' + (index + 1) + ' URL'} type="url" value={link.url} change={url => update({ ...link, url })} problem={fieldProblem(link.url, 'url')} />
              <Toggle name="Hide link" checked={link.hidden} change={hidden => update({ ...link, hidden })} />
              <button className="quiet danger" onClick={() => change({ ...content, links: content.links.filter(item => item.id !== link.id) })}>Remove link</button>
            </div>;
          })}
        </div>
        <button onClick={() => change({ ...content, links: [...content.links, { id: id(), label: '', url: '', hidden: false }] })} disabled={content.links.length >= 20}><Plus /> Custom link</button>
        <div className="photo-control">
          <label className="button file-button"><Upload /> {content.photoId ? 'Replace photo' : 'Upload photo'}
            <input type="file" accept="image/png,image/jpeg" aria-label="Upload resume photo" disabled={uploading} onChange={event => {
              const file = event.target.files?.[0];
              if (!file) return;
              setUploading(true);
              setPhotoError(false);
              setPhotoState('Uploading photo…');
              createPhoto(file).then(asset => {
                changePhoto(asset.id); setPhotoState('Photo saved. Choose its position under Design.');
              }).catch(error => { setPhotoError(true); setPhotoState(errorText(error)); }).finally(() => setUploading(false));
              event.target.value = '';
            }} />
          </label>
          {content.photoId && <>
            <Toggle name="Hide photo" checked={content.hiddenFields.includes('photo')} change={() => change({ ...content, hiddenFields: visibility(content.hiddenFields, 'photo') })} />
            <button className="quiet" onClick={() => changePhoto(null)}>Remove from resume</button>
          </>}
          {photoState && <small role={photoError ? 'alert' : 'status'}>{photoState}</small>}
        </div>
      </div>
    </details>
    <Reorder items={content.sections} label={section => section.title} change={sections => change({ ...content, sections })}
      render={section => <SectionEditor section={section} change={next => change({ ...content, sections: content.sections.map(item => item.id === next.id ? next : item) })}
        remove={() => change({ ...content, sections: content.sections.filter(item => item.id !== section.id) })} />} />
    <div className="add-section">
      <SelectField label="New section type" value={kind} options={kinds} change={setKind} />
      <button onClick={() => change({ ...content, sections: [...content.sections, newSection(kind)] })} disabled={content.sections.length >= 40}><Plus /> Add section</button>
    </div>
  </div>;
}
