import axios from 'axios';
import { z } from 'zod';
import { getSession } from '../loginAuth/auth';
import { ApiError, development } from '../../services/api';
import { caseInputSchema, caseSchema, type CaseInput, type CaseRecord } from './model';
const base = () => {
  if (development) return '';
  const configured = process.env.REACT_APP_MSME_PETITIONS_BASE_URL?.trim().replace(/\/+$/, '');
  if (configured) { const url = new URL(configured); if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('The case service address needs to be corrected. Ask your administrator for help.'); return process.env.NODE_ENV === 'development' && process.env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV === 'true' ? '' : configured; }
  throw new Error('MSME Petitions is not connected yet. Ask your administrator to finish setup.');
};
async function request(path: string, method = 'GET', data?: unknown) {
  const headers: Record<string, string> = {};
  if (!development) {
    const token = (await getSession())?.getIdToken().getJwtToken();
    if (!token) throw new ApiError(401, 'Sign in to continue.'); headers.Authorization = 'Bearer ' + token;
  }
  const response = await axios.request({ url: base() + '/api/msmepetitions' + path, method, data, headers, timeout: 30000, validateStatus: () => true });
  if (response.status < 200 || response.status >= 300) throw new ApiError(response.status, response.data?.detail || 'The case request failed.');
  return response.data;
}
const pageSchema = z.strictObject({ items: caseSchema.array().max(100), cursor: z.string().max(260).nullable() });
async function all(path: string) {
  const records: CaseRecord[] = [], seen = new Set<string>(); let cursor: string | null = null;
  do {
    const result = pageSchema.parse(await request(path + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')));
    records.push(...result.items); if (records.length > 10000) throw new Error('Export supports up to 10,000 cases.');
    cursor = result.cursor; if (cursor && seen.has(cursor)) throw new Error('The case list could not be loaded completely. Please refresh.'); if (cursor) seen.add(cursor);
  } while (cursor);
  return records;
}
export const caseApi = {
  list: () => all('/cases'), backup: () => all('/backup'),
  get: async (id: string) => caseSchema.parse(await request('/cases/' + encodeURIComponent(id))),
  create: async (input: CaseInput) => caseSchema.parse(await request('/cases', 'POST', caseInputSchema.parse(input))),
  update: async (input: CaseInput, version: number) => caseSchema.parse(await request('/cases/' + encodeURIComponent(input.id), 'PUT', { ...caseInputSchema.parse(input), version })),
  delete: async (row: CaseRecord) => { await request('/cases/' + encodeURIComponent(row.id) + '?version=' + row.version, 'DELETE'); },
  restore: async (records: CaseRecord[], mode: 'merge' | 'replace') => z.strictObject({ restored: z.number().int().min(0), skipped: z.number().int().min(0) })
    .parse(await request('/backup/restore', 'POST', { schemaVersion: 1, records, mode })),
};
