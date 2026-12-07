import axios from 'axios';
import { z } from 'zod';
import { getSession } from '../components/loginAuth/auth';
import {
  assetSchema, backupSchema, draftSchema, exportSchema, exportRequestSchema, id, identifier, imageMimeSchema, invoiceSchema,
  lineItemSchema, originalRequestSchema, originalSchema, pageSchema, presetRequestSchema, presetSchema, revisionRequestSchema,
  revisionSchema, settingsSchema, type AssetKind, type Backup, type Draft, type Settings,
} from '../models/invoice';

export const development = process.env.NODE_ENV === 'development' && process.env.REACT_APP_INVOICE_LEDGER_DEVELOPMENT === 'true';
const hostedDevelopment = process.env.NODE_ENV === 'development' && process.env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV === 'true';
const apiBase = () => development || hostedDevelopment ? '' : (process.env.REACT_APP_BASE_URL ?? '').replace(/\/+$/, '');
const knownError: Record<number, string> = {
  401: 'Sign in to continue.', 403: 'Access denied.', 404: 'That record was not found.',
  409: 'This record changed. Reload and try again.', 413: 'The request exceeds the supported size.',
  422: 'Check the values and try again.',
};

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly fields?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, method = 'GET', data?: unknown, signal?: AbortSignal): Promise<T> {
  if (!/^\/[a-z0-9]/i.test(path) || path.includes('\\')) throw new Error('Invalid InvoiceLedger API path.');
  const base = apiBase();
  if (!development && !hostedDevelopment && !base) throw new Error('Configure the InvoiceLedger API URL.');
  const headers: Record<string, string> = {};
  if (!development) {
    const token = (await getSession())?.getIdToken().getJwtToken();
    if (!token) throw new ApiError(401, knownError[401]);
    headers.Authorization = 'Bearer ' + token;
  }
  const response = await axios.request<T>({
    url: base + '/api' + path, method, headers, data, signal, timeout: 30_000, validateStatus: () => true,
  });
  if (response.status >= 200 && response.status < 300) return response.data;
  const body = response.data as { detail?: unknown; fields?: unknown } | undefined;
  const detail = typeof body?.detail === 'string' && body.detail ? body.detail : undefined;
  throw new ApiError(response.status, detail ?? knownError[response.status] ?? 'The request failed.', body?.fields);
}

const record = <S extends z.ZodType>(schema: S, path: string, method = 'GET', body?: unknown) =>
  api<unknown>(path, method, body).then(value => schema.parse(value));

export async function all<S extends z.ZodType>(schema: S, path: string) {
  const result: z.output<S>[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  do {
    const suffix: string = cursor ? (path.includes('?') ? '&' : '?') + 'cursor=' + encodeURIComponent(cursor) : '';
    const page: { items: z.output<S>[]; cursor: string | null } = await record(pageSchema(schema), path + suffix);
    result.push(...page.items);
    cursor = page.cursor;
    if (cursor && seen.has(cursor)) throw new Error('Repeated pagination cursor.');
    if (cursor) seen.add(cursor);
  } while (cursor);
  return result;
}

export function errorText(error: unknown): string {
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    if (!issue) return 'Check the document values.';
    const field = String(issue.path.at(-1) ?? 'document').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return 'Check ' + field + '. ' + issue.message;
  }
  return error instanceof Error ? error.message : 'The request failed. Try again.';
}
const pathId = (value: string) => identifier.parse(value);
const invoicePath = (invoiceId: string) => '/invoices/' + pathId(invoiceId);
const childPath = (invoiceId: string, type: 'exports' | 'originals' | 'revisions', child?: string) =>
  invoicePath(invoiceId) + '/' + type + (child === undefined ? '' : '/' + pathId(child));

export const invoices = {
  list: () => all(invoiceSchema, '/invoices'),
  get: (invoiceId: string) => record(invoiceSchema, invoicePath(invoiceId)),
  create: (draft: Draft, invoiceId = id()) => record(invoiceSchema, '/invoices', 'POST', { ...draftSchema.parse(draft), id: invoiceId }),
  update: (invoiceId: string, version: number, draft: Draft) =>
    record(invoiceSchema, invoicePath(invoiceId), 'PUT', { version, draft: draftSchema.parse(draft) }),
  delete: (invoiceId: string) => api<void>(invoicePath(invoiceId), 'DELETE'),
  duplicate: (invoiceId: string, name?: string) =>
    record(invoiceSchema, invoicePath(invoiceId) + '/duplicate', 'POST', { id: id(), name }),
  copySections: (invoiceId: string, body: { version: number; sourceVersion: number; sourceId: string; sections: string[] }) =>
    record(invoiceSchema, invoicePath(invoiceId) + '/copy-sections', 'POST', body),
};
export const revisions = {
  list: (invoiceId: string) => all(revisionSchema, childPath(invoiceId, 'revisions')),
  get: (invoiceId: string, revisionId: string) => record(revisionSchema, childPath(invoiceId, 'revisions', revisionId)),
  create: (invoiceId: string, data: z.input<typeof revisionRequestSchema>) =>
    record(revisionSchema, childPath(invoiceId, 'revisions'), 'POST', revisionRequestSchema.parse(data)),
  restore: (invoiceId: string, revisionId: string, version: number) =>
    record(invoiceSchema, childPath(invoiceId, 'revisions', revisionId) + '/restore', 'POST', { version }),
};

const uploadSchema = z.strictObject({ url: z.string().min(1), headers: z.record(z.string(), z.string()) }).nullable();
type Upload = z.infer<typeof uploadSchema>;
const pending = <S extends z.ZodType>(schema: S) => z.strictObject({ upload: uploadSchema, record: schema });
const downloadSchema = z.strictObject({ url: z.string().min(1) });

export async function sha256(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function signedUrl(value: string) {
  const url = new URL(value, window.location.origin);
  if (development && url.origin === window.location.origin && url.pathname.startsWith('/api/development/files/')) {
    return url.href;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/^invoice-ledger-[a-z0-9-]+\.s3\.us-east-1\.amazonaws\.com$/.test(url.hostname)) {
    throw new Error('The file URL is outside InvoiceLedger storage.');
  }
  return hostedDevelopment ? '/__invoice-ledger/storage/' + url.hostname + url.pathname + url.search : url.href;
}

export async function sendFile(upload: Upload, blob: Blob) {
  if (!upload) return;
  // Signed URLs use only the exact S3-request headers and never carry a Cognito token.
  await axios.put(signedUrl(upload.url), blob, { headers: upload.headers });
}
async function sendFileForVerification(upload: Upload, blob: Blob) {
  try { await sendFile(upload, blob); }
  catch (error) {
    // A retried conditional PUT can encounter bytes saved by its first attempt.
    if (!axios.isAxiosError(error) || ![409, 412].includes(error.response?.status ?? 0)) throw error;
  }
}
export async function fileDownload(path: string, signal?: AbortSignal) {
  const { url } = await record(downloadSchema, path);
  return (await axios.get<Blob>(signedUrl(url), { responseType: 'blob', signal })).data;
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const pdfName = (value: string) => (value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().replace(/\.pdf$/i, '').slice(0, 120) || 'invoice') + '.pdf';
const uploadInfo = async (blob: Blob, fileId = id()) => ({ id: fileId, size: blob.size, checksum: await sha256(blob) });

export async function createAsset(file: File, kind: AssetKind) {
  const mime = imageMimeSchema.parse(file.type);
  if (!file.size || file.size > 2 * 1024 * 1024) throw new Error('Select a PNG or JPEG up to 2 MiB.');
  const { upload, record: asset } = await record(pending(assetSchema), '/assets', 'POST', {
    ...await uploadInfo(file), mime, name: file.name.slice(0, 300), kind,
  });
  await sendFile(upload, file);
  return record(assetSchema, '/assets/' + asset.id + '/complete', 'POST');
}
export const assets = {
  list: () => all(assetSchema, '/assets'), download: (assetId: string, signal?: AbortSignal) =>
    fileDownload('/assets/' + pathId(assetId) + '/download', signal),
  delete: (assetId: string) => api<void>('/assets/' + pathId(assetId), 'DELETE'),
};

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
export const presets = {
  list: () => all(presetSchema, '/presets'),
  create: (body: z.input<typeof presetRequestSchema>) => record(presetSchema, '/presets', 'POST', presetRequestSchema.parse(body)),
  delete: (presetId: string) => api<void>('/presets/' + pathId(presetId), 'DELETE'),
};
export const settings = {
  get: () => record(settingsSchema, '/settings'),
  update: (value: Settings) => record(settingsSchema, '/settings', 'PUT', settingsSchema.parse(value)),
};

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

const backupCollections = {
  invoices: invoiceSchema, revisions: revisionSchema, exports: exportSchema,
  originals: originalSchema, assets: assetSchema, presets: presetSchema,
};
const manifest = z.strictObject({ schemaVersion: z.literal(1), createdAt: z.string().datetime({ offset: true }), settings: settingsSchema });
type Stage =
  | { asset: Pick<AssetForStage, 'id' | 'mime' | 'size' | 'checksum' | 'kind'> }
  | { original: z.input<typeof originalRequestSchema>; invoiceId: string }
  | { export: z.input<typeof exportRequestSchema>; invoiceId: string };
type AssetForStage = z.output<typeof assetSchema>;
export const backups = {
  manifest: () => record(manifest, '/backup/manifest'),
  collection: <K extends keyof typeof backupCollections>(name: K) =>
    all(backupCollections[name] as z.ZodType<Backup[K][number]>, '/backup/' + name),
  stage: async (data: Stage, blob: Blob) => {
    const { upload } = await record(z.strictObject({ upload: uploadSchema }), '/backup/stage', 'POST', data);
    await sendFileForVerification(upload, blob);
  },
  restore: (data: Backup, mode: 'merge' | 'replace') =>
    record(z.strictObject({ restored: z.number().int() }), '/backup/restore', 'POST', {
      backup: backupSchema.parse(data), confirmed: true, mode,
    }),
};
const maintenanceResult = z.strictObject({ removed: z.number().int(), cursor: z.string().nullable() });
const cursorParam = (cursor?: string) => cursor ? '&cursor=' + encodeURIComponent(cursor) : '';
export const maintenance = {
  abandoned: (collection: 'assets' | 'exports' | 'originals', cursor?: string) =>
    record(maintenanceResult, '/maintenance/abandoned-uploads?collection=' + collection + cursorParam(cursor), 'POST'),
  invoice: (invoiceId: string, collection: 'revisions' | 'exports' | 'originals', cursor?: string) =>
    record(maintenanceResult, '/maintenance/invoices/' + pathId(invoiceId) + '?collection=' + collection + cursorParam(cursor), 'POST'),
};
