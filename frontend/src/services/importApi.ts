import {z} from 'zod';
import {record,invoicePath,pathId} from './apiClient';
import {lineItemSchema,originalSchema,id} from '../models/invoice';

const reviewSchema = z.object({
  issuer: z.record(z.string(), z.string()), recipient: z.record(z.string(), z.string()),
  metadata: z.record(z.string(), z.string()), lineItems: lineItemSchema.array(), unclassified: z.string().array(),
  warnings: z.string().array(), total: z.string().optional(), amountInWords: z.string().optional(),
});
export type ImportReview = z.infer<typeof reviewSchema>;
const multipart = (file: File) => {
  const body = new FormData();
  body.append('document', file);
  return body;
};
export const importer = {
  text: (text: string) => record(reviewSchema, '/import/text', 'POST', { text }),
  file: (file: File) => record(reviewSchema, '/import/file', 'POST', multipart(file)),
  attach: (invoiceId: string, file: File, originalId = id()) =>
    record(z.strictObject({ original: originalSchema, review: reviewSchema }),
      invoicePath(invoiceId) + '/import/' + pathId(originalId), 'POST', multipart(file)),
};
