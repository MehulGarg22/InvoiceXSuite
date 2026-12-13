import sample from './recovery-parity.json';
import { allClients, computedStrings, csvFor, emptyFilters, filterRecoveries, inputFor, inr, recoveryBackupSchema, recoveryInputSchema, recoverySchema, totalsFor } from './model';
const row = recoverySchema.parse(sample);
test('exact payment totals exclude uncredited entries and preserve negative client balances', () => {
  expect(computedStrings(inputFor(row))).toEqual({ totalRecovered: '100.05', remainingDue: '-20.05', feeAmount: '10.01', feeBalance: '8.01' });
  expect(inr(-50n)).toBe('-0.50'); expect(inr(-10050n)).toBe('-100.50');
  expect(totalsFor({ ...inputFor(row), feeSettled: true }).feeBalance).toBe(0n);
  expect(totalsFor({ ...inputFor(row), feeOverride: '12', lessPartPayment: '20' }).feeBalance).toBe(0n);
});
test('a credited return counts, undated zero payments are valid, and half-paisa fees round up', () => {
  const value = recoveryInputSchema.parse({ id: 'synthetic', clientName: 'Example Client', partyName: 'Example Party', recoveries: [{ id: 'a', mode: 'Return', amount: '0.05' }] });
  expect(value.recoveries[0].recoveryDate).toBeNull(); expect(value.recoveries[0].countsTowardRecovery).toBe(true);
  expect(totalsFor(value).feeAmount).toBe(1n);
  expect(totalsFor({ ...value, recoveries: [{ ...value.recoveries[0], amount: '0' }] }).totalRecovered).toBe(0n);
});
test('rejects forged totals, duplicate rows, invalid dates and fee percentages', () => {
  for (const key of ['totalRecovered', 'remainingDue', 'feeAmount', 'feeBalance']) expect(recoverySchema.safeParse({ ...sample, [key]: '999' }).success).toBe(false);
  for (const patch of [{ id: 'backup' }, { schemaVersion: true }, { petitionDate: '0000-01-01' }, { feePercent: '100.01' }, { dueAmount: 1 }, { owner: 'other' }, { petitionDate: '2026-02-30' }, { feeSettled: 1 }, { recoveries: [sample.recoveries[0], sample.recoveries[0]] }]) {
    expect(recoveryInputSchema.safeParse({ ...inputFor(row), ...patch }).success).toBe(false);
  }
});
test('client-first gate and all filters keep unrelated clients out', () => {
  const other = { ...row, id: 'other', clientName: 'Other Example', status: 'bounced' as const, highlighted: true };
  expect(filterRecoveries([row, other], emptyFilters)).toEqual([]);
  expect(filterRecoveries([row, other], { ...emptyFilters, client: row.clientName })).toEqual([row]);
  expect(filterRecoveries([row, other], { ...emptyFilters, client: allClients })).toHaveLength(2);
  expect(filterRecoveries([row, other], { ...emptyFilters, client: allClients, query: '  synthetic-ref ', mode: 'Cheque', priority: true, status: 'bounced' })).toEqual([other]);
});
test('CSV excludes every advocate fee field by default and includes them only on request', () => {
  const client = csvFor([row]); expect(client.startsWith('\uFEFF')).toBe(true);
  for (const field of ['Advocate Fee', 'Fee Balance', 'Less Part Payment', 'Fee Percent']) expect(client).not.toContain(field);
  expect(client).toContain('\"No\"');
});
test('CSV safely handles formulas, quotes, multiple payments and explicit office copies', () => {
  const output = csvFor([{ ...row, partyName: '=SYNTHETIC()', notes: 'example' }], true);
  expect(output).toContain("'=SYNTHETIC()"); expect(output).toContain('Advocate Fee'); expect(output).toContain('Fee Balance');
  expect(output.split('\r\n')).toHaveLength(3); expect(output).toContain('"No"');
  const empty = csvFor([{ ...row, recoveries: [], ...computedStrings({ ...inputFor(row), recoveries: [] }) } as typeof row]);
  expect(empty.split('\r\n')).toHaveLength(2);
});

test('strict recovery backup retains custom fields while CSV excludes them', () => {
  const customFields = [{ id: 'office', label: 'Office reference', value: 'Private Example' }];
  const universalFieldValues = [{ id: 'contact', label: 'Payment contact', value: 'Example Contact' }];
  const record = recoverySchema.parse({ ...sample, customFields, universalFieldValues });
  const backup = recoveryBackupSchema.parse({ schemaVersion: 1, createdAt: record.createdAt, recoveries: [record] });
  expect(backup.recoveries[0]).toMatchObject({ customFields, universalFieldValues });
  expect(csvFor([record])).not.toMatch(/Private Example|Example Contact|Office reference|Payment contact/);
  expect(recoveryInputSchema.safeParse({ ...inputFor(record), customFields: [customFields[0], customFields[0]] }).success).toBe(false);
  expect(recoveryInputSchema.safeParse({ ...inputFor(record), customFields: [{ ...customFields[0], extra: true }] }).success).toBe(false);
});
