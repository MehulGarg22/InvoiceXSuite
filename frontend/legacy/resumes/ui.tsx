import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { order } from '../../models/resume';

export function Dialog({ title, children, close, wide = false }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const label = useRef(close);
  label.current = close;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.showModal();
    const cancel = (event: Event) => { event.preventDefault(); label.current(); };
    dialog.addEventListener('cancel', cancel);
    return () => {
      dialog.removeEventListener('cancel', cancel);
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-labelledby={titleId}>
    <header><h2 id={titleId}>{title}</h2><button className="icon" aria-label="Close" onClick={close}><X /></button></header>
    <div className="dialog-body">{children}</div>
  </dialog>;
}
export function Toggle({ name, checked, change, disabled }: { name: string; checked: boolean; change: (checked: boolean) => void; disabled?: boolean }) {
  return <label className="toggle"><input type="checkbox" checked={checked} onChange={e => change(e.target.checked)} disabled={disabled} /><span>{name}</span></label>;
}
export function TextField({ label, value, change, type = 'text', max = 300, problem, hint }: {
  label: string; value: string; change: (value: string) => void; type?: string; max?: number; problem?: string; hint?: string;
}) {
  const key = useId();
  const common = { id: key, value, maxLength: max, 'aria-invalid': Boolean(problem), 'aria-describedby': problem || hint ? key + '-help' : undefined };
  return <div className="field">
    <label htmlFor={key}>{label}</label>
    {type === 'textarea'
      ? <textarea rows={3} {...common} onChange={e => change(e.target.value)} />
      : <input {...common} type={type} onChange={e => change(e.target.value)} />}
    {(problem || hint) && <small id={key + '-help'} className={problem ? 'invalid' : 'muted'}>{problem || hint}</small>}
  </div>;
}
export function SelectField<T extends string>({ label, value, options, change, disabled }: {
  label: string; value: T; options: readonly (T | { value: T; label: string })[]; change: (value: T) => void; disabled?: boolean;
}) {
  return <label className="field">{label}<select value={value} disabled={disabled} onChange={e => change(e.target.value as T)}>
    {options.map(option => typeof option === 'string' ? <option key={option} value={option}>{option.slice(0, 1).toUpperCase() + option.slice(1)}</option> : <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}
function SortableRow({ id, label, go, first, last, children }: {
  id: string; label: string; go: (direction: number) => void; first: boolean; last: boolean; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id });
  return <div className="sortable-row" ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}>
    <div className="order-buttons">
      <button className="icon drag" aria-label={'Drag ' + label} title={'Drag ' + label} ref={setActivatorNodeRef} {...attributes} {...listeners}><GripVertical /></button>
      <button className="icon" aria-label={'Move ' + label + ' up'} disabled={first} onClick={() => go(-1)}><ArrowUp /></button>
      <button className="icon" aria-label={'Move ' + label + ' down'} disabled={last} onClick={() => go(1)}><ArrowDown /></button>
    </div>
    <div className="sortable-content">{children}</div>
  </div>;
}
export function Reorder<T extends { id: string }>({ items, label, change, render }: {
  items: T[]; label: (item: T, index: number) => string; change: (items: T[]) => void; render: (item: T, index: number) => ReactNode;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
    if (over && active.id !== over.id) change(order(items, items.findIndex(item => item.id === active.id), items.findIndex(item => item.id === over.id)));
  }}>
    <SortableContext items={items} strategy={verticalListSortingStrategy}>
      {items.map((item, index) => <SortableRow key={item.id} id={item.id} label={label(item, index)} first={index === 0} last={index === items.length - 1} go={direction => change(order(items, index, index + direction))}>
        {render(item, index)}
      </SortableRow>)}
    </SortableContext>
  </DndContext>;
}
