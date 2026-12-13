import axios from 'axios';
import { z } from 'zod';
import { getSession } from '../components/loginAuth/auth';
import { pageSchema, identifier } from '../models/invoice';
// Endpoint paths stay in frontend/.env. Each operation uses a Cognito ID token.
export function joinApiUrl(base: string, path: string) {
  return base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
}
const operations = () => [
  { method: 'GET', path: '/api/trash', configured: process.env.REACT_APP_TRASH_FETCH },
  { method: 'POST', path: '/api/trash/{invoice_id}/restore', configured: process.env.REACT_APP_TRASH_RESTORE },
  { method: 'DELETE', path: '/api/trash/{invoice_id}', configured: process.env.REACT_APP_TRASH_DELETE },
  { method: 'GET', path: '/api/session', configured: process.env.REACT_APP_SESSION_GET },
  { method: 'GET', path: '/api/invoices', configured: process.env.REACT_APP_INVOICES_FETCH },
  { method: 'POST', path: '/api/invoices', configured: process.env.REACT_APP_INVOICES_POST },
  { method: 'GET', path: '/api/invoices/{invoice_id}', configured: process.env.REACT_APP_INVOICES_GET },
  { method: 'PUT', path: '/api/invoices/{invoice_id}', configured: process.env.REACT_APP_INVOICES_UPDATE },
  { method: 'DELETE', path: '/api/invoices/{invoice_id}', configured: process.env.REACT_APP_INVOICES_DELETE },
  { method: 'POST', path: '/api/invoices/{invoice_id}/duplicate', configured: process.env.REACT_APP_INVOICES_DUPLICATE },
  { method: 'POST', path: '/api/invoices/{invoice_id}/copy-sections', configured: process.env.REACT_APP_INVOICES_COPY_SECTIONS },
  { method: 'GET', path: '/api/invoices/{invoice_id}/revisions', configured: process.env.REACT_APP_REVISIONS_FETCH },
  { method: 'POST', path: '/api/invoices/{invoice_id}/revisions', configured: process.env.REACT_APP_REVISIONS_POST },
  { method: 'GET', path: '/api/invoices/{invoice_id}/revisions/{revision_id}', configured: process.env.REACT_APP_REVISIONS_GET },
  { method: 'POST', path: '/api/invoices/{invoice_id}/revisions/{revision_id}/restore', configured: process.env.REACT_APP_REVISIONS_RESTORE },
  { method: 'GET', path: '/api/assets', configured: process.env.REACT_APP_ASSETS_FETCH },
  { method: 'POST', path: '/api/assets', configured: process.env.REACT_APP_ASSETS_PRESIGNED_URL },
  { method: 'POST', path: '/api/assets/{asset_id}/complete', configured: process.env.REACT_APP_ASSETS_COMPLETE },
  { method: 'GET', path: '/api/assets/{asset_id}/download', configured: process.env.REACT_APP_ASSETS_DOWNLOAD },
  { method: 'DELETE', path: '/api/assets/{asset_id}', configured: process.env.REACT_APP_ASSETS_DELETE },
  { method: 'GET', path: '/api/presets', configured: process.env.REACT_APP_PRESETS_FETCH },
  { method: 'POST', path: '/api/presets', configured: process.env.REACT_APP_PRESETS_POST },
  { method: 'DELETE', path: '/api/presets/{preset_id}', configured: process.env.REACT_APP_PRESETS_DELETE },
  { method: 'GET', path: '/api/settings', configured: process.env.REACT_APP_SETTINGS_GET },
  { method: 'PUT', path: '/api/settings', configured: process.env.REACT_APP_SETTINGS_PUT },
  { method: 'GET', path: '/api/invoices/{invoice_id}/exports', configured: process.env.REACT_APP_EXPORTS_FETCH },
  { method: 'POST', path: '/api/invoices/{invoice_id}/exports', configured: process.env.REACT_APP_EXPORTS_PRESIGNED_URL },
  { method: 'POST', path: '/api/invoices/{invoice_id}/exports/{export_id}/complete', configured: process.env.REACT_APP_EXPORTS_COMPLETE },
  { method: 'GET', path: '/api/invoices/{invoice_id}/exports/{export_id}/download', configured: process.env.REACT_APP_EXPORTS_DOWNLOAD },
  { method: 'PATCH', path: '/api/invoices/{invoice_id}/exports/{export_id}', configured: process.env.REACT_APP_EXPORTS_RENAME },
  { method: 'DELETE', path: '/api/invoices/{invoice_id}/exports/{export_id}', configured: process.env.REACT_APP_EXPORTS_DELETE },
  { method: 'GET', path: '/api/invoices/{invoice_id}/originals', configured: process.env.REACT_APP_ORIGINALS_FETCH },
  { method: 'POST', path: '/api/invoices/{invoice_id}/originals', configured: process.env.REACT_APP_ORIGINALS_PRESIGNED_URL },
  { method: 'POST', path: '/api/invoices/{invoice_id}/originals/{original_id}/complete', configured: process.env.REACT_APP_ORIGINALS_COMPLETE },
  { method: 'GET', path: '/api/invoices/{invoice_id}/originals/{original_id}/download', configured: process.env.REACT_APP_ORIGINALS_DOWNLOAD },
  { method: 'DELETE', path: '/api/invoices/{invoice_id}/originals/{original_id}', configured: process.env.REACT_APP_ORIGINALS_DELETE },
  { method: 'POST', path: '/api/import/text', configured: process.env.REACT_APP_IMPORT_TEXT },
  { method: 'POST', path: '/api/import/file', configured: process.env.REACT_APP_IMPORT_FILE },
  { method: 'POST', path: '/api/invoices/{invoice_id}/import/{original_id}', configured: process.env.REACT_APP_IMPORT_ATTACH },
  { method: 'GET', path: '/api/backup/manifest', configured: process.env.REACT_APP_BACKUP_MANIFEST },
  { method: 'GET', path: '/api/backup/{collection}', configured: process.env.REACT_APP_BACKUP_COLLECTION },
  { method: 'POST', path: '/api/backup/stage', configured: process.env.REACT_APP_BACKUP_STAGE },
  { method: 'POST', path: '/api/backup/restore', configured: process.env.REACT_APP_BACKUP_RESTORE },
  { method: 'POST', path: '/api/maintenance/abandoned-uploads', configured: process.env.REACT_APP_MAINTENANCE_ABANDONED },
  { method: 'POST', path: '/api/maintenance/invoices/{invoice_id}', configured: process.env.REACT_APP_MAINTENANCE_INVOICE },
  { method: 'GET', path: '/api/msmepetitions/cases', configured: process.env.REACT_APP_CASES_FETCH },
  { method: 'POST', path: '/api/msmepetitions/cases', configured: process.env.REACT_APP_CASES_POST },
  { method: 'GET', path: '/api/msmepetitions/cases/{case_id}', configured: process.env.REACT_APP_CASES_GET },
  { method: 'PUT', path: '/api/msmepetitions/cases/{case_id}', configured: process.env.REACT_APP_CASES_UPDATE },
  { method: 'DELETE', path: '/api/msmepetitions/cases/{case_id}', configured: process.env.REACT_APP_CASES_DELETE },
  { method: 'GET', path: '/api/msmepetitions/backup', configured: process.env.REACT_APP_CASES_BACKUP },
  { method: 'POST', path: '/api/msmepetitions/backup/restore', configured: process.env.REACT_APP_CASES_RESTORE },
  { method: 'GET', path: '/api/msmepetitions/recoveries', configured: process.env.REACT_APP_RECOVERIES_FETCH },
  { method: 'POST', path: '/api/msmepetitions/recoveries', configured: process.env.REACT_APP_RECOVERIES_POST },
  { method: 'GET', path: '/api/msmepetitions/recoveries/{recovery_id}', configured: process.env.REACT_APP_RECOVERIES_GET },
  { method: 'PUT', path: '/api/msmepetitions/recoveries/{recovery_id}', configured: process.env.REACT_APP_RECOVERIES_UPDATE },
  { method: 'DELETE', path: '/api/msmepetitions/recoveries/{recovery_id}', configured: process.env.REACT_APP_RECOVERIES_DELETE },
  { method: 'GET', path: '/api/msmepetitions/recoveries/backup', configured: process.env.REACT_APP_RECOVERIES_BACKUP },
  { method: 'POST', path: '/api/msmepetitions/recoveries/backup/restore', configured: process.env.REACT_APP_RECOVERIES_RESTORE },
  { method: 'POST', path: '/api/profile/image/presigned-url', configured: process.env.REACT_APP_PROFILE_IMAGE_PRESIGNED_URL },
  { method: 'GET', path: '/api/profile/image', configured: process.env.REACT_APP_PROFILE_IMAGE_FETCH },
  { method: 'PUT', path: '/api/profile/image', configured: process.env.REACT_APP_PROFILE_IMAGE_SAVE },
];
export function endpoint(base: string, method: string, path: string) {
  const [pathname, ...query] = path.split('?');
  const parts = pathname.split('/');
  for (const route of operations().sort((a,b) => Number(a.path.includes('{')) - Number(b.path.includes('{')))) {
    if (route.method !== method) continue;
    const segments = route.path.split('/');
    const values = new Map<string,string>();
    if (segments.length !== parts.length || !segments.every((segment, i) => {
      if (!segment.startsWith('{')) return segment === parts[i];
      values.set(segment, parts[i]);
      return Boolean(parts[i]);
    })) continue;
    if (!route.configured) throw new Error('Configure endpoint ' + route.method + ' ' + route.path);
    const target = route.configured.split('/').map(part => values.get(part) ?? part).join('/');
    if (!target.startsWith('/api/') || target.includes('..') || target.includes('\\')) throw new Error('Invalid API endpoint.');
    return joinApiUrl(base, target) + (query.length ? '?' + query.join('?') : '');
  }
  throw new Error('Unknown API operation.');
}

export const development = false;
const apiBase = () => (process.env.REACT_APP_BASE_URL ?? '').trim();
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
  if (!base) throw new Error('Configure the InvoiceLedger API URL.');
  const headers: Record<string, string> = {};
  if (!development) {
    const token = (await getSession())?.getIdToken().getJwtToken();
    if (!token) throw new ApiError(401, knownError[401]);
    headers.Authorization = 'Bearer ' + token;
  }
  const response = await axios.request<T>({
    url: endpoint(base, method, '/api' + path), method, headers, data, signal, timeout: 30_000, validateStatus: () => true,
  });
  if (response.status >= 200 && response.status < 300) return response.data;
  const body = response.data as { detail?: unknown; fields?: unknown } | undefined;
  const detail = typeof body?.detail === 'string' && body.detail ? body.detail : undefined;
  throw new ApiError(response.status, detail ?? knownError[response.status] ?? 'The request failed.', body?.fields);
}

export const record = <S extends z.ZodType>(schema: S, path: string, method = 'GET', body?: unknown) =>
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
export const pathId = (value: string) => identifier.parse(value);
export const invoicePath = (invoiceId: string) => '/invoices/' + pathId(invoiceId);
export const childPath = (invoiceId: string, type: 'exports' | 'originals' | 'revisions', child?: string) =>
  invoicePath(invoiceId) + '/' + type + (child === undefined ? '' : '/' + pathId(child));
