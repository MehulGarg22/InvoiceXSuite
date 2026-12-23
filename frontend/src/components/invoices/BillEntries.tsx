import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Ellipsis, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { amountToWords, decimalAmount, lineAmount, totals } from '../../models/amounts';
import { asScaled, id, lineItemSchema, type LineItem, type Snapshot } from '../../models/invoice';
import { advocate, columnsFor, type Column } from './documentLayout';
import { updateColumnHeading } from './Fields';
import { Dialog } from './Controls';
import { InlineText } from './InlineText';

const rowFields = {
  serialNumber: { key:'serialLabel', label:'Serial label' },
  partyName: { key:'partyName', label:'Party name' },
  particular: { key:'particular', label:'Particular' },
  quantity: { key:'quantity', label:'Quantity' },
  unitPrice: { key:'unitPrice', label:'Unit price' },
  discount: { key:'discount', label:'Discount' },
  taxRate: { key:'taxRate', label:'Tax rate %' },
  amount: { key:'amount', label:'Amount override' },
} as const;
type RowField = keyof typeof rowFields;
type Props = { value: Snapshot; change: (value: Snapshot) => void };

function focusCellOnEnter(event: KeyboardEvent<HTMLTableElement>) {
  const field = event.target;
  if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing
    || !(field instanceof HTMLTextAreaElement) || !field.dataset.billCell) return;
  event.preventDefault();
  const rows = Array.from(event.currentTarget.tBodies).filter(body => body.dataset.entry);
  const index = rows.findIndex(row => row.contains(field));
  if (index < 0 || !rows[index + 1]) return;
  const next = Array.from(rows[index + 1].querySelectorAll<HTMLTextAreaElement>('[data-bill-cell]'))
    .find(cell => cell.dataset.billCell === field.dataset.billCell);
  next?.focus();
}

export function BillEntries({ value: s, change }: Props) {
  const [initial] = useState(() => lineItemSchema.parse({ id:id() }));
  const rows = s.lineItems.length ? s.lineItems : [initial];
  const [moreEntry,setMoreEntry] = useState<string>();
  const moreIndex = rows.findIndex(row => row.id === moreEntry);
  const moreRow = rows[moreIndex];
  const table = useRef<HTMLTableElement>(null);
  const focusNext = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!focusNext.current) return;
    const body = Array.from(table.current?.tBodies ?? []).find(item => item.dataset.entry === focusNext.current);
    body?.querySelector('textarea')?.focus();
    focusNext.current = undefined;
  }, [rows]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint:{ distance:5 } }),
    useSensor(KeyboardSensor, { coordinateGetter:sortableKeyboardCoordinates }));
  const columns = columnsFor(s);
  const widths = columns.reduce((sum,column) => sum + column.width, 0);
  const rename = process.env.REACT_APP_COLUMN_LABELS_ENABLED === 'true';
  const visible = new Set(columns.map(column => column.key));
  const hidden = Object.keys(rowFields).filter(key => !visible.has(key) && (key !== 'taxRate' || !advocate(s))) as RowField[];
  const hiddenCustom = (s.customColumns ?? []).filter(column => !visible.has('custom:' + column.id));
  const defaultHeadings = columnsFor(s, false);
  const summary = totals(s.lineItems);
  const total = s.total !== null ? asScaled(s.total, 2) : s.lineItems.length && !summary.missing ? summary.total : null;
  const words = total === null ? '' : amountToWords(total, s.design.numbering, s.metadata.currency);
  const patch = (row: LineItem, data: Partial<LineItem>) => change({
    ...s, lineItems:rows.map(value => value.id === row.id ? {...value,...data} : value),
  });
  const move = (from: number, to: number) => {
    if (from >= 0 && to >= 0 && to < rows.length && to !== from)
      change({ ...s, lineItems:arrayMove(rows,from,to) });
  };

  function cell(row: LineItem, index: number, key: RowField, inTable = false) {
    const {key: field,label} = rowFields[key];
    const calculated = field === 'amount' ? lineAmount(row) : null;
    const placeholder = field === 'serialLabel' ? String(index + 1)
      : field === 'amount' && calculated ? decimalAmount(calculated.total)
      : field === 'particular' && inTable ? '' : '\u2014';
    const decimal = field !== 'serialLabel' && field !== 'partyName' && field !== 'particular';
    return <InlineText label={label} value={row[field] ?? ''} placeholder={placeholder}
      inputMode={decimal ? 'decimal' : undefined} data-bill-cell={inTable ? key : undefined}
      maxLength={decimal ? 80 : field === 'particular' ? 4000 : 300} multiline={field === 'particular'}
      change={value => patch(row,{[field]:decimal ? value || null : value})} />;
  }
  function customCell(row: LineItem, key: string, label: string, inTable = false) {
    return <InlineText label={label} value={row.customValues?.[key] ?? ''} placeholder={'\u2014'} maxLength={4000}
      data-bill-cell={inTable ? 'custom:' + key : undefined} multiline
      change={value => patch(row,{customValues:{...row.customValues,[key]:value}})} />;
  }
  function heading(column: Column, index: number) {
    if (!rename) return column.title;
    const label = 'Column heading: ' + defaultHeadings[index].title;
    if (column.customId) return <InlineText label={label} value={column.title} maxLength={150}
      change={value => change({...s,customColumns:s.customColumns?.map(item => item.id === column.customId ? {...item,label:value} : item)})} />;
    const key = column.key as keyof Snapshot['columns'];
    return <InlineText label={label} value={s.columnLabels?.[key] ?? ''} placeholder={defaultHeadings[index].title} maxLength={60}
      change={value => change(updateColumnHeading(s,key,value))} />;
  }

  const wordsEditor = <div className="bill-words">
    <InlineText label="Amount in words" value={s.metadata.amountInWords || s.amountInWords} placeholder={words || "Amount in words"}
      change={value => change({...s,amountInWords:value,metadata:{...s.metadata,amountInWords:value}})} />
    <button type="button" disabled={!words} onClick={() => change({...s,amountInWords:words,metadata:{...s.metadata,amountInWords:words}})}>
      Fill amount in words</button>
  </div>;

  return <section className="bill-entries" data-guide="bill-entries" aria-label="Bill entries">
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over}) => {
      if (over) move(rows.findIndex(row => row.id === active.id),rows.findIndex(row => row.id === over.id));
    }}>
      <SortableContext items={rows.map(row => row.id)} strategy={verticalListSortingStrategy}>
        <table className="bill-item-table" data-dense={columns.length > 6} ref={table} onKeyDown={focusCellOnEnter} role="table" aria-label="Bill entries"
          aria-description="Enter moves down one cell. Shift and Enter adds a line in description and custom cells.">
          <colgroup>{columns.map(column => <col key={column.key} style={{width:'calc((100% - var(--bill-actions-width)) * '+column.width / widths+')'}} />)}
            <col className="bill-row-actions-col" />
          </colgroup>
          <thead role="rowgroup"><tr role="row">{columns.map((column,index) => <th scope="col" role="columnheader" key={column.key} data-numeric={column.right}>
            {heading(column,index)}
          </th>)}<th scope="col" role="columnheader" className="bill-row-actions-heading">Actions</th></tr></thead>
          {rows.map((row,index) => <Entry key={row.id} row={row} index={index} count={rows.length} move={move} columns={columns}
            render={column => column.customId ? customCell(row,column.customId,column.title,true) : cell(row,index,column.key as RowField,true)}
            openMore={() => setMoreEntry(row.id)}
            remove={s.lineItems.length ? () => {
              focusNext.current = (rows[index + 1] ?? rows[index - 1] ?? initial).id;
              change({...s,lineItems:s.lineItems.filter(item => item.id !== row.id)});
            } : undefined} />)}
        </table>
      </SortableContext>
    </DndContext>
    {moreRow && <Dialog title={'More for row ' + (moreIndex + 1)} close={() => setMoreEntry(undefined)} className="bill-row-more">
      <div className="bill-entry-details">
        {hidden.map(key => <div key={key}><span>{rowFields[key].label}</span>{cell(moreRow,moreIndex,key)}</div>)}
        {hiddenCustom.map(column => <div key={column.id}><span>{column.label}</span>{customCell(moreRow,column.id,column.label)}</div>)}
        <label className="check"><input type="checkbox" checked={moreRow.pageBreakBefore} onChange={event => patch(moreRow,{pageBreakBefore:event.target.checked})} />
          Start on a new page</label>
      </div>
      <div className="actions"><button type="button" className="primary" onClick={() => setMoreEntry(undefined)}>Done</button></div>
    </Dialog>}
    <div className="bill-entry-toolbar">
      <button type="button" disabled={rows.length >= 250} onClick={() => {
        const next = lineItemSchema.parse({id:id()});
        focusNext.current = next.id;
        change({...s,lineItems:[...rows,next]});
      }}><Plus size={16} />Add row</button>
    </div>
    <div className="bill-totals">
      {!advocate(s) && s.lineItems.length > 0 && !summary.missing && (!!summary.tax || !!summary.discount || s.template === 'detailed-ledger')
        && <p>Subtotal {decimalAmount(summary.subtotal)} &middot; Discount {decimalAmount(summary.discount)} &middot; Tax {decimalAmount(summary.tax)}</p>}
      <div className="bill-total-line">
        <strong>Total</strong>
        <output aria-label="Document total">{total === null ? '\u2014' : s.metadata.currency + ' ' + decimalAmount(total)}</output>
      </div>
      <InlineText label="Total override" value={s.total ?? ''} inputMode="decimal" maxLength={80}
        change={value => change({...s,total:value || null})} />
      {s.fields.amountInWords && wordsEditor}
    </div>
  </section>;
}

function Entry({ row,index,count,columns,render,move,remove,openMore }: {
  row: LineItem; index: number; count: number; columns: Column[]; render: (column: Column) => ReactNode;
  move: (from: number,to: number) => void; remove?: () => void; openMore: () => void;
}) {
  const sortable = useSortable({id:row.id});
  return <tbody role="rowgroup" data-entry={row.id} data-page-break={row.pageBreakBefore} ref={sortable.setNodeRef} style={{
    transform:CSS.Transform.toString(sortable.transform), transition:sortable.transition, opacity:sortable.isDragging ? .8 : undefined,
  }}>
    <tr role="row" className="bill-item-cells">{columns.map(column => <td role="cell" key={column.key} data-numeric={column.right}>
      <span className="bill-cell-label" aria-hidden="true">{column.title}</span>{render(column)}
    </td>)}
      <td role="cell" className="bill-row-actions-cell">
        <div className="bill-row-actions" role="group" aria-label={'Actions for row ' + (index + 1)}>
          <button type="button" className="icon bill-drag" disabled={count < 2} aria-label={'Drag row ' + (index + 1)}
            ref={sortable.setActivatorNodeRef} {...sortable.attributes} {...sortable.listeners}><GripVertical size={16} /></button>
          <button type="button" aria-label={'Move row ' + (index + 1) + ' up'} disabled={index === 0}
            onClick={() => move(index,index - 1)}><ArrowUp size={15} />Up</button>
          <button type="button" aria-label={'Move row ' + (index + 1) + ' down'} disabled={index === count - 1}
            onClick={() => move(index,index + 1)}><ArrowDown size={15} />Down</button>
          <button type="button" className="danger" aria-label={'Remove row ' + (index + 1)} disabled={!remove}
            onClick={remove}><Trash2 size={15} />Remove</button>
          <button type="button" aria-haspopup="dialog" aria-label={'More for row ' + (index + 1)} onClick={openMore}>
            <Ellipsis size={15} />More</button>
        </div>
        {row.pageBreakBefore && <span className="bill-page-break">Starts on a new page</span>}
      </td>
    </tr>
  </tbody>;
}
