/**
 * The spec row behind a datum a chart builds itself (#687).
 *
 * A pie slice, a waterfall step, a waffle part and a treemap tile are built from
 * a row and keep only its label and value. `AutoChart` marks each one with its
 * row, and the charts that rebuild the datum carry the mark along, so
 * `spec.fields.category` can be read from the row. A symbol, not a plain key:
 * it cannot clash with a column, and it stays out of `Object.keys` and JSON.
 */
const SOURCE_ROW = Symbol("chart-source-row");

type Marked = { [SOURCE_ROW]?: Record<string, unknown> };

/** A copy of `datum` marked with the row it was built from. */
export function withSourceRow<T extends object>(
  datum: T,
  row: Record<string, unknown> | undefined,
): T {
  return { ...datum, [SOURCE_ROW]: row };
}

/** The row `datum` is marked with, or `undefined`. */
export function sourceRowOf(datum: object | undefined): Record<string, unknown> | undefined {
  return (datum as Marked | undefined)?.[SOURCE_ROW];
}

/** Spread into a datum rebuilt from `datum`: its mark, or nothing when it has none. */
export function carrySourceRow(datum: object): object {
  const row = sourceRowOf(datum);
  return row ? { [SOURCE_ROW]: row } : {};
}
