import {z} from 'zod';
import {all,record,childPath} from './apiClient';
import {invoiceSchema,revisionSchema,revisionRequestSchema} from '../models/invoice';

import {wireLayout} from './layoutWire';

export const revisions = {
  list: (invoiceId: string) => all(revisionSchema, childPath(invoiceId, 'revisions')),
  get: (invoiceId: string, revisionId: string) => record(revisionSchema, childPath(invoiceId, 'revisions', revisionId)),
  create: (invoiceId: string, data: z.input<typeof revisionRequestSchema>) => {
    const revision=revisionRequestSchema.parse(data);
    return record(revisionSchema, childPath(invoiceId, 'revisions'), 'POST', {...revision,snapshot:wireLayout(revision.snapshot)});
  },
  restore: (invoiceId: string, revisionId: string, version: number) =>
    record(invoiceSchema, childPath(invoiceId, 'revisions', revisionId) + '/restore', 'POST', { version }),
};
