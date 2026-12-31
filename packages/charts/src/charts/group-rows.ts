/**
 * Rows split by a `groupBy` value: groups in order of first appearance, rows
 * keeping their order inside each group, a missing value grouped under `""`.
 * One copy for every family that gathers rows (`BarChart` RM-113,
 * `DumbbellChart` RM-116). Pure: no React, no scales.
 */
export function groupRows<T>(
  rows: readonly T[],
  valueOf: (row: T) => unknown,
): Array<{ name: string; rows: T[] }> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const name = String(valueOf(row) ?? "");
    const bucket = groups.get(name);
    if (bucket) {
      bucket.push(row);
    } else {
      groups.set(name, [row]);
    }
  }
  return [...groups].map(([name, groupedRows]) => ({ name, rows: groupedRows }));
}
