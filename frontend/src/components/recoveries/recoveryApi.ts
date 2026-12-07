import axios from 'axios';
import { z } from 'zod';
import { getSession } from '../loginAuth/auth';
import { ApiError, development } from '../../services/api';
import { recoveryInputSchema, recoverySchema, type RecoveryInput, type RecoveryRecord } from './model';
const base = () => {
  if (development) return '';
  const configured = process.env.REACT_APP_MSME_PETITIONS_BASE_URL?.trim().replace(/\/+$/, '');
  if (configured) { const url = new URL(configured); if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('The recovery service address needs to be corrected. Ask your administrator for help.'); return process.env.NODE_ENV === 'development' && process.env.REACT_APP_INVOICE_LEDGER_HOSTED_DEV === 'true' ? '' : configured; }
  throw new Error('MSME Recovery is not connected yet. Ask your administrator to finish setup.');
};
async function request(path: string, method = 'GET', data?: unknown) {
  const headers: Record<string, string> = {};
  if (!development) {
    const token = (await getSession())?.getIdToken().getJwtToken();
    if (!token) throw new ApiError(401, 'Sign in to continue.'); headers.Authorization = 'Bearer ' + token;
  }
  const response = await axios.request({ url: base() + '/api/msmepetitions/recoveries' + path, method, data, headers, timeout: 30000, validateStatus: () => true });
  if (response.status < 200 || response.status >= 300) throw new ApiError(response.status, response.data?.detail || 'The recovery request failed.');
  return response.data;
}
const pageSchema = z.strictObject({ items: recoverySchema.array().max(100), cursor: z.string().max(260).nullable() });
async function all(path: string) {
  const records: RecoveryRecord[] = [], seen = new Set<string>(); let cursor: string | null = null;
  do {
    const result = pageSchema.parse(await request(path + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')));
    records.push(...result.items); if (records.length > 10000) throw new Error('Export supports up to 10,000 recovery records.');
    cursor = result.cursor; if (cursor && seen.has(cursor)) throw new Error('The recovery list could not be loaded completely. Please refresh.'); if (cursor) seen.add(cursor);
  } while (cursor);
  return records;
}
export const recoveryApi = {
  list: () => all(''), backup: () => all('/backup'),
  get: async (id: string) => recoverySchema.parse(await request('/' + encodeURIComponent(id))),
  create: async (input: RecoveryInput) => recoverySchema.parse(await request('', 'POST', recoveryInputSchema.parse(input))),
  update: async (input: RecoveryInput, version: number) => recoverySchema.parse(await request('/' + encodeURIComponent(input.id), 'PUT', { ...recoveryInputSchema.parse(input), version })),
  delete: async (row: RecoveryRecord) => { await request('/' + encodeURIComponent(row.id) + '?version=' + row.version, 'DELETE'); },
  restore: async (records: RecoveryRecord[], mode: 'merge' | 'replace') => z.strictObject({ restored: z.number().int().min(0), skipped: z.number().int().min(0) })
    .parse(await request('/backup/restore', 'POST', { schemaVersion: 1, records, mode })),
};
