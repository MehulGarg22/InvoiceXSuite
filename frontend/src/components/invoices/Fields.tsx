import { DeleteSavedImage } from './DeleteSavedImage';
import { clientName, saveClient, type SavedClient } from './clientDirectory';
import { Notice } from './Controls';
import { useTimedMessage } from './useTimedMessage';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { BrandingImages } from './pdf';
import {
  asScaled, assetFields, assetSizeFields, id, lineItemSchema, templateIds,
  type Asset, type AssetKind, type Design, type LineItem, type Snapshot, type TemplateId,
} from '../../models/invoice';
import { amountToWords, decimalAmount, lineAmount, totals } from '../../models/amounts';
import { templateNames } from './Workspace';

export const kinds: AssetKind[] = ['logo', 'signature', 'stamp'];
type Props = { owner?: string; clients?: SavedClient[]; clientFailure?: string; value: Snapshot; change: (value: Snapshot) => void; catalogue: Asset[];
  upload: (file: File, kind: AssetKind) => void; removed?: (id: string) => void; busy: boolean; tab: 'content' | 'design' | 'columns' | 'branding'; images: BrandingImages };

export function changeBranding(s: Snapshot, kind: AssetKind, value: string | null): Snapshot {
  const key = assetFields[kind];
  return { ...s, [key]: value, issuer: { ...s.issuer, [key]: value } };
}

export function Fields({ value: s, change, catalogue, upload, busy, tab, images, removed, owner = '', clients = [], clientFailure }: Props) {
  const meta = s.metadata;
  const [selectedClient, setSelectedClient] = useState('');
  const [clientNotice, setClientNotice] = useTimedMessage();
  const [clientError, setClientError] = useTimedMessage();
  const sum = totals(s.lineItems);
  const overall = s.total === null ? (s.lineItems.length && !sum.missing ? sum.total : null) : asScaled(s.total, 2);
  const updateMeta = (patch: Partial<Snapshot['metadata']>) => change({ ...s, metadata: { ...meta, ...patch } });
  const updateIssuer = (key: keyof Omit<Snapshot['issuer'], 'stampLines'>, value: string) =>
    change({ ...s, issuer: { ...s.issuer, [key]: value, ...(key === 'businessName' ? { name: value } : {}) } });
  const updateRecipient = (key: keyof Omit<Snapshot['recipient'], 'addressLines'>, value: string) =>
    change({ ...s, recipient: { ...s.recipient, [key]: value, ...(key === 'clientName' ? { name: value } : {}) } });

  function text(label: string, value: string, update: (value: string) => void, maxLength = 300) {
    return <label key={label}>{label}<input value={value} maxLength={maxLength} onChange={event => update(event.target.value)} /></label>;
  }
  function area(label: string, value: string, update: (value: string) => void) {
    return <label key={label}>{label}<textarea value={value} maxLength={4000} onChange={event => update(event.target.value)} /></label>;
  }

  return <>
    {tab === 'content' && <>
    <details open><summary>Document</summary><div className="field-grid">
      {text('Document number', meta.invoiceNumber, value => updateMeta({ invoiceNumber: value, number: value }))}
      <label>Issue date<input type="date" value={meta.issueDate ?? ''} onChange={event => updateMeta({ issueDate: event.target.value || null })} /></label>
      <label>Due date<input type="date" min={meta.issueDate ?? undefined} value={meta.dueDate ?? ''} onChange={event => updateMeta({ dueDate: event.target.value || null })} /></label>
      {text('Currency code', meta.currency, value => updateMeta({ currency: value.toUpperCase() }), 3)}
      {text('Reference', meta.reference, value => updateMeta({ reference: value }))}
      {text('Section heading', meta.sectionHeading, value => updateMeta({ sectionHeading: value }))}
      {area('Cover note', meta.coverNote, value => updateMeta({ coverNote: value }))}
      {area('Notes', meta.notes || s.notes, value => change({ ...s, notes: value, metadata: { ...meta, notes: value } }))}
      {area('Terms', meta.terms || s.terms, value => change({ ...s, terms: value, metadata: { ...meta, terms: value } }))}
    </div></details>
    <details><summary>Issuer</summary><div className="field-grid">
      {([
        ['Business name', 'businessName'], ['Designation', 'designation'], ['Registration number', 'registrationNo'],
        ['Tax ID', 'taxId'], ['Mobile', 'mobile'], ['Email', 'email'], ['Website', 'website'], ['Sign-off', 'signOffText'],
      ] as const).map(([label, key]) => text(label, s.issuer[key] || (key === 'businessName' ? s.issuer.name : ''), value => updateIssuer(key, value)))}
      {area('Office', s.issuer.officeAddress || s.issuer.address, value => change({ ...s, issuer: { ...s.issuer, officeAddress: value, address: value } }))}
      {area('Residence', s.issuer.residenceAddress, value => updateIssuer('residenceAddress', value))}
      {area('Bank details', s.issuer.bankDetails, value => updateIssuer('bankDetails', value))}
      {area('Stamp text (one line per row)', s.issuer.stampLines.join('\n'),
        value => change({ ...s, issuer: { ...s.issuer, stampLines: value ? value.split('\n').slice(0, 8) : [] } }))}
    </div></details>
    <details><summary>Recipient</summary>
    {owner && <div className="saved-client-controls stack">
      <div className="field-grid"><label>Select saved client<select value={clients.some(client => client.key === selectedClient) ? selectedClient : ''}
        disabled={busy} onChange={event => {
          setSelectedClient(event.target.value);
          const client = clients.find(item => item.key === event.target.value);
          if (client) { change({ ...s, recipient: { ...client.recipient, addressLines: [...client.recipient.addressLines] } }); setClientNotice('Saved client applied.'); }
        }}><option value="">Choose a client / enter manually</option>{clients.map(client => <option key={client.key} value={client.key}>{client.name}</option>)}</select></label>
        <button type="button" disabled={busy || !clientName(s.recipient)} onClick={() => {
          setClientError(''); try { saveClient(owner, s.recipient); setClientNotice('Client details saved on this device.'); }
          catch (error) { setClientError(error instanceof Error ? error.message : 'Client details could not be saved.'); }
        }}>Save client</button></div>
      {clientFailure && <p className="muted form-hint">{clientFailure}</p>}
      <Notice message={clientNotice} onDismiss={() => setClientNotice('')} /><Notice kind="error" message={clientError} onDismiss={() => setClientError('')} />
    </div>}
    <div className="field-grid">
      {([
        ['Client name', 'clientName'], ['Organization', 'organization'], ['Email', 'email'],
        ['Mobile', 'mobile'], ['Tax ID', 'taxId'], ['Reference code', 'referenceCode'],
      ] as const).map(([label, key]) => key === 'clientName' ? <div className="stack" key={key}>
        {text(label, s.recipient.clientName || s.recipient.name, value => updateRecipient('clientName', value))}
        <button type="button" disabled={busy || !(s.recipient.clientName || s.recipient.name)}
          onClick={() => updateRecipient('clientName', '')}>Remove client name</button>
      </div> : text(label, s.recipient[key], value => updateRecipient(key, value)))}
      {area('Address (one line per row)', s.recipient.addressLines.join('\n') || s.recipient.address,
        value => change({ ...s, recipient: { ...s.recipient, address: value, addressLines: value ? value.split('\n').slice(0, 10) : [] } }))}
    </div></details>
    <details open data-guide="bill-entries"><summary>Bill entries</summary>
      <Items s={s} change={change} />
      <div className="field-grid">
        {text('Total override', s.total ?? '', value => change({ ...s, total: value || null }))}
        {text('Amount in words override', meta.amountInWords || s.amountInWords, value => change({
          ...s, amountInWords: value, metadata: { ...meta, amountInWords: value },
        }))}
        <button type="button" disabled={overall === null} onClick={() => {
          if (overall === null) return;
          const value = amountToWords(overall, s.design.numbering, meta.currency);
          change({ ...s, amountInWords: value, metadata: { ...meta, amountInWords: value } });
        }}>Fill amount in words</button>
      </div>
    </details>
    </>}
    {tab === 'branding' && <>
    <details open><summary>Logos, signatures and stamps</summary><div className="stack">
      {kinds.map(kind => {
        const current = s[assetFields[kind]];
        const options = catalogue.filter(asset => asset.status === 'complete' && (asset.kind === kind || !asset.kind));
        return <fieldset key={kind}><legend>{kind}</legend><div className="field-grid">
          <label>Saved {kind}<select value={current ?? ''} onChange={event => change(changeBranding(s, kind, event.target.value || null))}>
            <option value="">None</option>
            {current && !options.some(asset => asset.id === current) && <option value={current}>Saved image</option>}
            {options.map(asset => <option key={asset.id} value={asset.id}>{asset.name || asset.kind || 'Image'}</option>)}
          </select></label>
          <label>Upload {kind}<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={event => {
            const file = event.target.files?.[0];
            if (file) upload(file, kind);
            event.target.value = '';
          }} /></label>
          {images[kind] && <img className="asset-preview" src={images[kind]} alt={'Selected ' + kind} />}
          {current && options.find(asset => asset.id === current) && removed && <DeleteSavedImage asset={options.find(asset => asset.id === current)!} removed={removed} disabled={busy} />}
          {current && <button type="button" onClick={() => change(changeBranding(s, kind, null))}>Clear {kind}</button>}
        </div></fieldset>;
      })}
    </div></details>
    </>}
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
      {(['pageNumbers', 'repeatTableHeader'] as const).map(key => <Check key={key} name={key} checked={s.design[key]}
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
    <details open><summary>Brand placement and sizing</summary><div className="stack">
      {kinds.map(kind => {
        const placement = (kind + 'Placement') as 'logoPlacement' | 'signaturePlacement' | 'stampPlacement';
        const sizeKey = assetSizeFields[kind], size = s[sizeKey];
        return <fieldset key={kind}><legend>{kind}</legend><div className="field-grid">
          <label>{kind} placement<select value={s.design[placement]} onChange={event => change({
            ...s, design: { ...s.design, [placement]: event.target.value },
          })}>{['auto', 'left', 'center', 'right'].map(value => <option key={value}>{value}</option>)}</select></label>
          {(['width', 'height'] as const).map(dimension => <label key={dimension}>{kind} {dimension} (pt)
            <input type="number" min={1} max={600} value={size?.[dimension] ?? ''} onChange={event => change({
              ...s, [sizeKey]: event.target.value ? { ...(size ?? { width: 48, height: 48 }), [dimension]: Number(event.target.value) } : null,
            })} /></label>)}
        </div></fieldset>;
      })}
    </div></details>
    </>}
    {tab === 'columns' && <><CustomColumns s={s} change={change} />
      <fieldset className="stack column-label-editor"><legend>Column headings</legend>
        <p className="muted">Rename the headings shown in your PDF. Clear a heading to use its usual name.</p>
        {process.env.REACT_APP_COLUMN_LABELS_ENABLED!=='true'&&<p className="muted">Heading customization will be available after your workspace update is published.</p>}
        <div className="field-grid">{Object.entries({serialNumber:'S.No',partyName:'Party Name',particular:'Particular',quantity:'Quantity',unitPrice:'Unit Price',taxRate:'Tax Rate',amount:'Amount'}).map(([key,label])=><label key={key}>{label}<input aria-label={'Column heading: '+label} maxLength={60} placeholder={key==='particular'&&s.template!=='advocate-expense-bill'?'Description':key==='quantity'?'Qty':key==='taxRate'?'Tax %':label} disabled={busy||process.env.REACT_APP_COLUMN_LABELS_ENABLED!=='true'} value={s.columnLabels?.[key as keyof typeof s.columns]??''} onChange={event=>{
          const next={...s.columnLabels},value=event.target.value;
          if(value.trim())next[key as keyof typeof s.columns]=value;else delete next[key as keyof typeof s.columns];
          change({...s,columnLabels:Object.keys(next).length?next:undefined});
        }}/></label>)}</div>
        <button type="button" disabled={busy||!s.columnLabels||process.env.REACT_APP_COLUMN_LABELS_ENABLED!=='true'} onClick={()=>change({...s,columnLabels:undefined})}>Reset column headings</button>
      </fieldset>

    <details open><summary>Choose what appears in the PDF</summary><div className="field-grid">
      {(Object.keys(s.columns) as (keyof Snapshot['columns'])[]).map(key => <Check key={key} name={key} checked={s.columns[key]}
        change={value => change({ ...s, columns: { ...s.columns, [key]: value } })} />)}
      {(Object.keys(s.fields) as (keyof Snapshot['fields'])[]).map(key => <Check key={key} name={key} checked={s.fields[key]}
        change={value => change({ ...s, fields: { ...s.fields, [key]: value } })} />)}
    </div></details></>}
  </>;
}

function Check({ name, checked, change }: { name: string; checked: boolean; change: (value: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={event => change(event.target.checked)} />
    {name.replace(/[A-Z]/g, match => ' ' + match.toLowerCase())}
  </label>;
}

function CustomColumns({ s, change }: { s: Snapshot; change: (value: Snapshot) => void }) {
  const [label, setLabel] = useState('');
  const columns = s.customColumns ?? [];
  return <section className="stack custom-columns" aria-label="Table columns">
    <h3>Table columns</h3><p className="muted">Add up to six extra columns. Enter their values in the Bill entries section.</p>
    <div className="field-grid"><label>New column name<input value={label} maxLength={150} onChange={event => setLabel(event.target.value)} /></label>
      <button type="button" disabled={!label.trim() || columns.length >= 6} onClick={() => {
        change({ ...s, customColumns: [...columns, { id: id(), label: label.trim(), visible: true }] }); setLabel('');
      }}>Add column</button></div>
    {columns.map(column => <div key={column.id} className="field-grid">
      <label>Column name<input value={column.label} maxLength={150} onChange={event => change({ ...s,
        customColumns: columns.map(item => item.id === column.id ? { ...item, label: event.target.value } : item),
      })} /></label>
      <label className="check"><input type="checkbox" checked={column.visible} onChange={event => change({ ...s,
        customColumns: columns.map(item => item.id === column.id ? { ...item, visible: event.target.checked } : item),
      })} />Show {column.label}</label>
      <button type="button" aria-label={'Remove column ' + column.label} onClick={() => change({ ...s,
        customColumns: columns.filter(item => item.id !== column.id), lineItems: s.lineItems.map(row => {
          const { [column.id]: removed, ...customValues } = row.customValues ?? {}; return { ...row, customValues };
        }),
      })}>Remove column</button>
    </div>)}
  </section>;
}

function Items({ s, change }: { s: Snapshot; change: (value: Snapshot) => void }) {
  const [initialRow] = useState(() => lineItemSchema.parse({ id: id(), serialLabel: '1' }));
  const rows = s.lineItems.length ? s.lineItems : [initialRow];
  const patch = (key: string, data: Partial<LineItem>) => change({
    ...s, lineItems: rows.map(row => row.id === key ? { ...row, ...data } : row),
  });
  const summary = totals(rows);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const move = (from: number, to: number) => {
    if (from >= 0 && to >= 0 && to < rows.length && from !== to) change({ ...s, lineItems: arrayMove(rows, from, to) });
  };
  return <div className="stack">
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
      if (over) move(rows.findIndex(row => row.id === active.id), rows.findIndex(row => row.id === over.id));
    }}>
      <SortableContext items={rows.map(row => row.id)} strategy={verticalListSortingStrategy}>
    {rows.map((row, index) => {
      const amount = lineAmount(row);
      return <SortableRow key={row.id} rowId={row.id} index={index} count={rows.length} move={move}><div className="field-grid">
        <label>Serial label<input value={row.serialLabel} maxLength={300} onChange={event => patch(row.id, { serialLabel: event.target.value })} /></label>
        <label>Party name<input value={row.partyName} maxLength={300} onChange={event => patch(row.id, { partyName: event.target.value })} /></label>
        <label>Particular<textarea value={row.particular} maxLength={4000} onChange={event => patch(row.id, { particular: event.target.value })} /></label>
        {([
          ['Quantity', 'quantity'], ['Unit price', 'unitPrice'], ['Discount', 'discount'], ['Tax rate %', 'taxRate'], ['Amount override', 'amount'],
        ] as const).filter(([, key]) => key !== 'taxRate' || s.template !== 'advocate-expense-bill').map(([label, key]) => <label key={key}>{label}<input inputMode="decimal" value={row[key] ?? ''}
          onChange={event => patch(row.id, { [key]: event.target.value || null })} /></label>)}
        {(s.customColumns ?? []).map(column => <label key={column.id}>{column.label}
          <textarea maxLength={4000} value={row.customValues?.[column.id] ?? ''} onChange={event => patch(row.id, {
            customValues: { ...row.customValues, [column.id]: event.target.value },
          })} /></label>)}
        <Check name="Start on a new page" checked={row.pageBreakBefore} change={value => patch(row.id, { pageBreakBefore: value })} />
        {amount && <span>{s.metadata.currency} {decimalAmount(amount.total)}</span>}
        <button type="button" disabled={!s.lineItems.length} onClick={() => change({ ...s, lineItems: rows.filter(value => value.id !== row.id) })}>Remove entry</button>
      </div></SortableRow>;
    })}
    </SortableContext></DndContext>
    <div className="actions"><button type="button" disabled={rows.length >= 250} onClick={() => change({
      ...s, lineItems: [...rows, lineItemSchema.parse({ id: id() })],
    })}>Add bill entry</button>
    {rows.length > 0 && !summary.missing && <span>{s.metadata.currency} {decimalAmount(summary.total)}</span>}</div>
  </div>;
}
function SortableRow({ rowId, index, count, move, children }: {
  rowId: string; index: number; count: number; move: (from: number, to: number) => void; children: ReactNode;
}) {
  const sortable = useSortable({ id: rowId });
  return <fieldset ref={sortable.setNodeRef} className={'line-item line-item-' + (index % 2 === 0 ? 'blue' : 'green')} style={{
    transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, opacity: sortable.isDragging ? .8 : 1,
  }}><legend>Entry {index + 1}</legend>
    <div className="actions reorder">
      <button type="button" className="icon drag-handle" aria-label={'Drag entry ' + (index + 1)}
        ref={sortable.setActivatorNodeRef} {...sortable.attributes} {...sortable.listeners}><GripVertical size={17} /></button>
      <button type="button" className="icon" aria-label={'Move entry ' + (index + 1) + ' up'} disabled={index === 0}
        onClick={() => move(index, index - 1)}><ArrowUp size={17} /></button>
      <button type="button" className="icon" aria-label={'Move entry ' + (index + 1) + ' down'} disabled={index + 1 === count}
        onClick={() => move(index, index + 1)}><ArrowDown size={17} /></button>
    </div>{children}
  </fieldset>;
}
