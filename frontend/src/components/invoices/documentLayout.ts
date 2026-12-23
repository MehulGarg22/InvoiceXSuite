import type { Snapshot } from '../../models/invoice';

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
export function columnsFor(s: Snapshot, overrides = true): Column[] {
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
  const label=(column:Column)=>({...column,title:(overrides ? s.columnLabels?.[column.key as keyof Snapshot['columns']]?.trim() : undefined)||column.title});
  const visible = options.filter(column => s.columns[column.key as keyof Snapshot['columns']]).map(label);
  const extra = (s.customColumns ?? []).filter(column => column.visible).map(column => ({
    key: 'custom:' + column.id, customId: column.id, title: column.label, width: 22,
  }));
  const amountIndex = visible.findIndex(column => column.key === 'amount');
  visible.splice(amountIndex < 0 ? visible.length : amountIndex, 0, ...extra);
  return visible.length ? visible : [label(particular)];
}

