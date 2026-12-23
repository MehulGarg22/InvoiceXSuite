import { DeleteSavedImage } from './DeleteSavedImage';
import type { BrandingImages } from './pdf';
import { assetFields, assetSizeFields, templateIds, type Asset, type AssetKind, type Design, type Snapshot, type TemplateId } from '../../models/invoice';
import { templateNames } from './Workspace';

export const kinds: AssetKind[] = ['logo', 'signature', 'stamp'];
export type AssetControlsProps = { value: Snapshot; change: (value: Snapshot) => void; catalogue: Asset[];
  upload: (file: File, kind: AssetKind) => void; removed?: (id: string) => void; busy: boolean; images: BrandingImages };
type Props = AssetControlsProps & { tab: 'design' | 'options' | 'branding' };

export function changeBranding(s: Snapshot, kind: AssetKind, value: string | null): Snapshot {
  const key = assetFields[kind];
  return { ...s, [key]: value, issuer: { ...s.issuer, [key]: value } };
}

export function Fields({ tab, ...controls }: Props) {
  const {value: s, change} = controls;
  const meta = s.metadata;
  const updateMeta = (patch: Partial<Snapshot['metadata']>) => change({ ...s, metadata: { ...meta, ...patch } });
  return <>
    {tab === 'branding' && <div className="stack">
      {kinds.map(kind => <fieldset key={kind}><legend>{kind}</legend><BrandAssetControls {...controls} kind={kind} /></fieldset>)}
    </div>}
    {tab === 'design' && <>
    <details open><summary>Layout and typography</summary><div className="field-grid">
      <label>Bill or invoice<select value={meta.documentKind} onChange={event => {
        const value = event.target.value as typeof meta.documentKind;
        updateMeta({ documentKind: value, documentType: value });
      }}><option value="expense-bill">Expense bill</option><option value="invoice">Invoice</option></select></label>

      <label>Template<select value={s.template} onChange={event => change({ ...s, template: event.target.value as TemplateId })}>
        {templateIds.map(key => <option value={key} key={key}>{templateNames[key]}</option>)}
      </select></label>
      <label>Page size<select value={s.design.pageSize} onChange={event => change({ ...s, design: { ...s.design, pageSize: event.target.value as Design['pageSize'] } })}>
        <option value="A4">A4</option><option value="LETTER">Letter</option>
      </select></label>
      <label>Typeface<select value={s.design.font} onChange={event => change({ ...s, design: { ...s.design, font: event.target.value as Design['font'] } })}>
        {['Inter', 'Lato', 'Source Sans 3', 'Noto Sans', 'Noto Serif', 'Roboto'].map(font => <option key={font}>{font}</option>)}
      </select></label>
      <label>Accent<input type="color" value={s.design.accent} onChange={event => change({ ...s, design: { ...s.design, accent: event.target.value } })} /></label>
      <label>Numbering<select value={s.design.numbering} onChange={event => change({ ...s, design: { ...s.design, numbering: event.target.value as Design['numbering'] } })}>
        <option value="indian">Indian</option><option value="international">International</option>
      </select></label>
      {(['pageNumbers', 'repeatTableHeader'] as const).map(key => <Check key={key} name={key === 'pageNumbers' ? 'Page numbers' : 'Repeat table header'} checked={s.design[key]}
        change={value => change({ ...s, design: { ...s.design, [key]: value } })} />)}
      <label>Text color<input type="color" value={s.design.ink} onChange={event => change({ ...s, design: { ...s.design, ink: event.target.value } })} /></label>
      {([
        ['Text scale (%)', 'fontScale', 85, 120], ['Row padding (pt)', 'rowPadding', 3, 12], ['Section spacing (pt)', 'sectionGap', 4, 24],
      ] as const).map(([label, key, min, max]) => <label key={key}>{label}<input type="number" min={min} max={max}
        value={s.design[key]} onChange={event => change({ ...s, design: { ...s.design, [key]: Number(event.target.value) } })} /></label>)}
      {(Object.keys(s.design.margins) as (keyof Design['margins'])[]).map(side => <label key={side}>
        {side[0].toUpperCase() + side.slice(1)} margin (pt)<input type="number" min={16} max={80} value={s.design.margins[side]}
          onChange={event => change({ ...s, design: { ...s.design, margins: { ...s.design.margins, [side]: Number(event.target.value) } } })} />
      </label>)}
    </div></details>
    <details><summary>Brand placement and sizing</summary><div className="stack">
      {kinds.map(kind => <fieldset key={kind}><legend>{kind}</legend><BrandPlacement value={s} change={change} kind={kind} /></fieldset>)}
    </div></details>
    </>}
    {tab === 'options' && <div className="field-grid bill-page-options">
      {([['Due date','dueDate'],['Amount in words','amountInWords'],['Issuer contact details','issuerContact'],
        ['Issuer address','issuerAddress'],['Client contact details','recipientContact'],['Tax IDs','taxIds']] as const)
        .map(([label,key]) => <Check key={key} name={label} checked={s.fields[key]}
          change={value => change({...s,fields:{...s.fields,[key]:value}})} />)}
    </div>}
  </>;
}

function Check({ name, checked, change }: { name: string; checked: boolean; change: (value: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={event => change(event.target.checked)} />
    {name}
  </label>;
}

export function BrandAssetControls({ kind, value: s, change, catalogue, upload, busy, images, removed }: AssetControlsProps & { kind: AssetKind }) {
  const current = s[assetFields[kind]];
  const options = catalogue.filter(asset => asset.status === 'complete' && (asset.kind === kind || !asset.kind));
  const saved = options.find(asset => asset.id === current);
  return <div className="stack">
    {images[kind] && <img className="asset-preview" src={images[kind]} alt={'Selected ' + kind} />}
    <div className="field-grid">
      <label>Saved {kind}<select value={current ?? ''} disabled={busy} onChange={event => change(changeBranding(s, kind, event.target.value || null))}>
        <option value="">None</option>
        {current && !saved && <option value={current}>Saved image</option>}
        {options.map(asset => <option key={asset.id} value={asset.id}>{asset.name || 'Saved image'}</option>)}
      </select></label>
      <label>Upload {kind}<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        if (file) upload(file, kind);
        event.target.value = '';
      }} /></label>
      <BrandPlacement value={s} change={change} kind={kind} />
      <Check name={'Show ' + kind + ' in PDF'} checked={s.fields[kind]}
        change={value => change({ ...s, fields: { ...s.fields, [kind]: value } })} />
    </div>
    <div className="actions">
      {current && <button type="button" disabled={busy} onClick={() => change(changeBranding(s, kind, null))}>Remove from document</button>}
      {saved && removed && <DeleteSavedImage asset={saved} removed={removed} disabled={busy} />}
    </div>
  </div>;
}

function BrandPlacement({ kind, value: s, change }: Pick<AssetControlsProps, 'value' | 'change'> & { kind: AssetKind }) {
  const placement = (kind + 'Placement') as 'logoPlacement' | 'signaturePlacement' | 'stampPlacement';
  const sizeKey = assetSizeFields[kind];
  const size = s[sizeKey];
  const natural = {logo:{width:48,height:48},signature:{width:90,height:35},stamp:{width:88,height:53}}[kind];
  return <>
    <label>{kind} placement<select value={s.design[placement]} onChange={event => change({
      ...s, design: { ...s.design, [placement]: event.target.value },
    })}>{['auto', 'left', 'center', 'right'].map(value => <option key={value}>{value}</option>)}</select></label>
    {(['width', 'height'] as const).map(dimension => <label key={dimension}>{kind} {dimension} (pt)
      <input type="number" min={1} max={600} placeholder={String(natural[dimension])} value={size?.[dimension] ?? ''} onChange={event => change({
        ...s, [sizeKey]: event.target.value ? { ...(size ?? natural), [dimension]: Number(event.target.value) } : null,
      })} /></label>)}
  </>;
}
