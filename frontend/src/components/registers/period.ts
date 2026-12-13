export type Period = 'all' | 'week' | 'month' | 'year';
export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
}
export function periodRange(period: Period, anchor: string) {
  if (period === 'all') return null;
  const date = new Date(anchor + 'T12:00:00');
  if (Number.isNaN(date.getTime()) || localDay(date) !== anchor) throw new Error('Choose a valid date.');
  let start = new Date(date), end = new Date(date);
  if (period === 'week') { start.setDate(date.getDate() - (date.getDay()+6)%7); end = new Date(start); end.setDate(start.getDate()+6); }
  if (period === 'month') { start.setDate(1); end = new Date(date.getFullYear(),date.getMonth()+1,0,12); }
  if (period === 'year') { start = new Date(date.getFullYear(),0,1,12); end = new Date(date.getFullYear(),11,31,12); }
  return {start:localDay(start),end:localDay(end)};
}
export function within(date: string | null, range: ReturnType<typeof periodRange>) {
  return !range || Boolean(date && date >= range.start && date <= range.end);
}
