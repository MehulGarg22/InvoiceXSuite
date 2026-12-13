import {numberByClient} from '../registers/numbering';
import { z } from 'zod';
import { asScaled, id, type UniversalPetitionField } from '../../models/invoice';
import { decimalAmount } from '../../models/amounts';
import { customFieldSchema, inr as positiveInr, maxCaseCustomFields, maxSavedUniversalFields, petitionFields } from '../cases/model';
export { maxCaseCustomFields as maxRecoveryCustomFields, maxSavedUniversalFields, petitionFields as recoveryFields };
export { allClients } from '../cases/model';
export const inr = (value: bigint) => (value < 0n ? '-' : '') + positiveInr(value < 0n ? -value : value);
const signedDecimal = (value: bigint) => (value < 0n ? '-' : '') + decimalAmount(value < 0n ? -value : value);
const bounded = (n: number) => z.string().refine(s => Array.from(s).length <= n, 'Text is too long.');
const name = z.string().trim().min(1, 'Enter a name.').pipe(bounded(150));
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const day = z.string().date().refine(s => s.slice(0, 4) !== '0000', 'Enter a valid date.');
const money = z.string().regex(/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/, 'Enter an amount with up to two decimal places.');
const totalMoney = z.string().regex(/^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$/);
const signedMoney = z.string().regex(/^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$/);
export const modes = ['NEFT', 'Cheque', 'Transfer', 'Return', 'Cash', 'UPI', 'Other'] as const;
export const statuses = ['pending', 'partial', 'recovered', 'bounced', 'settled'] as const;
export const statusNames = { pending: 'No Recovery Yet', partial: 'Partial Recovery', recovered: 'Recovery Done', bounced: 'Cheque Returned', settled: 'Closed / Settled' };
export const installmentSchema = z.strictObject({ id: identifier, recoveryDate: day.nullable().default(null), mode: z.enum(modes).default('NEFT'),
  particulars: bounded(300).default(''), amount: money.default('0'), countsTowardRecovery: z.boolean().default(true) });
export const recoveryInputSchema = z.strictObject({ schemaVersion: z.literal(1).default(1), id: identifier.refine(s => s !== 'backup', 'Choose a different record ID.'),
  serialNo: z.number().int().min(1).max(1000000).default(1), clientName: name, partyName: name, district: bounded(300).default(''),
  petitionDate: day.nullable().default(null), dueAmount: money.default('0'), linkedCaseId: identifier.nullable().default(null),
  customFields: customFieldSchema.array().max(maxCaseCustomFields)
    .refine(fields => new Set(fields.map(field => field.id)).size === fields.length, 'Custom field IDs must be unique.').optional(),
  universalFieldValues: customFieldSchema.array().max(maxSavedUniversalFields)
    .refine(fields => new Set(fields.map(field => field.id)).size === fields.length, 'Shared field IDs must be unique.').optional(),
  recoveries: installmentSchema.array().max(1000).default([]).refine(rows => new Set(rows.map(r => r.id)).size === rows.length, 'Payment rows must have different IDs.'),
  feePercent: z.string().regex(/^(0|[1-9][0-9]?|100)(\.[0-9]{1,2})?$/).refine(s => Number(s) <= 100, 'Enter a fee from 0 to 100 percent.').default('10'),
  feeOverride: totalMoney.nullable().default(null), lessPartPayment: money.default('0'), feeSettled: z.boolean().default(false),
  status: z.enum(statuses).default('pending'), highlighted: z.boolean().default(false), notes: bounded(4000).default('') });
export type RecoveryInput = z.infer<typeof recoveryInputSchema>;
export function totalsFor(row: RecoveryInput) {
  const totalRecovered = row.recoveries.reduce((sum, payment) => sum + (payment.countsTowardRecovery ? asScaled(payment.amount, 2)! : 0n), 0n);
  // Integer arithmetic: percent has two decimal places; round positive fees half up to one paisa.
  const feeAmount = row.feeOverride !== null ? asScaled(row.feeOverride, 2)! : (totalRecovered * asScaled(row.feePercent, 2)! + 5000n) / 10000n;
  const balance = feeAmount - asScaled(row.lessPartPayment, 2)!;
  return { totalRecovered, remainingDue: asScaled(row.dueAmount, 2)! - totalRecovered, feeAmount, feeBalance: row.feeSettled || balance < 0n ? 0n : balance };
}
export const recoverySchema = recoveryInputSchema.extend({ version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  totalRecovered: totalMoney, remainingDue: signedMoney, feeAmount: totalMoney, feeBalance: totalMoney,
  createdAt: z.string().datetime({ offset: true }), updatedAt: z.string().datetime({ offset: true })
}).refine(row => Object.entries(totalsFor(row)).every(([key, value]) => asScaled(row[key as 'totalRecovered'], 2) === value), 'Payment and fee totals do not match.');
export type RecoveryRecord = z.infer<typeof recoverySchema>;
export const recoveryBackupSchema = z.strictObject({ schemaVersion: z.literal(1), createdAt: z.string().datetime({ offset: true }),
  recoveries: recoverySchema.array().max(10000).refine(rows => new Set(rows.map(row => row.id)).size === rows.length, 'Duplicate recovery records.') });
export type RecoveryBackup = z.infer<typeof recoveryBackupSchema>;
export function freshRecovery(serialNo = 1): RecoveryInput { return recoveryInputSchema.parse({ id: id(), serialNo, clientName: 'New client', partyName: 'New party' }); }
export function inputFor(row: RecoveryRecord): RecoveryInput {
  const { version, totalRecovered, remainingDue, feeAmount, feeBalance, createdAt, updatedAt, ...input } = row;
  return recoveryInputSchema.parse(input);
}
export function computedStrings(row: RecoveryInput) { return Object.fromEntries(Object.entries(totalsFor(row)).map(([key, value]) => [key, signedDecimal(value)])); }
export type RecoveryFilters = { client: string; query: string; district: string; status: string; mode: string; priority: boolean; sort: string };
export const emptyFilters: RecoveryFilters = { client: '', query: '', district: '', status: '', mode: '', priority: false, sort: 'serial' };
export function filterRecoveries(rows: RecoveryRecord[], filters: RecoveryFilters, definitions: readonly UniversalPetitionField[] = []) {
  if (!filters.client) return [];
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const searchableFields = (row: RecoveryRecord) => {
    const { active, retired, local } = petitionFields(row, definitions);
    return [...active, ...retired, ...local].filter(field => field.value).flatMap(field => [field.label, field.value]);
  };
  return rows.filter(row => (filters.client === '__ALL__' || row.clientName === filters.client) && (!filters.district || row.district === filters.district)
    && (!filters.status || row.status === filters.status) && (!filters.mode || row.recoveries.some(p => p.mode === filters.mode)) && (!filters.priority || row.highlighted)
    && normalize([row.clientName, row.partyName, row.district, row.notes, ...searchableFields(row), ...row.recoveries.map(p => p.mode + ' ' + p.particulars)].join(' ')).includes(normalize(filters.query)))
    .sort((a,b) => filters.sort === 'client' ? a.clientName.localeCompare(b.clientName) || a.serialNo-b.serialNo : filters.sort === 'updated' ? b.updatedAt.localeCompare(a.updatedAt)
      : filters.sort === 'remaining' ? (totalsFor(a).remainingDue > totalsFor(b).remainingDue ? -1 : totalsFor(a).remainingDue < totalsFor(b).remainingDue ? 1 : a.serialNo-b.serialNo) : a.serialNo-b.serialNo);
}
export function csvFor(rows: RecoveryRecord[], includeFees = false) {
  const numbers=numberByClient(rows);
  const cell = (v: unknown) => { const s = String(v ?? ''); return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"'; };
  const header = ['S. No.', 'Client', 'Party Name', 'District', 'Petition Date', 'Due Amount', 'Recovery Date', 'Mode', 'Particulars', 'Recover Amount', 'Included in Total', 'Total Recovery Till Date', 'Client Remaining Balance', 'Status',
    ...(includeFees ? ['Fee Percent', 'Advocate Fee', 'Less Part Payment Petition Time', 'Fee Balance', 'Fee Settled'] : [])];
  const data = rows.flatMap(row => (row.recoveries.length ? row.recoveries : [null]).map(payment => [numbers.get(row.id), row.clientName, row.partyName, row.district, row.petitionDate, row.dueAmount,
    payment?.recoveryDate, payment?.mode, payment?.particulars, payment?.amount, payment ? payment.countsTowardRecovery ? 'Yes' : 'No' : '', row.totalRecovered, row.remainingDue, statusNames[row.status],
    ...(includeFees ? [row.feePercent, row.feeAmount, row.lessPartPayment, row.feeBalance, row.feeSettled ? 'Yes' : 'No'] : [])]));
  return '\uFEFF' + [header, ...data].map(row => row.map(cell).join(',')).join('\r\n');
}
