import { type ReactNode, useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { all, api, errorText } from '../../services/api';
import { alignments, bulletStyles, dateFormats, datePositions, entryLayouts, fonts, roles, sectionTitle, type Design, type Preset, type Resume, type Section, type SectionRule, type Snapshot, type TemplateId } from '../../models/resume';
import { palettes, spacingPresets, templateFor, templates } from './templates';
import { SelectField, TextField, Toggle } from './ui';
import { defaultDateFormat } from './fields';

function Reset({ children, perform }: { children: ReactNode; perform: () => void }) {
  return <div className="reset-row">{children}<button className="icon" title="Reset to template default" aria-label="Reset preceding control to template default" onClick={perform}><RotateCcw /></button></div>;
}
function Numeric({ label, value, bounds: [min, max], step = 0.5, change, disabled }: {
  label: string; value: number; bounds: [number, number]; step?: number; change: (value: number) => void; disabled?: boolean;
}) {
  const [raw, setRaw] = useState(String(value));
  useEffect(() => setRaw(String(value)), [value]);
  return <label className="field">{label}<input type="number" min={min} max={max} step={step} value={raw} disabled={disabled}
    onChange={event => {
      setRaw(event.target.value);
      const num = event.target.valueAsNumber;
      if (Number.isFinite(num) && num >= min && num <= max) change(num);
    }} onBlur={() => setRaw(String(value))} /></label>;
}
function ColorField({ label, color, change }: { label: string; color: string; change: (color: string) => void }) {
  const [text, setText] = useState(color);
  useEffect(() => setText(color), [color]);
  return <div className="color-field">
    <input type="color" aria-label={'Choose ' + label + ' color'} value={color} onChange={event => change(event.target.value)} />
    <TextField label={label} value={text} max={7} problem={/^#[a-f0-9]{6}$/i.test(text) ? undefined : 'Use a six-digit hex color.'} change={text => {
      setText(text);
      if (/^#[a-f0-9]{6}$/i.test(text)) change(text);
    }} />
  </div>;
}
export function TemplateThumbnail({ id }: { id: TemplateId }) {
  const preset = templateFor(id);
  return <div className={'template-thumb ' + id} aria-hidden="true" style={{ color: preset.design.colors.heading }}>
    <div className="mini-sheet"><div className="mini-header" />
      <div className="mini-grid">
        <div><b /><i /><i /><i /><b /><i /><i /><b /><i /></div>
        <div><b /><i /><i /><b /><i /><i /></div>
      </div>
    </div>
  </div>;
}
const maxSpacing = { header: 40, section: 36, heading: 20, entry: 24, paragraph: 16, bullet: 14, line: 8, column: 48 };
const roleLabels = { name: 'Name', headline: 'Headline', heading: 'Section heading', title: 'Entry title', body: 'Body', secondary: 'Dates and secondary text' };
const marginFactor = 72 / 25.4;
const rulesFor = (sections: Section[]): SectionRule[] => sections.map(({ id, kind, column, breakBefore, design }) => ({ id, kind, column, breakBefore, design }));
function applyRules(sections: Section[], rules: SectionRule[]) {
  const counts = new Map<Section['kind'], number>();
  return sections.map(section => {
    const index = counts.get(section.kind) ?? 0;
    counts.set(section.kind, index + 1);
    const rule = rules.find(item => item.id === section.id) ?? rules.filter(item => item.kind === section.kind)[index];
    if (!rule) return section;
    return { ...section, design: structuredClone(rule.design), column: rule.column, breakBefore: rule.breakBefore };
  });
}
function SectionDesign({ section, template, two, design, change }: { section: Section; template: TemplateId; two: boolean; design: Design; change: (section: Section) => void }) {
  const style = section.design;
  const set = (patch: Section['design']) => change({ ...section, design: { ...style, ...patch } });
  const heading = design.type.heading;
  return <details className="nested"><summary>{section.title}</summary><div className="detail-body">
    <div className="field-grid">
      <SelectField label="Column" value={section.column} options={['main', 'sidebar']} disabled={!two} change={column => change({ ...section, column })} />
      <SelectField label="Heading alignment" value={style.align ?? heading.align} options={alignments} change={align => set({ align })} />
      <Numeric label="Heading size (pt)" value={style.size ?? heading.size} bounds={[5, 48]} change={size => set({ size })} />
      <Numeric label="Section spacing (pt)" value={style.spacing ?? design.spacing.section} bounds={[0, 36]} change={spacing => set({ spacing })} />
      <SelectField label="Bullet style" value={style.bullets ?? design.bullets} options={bulletStyles} change={bullets => set({ bullets })} />
      <SelectField label="Date and location position" value={style.datePosition ?? design.datePosition} options={datePositions} change={datePosition => set({ datePosition })} />
      <SelectField label="Section date format" value={style.dateFormat ?? ''} options={[{ value: '', label: 'Default (' + defaultDateFormat(section, design, template) + ')' }, ...dateFormats]} change={dateFormat => set({ dateFormat: dateFormat || undefined })} />
      <SelectField label="Entry layout" value={style.entryLayout ?? design.entryLayout} options={entryLayouts} change={entryLayout => set({ entryLayout })} />
    </div>
    <div className="flex wrap gap">
      <Toggle name="Bold heading" checked={(style.weight ?? heading.weight) === 700} change={bold => set({ weight: bold ? 700 : 400 })} />
      <Toggle name="Italic heading" checked={style.italic ?? heading.italic} change={italic => set({ italic })} />
      <Toggle name="Capitalize heading" checked={style.caps ?? heading.caps} change={caps => set({ caps })} />
      <Toggle name="Divider" checked={style.divider ?? design.divider} change={divider => set({ divider })} />
      <Toggle name="Start on a new page" checked={section.breakBefore} change={breakBefore => change({ ...section, breakBefore })} />
    </div>
    <button className="quiet" onClick={() => change({ ...section, design: {}, breakBefore: false })}>Reset section formatting</button>
  </div></details>;
}
export function DesignEditor({ snapshot, change, resumes }: { snapshot: Snapshot; change: (snapshot: Snapshot) => void; resumes: Resume[] }) {
  const { design, content, template } = snapshot;
  const active = templateFor(template);
  const defaults = active.design;
  const set = (patch: Partial<Design>) => change({ ...snapshot, design: { ...design, ...patch } });
  const [presets, setPresets] = useState<Preset[]>([]);
  const [name, setName] = useState('');
  const [source, setSource] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { all<Preset>('/presets').then(setPresets).catch(error => setNotice(errorText(error))); }, []);
  const selectTemplate = (value: TemplateId) => {
    if (value !== template) change({ ...snapshot, template: value, design: structuredClone(templateFor(value).design) });
  };
  const restore = () => change({
    ...snapshot, design: structuredClone(defaults),
    content: { ...content, sections: content.sections.map(section => ({ ...section, design: {}, breakBefore: false })) },
  });
  const copyDesign = (template: TemplateId, design: Design, sectionRules?: SectionRule[]) => change({
    ...snapshot, template, design: structuredClone(design), content: { ...content, sections: applyRules(content.sections, sectionRules ?? []) },
  });
  return <div className="panel-stack">
    <details className="disclosure" open><summary>Template</summary><div className="detail-body">
      <div className="template-grid">{templates.map(preset => <button className="template-choice" aria-pressed={template === preset.id} key={preset.id} onClick={() => selectTemplate(preset.id)}>
        <TemplateThumbnail id={preset.id} /><strong>{preset.name}</strong><small>{preset.description}</small>
      </button>)}</div>
      <button className="quiet" onClick={() => { if (confirm('Restore this template’s default formatting?')) restore(); }}><RotateCcw /> Restore template defaults</button>
    </div></details>
    <details className="disclosure"><summary>Page and columns</summary><div className="detail-body">
      <div className="field-grid">
        <Reset perform={() => set({ size: defaults.size })}><SelectField label="Page size" value={design.size} options={[{ value: 'A4', label: 'A4' }, { value: 'LETTER', label: 'US Letter' }]} change={size => set({ size })} /></Reset>
        <SelectField label="Margin units" value={design.unit} options={['pt', 'mm']} change={unit => set({ unit })} />
        {(Object.keys(design.margins) as (keyof Design['margins'])[]).map(key => {
          const factor = design.unit === 'mm' ? marginFactor : 1;
          const label = sectionTitle(key) + ' margin (' + design.unit + ')';
          return <Reset key={key} perform={() => set({ margins: { ...design.margins, [key]: defaults.margins[key] } })}>
            <Numeric label={label} value={Number((design.margins[key] / factor).toFixed(2))} bounds={[0, Math.floor(110 / factor * 100) / 100]} change={value => set({ margins: { ...design.margins, [key]: value * factor } })} />
          </Reset>;
        })}
        <Reset perform={() => set({ columns: defaults.columns })}><SelectField label="Layout" value={String(design.columns)} options={[{ value: '1', label: 'One column' }, { value: '2', label: 'Two columns' }]} disabled={!active.twoColumns} change={count => set({ columns: count === '2' ? 2 : 1 })} /></Reset>
        <Reset perform={() => set({ sidebar: defaults.sidebar })}><SelectField label="Sidebar position" value={design.sidebar} options={['left', 'right']} disabled={design.columns === 1} change={sidebar => set({ sidebar })} /></Reset>
        <Reset perform={() => set({ ratio: defaults.ratio })}><Numeric label="Sidebar width (%)" value={Math.round(design.ratio * 100)} bounds={[22, 48]} step={1} disabled={design.columns === 1} change={value => set({ ratio: value / 100 })} /></Reset>
      </div>
      {!active.twoColumns && <small className="muted">{active.name} uses one column.</small>}
      <div className="flex wrap gap">
        <Toggle name="Page numbers" checked={design.pageNumbers} change={pageNumbers => set({ pageNumbers })} />
        <Toggle name="Repeat name on later pages" checked={design.repeatingHeader} change={repeatingHeader => set({ repeatingHeader })} />
      </div>
    </div></details>
    <details className="disclosure"><summary>Typography</summary><div className="detail-body">{roles.map(role => {
      const current = design.type[role];
      const base = defaults.type[role];
      const update = (patch: Partial<typeof current>) => set({ type: { ...design.type, [role]: { ...current, ...patch } } });
      return <details className="nested" key={role}><summary>{roleLabels[role]}</summary><div className="detail-body">
        <div className="field-grid">
          <Reset perform={() => update({ family: base.family })}><SelectField label="Font" value={current.family} options={fonts} change={family => update({ family })} /></Reset>
          <Reset perform={() => update({ size: base.size })}><Numeric label="Size (pt)" value={current.size} bounds={[5, 48]} change={size => update({ size })} /></Reset>
          <Reset perform={() => update({ weight: base.weight })}><SelectField label="Weight" value={current.weight === 700 ? 'bold' : 'normal'} options={['normal', 'bold']} change={weight => update({ weight: weight === 'bold' ? 700 : 400 })} /></Reset>
          <Reset perform={() => update({ align: base.align })}><SelectField label="Alignment" value={current.align} options={alignments} change={align => update({ align })} /></Reset>
          <Reset perform={() => update({ line: base.line })}><Numeric label="Line height (×)" value={current.line} bounds={[0.9, 2]} step={0.05} change={line => update({ line })} /></Reset>
          <Reset perform={() => update({ tracking: base.tracking })}><Numeric label="Letter spacing (pt)" value={current.tracking} bounds={[-1, 3]} step={0.05} change={tracking => update({ tracking })} /></Reset>
        </div>
        <div className="flex wrap gap">
          <Toggle name="Italic" checked={current.italic} change={italic => update({ italic })} />
          <Toggle name="Uppercase" checked={current.caps} change={caps => update({ caps })} />
          <button className="quiet" onClick={() => update(base)}>Reset {roleLabels[role].toLowerCase()}</button>
        </div>
      </div></details>;
    })}</div></details>
    <details className="disclosure"><summary>Colors and spacing</summary><div className="detail-body">
      <div className="flex wrap gap">{Object.entries(palettes).map(([name, colors]) => <button key={name} onClick={() => set({ colors })}><span className="swatch" style={{ background: colors.accent }} />{name}</button>)}</div>
      <div className="field-grid">{(Object.keys(design.colors) as (keyof Design['colors'])[]).map(key =>
        <Reset key={key} perform={() => set({ colors: { ...design.colors, [key]: defaults.colors[key] } })}>
          <ColorField label={sectionTitle(key)} color={design.colors[key]} change={color => set({ colors: { ...design.colors, [key]: color } })} />
        </Reset>)}</div>
      <div className="flex wrap gap">{Object.entries(spacingPresets).map(([name, spacing]) => <button key={name} onClick={() => set({ spacing })}>{name}</button>)}</div>
      <div className="field-grid">{(Object.keys(design.spacing) as (keyof Design['spacing'])[]).map(key =>
        <Reset key={key} perform={() => set({ spacing: { ...design.spacing, [key]: defaults.spacing[key] } })}>
          <Numeric label={sectionTitle(key) + ' spacing (pt)'} value={design.spacing[key]} bounds={[0, maxSpacing[key]]} disabled={key === 'column' && design.columns === 1}
            change={value => set({ spacing: { ...design.spacing, [key]: value } })} />
        </Reset>)}</div>
    </div></details>
    <details className="disclosure"><summary>Header and entries</summary><div className="detail-body">
      <div className="field-grid">
        <SelectField label="Header alignment" value={design.header.align} options={['left', 'center']} change={align => set({ header: { ...design.header, align } })} />
        <SelectField label="Contact layout" value={design.header.contact} options={[{ value: 'single', label: 'Single line' }, { value: 'multiple', label: 'Multiple lines' }, { value: 'grouped', label: 'Separate contact details and links' }]} change={contact => set({ header: { ...design.header, contact } })} />
        <SelectField label="Photo position" value={design.header.photo} options={['left', 'right', 'none']} change={photo => set({ header: { ...design.header, photo } })} />
        <SelectField label="Date format" value={design.dateFormat} options={dateFormats} change={dateFormat => set({ dateFormat })} />
        <SelectField label="Bullet style" value={design.bullets} options={bulletStyles} change={bullets => set({ bullets })} />
        <SelectField label="Date and location position" value={design.datePosition} options={datePositions} change={datePosition => set({ datePosition })} />
        <SelectField label="Entry layout" value={design.entryLayout} options={entryLayouts} change={entryLayout => set({ entryLayout })} />
      </div>
      <div className="flex wrap gap">
        <Toggle name="Contact icons" checked={design.header.icons} change={icons => set({ header: { ...design.header, icons } })} />
        <Toggle name="Section dividers" checked={design.divider} change={divider => set({ divider })} />
        <button className="quiet" onClick={() => set({ header: defaults.header, divider: defaults.divider, bullets: defaults.bullets, dateFormat: defaults.dateFormat, datePosition: defaults.datePosition, entryLayout: defaults.entryLayout })}>Reset header and entries</button>
      </div>
    </div></details>
    <details className="disclosure"><summary>Section overrides</summary><div className="detail-body">
      {content.sections.map(section => <SectionDesign key={section.id} section={section} template={template} two={design.columns === 2} design={design}
        change={next => change({ ...snapshot, content: { ...content, sections: content.sections.map(item => item.id === next.id ? next : item) } })} />)}
    </div></details>
    <details className="disclosure"><summary>Saved designs</summary><div className="detail-body">
      <div className="flex align-end gap"><TextField label="Preset name" value={name} change={setName} />
        <button disabled={busy || !name.trim()} onClick={async () => {
          setBusy(true);
          try { const saved = await api<Preset>('/presets', 'POST', { name: name.trim(), template, design, sectionRules: rulesFor(content.sections) }); setPresets([...presets, saved]); setName(''); setNotice('Design preset saved.'); }
          catch (error) { setNotice(errorText(error)); } finally { setBusy(false); }
        }}>Save design</button></div>
      {presets.map(preset => <div className="list-line" key={preset.id}>
        <span>{preset.name}</span>
        <button onClick={() => copyDesign(preset.template, preset.design, preset.sectionRules)}>Apply</button>
        <button className="quiet danger" onClick={async () => {
          if (!confirm('Delete this saved design?')) return;
          try { await api('/presets/' + preset.id, 'DELETE'); setPresets(presets.filter(item => item.id !== preset.id)); }
          catch (error) { setNotice(errorText(error)); }
        }}>Delete</button>
      </div>)}
      <div className="flex align-end gap">
        <SelectField label="Copy formatting from" value={source} options={[{ value: '', label: 'Choose a resume' }, ...resumes.map(resume => ({ value: resume.id, label: resume.name }))]} change={setSource} />
        <button disabled={!source} onClick={() => {
          const from = resumes.find(resume => resume.id === source)?.snapshot;
          if (from) copyDesign(from.template, from.design, rulesFor(from.content.sections));
        }}>Copy formatting</button>
      </div>
      {notice && <small role="status">{notice}</small>}
    </div></details>
  </div>;
}
