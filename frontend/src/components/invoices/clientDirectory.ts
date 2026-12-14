import { useEffect, useState } from 'react';
import { id, recipientSchema, type Draft, type Invoice, type Recipient } from '../../models/invoice';
import { invoices } from '../../services/api';

export type SavedClient = { key: string; name: string; recipient: Recipient; updatedAt: string; latestBill?: Invoice };
export const companyKey = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
export const clientName = (recipient: Recipient) => (recipient.organization || recipient.clientName).trim();
const storageKey = (owner: string) => 'invoice-ledger:clients:' + owner;
const eventName = 'invoice-ledger-clients-changed';

type DirectoryState = { rows: SavedClient[]; deletedKeys: string[] };
function readDirectory(owner: string): DirectoryState {
  const empty: DirectoryState = { rows: [], deletedKeys: [] };
  if (!owner) return empty;
  try {
    const data = JSON.parse(localStorage.getItem(storageKey(owner)) || '[]');
    // Older installations stored just the contacts array.
    const entries: unknown = Array.isArray(data) ? data : data?.entries;
    if (!Array.isArray(entries)) return empty;
    const deletedKeys = Array.isArray(data?.deletedKeys) ? Array.from(new Set<string>(data.deletedKeys
      .filter((key: unknown): key is string => typeof key === 'string' && Boolean(key.trim())).map(companyKey))) : [];
    const deleted = new Set(deletedKeys);
    const rows = entries.slice(0, 1000).flatMap(value => {
      const parsed = recipientSchema.safeParse(value?.recipient);
      if (!parsed.success || typeof value?.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))) return [];
      const name = clientName(parsed.data), key = companyKey(name);
      return name && !deleted.has(key) ? [{ key, name, recipient: parsed.data, updatedAt: value.updatedAt }] : [];
    });
    return { rows, deletedKeys };
  } catch { return empty; }
}
export const readSavedClients = (owner: string) => readDirectory(owner).rows;
export const readDeletedClientKeys = (owner: string) => readDirectory(owner).deletedKeys;
function writeDirectory(owner: string, rows: SavedClient[], deletedKeys: string[]) {
  // One storage write keeps entry removal and suppression of bill-derived contacts atomic.
  localStorage.setItem(storageKey(owner), JSON.stringify({
    entries: rows.map(({ recipient, updatedAt }) => ({ recipient, updatedAt })), deletedKeys,
  }));
  window.dispatchEvent(new CustomEvent(eventName, { detail: owner }));
}
export function saveClient(owner: string, recipient: Recipient) {
  if (!owner) throw new Error('Sign in before saving a client.');
  const contact = recipientSchema.parse(recipient), name = clientName(contact);
  if (!name) throw new Error('Enter an organization or client name before saving.');
  const state = readDirectory(owner), key = companyKey(name), rows = state.rows.filter(row => row.key !== key);
  if (rows.length >= 1000) throw new Error('The saved client directory is full.');
  try {
    writeDirectory(owner, [...rows, { key, name, recipient: contact, updatedAt: new Date().toISOString() }],
      state.deletedKeys.filter(value => value !== key));
  } catch { throw new Error('Client details could not be saved on this device. Check browser storage and try again.'); }
}
export function deleteClient(owner: string, clientKey: string) {
  if (!owner) throw new Error('Sign in before deleting a client.');
  const key = companyKey(clientKey);
  if (!key) throw new Error('Select a client to delete.');
  const state = readDirectory(owner);
  try { writeDirectory(owner, state.rows.filter(row => row.key !== key), [...new Set([...state.deletedKeys, key])]); }
  catch { throw new Error('Client could not be deleted on this device. Check browser storage and try again.'); }
}

export function mergeClients(bills: Invoice[], local: SavedClient[], deletedKeys: string[] = []): SavedClient[] {
  const directory = new Map<string, SavedClient>();
  for (const bill of [...bills].sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt) || a.id.localeCompare(b.id))) {
    const recipient = bill.snapshot.recipient, name = clientName(recipient);
    if (!name) continue;
    const key = companyKey(name);
    directory.set(key, { key, name, recipient, updatedAt: bill.updatedAt, latestBill: bill });
  }
  for (const row of local) {
    const previous = directory.get(row.key);
    if (!previous || Date.parse(row.updatedAt) >= Date.parse(previous.updatedAt)) directory.set(row.key, { ...row, latestBill: previous?.latestBill });
  }
  return [...directory.values()].filter(row => !deletedKeys.includes(row.key)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

export function nextBillNumber(key: string, bills: Invoice[]): string {
  const numbers = bills.filter(bill => companyKey(clientName(bill.snapshot.recipient)) === key)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id))
    .map(bill => (bill.snapshot.metadata.invoiceNumber || bill.snapshot.metadata.number).trim()).filter(Boolean);
  const latest = numbers.find(number => /\d+\D*$/.test(number));
  if (!latest) return '1';
  const match = /^(.*?)(\d+)(\D*)$/.exec(latest)!;
  let maximum = BigInt(match[2]);
  for (const number of numbers) {
    const parts = /^(.*?)(\d+)(\D*)$/.exec(number);
    if (parts && parts[1] === match[1] && parts[3] === match[3] && BigInt(parts[2]) > maximum) maximum = BigInt(parts[2]);
  }
  return match[1] + String(maximum + 1n).padStart(match[2].length, '0') + match[3];
}

export function applyClient(draft: Draft, recipient: Recipient, number: string, copyFrom?: Invoice): Draft {
  return { ...draft, snapshot: { ...draft.snapshot, recipient: recipientSchema.parse(recipient),
    metadata: { ...draft.snapshot.metadata, invoiceNumber: number.trim(), number: number.trim(), status: 'draft' },
    ...(copyFrom ? { lineItems: copyFrom.snapshot.lineItems.map(row => ({ ...row, id: id(), ...(row.customValues ? { customValues: { ...row.customValues } } : {}) })),
      customColumns: copyFrom.snapshot.customColumns?.map(column => ({ ...column })) } : {}),
  } };
}

export function useSavedClients(owner: string, bills?: Invoice[], fetchBills = false) {
  const [local, setLocal] = useState(() => ({ owner, ...readDirectory(owner) }));
  const [remote, setRemote] = useState<{ owner: string; rows: Invoice[] }>({ owner, rows: [] });
  const [failure, setFailure] = useState('');
  const [settledOwner, setSettledOwner] = useState('');
  const shouldFetch = Boolean(owner && fetchBills && typeof invoices?.list === 'function');
  useEffect(() => {
    const refresh = () => setLocal({ owner, ...readDirectory(owner) });
    const changed = (event: Event) => { if (event instanceof CustomEvent && event.detail === owner) refresh(); };
    const stored = (event: StorageEvent) => { if (event.key === storageKey(owner) || event.key === null) refresh(); };
    refresh(); window.addEventListener(eventName, changed); window.addEventListener('storage', stored);
    return () => { window.removeEventListener(eventName, changed); window.removeEventListener('storage', stored); };
  }, [owner]);
  useEffect(() => {
    if (!shouldFetch) return;
    let active = true; setFailure(''); setSettledOwner('');
    invoices.list().then(rows => { if (active) setRemote({ owner, rows }); }).catch(() => {
      if (active) setFailure('Clients from existing bills could not be loaded. Locally saved clients are still available.');
    }).finally(() => { if (active) setSettledOwner(owner); });
    return () => { active = false; };
  }, [owner, shouldFetch]);
  const records = bills ?? (remote.owner === owner ? remote.rows : []);
  return { clients: mergeClients(records, local.owner === owner ? local.rows : [], local.owner === owner ? local.deletedKeys : readDeletedClientKeys(owner)), failure, loading: shouldFetch && settledOwner !== owner };
}
