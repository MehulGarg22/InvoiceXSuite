import {Notification} from '../features/notification';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Trash2, X } from 'lucide-react';
import type { Invoice } from '../../models/invoice';
import { asScaled } from '../../models/invoice';
import { totals } from '../../models/amounts';

export function Notice({ message, kind = 'notice', onDismiss, floating = false, className = '' }: {
  message: string;
  kind?: 'notice' | 'error';
  onDismiss?: () => void;
  floating?: boolean;
  className?: string;
}) {
  if (!message) return null;
  if (floating) return <Notification message={message} kind={kind} onDismiss={onDismiss} />;
  return (
    <div
      className={['notice', kind === 'error' ? 'error' : '', floating ? 'notice-toast' : '', className].filter(Boolean).join(' ')}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      <span className="notice-icon" aria-hidden="true">
        {kind === 'error' ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
      </span>
      <span className="notice-text">{message}</span>
      {onDismiss && (
        <button
          type="button"
          className="notice-dismiss"
          aria-label="Dismiss notification"
          onClick={onDismiss}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function Dialog({ title, children, close, busy = false, className = '', describedBy, role = 'dialog', headerActions }: {
  title: string; children: ReactNode; headerActions?: ReactNode; close: () => void; busy?: boolean; className?: string; describedBy?: string; role?: 'dialog' | 'alertdialog';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef(document.activeElement);
  const label = useId();
  useEffect(() => {
    const element = ref.current;
    const trigger = returnFocus.current;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={ref} className={'dialog ' + className} role={role} aria-modal="true" aria-labelledby={label} aria-describedby={describedBy} aria-busy={busy} onKeyDown={event => {
    if ((event.target as HTMLElement).closest('dialog') !== event.currentTarget || event.key !== 'Tab') return;
    const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [tabindex]'
    )].filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && !!element.getClientRects().length);
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first && last) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && document.activeElement === last && first) { event.preventDefault(); first.focus(); }
  }} onCancel={event => {
    event.preventDefault(); event.stopPropagation();
    if (!busy) close();
  }}>
    <header className="dialog-heading"><h2 id={label}>{title}</h2>
      {headerActions}
      <button type="button" className="icon" aria-label="Close dialog" disabled={busy} onClick={close}><X size={18} /></button>
    </header>
    <div className="dialog-body">{children}</div>
  </dialog>;
}

export function Tabs<T extends string>({ label, items, value, select, scope }: {
  label: string; items: readonly { value: T; label: string }[]; value: T; select: (value: T) => void; scope: string;
}) {
  const group = useRef<HTMLDivElement>(null);
  return <div className="tabs" ref={group} role="tablist" aria-label={label} onKeyDown={event => {
    const index = items.findIndex(item => item.value === value);
    const count = items.length;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
      : event.key === 'ArrowRight' ? (index + 1) % count : event.key === 'ArrowLeft' ? (index + count - 1) % count : -1;
    if (next < 0) return;
    event.preventDefault();
    select(items[next].value);
    group.current?.querySelectorAll('button')[next]?.focus();
  }}>
    {items.map(item => <button key={item.value} id={scope + '-tab-' + item.value} type="button" role="tab"
      aria-selected={value === item.value} tabIndex={value === item.value ? 0 : -1}
      aria-controls={item.value === value ? scope + '-panel-' + item.value : undefined} onClick={() => select(item.value)}>{item.label}</button>)}
  </div>;
}

export function Status({ value }: { value: Invoice['snapshot']['metadata']['status'] }) {
  return <span className={'status status-' + value}>{value[0].toUpperCase() + value.slice(1)}</span>;
}

export const invoiceDraft = ({ schemaVersion, name, snapshot, archived }: Invoice) => ({ schemaVersion, name, snapshot, archived });
export const amountFor = (invoice: Invoice) => {
  const { total, lineItems } = invoice.snapshot;
  const sum = totals(lineItems);
  return total === null ? (lineItems.length && !sum.missing ? sum.total : null) : asScaled(total, 2);
};
export const formatDate = (value?: string | null) => value
  ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value))
  : '—';

type DocumentStatus = Invoice['snapshot']['metadata']['status'];

export function StatusDialog({ name, currentStatus, busy, error, clearError, close, onSave }: {
  name: string;
  currentStatus: DocumentStatus;
  busy: boolean;
  error: string;
  clearError: () => void;
  close: () => void;
  onSave: (nextStatus: DocumentStatus) => Promise<void>;
}) {
  const [nextStatus, setNextStatus] = useState<DocumentStatus>(currentStatus);
  return <Dialog title="Change document status" close={close} busy={busy}>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      if (busy || nextStatus === currentStatus) return;
      void onSave(nextStatus);
    }}>
      <p className="status-document-name">{name}</p>
      <label>Document status<select autoFocus value={nextStatus} disabled={busy}
        onChange={event => setNextStatus(event.target.value as DocumentStatus)}>
        <option value="draft">Draft</option><option value="issued">Issued (unpaid)</option>
        <option value="paid">Paid</option><option value="void">Void</option>
      </select></label>
      <p className="muted">Use Issued for a document awaiting payment. This saves the status immediately.</p>
      <Notice message={error} kind="error" onDismiss={clearError} />
      <div className="actions dialog-actions">
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="primary" disabled={busy || nextStatus === currentStatus}>{busy ? 'Saving…' : 'Save status'}</button>
      </div>
    </form>
  </Dialog>;
}

export function DeleteDialog({ title = 'Delete document', name, description, close, onConfirm, busy = false,
  error = '', clearError, confirmLabel = 'Delete document', reversible = false, pendingLabel = 'Deleting…', unavailableReason }: {
  title?: string; name: string; description: string; close: () => void; onConfirm: () => Promise<void>;
  busy?: boolean; error?: string; clearError?: () => void; confirmLabel?: string; reversible?: boolean; pendingLabel?: string; unavailableReason?: string;
}) {
  const descriptionId = useId();
  const locked = useRef(false);
  const [pending, setPending] = useState(false);
  const waiting = busy || pending;
  return <Dialog title={title} close={close} busy={waiting} className="delete-dialog" role="alertdialog" describedBy={descriptionId}>
    <div className="delete-confirmation">
      <span className="delete-confirmation-icon" aria-hidden="true"><Trash2 size={24} /></span>
      <p className="delete-target">{name}</p>
      <p id={descriptionId} className="muted">{unavailableReason || description} {!unavailableReason && !reversible && <strong>This action cannot be undone.</strong>}</p>
      <Notice message={unavailableReason ? '': error} kind="error" onDismiss={clearError} />
    </div>
    <div className="actions dialog-actions">
      <button type="button" autoFocus disabled={waiting} onClick={close}>{unavailableReason ? 'Close' : 'Cancel'}</button>
      {!unavailableReason && <button type="button" className="danger delete-confirm" disabled={waiting} onClick={() => {
        if (waiting || locked.current) return;
        locked.current = true; setPending(true);
        void onConfirm().finally(() => { locked.current = false; setPending(false); });
      }}>{waiting ? pendingLabel : confirmLabel}</button>}
    </div>
  </Dialog>;
}
