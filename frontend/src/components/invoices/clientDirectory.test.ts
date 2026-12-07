import { invoiceSchema, newDraft, recipientSchema } from '../../models/invoice';
import { applyClient, companyKey, deleteClient, readDeletedClientKeys, mergeClients, nextBillNumber, readSavedClients, saveClient } from './clientDirectory';

function bill(id: string, number: string, company: string, date: string, email = '') {
  return invoiceSchema.parse({ ...newDraft(), id, version: 1, createdAt: date, updatedAt: date,
    snapshot: { recipient: { organization: company, email }, metadata: { invoiceNumber: number } } });
}
beforeEach(() => localStorage.clear());

test('merges clients by normalized company using latest contacts and keeps latest bill available', () => {
  const early = bill('old', 'VUP-001', 'Example Company', '2026-01-01T00:00:00Z', 'old@example.test');
  const latest = bill('new', 'VUP-002', ' example company ', '2026-02-01T00:00:00Z', 'new@example.test');
  const rows = mergeClients([latest, early], []);
  expect(rows).toHaveLength(1); expect(rows[0].recipient.email).toBe('new@example.test'); expect(rows[0].latestBill?.id).toBe('new');
  const local = { ...rows[0], recipient: { ...rows[0].recipient, email: 'saved@example.test' }, updatedAt: '2026-03-01T00:00:00Z' };
  expect(mergeClients([latest, early], [local])[0].recipient.email).toBe('saved@example.test');
  expect(mergeClients([latest], [local])[0].latestBill?.id).toBe('new');
});

test('saved entries are isolated per owner and malformed storage does not crash the directory', () => {
  saveClient('owner-a', recipientSchema.parse({ organization: 'Example Company', email: 'saved@example.test' }));
  expect(readSavedClients('owner-a')).toHaveLength(1); expect(readSavedClients('owner-b')).toEqual([]);
  localStorage.setItem('invoice-ledger:clients:owner-b', '{invalid'); expect(readSavedClients('owner-b')).toEqual([]);
  expect(() => saveClient('', recipientSchema.parse({ organization: 'Example' }))).toThrow('Sign in');
});

test('company-specific numbering preserves prefixes, padding and suffixes and avoids reusing a higher number', () => {
  const rows = [bill('one', 'VUP-009', 'Example', '2026-01-01T00:00:00Z'), bill('two', 'VUP-002', 'Example', '2026-02-01T00:00:00Z'),
    bill('other', 'XYZ-100', 'Other', '2026-02-01T00:00:00Z')];
  expect(nextBillNumber(companyKey('Example'), rows)).toBe('VUP-010');
  expect(nextBillNumber(companyKey('New Company'), rows)).toBe('1');
  expect(nextBillNumber(companyKey('Other'), rows)).toBe('XYZ-101');
  expect(nextBillNumber(companyKey('Example'), [bill('suffix', '2026/002-A', 'Example', '2026-01-01T00:00:00Z')])).toBe('2026/003-A');
});

test('copying client items generates fresh row IDs and carries custom columns without old status or overrides', () => {
  const latest = bill('source', '42', 'Example', '2026-01-01T00:00:00Z');
  latest.snapshot.metadata.status = 'paid'; latest.snapshot.total = '999.00';
  latest.snapshot.customColumns = [{ id: 'ref', label: 'Reference', visible: true }];
  latest.snapshot.lineItems = [{ ...newDraft().snapshot.lineItems[0], id: 'old-row', serialLabel: '', partyName: '', particular: 'Service',
    quantity: null, unitPrice: null, taxRate: null, discount: null, amount: '12.00', pageBreakBefore: false, customValues: { ref: 'CASE-42' } }];
  const result = applyClient(newDraft(), latest.snapshot.recipient, '43', latest);
  expect(result.snapshot.lineItems[0].id).not.toBe('old-row'); expect(result.snapshot.lineItems[0].customValues).toEqual({ ref: 'CASE-42' });
  expect(result.snapshot.lineItems[0].customValues).not.toBe(latest.snapshot.lineItems[0].customValues);
  expect(result.snapshot.customColumns).toEqual(latest.snapshot.customColumns); expect(result.snapshot.metadata.status).toBe('draft');
  expect(result.snapshot.metadata.invoiceNumber).toBe('43'); expect(result.snapshot.metadata.number).toBe('43'); expect(result.snapshot.total).toBeNull();
  expect(latest.snapshot.lineItems[0].id).toBe('old-row'); expect(latest.snapshot.metadata.status).toBe('paid');
});

test('deleting a saved or bill-derived client persists per owner without changing bills', () => {
  const record = bill('existing', 'EX-004', 'Example Company', '2026-01-01T00:00:00Z');
  const original = JSON.stringify(record);
  saveClient('owner-a', record.snapshot.recipient);
  saveClient('owner-b', record.snapshot.recipient);
  deleteClient('owner-a', '  EXAMPLE   COMPANY ');
  expect(readSavedClients('owner-a')).toEqual([]);
  expect(mergeClients([record], readSavedClients('owner-a'), readDeletedClientKeys('owner-a'))).toEqual([]);
  expect(readSavedClients('owner-b')).toHaveLength(1);
  expect(readDeletedClientKeys('owner-b')).toEqual([]);
  expect(JSON.stringify(record)).toBe(original);
  deleteClient('owner-a', 'Example Company');
  expect(readDeletedClientKeys('owner-a')).toEqual(['example company']);
  saveClient('owner-a', record.snapshot.recipient);
  expect(readDeletedClientKeys('owner-a')).toEqual([]);
  expect(nextBillNumber(companyKey('Example Company'), [record])).toBe('EX-005');
});

test('supports legacy directory entries and removes bill-only clients', () => {
  const record = bill('existing', '1', 'Example Company', '2026-01-01T00:00:00Z');
  localStorage.setItem('invoice-ledger:clients:owner-a', JSON.stringify([{ recipient: record.snapshot.recipient, updatedAt: record.updatedAt }]));
  expect(readSavedClients('owner-a')).toHaveLength(1);
  deleteClient('owner-a', 'Example Company');
  deleteClient('owner-b', 'Example Company');
  expect(mergeClients([record], [], readDeletedClientKeys('owner-b'))).toEqual([]);
  expect(readSavedClients('owner-a')).toEqual([]);
  expect(() => deleteClient('', 'Example Company')).toThrow('Sign in');
});

test('failed storage writes leave saved clients intact', () => {
  const recipient = recipientSchema.parse({ organization: 'Example Company' });
  saveClient('owner-a', recipient);
  const before = localStorage.getItem('invoice-ledger:clients:owner-a');
  const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage full'); });
  try { expect(() => deleteClient('owner-a', 'Example Company')).toThrow('could not be deleted'); }
  finally { write.mockRestore(); }
  expect(localStorage.getItem('invoice-ledger:clients:owner-a')).toBe(before);
  expect(readSavedClients('owner-a')).toHaveLength(1);
});
