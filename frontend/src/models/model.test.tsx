import sample from './backend-parity.json';
import { asScaled, backupSchema, defaultTemplate, lineItemSchema, newDraft, snapshotSchema, templateIds } from './invoice';
import { amountToWords, decimalAmount, lineAmount, numberToWords, totals } from './amounts';

test('accepts Pydantic fixtures for all persisted record types without dropping fields', () => {
  expect(backupSchema.parse(sample)).toEqual(sample);
  expect(sample.invoices[0].snapshot).toEqual(snapshotSchema.parse({}));
  expect(sample.presets[0].template).toBe(defaultTemplate);
  expect(templateIds).toEqual([
    'advocate-expense-bill', 'classic-tax', 'modern-saas', 'minimalist', 'compact-freelance', 'detailed-ledger',
  ]);
});

test('normalizes old metadata and rejects ambiguous branding or invalid dates', () => {
  const old = snapshotSchema.parse({ metadata: { documentType: 'invoice', number: 'DEMO-1' }, issuer: { logoAssetId: 'brand' } });
  expect(old.metadata.documentKind).toBe('invoice');
  expect(old.metadata.invoiceNumber).toBe('DEMO-1');
  expect(old.logoAssetId).toBe('brand');
  expect(snapshotSchema.safeParse({ logoAssetId: 'other', issuer: { logoAssetId: 'brand' } }).success).toBe(false);
  expect(snapshotSchema.safeParse({ metadata: { issueDate: '2026-02-30' } }).success).toBe(false);
  expect(snapshotSchema.safeParse({ metadata: { issueDate: '2026-04-20', dueDate: '2026-04-19' } }).success).toBe(false);
  expect(snapshotSchema.safeParse({ lineItems: [{ id: 'one' }, { id: 'one' }] }).success).toBe(false);
  expect(snapshotSchema.safeParse({ total: '0.001' }).success).toBe(false);
});

test('calculates money in minor units and leaves incomplete lines unresolved', () => {
  const complete = lineItemSchema.parse({ id: 'item', quantity: '2.005', unitPrice: '7.50', taxRate: '18', discount: '1.00' });
  const incomplete = lineItemSchema.parse({ id: 'unknown', unitPrice: '99.00' });
  expect(lineAmount(complete)).toEqual({ base: 1504n, discount: 100n, net: 1404n, tax: 253n, total: 1657n });
  expect(lineAmount(incomplete)).toBeNull();
  expect(totals([complete, incomplete])).toEqual({ subtotal: 1504n, discount: 100n, tax: 253n, total: 1657n, missing: 1 });
  expect(decimalAmount(asScaled('1.2e2', 2)!)).toBe('120.00');
});

test('spells Indian and international numbers deterministically', () => {
  expect(numberToWords(12_345_678n, 'indian')).toBe('One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight');
  expect(numberToWords(12_345_678n, 'international')).toBe('Twelve Million Three Hundred Forty Five Thousand Six Hundred Seventy Eight');
  expect(amountToWords(100_42n, 'indian', 'INR')).toBe('One Hundred and Forty Two Paise Only');
  expect(amountToWords(0n, 'international', 'USD')).toBe('Zero Only');
});

test('keeps issue and due dates as ISO strings through JSON round trips', () => {
  const value = snapshotSchema.parse({ metadata: { issueDate: '2026-12-11', dueDate: '2026-12-12' } });
  expect(value.metadata.issueDate).toBe('2026-12-11');
  expect(value.metadata.dueDate).toBe('2026-12-12');
  expect(snapshotSchema.parse(JSON.parse(JSON.stringify(value)))).toEqual(value);
  expect(snapshotSchema.parse({ metadata: { issueDate: null, dueDate: null } }).metadata.issueDate).toBeNull();
  expect(snapshotSchema.safeParse({ metadata: { issueDate: new Date('2026-12-11') } }).success).toBe(false);
  expect(snapshotSchema.safeParse({ metadata: { issueDate: '2028-02-29' } }).success).toBe(true);
  expect(snapshotSchema.safeParse({ metadata: { dueDate: '2026-02-29' } }).success).toBe(false);
});

test('round trips custom column labels, visibility, and per-row cell values', () => {
  const value = snapshotSchema.parse({ customColumns: [{ id: 'reference', label: 'Reference' }],
    lineItems: [{ id: 'one', customValues: { reference: 'CASE-42' } }] });
  expect(snapshotSchema.parse(JSON.parse(JSON.stringify(value)))).toEqual(value);
  expect(value.customColumns?.[0].visible).toBe(true);
  expect(snapshotSchema.safeParse({ customColumns: [{ id: 'same', label: 'A' }, { id: 'same', label: 'B' }] }).success).toBe(false);
  expect(snapshotSchema.safeParse({ customColumns: [{ id: 'one', label: '' }] }).success).toBe(false);
});

test('new bills start with stamps disabled without changing persisted visibility', () => {
  for (const template of templateIds) expect(newDraft(template).snapshot.fields.stamp).toBe(false);
  expect(snapshotSchema.parse({ fields: { stamp: true } }).fields.stamp).toBe(true);
  expect(snapshotSchema.parse({ fields: { stamp: false } }).fields.stamp).toBe(false);
});

test('accepts template-specific layout and rejects invalid or duplicate block ordering', () => {
  const design = {blockLayouts:{
    'advocate-expense-bill':{align:{closing:'right'},order:{closing:['signature','signOff']}},
    'classic-tax':{align:{title:'center'}},
  }};
  const value = snapshotSchema.parse({design});
  expect(snapshotSchema.parse(JSON.parse(JSON.stringify(value)))).toEqual(value);
  expect(value.design.blockLayouts).toEqual(design.blockLayouts);
  for (const order of [['signOff','signOff'],['cover']]) {
    expect(snapshotSchema.safeParse({design:{blockLayouts:{'advocate-expense-bill':{order:{closing:order}}}}}).success).toBe(false);
  }
  expect(snapshotSchema.safeParse({design:{blockLayouts:{unknown:{}}}}).success).toBe(false);
});
