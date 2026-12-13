import {z} from 'zod';
import {api,all,record,childPath} from './apiClient';
import {exportSchema,exportRequestSchema} from '../models/invoice';
import {pending,uploadInfo,sendFileForVerification,fileDownload} from './files';

export async function uploadExport(invoiceId: string, data: Omit<z.input<typeof exportRequestSchema>, 'size' | 'checksum' | 'mime'>, blob: Blob) {
  const meta = exportRequestSchema.parse({ ...await uploadInfo(blob, data.id), ...data, mime: 'application/pdf' });
  const path = childPath(invoiceId, 'exports');
  const result = await record(pending(exportSchema), path, 'POST', meta);
  await sendFileForVerification(result.upload, blob);
  return record(exportSchema, path + '/' + meta.id + '/complete', 'POST');
}
export const exportsApi = {
  list: (invoiceId: string) => all(exportSchema, childPath(invoiceId, 'exports')),
  download: (invoiceId: string, exportId: string) => fileDownload(childPath(invoiceId, 'exports', exportId) + '/download'),
  rename: (invoiceId: string, exportId: string, label: string) =>
    record(exportSchema, childPath(invoiceId, 'exports', exportId), 'PATCH', { label }),
  delete: (invoiceId: string, exportId: string) => api<void>(childPath(invoiceId, 'exports', exportId), 'DELETE'),
};
