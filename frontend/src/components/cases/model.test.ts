import sample from './case-parity.json';
import { caseInputSchema, caseSchema, csvFor, filterCases, petitionFields, inr, totalFor, type CaseFilters } from './model';
const row = caseSchema.parse(sample);
const filters: CaseFilters = { query: '', client: '__ALL__', court: '', district: '', stage: '', priority: false, sort: 'serial' };
test('strict case contract preserves backend fixture and computes Indian money exactly', () => {
  expect(row).toEqual(sample); expect(totalFor(row)).toBe(129975n); expect(inr(123456789n)).toBe('12,34,567.89');
  expect(totalFor({ ...row, totalOverride: '1500.00' })).toBe(150000n);
  expect(caseSchema.safeParse({ ...row, total: '0' }).success).toBe(false);
  expect(caseSchema.safeParse({ ...row, owner: 'untrusted' }).success).toBe(false);
  expect(caseInputSchema.safeParse({ id: 'test', clientName: 'Example', oppositeParty: 'Other', filingDate: '2026-02-30' }).success).toBe(false);
});
test('search finds hearing remarks and filters Client, stage and priority', () => {
  const other = { ...row, id: 'other', clientName: 'Other Example', highlighted: true, stage: 'arbitration' as const };
  expect(filterCases([row, other], { ...filters, query: 'example order', client: row.clientName })).toEqual([row]);
  expect(filterCases([row, other], { ...filters, priority: true, stage: 'arbitration' })).toEqual([other]);
  expect(filterCases([row], { ...filters, court: 'Other court' })).toEqual([]);
});
test('CSV quotes fields, preserves amounts and neutralizes spreadsheet formulas', () => {
  const csv = csvFor([{ ...row, oppositeParty: '=SYNTHETIC()', notes: 'Example,"quoted"\nremark' }]);
  expect(csv).toContain('Client'); expect(csv).toContain('"1234.50"');
  expect(csv).toContain('"\'=SYNTHETIC()"'); expect(csv).toContain('"Example,""quoted""\nremark"');
});

test('an empty Client is a deliberate no-selection state and All Clients is explicit', () => {
  expect(filterCases([row], { ...filters, client: '' })).toEqual([]);
  expect(filterCases([row], { ...filters, client: '__ALL__' })).toEqual([row]);
});

test('shared fields appear on older records, follow renames, and preserve removed values', () => {
  const definitions = [{ id: 'judge', label: 'Presiding judge' }, { id: 'bench', label: 'Bench' }];
  const saved = caseSchema.parse({ ...row, universalFieldValues: [{ id: 'judge', label: 'Judge', value: 'Example Judge' }] });
  expect(petitionFields(row, definitions).active).toEqual(definitions.map(field => ({ ...field, value: '' })));
  expect(petitionFields(saved, definitions).active[0]).toEqual({ ...definitions[0], value: 'Example Judge' });
  expect(petitionFields(saved, []).retired).toEqual(saved.universalFieldValues);
  expect(filterCases([saved], { ...filters, client: '__ALL__', query: 'presiding judge' }, definitions)).toEqual([saved]);
  expect(filterCases([saved], { ...filters, client: '__ALL__', query: 'example judge' }, [])).toEqual([saved]);
});
