import { useTimedMessage } from './useTimedMessage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { draftSchema, invoiceSchema, type Draft, type Invoice } from '../../models/invoice';
import { ApiError, errorText, invoices } from '../../services/api';
import { invoiceDraft } from './Controls';
import { cloudLayoutEnabled, readLocalLayout, wireDesign, withLayout, writeLocalLayout } from '../../services/layoutWire';
import { cloudFontsEnabled, fontOnDevice, rememberFont, wireFont, withFont } from '../../services/fontWire';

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
  const latest = useRef(state); latest.current = state;
  const currentConflict = useRef(conflict); currentConflict.current = conflict;
  const inFlight = useRef<Promise<Invoice> | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    const cached = readCached(key);
    const local = readLocalLayout(owner,invoiceId);
    const connected = () => setOffline(false);
    const disconnected = () => setOffline(true);
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    invoices.get(invoiceId).then(record => {
      if (!active) return;
      if (cached && cached.version !== record.version) setConflict(record);
      const base = cached?.record ?? record;
      const matchingVersion = base.version === record.version;
      const baseSnapshot = cloudFontsEnabled && matchingVersion ? withFont(base.snapshot,record.snapshot.design.font) : base.snapshot;
      const localSnapshot = fontOnDevice(baseSnapshot,owner,'invoice',invoiceId);
      const savedSnapshot = cloudFontsEnabled ? baseSnapshot : localSnapshot;
      const saved = {...base,snapshot:!cloudLayoutEnabled && local ? withLayout(savedSnapshot,local) : savedSnapshot};
      const draft = cached?.draft ?? {...invoiceDraft(saved),snapshot:local ? withLayout(localSnapshot,local) : localSnapshot};
      setState({ ...newHistory(saved,draft), baseVersion: cached?.version ?? record.version });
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
  }, [invoiceId, key, owner, setNotice]);

  const dirty = !!state && JSON.stringify(state.draft) !== JSON.stringify(invoiceDraft(state.record));
  useEffect(() => {
    if (!state) return;
    try {
      if (dirty) localStorage.setItem(key, JSON.stringify({ saved: state.record, version: state.baseVersion, draft: state.draft }));
      else localStorage.removeItem(key);
    } catch { /* Browser storage is optional. */ }
  }, [dirty, key, state]);

  const localLayout = state?.draft.snapshot.design.blockLayouts;
  const savedLayout = state?.record.snapshot.design.blockLayouts;
  const loaded = !!state;
  useEffect(() => {
    if (!loaded) return;
    try {
      const stored = readLocalLayout(owner,invoiceId);
      if (!cloudLayoutEnabled && (localLayout || stored)) writeLocalLayout(owner,invoiceId,localLayout ?? {});
      if (cloudLayoutEnabled && stored && JSON.stringify(localLayout ?? {}) === JSON.stringify(savedLayout ?? {})) {
        writeLocalLayout(owner,invoiceId,undefined);
      }
    } catch {
      setFailure('This browser could not store the bill layout. Check your browser storage before leaving.');
    }
  }, [owner,invoiceId,loaded,localLayout,savedLayout]);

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
  function accept(record: Invoice, keepEdits = false, retainLocalFont = true) {
    setState(current => {
      const retained = current?.draft.snapshot.design.blockLayouts;
      const snapshot = !cloudLayoutEnabled && current ? withLayout(record.snapshot,retained) : record.snapshot;
      const saved = {...record,snapshot:retainLocalFont && !cloudFontsEnabled ? fontOnDevice(snapshot,owner,'invoice',invoiceId) : snapshot};
      return newHistory(saved, keepEdits && current ? current.draft : invoiceDraft(saved));
    });
    setConflict(null); setOffline(false);
  }
  const saveDraft = useCallback(async (updater?: (draft: Draft) => Draft): Promise<Invoice> => {
    if (inFlight.current) { await inFlight.current; return saveDraft(updater); }
    const current = latest.current;
    if (!current) throw new Error('Wait for the document to finish opening.');
    if (currentConflict.current) throw new Error('Resolve the save conflict before saving or exporting.');
    const targetDraft = updater ? updater(current.draft) : current.draft;
    const payload = draftSchema.parse(targetDraft);
    const savedDraft = draftSchema.parse(invoiceDraft(current.record));
    if (!updater && JSON.stringify(payload) === JSON.stringify(savedDraft)) return current.record;
    const localOnly = JSON.stringify({...payload,snapshot:wireDesign(payload.snapshot)}) ===
      JSON.stringify({...savedDraft,snapshot:wireDesign(savedDraft.snapshot)});
    if (!localOnly && !navigator.onLine) throw new Error('You are offline. Your edits are kept locally. Connect to save or export them.');
    const request = (async () => {
      try {
        const returned = localOnly ? current.record : await invoices.update(invoiceId,current.record.version,payload);
        const font = payload.snapshot.design.font;
        const savedSnapshot = cloudLayoutEnabled ? returned.snapshot : withLayout(returned.snapshot,payload.snapshot.design.blockLayouts);
        const savedFont = localOnly || wireFont(font) !== font ? font : returned.snapshot.design.font;
        const fontKeptOnDevice = wireFont(savedFont) !== savedFont;
        const hadDeviceFont = wireFont(current.record.snapshot.design.font) !== current.record.snapshot.design.font;
        const fontRemembered = !(fontKeptOnDevice || hadDeviceFont || cloudFontsEnabled)
          || rememberFont(owner,'invoice',invoiceId,savedFont);
        const record = {...returned,snapshot:withFont(savedSnapshot,savedFont)};
        const active = latest.current;
        if (active) {
          const next = { ...active, record, baseVersion: record.version,
            draft: active.draft === current.draft ? invoiceDraft(record) : active.draft };
          latest.current = next; setState(next);
        }
        if (!fontRemembered && !cloudFontsEnabled) setFailure('Saved. Browser storage could not keep the selected typeface for your next visit.');
        else setNotice(localOnly ? 'Changes saved on this device.' : fontKeptOnDevice ? 'Bill saved. Typeface kept on this device.' : 'Changes saved.');
        if (!localOnly) setOffline(false);
        return record;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          const record = await invoices.get(invoiceId);
          currentConflict.current = record; setConflict(record);
        }
        if (!(error instanceof ApiError)) setOffline(!navigator.onLine);
        throw error;
      }
    })();
    inFlight.current = request; setSaving(true);
    try { return await request; }
    finally { inFlight.current = undefined; setSaving(false); }
  }, [invoiceId, owner, setNotice]);
  const save = useCallback(() => saveDraft(), [saveDraft]);
  const applyAndSave = useCallback((updater: (draft: Draft) => Draft) => saveDraft(updater), [saveDraft]);
  const clearFailure = useCallback(() => setFailure(''), []);
  const clearNotice = useCallback(() => setNotice(''), [setNotice]);
  return { state, dirty, failure, notice, clearFailure, clearNotice, conflict, offline, change, undo, redo, accept, save, applyAndSave, saving };
}
