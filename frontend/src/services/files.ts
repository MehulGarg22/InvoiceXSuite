import axios from 'axios';
import {z} from 'zod';
import {id} from '../models/invoice';
import {record} from './apiClient';
export const uploadSchema = z.strictObject({ url: z.string().min(1), headers: z.record(z.string(), z.string()) }).nullable();
export type Upload = z.infer<typeof uploadSchema>;
export const pending = <S extends z.ZodType>(schema: S) => z.strictObject({ upload: uploadSchema, record: schema });
const downloadSchema = z.strictObject({ url: z.string().min(1) });

export async function sha256(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function signedUrl(value: string) {
  const url = new URL(value, window.location.origin);
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/^invoice-ledger-[a-z0-9-]+\.s3\.us-east-1\.amazonaws\.com$/.test(url.hostname)) {
    throw new Error('The file URL is outside InvoiceLedger storage.');
  }
  return url.href;
}

export async function sendFile(upload: Upload, blob: Blob) {
  if (!upload) return;
  // Signed URLs use only the exact S3-request headers and never carry a Cognito token.
  await axios.put(signedUrl(upload.url), blob, { headers: upload.headers });
}
export async function sendFileForVerification(upload: Upload, blob: Blob) {
  try { await sendFile(upload, blob); }
  catch (error) {
    // A retried conditional PUT can encounter bytes saved by its first attempt.
    if (!axios.isAxiosError(error) || ![409, 412].includes(error.response?.status ?? 0)) throw error;
  }
}
export async function fileDownload(path: string, signal?: AbortSignal) {
  const { url } = await record(downloadSchema, path);
  return (await axios.get<Blob>(signedUrl(url), { responseType: 'blob', signal, timeout: 30_000 })).data;
}
export async function downloadSignedBlob(url: string) { return (await axios.get<Blob>(signedUrl(url), {responseType: 'blob', timeout: 30_000})).data; }
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const pdfName = (value: string) => (value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().replace(/\.pdf$/i, '').slice(0, 120) || 'invoice') + '.pdf';
export const uploadInfo = async (blob: Blob, fileId = id()) => ({ id: fileId, size: blob.size, checksum: await sha256(blob) });
