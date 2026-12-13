import {numberByClient} from '../registers/numbering';
import { z } from 'zod';
import { asScaled, id, type UniversalPetitionField } from '../../models/invoice';
import { decimalAmount } from '../../models/amounts';
const bounded = (n: number) => z.string().refine(s => Array.from(s).length <= n, 'Text is too long.');
const name = z.string().trim().min(1).pipe(bounded(150));
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const money = z.string().regex(/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/);
const totalMoney = z.string().regex(/^(0|[1-9][0-9]{0,12})(\.[0-9]{1,2})?$/);
export const stages = ['filing', 'notice', 'hearing', 'publication', 'arbitration', 'settled', 'closed'] as const;
export const hearingSchema = z.strictObject({ id: identifier, date: z.string().date(), note: bounded(4000).default('') });
export const maxCaseCustomFields = 12;
export const maxSavedUniversalFields = 100;
export const customFieldSchema = z.strictObject({
  id: identifier,
  label: z.string().trim().min(1, 'Enter a field name.').max(60),
  value: z.string().trim().max(500),
});
export const caseInputSchema = z.strictObject({
  schemaVersion: z.literal(1).default(1), id: identifier, serialNo: z.number().int().min(1).max(1000000).default(1),
  courtName: name.default('MSME'), clientName: name, oppositeParty: name, district: bounded(300).default(''),
  filingDate: z.string().date().nullable().default(null), noticeNumber: bounded(300).default(''), noticeDate: z.string().date().nullable().default(null),
  customFields: customFieldSchema.array().max(maxCaseCustomFields)
    .refine(fields => new Set(fields.map(field => field.id)).size === fields.length, 'Custom field IDs must be unique.').optional(),
  universalFieldValues: customFieldSchema.array().max(maxSavedUniversalFields)
    .refine(fields => new Set(fields.map(field => field.id)).size === fields.length, 'Shared field IDs must be unique.').optional(),
  hearings: hearingSchema.array().max(100).default([]).refine(rows => new Set(rows.map(r => r.id)).size === rows.length, 'Hearing IDs must be unique.'),
  arbitrationNotes: bounded(4000).default(''), principal: money.default('0'), interest: money.default('0'), totalOverride: money.nullable().default(null),
  recoveredAmount: money.default('0'), stage: z.enum(stages).default('filing'), highlighted: z.boolean().default(false), notes: bounded(4000).default(''),
});
export type CaseInput = z.infer<typeof caseInputSchema>;
export const totalFor = (row: Pick<CaseInput, 'principal' | 'interest' | 'totalOverride'>) =>
  row.totalOverride !== null ? asScaled(row.totalOverride, 2)! : asScaled(row.principal, 2)! + asScaled(row.interest, 2)!;
export const caseSchema = caseInputSchema.extend({
  version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  total: totalMoney, createdAt: z.string().datetime({ offset: true }), updatedAt: z.string().datetime({ offset: true }),
}).refine(row => asScaled(row.total, 2) === totalFor(row), 'Total does not match amounts.');
export type CaseRecord = z.infer<typeof caseSchema>;
export const caseBackupSchema = z.strictObject({
  schemaVersion: z.literal(1), createdAt: z.string().datetime({ offset: true }),
  cases: caseSchema.array().max(10000).refine(rows => new Set(rows.map(r => r.id)).size === rows.length, 'Duplicate case IDs.')
});
export type CaseBackup = z.infer<typeof caseBackupSchema>;
export function freshCase(serialNo = 1): CaseInput {
  return caseInputSchema.parse({ id: id(), serialNo, clientName: 'New client', oppositeParty: 'New opposite party' });
}
export function inputFor(row: CaseRecord): CaseInput {
  const { version, createdAt, updatedAt, total, ...input } = row; return caseInputSchema.parse(input);
}
export function inr(value: bigint) {
  const [whole, fraction] = decimalAmount(value).split('.');
  return BigInt(whole).toLocaleString('en-IN') + '.' + fraction;
}
export const activeCase = (row: CaseRecord) => !['settled', 'closed'].includes(row.stage);
export function hearingSummary(row: CaseRecord) { return row.hearings.map(h => h.date + ' ' + h.note).join(' '); }
export type CaseFilters = { query: string; client: string; court: string; district: string; stage: string; priority: boolean; sort: string };
export const allClients = '__ALL__';
export function petitionFields(row: Pick<CaseInput, 'customFields' | 'universalFieldValues'>, definitions: readonly UniversalPetitionField[]) {
  const saved = new Map(row.universalFieldValues?.map(field => [field.id, field]));
  const active = definitions.map(field => ({ ...field, value: saved.get(field.id)?.value ?? '' }));
  const activeIds = new Set(definitions.map(field => field.id));
  return {
    active,
    retired: (row.universalFieldValues ?? []).filter(field => !activeIds.has(field.id)),
    local: row.customFields ?? [],
  };
}

export function filterCases(rows: CaseRecord[], filters: CaseFilters, definitions: readonly UniversalPetitionField[] = []) {
  if (!filters.client) return [];
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const query = normalize(filters.query);
  const searchableFields = (row: CaseRecord) => {
    const { active, retired, local } = petitionFields(row, definitions);
    return [...active, ...retired, ...local].filter(field => field.value).flatMap(field => [field.label, field.value]);
  };
  return rows.filter(row => (!query || [row.clientName, row.oppositeParty, row.district, row.courtName, row.noticeNumber, row.notes, row.arbitrationNotes, hearingSummary(row), ...searchableFields(row)]
    .join(' ').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').includes(query)) && (filters.client === allClients || row.clientName === filters.client) && (!filters.court || row.courtName === filters.court)
    && (!filters.district || row.district === filters.district) && (!filters.stage || row.stage === filters.stage) && (!filters.priority || row.highlighted))
    .sort((a, b) => filters.sort === 'client' ? a.clientName.localeCompare(b.clientName) || a.serialNo - b.serialNo
      : filters.sort === 'updated' ? b.updatedAt.localeCompare(a.updatedAt) : a.serialNo - b.serialNo || a.id.localeCompare(b.id));
}
export function csvFor(rows: CaseRecord[]) {
  const numbers=numberByClient(rows);
  const cell = (value: unknown) => { const s = String(value ?? ''); return '"' + (/^[\s]*[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"'; };
  const header = ['S. No.', 'Court', 'Client', 'Opposite Party', 'District', 'Filing Date', 'File No.', 'Notice Date', 'Hearings / Orders', 'Arbitration', 'Amt.', 'Int.', 'Total', 'Recovered', 'Stage', 'Priority', 'Notes'];
  return '\uFEFF' + [header, ...rows.map(r => [numbers.get(r.id), r.courtName, r.clientName, r.oppositeParty, r.district, r.filingDate, r.noticeNumber,
  r.noticeDate, hearingSummary(r), r.arbitrationNotes, r.principal, r.interest, r.total, r.recoveredAmount, r.stage, r.highlighted ? 'Yes' : 'No', r.notes])]
    .map(row => row.map(cell).join(',')).join('\r\n');
}
