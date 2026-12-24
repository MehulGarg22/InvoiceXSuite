import { asScaled, layoutGroups, type LayoutAlignment, type LayoutBlock, type LayoutGroup, type Snapshot, type TemplateLayout } from '../../models/invoice';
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
export const billClientName = (s: Snapshot) => s.recipient.organization.trim() || s.recipient.clientName.trim() || s.recipient.name.trim();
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

const imagePlacementKeys = { logo:'logoPlacement', signature:'signaturePlacement', stamp:'stampPlacement' } as const;
type ImageBlock = keyof typeof imagePlacementKeys;
const imagePlacementKey = (block: LayoutBlock) => imagePlacementKeys[block as ImageBlock];

export function layoutOrder(s: Snapshot, group: LayoutGroup): LayoutBlock[] {
  const defaults: readonly LayoutBlock[] = layoutGroups[group];
  const saved: readonly LayoutBlock[] = s.design.blockLayouts?.[s.template]?.order?.[group] ?? [];
  return [...saved, ...defaults.filter(block => !saved.includes(block))];
}

export function layoutBlocks<T>(s: Snapshot, group: LayoutGroup, content: Partial<Record<LayoutBlock, T>>) {
  return layoutOrder(s,group).flatMap(block => content[block] == null ? [] : [{block, content:content[block]!}]);
}

const layoutParents: Partial<Record<LayoutBlock, LayoutBlock>> = {
  logo:'letterhead', issuer:'letterhead', title:'letterhead', mobile:'contacts', email:'contacts',
  office:'addresses', residence:'addresses', recipient:'addressee', metadata:'addressee',
  signOff:'closing', signatory:'closing', designation:'closing', signature:'closing', stamp:'closing',
};
export function fixedBillAlignment(s: Snapshot, block: LayoutBlock): boolean {
  return advocate(s) && (block === 'cover' || block === 'signOff' || block === 'signatory' || block === 'designation');
}

export function blockAlignment(s: Snapshot, block: LayoutBlock): LayoutAlignment | undefined {
  if (fixedBillAlignment(s,block)) return 'left';
  const key = imagePlacementKey(block);
  if (key && s.design[key] !== 'auto') return s.design[key];
  const align = s.design.blockLayouts?.[s.template]?.align;
  const parent = layoutParents[block];
  return align?.[block] ?? (parent ? align?.[parent] : undefined);
}

export function stackedLayout(s: Snapshot, group: 'letterhead' | 'addressee' | 'contacts') {
  const layout = s.design.blockLayouts?.[s.template];
  return !!layout?.order?.[group] || layoutGroups[group].some(block => block !== 'logo' && !!blockAlignment(s,block));
}

function changeTemplateLayout(s: Snapshot, templateLayout: TemplateLayout) {
  const blockLayouts = { ...s.design.blockLayouts };
  if (templateLayout.align || templateLayout.order) blockLayouts[s.template] = templateLayout;
  else delete blockLayouts[s.template];
  return {...s,design:{...s.design,blockLayouts:Object.keys(blockLayouts).length ? blockLayouts : undefined}};
}

function updateAlignment(s: Snapshot, block: LayoutBlock, value?: LayoutAlignment) {
  if (fixedBillAlignment(s,block)) return s;
  const key = imagePlacementKey(block);
  if (key) return {...s,design:{...s.design,[key]:value ?? 'auto'}};
  const layout = s.design.blockLayouts?.[s.template];
  const align = {...layout?.align};
  if (value) align[block] = value;
  else delete align[block];
  return changeTemplateLayout(s,{...layout,align:Object.keys(align).length ? align : undefined});
}

export function moveLayoutBlock(s: Snapshot, group: LayoutGroup, block: LayoutBlock,
  options: { target?: LayoutBlock; alignment?: LayoutAlignment; reset?: boolean }) {
  let next = options.reset || options.alignment ? updateAlignment(s,block,options.alignment) : s;
  if (!options.target && !options.reset) return next;
  const order = layoutOrder(s,group);
  const index = order.indexOf(block);
  const targetIndex = options.reset ? (layoutGroups[group] as readonly LayoutBlock[]).indexOf(block) : order.indexOf(options.target!);
  if (index < 0 || targetIndex < 0 || index === targetIndex) return next;
  order.splice(index,1);
  order.splice(targetIndex,0,block);
  const layout = next.design.blockLayouts?.[next.template];
  const orders: Record<string, readonly LayoutBlock[]> = {...layout?.order};
  if (order.every((item,i) => item === layoutGroups[group][i])) delete orders[group];
  else orders[group] = order;
  next = changeTemplateLayout(next,{...layout,order:Object.keys(orders).length ? orders as TemplateLayout['order'] : undefined});
  return next;
}

export function resetTemplateLayout(s: Snapshot): Snapshot {
  const cleared = changeTemplateLayout(s,{});
  return {...cleared,design:{...cleared.design,logoPlacement:'auto',signaturePlacement:'auto',stampPlacement:'auto'}};
}
