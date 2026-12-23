import {api,all,record,invoicePath} from './apiClient';
import {invoiceSchema,draftSchema,id,type Draft} from '../models/invoice';

import {wireLayout} from './layoutWire';

const wireDraft = (value: Draft) => { const draft = draftSchema.parse(value); return {...draft,snapshot:wireLayout(draft.snapshot)}; };

export const invoices = {
  list: () => all(invoiceSchema, '/invoices'),
  get: (invoiceId: string) => record(invoiceSchema, invoicePath(invoiceId)),
  create: (draft: Draft, invoiceId = id()) => record(invoiceSchema, '/invoices', 'POST', { ...wireDraft(draft), id: invoiceId }),
  update: (invoiceId: string, version: number, draft: Draft) =>
    record(invoiceSchema, invoicePath(invoiceId), 'PUT', { version, draft: wireDraft(draft) }),
  delete: async (invoiceId: string, version?: number) => {
    if (process.env.REACT_APP_TRASH_ENABLED !== 'true') throw new Error('Bill deletion is paused until recoverable Trash is ready. Your bill has been kept.');
    return api<void>(invoicePath(invoiceId), 'DELETE', {version: version ?? (await invoices.get(invoiceId)).version});
  },
  duplicate: (invoiceId: string, name?: string) =>
    record(invoiceSchema, invoicePath(invoiceId) + '/duplicate', 'POST', { id: id(), name }),
  copySections: (invoiceId: string, body: { version: number; sourceVersion: number; sourceId: string; sections: string[] }) =>
    record(invoiceSchema, invoicePath(invoiceId) + '/copy-sections', 'POST', body),
};
