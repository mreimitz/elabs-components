/**
 * highlight-key.ts — which mark of a chart is highlighted, for the charts that draw one mark
 * per category (`WaterfallChart`, `DumbbellChart`). The same shape as `Bar`'s `highlightKey`.
 *
 * Pure: no React.
 */

/** The category to set apart, or a test for more than one. */
export type ChartHighlightKey<Row> = string | number | ((row: Row, index: number) => boolean);

/** Does this mark step back because another one is highlighted? Always `false` without a key. */
export function isContextMark<Row>(
  highlightKey: ChartHighlightKey<Row> | undefined,
  category: string,
  row: Row,
  index: number,
): boolean {
  if (highlightKey === undefined) return false;
  return typeof highlightKey === "function"
    ? !highlightKey(row, index)
    : String(highlightKey) !== category;
}
