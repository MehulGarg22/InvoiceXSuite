// Display numbers belong to the current view/export, never to persisted identity.
export const clientNumberKey = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
export function numberByClient<T extends { id: string; clientName: string }>(rows: readonly T[]) {
  const counts = new Map<string, number>(), numbers = new Map<string, number>();
  for (const row of rows) {
    const key = clientNumberKey(row.clientName), next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next); numbers.set(row.id, next);
  }
  return numbers;
}
export function nextClientOrder(rows: readonly {clientName: string; serialNo: number}[], client: string) {
  return Math.min(1000000, rows.reduce((max, row) => clientNumberKey(row.clientName) === clientNumberKey(client) ? Math.max(max, row.serialNo) : max, 0) + 1);
}
export function selectedForPrint<T extends {id: string}>(rows: readonly T[], selecting: boolean, selected: ReadonlySet<string>): T[] {
  const chosen = selecting ? rows.filter(row => selected.has(row.id)) : [];
  return chosen.length ? chosen : [...rows];
}
