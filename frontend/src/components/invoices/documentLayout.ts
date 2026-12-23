import { asScaled, type Snapshot } from '../../models/invoice';
import { amountToWords, totals } from '../../models/amounts';

export const profiles = {
  'advocate-expense-bill': { accent: '#171717', shade: '#ffffff', size: 10, title: 'Expense Bill' },
  'classic-tax': { accent: '#214268', shade: '#eaf0f8', size: 10, title: 'Tax Invoice' },
  'modern-saas': { accent: '#116656', shade: '#e5f5ef', size: 10, title: 'Invoice' },
  minimalist: { accent: '#252525', shade: '#f4f4f3', size: 10, title: 'Invoice' },
  'compact-freelance': { accent: '#864323', shade: '#faecda', size: 9, title: 'Invoice' },
  'detailed-ledger': { accent: '#49326e', shade: '#f0ecf7', size: 9, title: 'Itemized Invoice' },
} as const;
export const advocate = (s: Snapshot) => s.template === 'advocate-expense-bill';
export const adjustedSize = (s: Snapshot, size: number) => size * s.design.fontScale / 100;
export const frame = (s: Snapshot) => s.design.pageSize === 'LETTER' ? { width: 612, height: 792 } : { width: 595.28, height: 841.89 };

export type Column = { key: string; customId?: string; title: string; width: number; right?: boolean };
export function columnOptions(s: Snapshot): Column[] {
  const serial: Column = { key: 'serialNumber', title: 'S.No', width: 8 };
  const party: Column = { key: 'partyName', title: 'Party Name', width: advocate(s) ? 30 : 18 };
  const particular: Column = { key: 'particular', title: advocate(s) ? 'Particular' : 'Description', width: advocate(s) ? 47 : 33 };
  const amount: Column = { key: 'amount', title: 'Amount', width: 15, right: true };
  const options: Column[] = [
    serial, party, particular, ...(!advocate(s) ? [
      { key: 'quantity', title: 'Qty', width: 7, right: true } as const,
      { key: 'unitPrice', title: 'Unit Price', width: 12, right: true } as const,
      { key: 'taxRate', title: 'Tax %', width: 9, right: true } as const,
    ] : []), amount,
  ];
  return [...options, ...(s.customColumns ?? []).map(column => ({
    key:'custom:' + column.id, customId:column.id, title:column.label, width:22,
  }))];
}

export function columnsFor(s: Snapshot, overrides = true): Column[] {
  const available = columnOptions(s);
  const builtIn = available.filter(column => !column.customId);
  const label = (column: Column) => ({...column,title:(overrides && s.columnLabels?.[column.key as keyof Snapshot['columns']]?.trim()) || column.title});
  const visible = builtIn.filter(column => s.columns[column.key as keyof Snapshot['columns']]).map(label);
  const extra = available.filter(column => s.customColumns?.some(item => item.id === column.customId && item.visible));
  const amountIndex = visible.findIndex(column => column.key === 'amount');
  visible.splice(amountIndex < 0 ? visible.length : amountIndex,0,...extra);
  return visible.length ? visible : [label(builtIn.find(column => column.key === 'particular')!)];
}

export function updateColumnHeading(s: Snapshot, key: keyof Snapshot['columns'], value: string): Snapshot {
  const next = {...s.columnLabels};
  if (value.trim()) next[key] = value;
  else delete next[key];
  return {...s,columnLabels:Object.keys(next).length ? next : undefined};
}

export function footerCopy(s: Snapshot) {
  const notes = s.fields.notes ? s.metadata.notes || s.notes : '';
  const terms = s.fields.terms ? s.metadata.terms || s.terms : '';
  const bankDetails = s.issuer.bankDetails;
  return {notes:notes.trim() ? notes : '',terms:terms.trim() ? terms : '',bankDetails:bankDetails.trim() ? bankDetails : ''};
}

export const issuerName = (s: Snapshot) => s.issuer.businessName || s.issuer.name;
export const recipientName = (s: Snapshot) => s.recipient.clientName.trim() || s.recipient.name.trim() || s.recipient.organization.trim();
const normalizedName = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
export const separateOrganization = (s: Snapshot) => s.recipient.organization.trim()
  && normalizedName(s.recipient.organization) !== normalizedName(recipientName(s));
export const role = (value: string) => value ? '(' + value + ')' : '';
export const billNumber = (s: Snapshot) => s.metadata.invoiceNumber || s.metadata.number;
export const billAddresses = (s: Snapshot) => (s.recipient.addressLines.length ? s.recipient.addressLines : [s.recipient.address]).filter(Boolean);

export function billDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || '';
  const [year,month,day] = value.split('-');
  const monthName = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month) - 1];
  return monthName ? day + ' ' + monthName + ' ' + year : value;
}

export function coverText(s: Snapshot) {
  const {coverNote,documentKind,issueDate} = s.metadata;
  return coverNote || (advocate(s) ? 'Please find enclosed the ' +
    (documentKind === 'invoice' ? 'invoice' : 'expense bill') + (issueDate ? ', dated ' + billDate(issueDate) : '') + '.' : '');
}

export function billTotal(s: Snapshot) {
  const summary = totals(s.lineItems);
  const total = s.total !== null ? asScaled(s.total,2) : s.lineItems.length && !summary.missing ? summary.total : null;
  const calculatedWords = total === null ? '' : amountToWords(total,s.design.numbering,s.metadata.currency);
  return {summary,total,calculatedWords,words:s.metadata.amountInWords || s.amountInWords || calculatedWords};
}

export function stampLines(s: Snapshot) {
  const {issuer} = s;
  const office = issuer.officeAddress || issuer.address;
  return issuer.stampLines.length ? issuer.stampLines : [issuerName(s),issuer.designation,
    issuer.registrationNo && 'Reg. No. ' + issuer.registrationNo,office && 'Address: ' + office,
    issuer.mobile && 'Mob. ' + issuer.mobile].filter(Boolean);
}
