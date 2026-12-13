import { periodRange,within } from './period';
test('weeks start Monday and cross a year boundary',()=>{
  expect(periodRange('week','2027-01-01')).toEqual({start:'2026-12-28',end:'2027-01-03'});
});
test('months include leap day and years end on 31 December',()=>{
  expect(periodRange('month','2028-02-10')).toEqual({start:'2028-02-01',end:'2028-02-29'});
  expect(periodRange('year','2026-12-13')).toEqual({start:'2026-01-01',end:'2026-12-31'});
  expect(within(null,periodRange('month','2028-02-10'))).toBe(false);
  expect(within('2028-02-29',periodRange('month','2028-02-10'))).toBe(true);
  expect(()=>periodRange('week','2026-02-30')).toThrow();
});
