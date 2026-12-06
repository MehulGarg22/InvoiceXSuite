import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, errorText } from '../../services/api';
import { draftOf, draftSchema, type Draft, type Resume } from '../../models/resume';

type SaveStatus = 'Saved' | 'Unsaved' | 'Saving' | 'Offline' | 'Failed' | 'Conflict';
type Recovery = { version: number; draft: Draft };
const same = (first: Draft, second: Draft) => JSON.stringify(first) === JSON.stringify(second);
export function useDraft(initial: Resume, owner: string) {
  const key = 'ddg:draft:' + owner + ':' + initial.id;
  const [recovery] = useState<Recovery | undefined>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (value && Number.isInteger(value.version)) return { version: value.version, draft: draftSchema.parse(value.draft) };
    } catch { /* A malformed or unavailable recovery cache does not block opening the document. */ }
  });
  const [draft, setDraft] = useState(recovery?.draft ?? draftOf(initial));
  const [status, setStatus] = useState<SaveStatus>(recovery ? recovery.version === initial.version ? 'Unsaved' : 'Conflict' : 'Saved');
  const [message, setMessage] = useState('');
  const [past, setPast] = useState<Draft[]>([]);
  const [future, setFuture] = useState<Draft[]>([]);
  const current = useRef(draft);
  const saved = useRef(initial);
  const active = useRef<Promise<Resume> | null>(null);
  const conflict = useRef(Boolean(recovery && recovery.version !== initial.version));

  const changeState = useCallback((value: Draft) => {
    current.current = value;
    setDraft(value);
    setStatus(conflict.current ? 'Conflict' : 'Unsaved');
    try {
      localStorage.setItem(key, JSON.stringify({ version: saved.current.version, draft: value }));
    } catch { setMessage('Browser recovery storage is unavailable. Keep this tab open until the draft saves.'); }
  }, [key]);
  const change = (next: Draft | ((draft: Draft) => Draft), record = true) => {
    const value = typeof next === 'function' ? next(current.current) : next;
    if (same(current.current, value)) return;
    if (record) {
      const prior = current.current;
      setPast(items => [...items.slice(-59), prior]);
      setFuture([]);
    }
    changeState(value);
  };
  const undo = () => {
    if (!past.length) return;
    const prior = current.current;
    setFuture(items => [prior, ...items]);
    setPast(past.slice(0, -1));
    changeState(past.at(-1)!);
  };
  const redo = () => {
    if (!future.length) return;
    const prior = current.current;
    setPast(items => [...items, prior]);
    setFuture(future.slice(1));
    changeState(future[0]);
  };

  const save = useCallback(async (): Promise<Resume> => {
    if (active.current) {
      await active.current;
      if (same(current.current, draftOf(saved.current))) return saved.current;
      return save();
    }
    if (conflict.current) throw new ApiError(409, 'Review the save conflict before retrying.');
    if (same(current.current, draftOf(saved.current))) { setStatus('Saved'); return saved.current; }
    if (!navigator.onLine) { setStatus('Offline'); throw new Error('Your edits are waiting for a connection.'); }
    const draftToSave = draftSchema.parse(current.current);
    setStatus('Saving');
    setMessage('');
    const promise = api<Resume>('/resumes/' + saved.current.id, 'PUT', { version: saved.current.version, draft: draftToSave });
    active.current = promise;
    try {
      const result = await promise;
      saved.current = result;
      const upToDate = same(current.current, draftToSave);
      setStatus(upToDate ? 'Saved' : 'Unsaved');
      try {
        if (upToDate) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify({ version: result.version, draft: current.current }));
      } catch { /* Cloud save succeeded even if recovery storage is unavailable. */ }
      return result;
    } catch (error) {
      conflict.current = error instanceof ApiError && error.status === 409;
      setStatus(conflict.current ? 'Conflict' : navigator.onLine ? 'Failed' : 'Offline');
      setMessage(errorText(error));
      throw error;
    } finally {
      if (active.current === promise) active.current = null;
    }
  }, [key]);
  useEffect(() => {
    if (status !== 'Unsaved') return;
    const timer = setTimeout(() => {
      if (draftSchema.safeParse(current.current).success) void save().catch(() => undefined);
      else { setStatus('Failed'); setMessage('Fix the invalid draft fields before saving.'); }
    }, 850);
    return () => clearTimeout(timer);
  }, [draft, status, save]);
  useEffect(() => {
    const online = () => { if (!conflict.current) void save().catch(() => undefined); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!same(current.current, draftOf(saved.current))) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('online', online);
    window.addEventListener('beforeunload', beforeUnload);
    return () => { window.removeEventListener('online', online); window.removeEventListener('beforeunload', beforeUnload); };
  }, [save]);
  const replace = (resume: Resume) => {
    saved.current = resume;
    conflict.current = false;
    current.current = draftOf(resume);
    setDraft(current.current);
    setStatus('Saved');
    setMessage('');
    setPast([]);
    setFuture([]);
    try { localStorage.removeItem(key); } catch { /* Recovery storage may be disabled. */ }
  };
  const resolve = async (keep: boolean) => {
    const latest = await api<Resume>('/resumes/' + initial.id);
    if (!keep) { replace(latest); return; }
    saved.current = latest;
    conflict.current = false;
    changeState(current.current);
    await save();
  };
  return { draft, change, status, message, save, resolve, replace, undo, redo, past: past.length, future: future.length,
    dirty: () => !same(current.current, draftOf(saved.current)) };
}
