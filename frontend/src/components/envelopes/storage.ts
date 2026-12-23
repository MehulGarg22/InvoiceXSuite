import type { Address, Batch } from './model';

export type Drafts = { batches: Batch[]; profiles: { id: string; label: string; address: Address }[]; defaultSender?: Address; current?: string };
const emptyDrafts = (): Drafts => ({batches:[],profiles:[]});
function openStore() {
  return new Promise<IDBDatabase>((resolve,reject) => {
    const request = indexedDB.open('nyaydesk-envelope-labels', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('owners');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
export async function readDrafts(owner: string) {
  const db = await openStore();
  try {
    return await new Promise<Drafts>((resolve,reject) => {
      const request = db.transaction('owners').objectStore('owners').get(owner);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve((request.result as Drafts | undefined) ?? emptyDrafts());
    });
  } finally { db.close(); }
}
export async function saveDrafts(owner: string, drafts: Drafts) {
  const db = await openStore();
  try {
    await new Promise<void>((resolve,reject) => {
      const transaction = db.transaction('owners','readwrite');
      transaction.objectStore('owners').put(drafts,owner);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
