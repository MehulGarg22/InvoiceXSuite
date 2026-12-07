import { useTimedMessage } from './useTimedMessage';
import { useEffect, useState } from 'react';
import { draftSchema, invoiceSchema, type Draft, type Invoice } from '../../models/invoice';
import { ApiError, errorText, invoices } from '../../services/api';
import { invoiceDraft } from './Controls';

const limit = 50;
export const draftKey = (owner: string, id: string) => 'invoice-ledger:draft:' + owner + ':' + id;
type History = { record: Invoice; baseVersion: number; draft: Draft; past: Draft[]; future: Draft[] };
const newHistory = (record: Invoice, draft = invoiceDraft(record)): History => ({ record, baseVersion: record.version, draft, past: [], future: [] });
function readCached(key: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    const draft = draftSchema.safeParse(value?.draft);
    const record = invoiceSchema.safeParse(value?.saved);
    if (draft.success && Number.isSafeInteger(value.version) && value.version > 0) return { draft: draft.data, record: record.data, version: value.version as number };
  } catch { /* Browser storage is optional. */ }
  return undefined;
}

export function useDraftWorkspace(owner: string, invoiceId: string) {
  const key = draftKey(owner, invoiceId);
  const [state, setState] = useState<History>();
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useTimedMessage();
  const [conflict, setConflict] = useState<Invoice | null>(null);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    let active = true;
    const cached = readCached(key);
    const connected = () => setOffline(false);
    const disconnected = () => setOffline(true);
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    invoices.get(invoiceId).then(record => {
      if (!active) return;
      if (cached && cached.version !== record.version) setConflict(record);
      setState({ ...newHistory(cached?.record ?? record, cached?.draft), baseVersion: cached?.version ?? record.version });
      if (cached) setNotice('Recovered your local edits.');
    }).catch(error => {
      if (!active) return;
      if (cached?.record && !(error instanceof ApiError)) {
        setOffline(true); setState(newHistory(cached.record, cached.draft)); setNotice('Opened your saved local edits.');
      } else setFailure(errorText(error));
    });
    return () => {
      active = false; window.removeEventListener('online', connected); window.removeEventListener('offline', disconnected);
    };
  }, [invoiceId, key]);

  const dirty = !!state && JSON.stringify(state.draft) !== JSON.stringify(invoiceDraft(state.record));
  useEffect(() => {
    if (!state) return;
    try {
      if (dirty) localStorage.setItem(key, JSON.stringify({ saved: state.record, version: state.baseVersion, draft: state.draft }));
      else localStorage.removeItem(key);
    } catch { /* Browser storage is optional. */ }
  }, [dirty, key, state]);

  function change(updater: (draft: Draft) => Draft) {
    setNotice('');
    setState(current => {
      if (!current) return current;
      const next = updater(current.draft);
      if (next === current.draft) return current;
      return { ...current, draft: next, past: [...current.past.slice(-limit + 1), current.draft], future: [] };
    });
  }
  function undo() {
    setState(current => current && current.past.length ? {
      ...current, draft: current.past[current.past.length - 1], past: current.past.slice(0, -1), future: [current.draft, ...current.future],
    } : current);
  }
  function redo() {
    setState(current => current && current.future.length ? {
      ...current, draft: current.future[0], past: [...current.past, current.draft], future: current.future.slice(1),
    } : current);
  }
  function accept(record: Invoice, keepEdits = false) {
    setState(current => newHistory(record, keepEdits && current ? current.draft : invoiceDraft(record)));
    setConflict(null); setOffline(false);
  }
  async function save() {
    if (!state || conflict) return;
    const payload = draftSchema.parse(state.draft);
    try {
      const record = await invoices.update(invoiceId, state.record.version, payload);
      // Preserve the edits made after the request started.
      setState(current => current && { ...current, record, baseVersion: record.version,
        draft: current.draft === state.draft ? invoiceDraft(record) : current.draft });
      setNotice('Changes saved.'); setOffline(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConflict(await invoices.get(invoiceId));
        return;
      }
      if (!(error instanceof ApiError)) setOffline(!navigator.onLine);
      throw error;
    }
  }
  return { state, dirty, failure, notice, conflict, offline, change, undo, redo, accept, save };
}
