import { z } from 'zod';
import { asScaled, type Invoice, type Preset } from '../../models/invoice';
import { decimalAmount, totals } from '../../models/amounts';
import { companyKey } from '../invoices/clientDirectory';
import type { CaseRecord } from '../cases/model';
import type { RecoveryRecord } from '../recoveries/model';

const text = z.string().max(4000), day = z.string().date().nullable();
const money = z.string().regex(/^(0|[1-9][0-9]*)(\.[0-9]{2})$/);
const signedMoney = z.string().regex(/^-?(0|[1-9][0-9]*)(\.[0-9]{2})$/);
const key = z.string().min(1).refine(value => companyKey(value) === value && value !== '__all__', 'Choose one client.');
const currency = z.string().regex(/^[A-Z]{3}$/);
export const reportOptionsSchema = z.strictObject({ petitions: z.boolean(), recoveries: z.boolean(), bills: z.boolean(), drafts: z.boolean() });
const billSchema = z.strictObject({ clientKey: key, number: text, title: text, reference: text, issueDate: day, status: z.enum(['issued', 'draft']), currency, amount: money.nullable() });
const petitionSchema = z.strictObject({ clientKey: key, serialNo: z.number().int().positive(), court: text, party: text, district: text, filingDate: day,
  noticeNumber: text, noticeDate: day, latestHearing: day, stage: text, arbitration: z.boolean(), principal: money });
const paymentSchema = z.strictObject({ date: day, mode: text, particulars: text, amount: money, included: z.boolean() });
const recoverySchema = z.strictObject({ clientKey: key, serialNo: z.number().int().positive(), party: text, district: text, petitionDate: day, dueAmount: money,
  payments: paymentSchema.array(), totalRecovered: money, remainingDue: signedMoney, status: text });
export const chamberSchema = z.strictObject({ name: text, designation: text, contact: text, address: text, signOff: text });
export const dossierSchema = z.strictObject({
  clientKey: key, clientName: z.string().trim().min(1).max(4000), month: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/), periodLabel: z.string().trim().min(1).max(150), throughDate: z.string().date(), preparedOn: z.string().date(),
  sections: reportOptionsSchema, chamber: chamberSchema, petitions: petitionSchema.array(), recoveries: recoverySchema.array(), bills: billSchema.array(),
  summary: z.strictObject({ activePetitions: z.number().int().nonnegative(), recovered: money, remaining: money, overpaid: money,
    openBills: z.strictObject({ currency, amount: money, unknownCount: z.number().int().nonnegative() }).array() }),
}).superRefine((data, ctx) => {
  if (companyKey(data.clientName) !== data.clientKey) ctx.addIssue({ code: 'custom', message: 'Client name does not match the selected client.' });
  for (const name of ['petitions', 'recoveries', 'bills'] as const) {
    if ((!data.sections[name] && data[name].length) || data[name].some(row => row.clientKey !== data.clientKey)) ctx.addIssue({ code: 'custom', message: 'Report contains unselected records.' });
  }
  if (!data.sections.drafts && data.bills.some(row => row.status === 'draft')) ctx.addIssue({ code: 'custom', message: 'Draft bills were not selected.' });
});
export type Dossier = z.infer<typeof dossierSchema>;
export type ReportOptions = z.infer<typeof reportOptionsSchema>;
export type ReportSources = { bills: Invoice[]; petitions: CaseRecord[]; recoveries: RecoveryRecord[] };
export const billClient = (bill: Invoice) => bill.snapshot.recipient.organization.trim() || bill.snapshot.recipient.clientName.trim() || bill.snapshot.recipient.name.trim();
export function clientChoices(sources: ReportSources) {
  const choices = new Map<string, string>();
  for (const name of [...sources.bills.map(billClient), ...sources.petitions.map(row => row.clientName), ...sources.recoveries.map(row => row.clientName)]) {
    const normalized = companyKey(name); if (normalized && normalized !== '__all__' && !choices.has(normalized)) choices.set(normalized, name.trim().replace(/\s+/g, ' '));
  }
  return [...choices].map(([value, label]) => ({ value, label })).sort((a,b) => a.label.localeCompare(b.label));
}
export function localDay(date = new Date()) { return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-'); }
export function monthLabel(month: string) { return new Date(month + '-01T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); }
export const statementFilename = (data: Pick<Dossier, 'clientName' | 'month'>) => 'nyaydesk-client-statement-' + (data.clientName.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70) || 'client') + '-' + data.month + '.pdf';
const decimal = (value: bigint) => (value < 0n ? '-' : '') + decimalAmount(value < 0n ? -value : value);
export function displayMoney(value: string) { const amount = asScaled(value, 2)!; const [whole, fraction] = decimal(amount < 0n ? -amount : amount).split('.'); return (amount < 0n ? '-' : '') + BigInt(whole).toLocaleString('en-IN') + '.' + fraction; }
export function displayDate(value: string | null) { return value ? new Date(value + 'T12:00:00').toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : 'Not dated'; }
export function safeChamber(profile?: Preset): Dossier['chamber'] {
  const issuer=profile?.issuer;
  return chamberSchema.parse({ name: issuer?.businessName || issuer?.name || 'NyayDesk', designation: issuer?.designation || '',
    contact: [issuer?.mobile,issuer?.email].filter(Boolean).join(' · '), address: issuer?.officeAddress || issuer?.address || '', signOff: issuer?.signOffText || 'Thank you.' });
}
export function buildDossier({ client, month, periodLabel, options, sources, chamber = safeChamber(), preparedOn = localDay() }: {
  client: string; month: string; periodLabel?: string; options: ReportOptions; sources: ReportSources; chamber?: Dossier['chamber']; preparedOn?: string;
}): Dossier {
  if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000')) throw new Error('Choose a valid statement month.');
  const selected = clientChoices(sources).find(choice => choice.value === companyKey(client));
  if (!selected) throw new Error('Choose one client from the list.');
  const end = new Date(month + '-01T12:00:00'); end.setMonth(end.getMonth()+1,0); const throughDate=localDay(end);
  const through = (date: string | null) => !date || date <= throughDate;
  const petitions = options.petitions ? sources.petitions.filter(row => companyKey(row.clientName) === selected.value && through(row.filingDate)).sort((a,b)=>a.serialNo-b.serialNo || a.id.localeCompare(b.id)).map((row,index) => ({
    clientKey: selected.value, serialNo:index+1, court:row.courtName, party:row.oppositeParty, district:row.district, filingDate:row.filingDate,
    noticeNumber: through(row.noticeDate) ? row.noticeNumber : '', noticeDate: through(row.noticeDate) ? row.noticeDate : null,
    latestHearing: row.hearings.filter(h=>through(h.date)).map(h=>h.date).sort().pop() ?? null, stage:row.stage, arbitration:row.stage==='arbitration', principal:decimal(asScaled(row.principal,2)!),
  })) : [];
  const recoveries = options.recoveries ? sources.recoveries.filter(row => companyKey(row.clientName)===selected.value && through(row.petitionDate)).sort((a,b)=>a.serialNo-b.serialNo || a.id.localeCompare(b.id)).map((row,index) => {
    const payments=row.recoveries.filter(p=>through(p.recoveryDate)).map(p=>({ date:p.recoveryDate, mode:p.mode, particulars:p.particulars, amount:decimal(asScaled(p.amount,2)!), included:p.countsTowardRecovery }));
    const received=payments.reduce((sum,p)=>sum+(p.included?asScaled(p.amount,2)!:0n),0n);
    return { clientKey:selected.value, serialNo:index+1, party:row.partyName, district:row.district, petitionDate:row.petitionDate, dueAmount:decimal(asScaled(row.dueAmount,2)!), payments,
      totalRecovered:decimal(received), remainingDue:decimal(asScaled(row.dueAmount,2)!-received), status:row.status };
  }) : [];
  const bills = options.bills ? sources.bills.filter(row => companyKey(billClient(row))===selected.value && !row.archived && (row.snapshot.metadata.status==='issued' || (options.drafts && row.snapshot.metadata.status==='draft')) && through(row.snapshot.metadata.issueDate)).map(row=>{
    const s=row.snapshot, calculated=totals(s.lineItems), amount=s.total===null ? s.lineItems.length && !calculated.missing ? decimal(calculated.total) : null : decimal(asScaled(s.total,2)!);
    return {clientKey:selected.value, number:s.metadata.invoiceNumber||s.metadata.number, title:row.name, reference:s.metadata.reference, issueDate:s.metadata.issueDate, status:s.metadata.status, currency:s.metadata.currency, amount};
  }) : [];
  const currencies=new Map<string,{amount:bigint;unknownCount:number}>();
  for(const bill of bills) { const total=currencies.get(bill.currency)??{amount:0n,unknownCount:0}; if(bill.amount===null)total.unknownCount++; else total.amount+=asScaled(bill.amount,2)!; currencies.set(bill.currency,total); }
  const summary={activePetitions:petitions.filter(p=>!['closed','settled'].includes(p.stage)).length, recovered:decimal(recoveries.reduce((sum,row)=>sum+asScaled(row.totalRecovered,2)!,0n)),
    remaining:decimal(recoveries.reduce((sum,row)=>{const due=asScaled(row.remainingDue,2)!;return sum+(due>0n?due:0n);},0n)), overpaid:decimal(recoveries.reduce((sum,row)=>{const due=asScaled(row.remainingDue,2)!;return sum+(due<0n?-due:0n);},0n)),
    openBills:[...currencies].sort(([a],[b])=>a.localeCompare(b)).map(([currency,total])=>({currency,amount:decimal(total.amount),unknownCount:total.unknownCount}))};
  return dossierSchema.parse({clientKey:selected.value,clientName:selected.label,month,periodLabel:periodLabel?.trim()||monthLabel(month),throughDate,preparedOn,sections:options,chamber,petitions,recoveries,bills,summary});
}
