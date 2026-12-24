import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Ellipsis, GripVertical, Plus, Table2, TextQuote, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { decimalAmount, lineAmount } from '../../models/amounts';
import { asScaled, id, lineItemSchema, snapshotSchema, type LineItem, type Snapshot } from '../../models/invoice';
import { advocate, billTotal, columnOptions, columnsFor, updateColumnHeading, type Column } from './documentLayout';
import { DeleteDialog, Dialog } from './Controls';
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
  if (index < 0) return;
  if (!rows[index + 1]) {
    event.currentTarget.closest('.bill-entries')?.querySelector<HTMLButtonElement>('.bill-add-row')?.focus();
    return;
  }
  const next = Array.from(rows[index + 1].querySelectorAll<HTMLTextAreaElement>('[data-bill-cell]'))
    .find(cell => cell.dataset.billCell === field.dataset.billCell);
  next?.focus();
}

export function BillEntries({ value: s, change }: Props) {
  const [initial] = useState(() => lineItemSchema.parse({ id:id() }));
  const rows = s.lineItems.length ? s.lineItems : [initial];
  const [moreEntry,setMoreEntry] = useState<string>();
  const [newColumn,setNewColumn] = useState<string>();
  const [manageColumns,setManageColumns] = useState(false);
  const [removingColumn,setRemovingColumn] = useState<NonNullable<Snapshot['customColumns']>[number]>();
  const moreIndex = rows.findIndex(row => row.id === moreEntry);
  const moreRow = rows[moreIndex];
  const table = useRef<HTMLTableElement>(null);
  const totalOverrideInput = useRef<HTMLTextAreaElement>(null);
  const totalsHeadingId = useId();
  const overrideStatusId = useId();
  const wordingHintId = useId();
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
  const availableColumns = columnOptions(s);
  const customColumns = s.customColumns ?? [];
  const keepLast = (key: string) => visible.has(key) && visible.size < 2;
  const {summary,total,words,calculatedWords} = billTotal(s);
  const hasOverride = s.total !== null;
  const invalidOverride = hasOverride && !snapshotSchema.in.shape.total.safeParse(s.total).success;
  const wording = s.metadata.amountInWords || s.amountInWords;
  const setWording = (value: string) => change({...s,amountInWords:value,metadata:{...s.metadata,amountInWords:value}});
  const separateTotal = columns.length > 1 && columns[columns.length - 1].key === 'amount';
  const totalText = total === null ? '' : decimalAmount(total);
  const totalNumber = <output aria-label="Document total">{totalText}</output>;
  const patch = (row: LineItem, data: Partial<LineItem>) => change({
    ...s, lineItems:rows.map(value => value.id === row.id ? {...value,...data} : value),
  });
  const move = (from: number, to: number) => {
    if (from >= 0 && to >= 0 && to < rows.length && to !== from)
      change({ ...s, lineItems:arrayMove(rows,from,to) });
  };

  function cell(row: LineItem, index: number, key: RowField, inTable = false) {
    const {key: field,label} = rowFields[key];
    const amount = field === 'amount' ? lineAmount(row) : null;
    const unitPrice = field === 'unitPrice' && row.unitPrice !== null ? asScaled(row.unitPrice,2) : null;
    const printAmount = amount?.total ?? unitPrice;
    const displayValue = !inTable ? undefined : printAmount !== null ? decimalAmount(printAmount)
      : field === 'serialLabel' ? row.serialLabel || String(index + 1) : undefined;
    const placeholder = field === 'serialLabel' ? String(index + 1)
      : field === 'amount' && amount ? decimalAmount(amount.total)
      : inTable ? label : '\u2014';
    const decimal = field !== 'serialLabel' && field !== 'partyName' && field !== 'particular';
    return <InlineText label={label} value={row[field] ?? ''} placeholder={placeholder} displayValue={displayValue}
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
    const label = 'Column heading: ' + defaultHeadings[index].title;
    if (column.customId) return <CustomHeading label={label} value={column.title}
      change={value => change({...s,customColumns:customColumns.map(item => item.id === column.customId ? {...item,label:value} : item)})} />;
    if (!rename) return column.title;
    const key = column.key as keyof Snapshot['columns'];
    return <InlineText label={label} value={s.columnLabels?.[key] ?? ''} displayValue={column.title} placeholder={defaultHeadings[index].title} maxLength={60}
      change={value => change(updateColumnHeading(s,key,value))} />;
  }

  function showColumn(column: Column, checked: boolean) {
    if (!checked && keepLast(column.key)) return;
    if (column.customId) change({...s,customColumns:customColumns.map(item => item.id === column.customId ? {...item,visible:checked} : item)});
    else change({...s,columns:{...s.columns,[column.key]:checked}});
  }

  function removeColumn(columnId: string) {
    if (keepLast('custom:' + columnId)) return;
    change({...s,customColumns:customColumns.filter(item => item.id !== columnId),lineItems:s.lineItems.map(row => {
      if (!row.customValues || !Object.hasOwn(row.customValues,columnId)) return row;
      const {[columnId]:removed,...customValues} = row.customValues;
      return {...row,customValues};
    })});
    setRemovingColumn(undefined);
  }

  return <section className="bill-entries" data-guide="bill-entries" aria-label="Bill entries">
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over}) => {
      if (over) move(rows.findIndex(row => row.id === active.id),rows.findIndex(row => row.id === over.id));
    }}>
      <SortableContext items={rows.map(row => row.id)} strategy={verticalListSortingStrategy}>
        <table className="bill-item-table" data-dense={columns.length > 6} ref={table} onKeyDown={focusCellOnEnter} role="table" aria-label="Bill entries"
          aria-description="Enter moves down one cell. Shift and Enter adds a line in description and custom cells.">
          <colgroup>{columns.map(column => <col key={column.key} style={{width:(column.width / widths * 100)+'%'}} />)}</colgroup>
          <thead role="rowgroup"><tr role="row">{columns.map((column,index) => <th scope="col" role="columnheader" key={column.key} data-numeric={column.right}>
            {heading(column,index)}
          </th>)}</tr></thead>
          {rows.map((row,index) => <Entry key={row.id} row={row} index={index} count={rows.length} move={move} columns={columns}
            render={column => column.customId ? customCell(row,column.customId,column.title,true) : cell(row,index,column.key as RowField,true)}
            openMore={() => setMoreEntry(row.id)}
            remove={s.lineItems.length ? () => {
              focusNext.current = (rows[index + 1] ?? rows[index - 1] ?? initial).id;
              change({...s,lineItems:s.lineItems.filter(item => item.id !== row.id)});
            } : undefined} />)}
          <tfoot className="bill-total-footer"><tr>
            <th scope="row" colSpan={columns.length - Number(separateTotal)}>
              Total{s.fields.amountInWords && words ? ' ( ' + words + ' )' : ''}
              {!separateTotal && s.columns.amount && totalText && <> &nbsp;{totalNumber}</>}
            </th>
            {separateTotal && <td data-numeric="true">{totalNumber}</td>}
          </tr></tfoot>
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
    {manageColumns && <Dialog title="Manage columns" close={() => setManageColumns(false)} className="bill-inspector bill-columns-dialog">
      <p className="muted">Keep at least one column visible. Hiding a column keeps its values.</p>
      <ul className="bill-column-list">{availableColumns.map(column => {
        const custom = customColumns.find(item => item.id === column.customId);
        const title = columns.find(item => item.key === column.key)?.title ?? custom?.label ?? column.title;
        return <li key={column.key}>
          <label className="check"><input type="checkbox" aria-label={'Show ' + title} checked={visible.has(column.key)}
            disabled={keepLast(column.key)} onChange={event => showColumn(column,event.target.checked)} />{title}</label>
          {custom && <button type="button" className="danger" disabled={keepLast(column.key)} aria-label={'Delete column ' + title}
            onClick={() => {
              if (s.lineItems.some(row => row.customValues?.[custom.id]?.trim())) setRemovingColumn(custom);
              else removeColumn(custom.id);
            }}><Trash2 size={16} />Delete</button>}
        </li>;
      })}</ul>
      {rename && Object.keys(s.columnLabels ?? {}).length > 0 && <button type="button" onClick={() => change({...s,columnLabels:undefined})}>Reset column headings</button>}
      {removingColumn && <DeleteDialog title="Delete column?" name={removingColumn.label}
        description="The column and its entries will be removed from this bill." confirmLabel="Delete column" reversible
        close={() => setRemovingColumn(undefined)} onConfirm={async () => removeColumn(removingColumn.id)} />}
    </Dialog>}
    <div className="bill-entry-toolbar">
      <div className="bill-table-buttons">
      <button type="button" className="bill-chip bill-add-row" disabled={rows.length >= 250} onClick={() => {
        const next = lineItemSchema.parse({id:id()});
        focusNext.current = next.id;
        change({...s,lineItems:[...rows,next]});
      }}><Plus size={16} />Add row</button>
      <button type="button" className="bill-chip bill-add-column" disabled={customColumns.length >= 6}
        title={customColumns.length >= 6 ? 'Six custom columns maximum' : undefined} aria-expanded={newColumn !== undefined}
        aria-controls="bill-add-column-form" onClick={() => setNewColumn(newColumn === undefined ? '' : undefined)}><Plus size={16} />Add column</button>
      <button type="button" className="bill-chip" data-guide="bill-columns" aria-haspopup="dialog"
        onClick={() => setManageColumns(true)}><Table2 size={16} />Manage columns</button>
      </div>
      {newColumn !== undefined && <form id="bill-add-column-form" className="bill-new-column" onSubmit={event => {
        event.preventDefault();
        const label = newColumn.trim();
        if (!label || customColumns.length >= 6) return;
        change({...s,customColumns:[...customColumns,{id:id(),label,visible:true}]});
        setNewColumn(undefined);
        table.current?.closest('.bill-entries')?.querySelector<HTMLButtonElement>('.bill-add-column')?.focus();
      }}>
        <label>Column name<input autoFocus value={newColumn} maxLength={150} onChange={event => setNewColumn(event.target.value)} /></label>
        <button type="submit" className="bill-chip" disabled={!newColumn.trim()}>Add</button>
        <button type="button" className="bill-chip" onClick={() => {
          setNewColumn(undefined);
          table.current?.closest('.bill-entries')?.querySelector<HTMLButtonElement>('.bill-add-column')?.focus();
        }}>Cancel</button>
      </form>}
    </div>
    <section className="bill-total-controls" aria-labelledby={totalsHeadingId}>
      <h3 id={totalsHeadingId}>Bill total</h3>
      <div className="bill-total-fields" data-wording={s.fields.amountInWords}>
        <div className="bill-total-field">
          <span aria-hidden="true" className="bill-total-label">Total override <span>(optional)</span></span>
          <InlineText ref={totalOverrideInput} label="Total override" value={s.total ?? ''} inputMode="decimal" maxLength={80}
            placeholder="Use calculated total" aria-invalid={invalidOverride || undefined}
            aria-describedby={hasOverride ? overrideStatusId : undefined} change={value => change({...s,total:value || null})} />
          {hasOverride && <div className="bill-total-override">
            <span id={overrideStatusId} role="status" data-invalid={invalidOverride}>
              {invalidOverride ? 'Enter a valid amount' : 'Override active'}
            </span>
            <button type="button" className="bill-chip bill-total-clear" onClick={() => {
              change({...s,total:null});
              totalOverrideInput.current?.focus({preventScroll:true});
            }}>Clear override</button>
          </div>}
        </div>
        {s.fields.amountInWords && <div className="bill-total-field">
          <span aria-hidden="true" className="bill-total-label">Amount in words</span>
          <InlineText label="Amount in words" value={wording} placeholder={calculatedWords || 'Enter wording'}
            aria-describedby={wordingHintId} change={setWording} />
          <span id={wordingHintId} className="bill-total-hint">Leave blank to use automatic wording.</span>
          <button type="button" className="bill-chip bill-total-fill" disabled={!calculatedWords || invalidOverride}
            onClick={() => setWording(calculatedWords)}>
            <TextQuote size={16} aria-hidden="true" />Fill amount in words
          </button>
        </div>}
      </div>
    </section>
      {!advocate(s) && s.lineItems.length > 0 && !summary.missing && (!!summary.tax || !!summary.discount || s.template === 'detailed-ledger')
        && <p className="bill-subtotal">{s.metadata.currency} / Subtotal {decimalAmount(summary.subtotal)} &middot; Discount {decimalAmount(summary.discount)} &middot; Tax {decimalAmount(summary.tax)}</p>}
  </section>;
}

function CustomHeading({label,value,change}: {label:string;value:string;change:(value:string)=>void}) {
  const [draft,setDraft] = useState<string>();
  return <InlineText label={label} value={draft ?? value} maxLength={150} placeholder={value}
    change={text => {
      setDraft(text);
      const next = text.trim();
      if (next && next !== value) change(next);
    }} onBlur={() => setDraft(undefined)} />;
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
    </td>)}</tr>
    <tr className="bill-row-tools"><td colSpan={columns.length}>
        <div className="bill-row-actions" role="group" aria-label={'Actions for row ' + (index + 1)}>
          <button type="button" className="icon bill-drag" disabled={count < 2} title="Drag to reorder" aria-label={'Drag row ' + (index + 1)}
            ref={sortable.setActivatorNodeRef} {...sortable.attributes} {...sortable.listeners}><GripVertical size={16} /></button>
          <button type="button" title="Move up" aria-label={'Move row ' + (index + 1) + ' up'} disabled={index === 0}
            onClick={() => move(index,index - 1)}><ArrowUp size={16} /></button>
          <button type="button" title="Move down" aria-label={'Move row ' + (index + 1) + ' down'} disabled={index === count - 1}
            onClick={() => move(index,index + 1)}><ArrowDown size={16} /></button>
          <button type="button" className="danger" title="Remove row" aria-label={'Remove row ' + (index + 1)} disabled={!remove}
            onClick={remove}><Trash2 size={16} /></button>
          <button type="button" aria-haspopup="dialog" title="More row options" aria-label={'More for row ' + (index + 1)} onClick={openMore}>
            <Ellipsis size={16} /></button>
        </div>
        {row.pageBreakBefore && <span className="bill-page-break">Starts on a new page</span>}
    </td></tr>
  </tbody>;
}
