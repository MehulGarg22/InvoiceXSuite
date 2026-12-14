import { findHelp } from './guide';

test.each([
  ['I deleted a bill by mistake. Can I restore it after 30 days?', 'trash'],
  ['How do I hide my 10% advocate fee before sending PDF to client?', 'fees'],
  ['Where do I add my logo, signature, advocate name or letterhead?', 'letterhead'],
  ['Why is Saved Company Clients locked and asking for a password?', 'clients'],
  ['How do I add or rename columns vs add new bill rows?', 'columns'],
  ['How do I print only a few selected MSME cases or a weekly/monthly/yearly statement?', 'petitions-print'],
  ['Someone edited the bill elsewhere and I lost unsaved changes', 'conflict'],
  ['PDF has a blank page', 'checks'],
  ['Where do old exported PDFs go?', 'history'],
  ['How do I restore or download a full backup?', 'backups'],
  ['Image upload failed. What is the size limit?', 'images'],
])('resolves “%s”', (query, expected) => {
  expect(findHelp(query, 'bills').entries[0]?.id).toBe(expected);
});

test('keeps both column and bill-entry guidance for a mixed question', () => {
  expect(findHelp('add or rename columns vs add new bill rows', 'editor').entries.map(entry => entry.id))
    .toEqual(expect.arrayContaining(['columns', 'entries']));
});

test('suggests recovery questions, restricts topic results, and offers fallback questions', () => {
  expect(findHelp('', 'recovery').entries.slice(0, 3).map(entry => entry.area)).toEqual(['recovery','recovery','recovery']);
  const fallback = findHelp('astronomy telescope', 'recovery', 'Recoveries & Advocate Fees');
  expect(fallback.matched).toBe(false);
  expect(fallback.entries.some(entry => entry.id === 'fees')).toBe(true);
  expect(fallback.entries.every(entry => entry.topic === 'Recoveries & Advocate Fees')).toBe(true);
});
