import {z} from 'zod';
import {api,all,record,childPath} from './apiClient';
import {originalSchema,originalRequestSchema,id} from '../models/invoice';
import {pending,uploadInfo,sendFile,fileDownload} from './files';

export async function uploadOriginal(invoiceId: string, file: File, mime: z.input<typeof originalRequestSchema>['mime'], originalId = id()) {
  const body = originalRequestSchema.parse({ ...await uploadInfo(file, originalId), filename: file.name, mime });
  const path = childPath(invoiceId, 'originals');
  const { upload } = await record(pending(originalSchema), path, 'POST', body);
  await sendFile(upload, file);
  return record(originalSchema, path + '/' + body.id + '/complete', 'POST');
}
export const originals = {
  list: (invoiceId: string) => all(originalSchema, childPath(invoiceId, 'originals')),
  download: (invoiceId: string, originalId: string) => fileDownload(childPath(invoiceId, 'originals', originalId) + '/download'),
  delete: (invoiceId: string, originalId: string) => api<void>(childPath(invoiceId, 'originals', originalId), 'DELETE'),
};
