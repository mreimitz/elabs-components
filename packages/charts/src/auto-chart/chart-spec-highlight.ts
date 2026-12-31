/**
 * chart-spec-highlight.ts — reads `ChartSpec.highlight` (#674).
 *
 * One rule for every chart family: a highlighted mark keeps its own paint and the rest step
 * back. This module decides WHICH marks step back; each family decides how it dims one.
 *
 * Pure: no React. The validator reads the applicability sets too.
 */

import type { ChartSpec, ChartSpecHighlight, ChartType } from "./chart-spec";

/** Chart types that can set a whole series apart. */
export const HIGHLIGHT_SERIES_TYPES: ReadonlySet<ChartType> = new Set([
  "bar",
  "diverging-bar",
  "line",
  "area",
  "stream",
]);

/** Chart types that can set one category (`x` value) apart. */
export const HIGHLIGHT_CATEGORY_TYPES: ReadonlySet<ChartType> = new Set(["bar", "diverging-bar"]);

/** How one series takes part in a highlight. */
export interface SeriesHighlight {
  /** Every mark of this series steps back. */
  dimmed: boolean;
  /** The rows of this series that keep their paint. Unset: all of them. */
  isHighlighted?: (row: Record<string, unknown>) => boolean;
}

/** The entries of `wanted` that exist; `null` when `wanted` names nothing at all. */
function present(wanted: unknown, existing: ReadonlySet<string>): ReadonlySet<string> | null {
  if (!Array.isArray(wanted) || wanted.length === 0) return null;
  return new Set(wanted.map(String).filter((value) => existing.has(value)));
}

/**
 * `highlight` read against the data: how each series takes part, or `null` when nothing is
 * highlighted. A dimension that names only marks the data does not have highlights nothing —
 * dimming every mark for a hero that is not there would hide the chart.
 */
export function resolveSpecHighlight(
  highlight: ChartSpecHighlight | undefined,
  { x, seriesKeys, rows }: { x: string; seriesKeys: readonly string[]; rows: ChartSpec["data"] },
): ((seriesKey: string) => SeriesHighlight) | null {
  if (typeof highlight !== "object" || highlight === null) return null;
  const series = present(highlight.series, new Set(seriesKeys));
  const categories = present(highlight.categories, new Set(rows.map((row) => String(row?.[x]))));
  if ((!series && !categories) || series?.size === 0 || categories?.size === 0) return null;
  const isHighlighted = categories
    ? (row: Record<string, unknown>) => categories.has(String(row[x]))
    : undefined;
  return (seriesKey) =>
    series && !series.has(seriesKey) ? { dimmed: true } : { dimmed: false, isHighlighted };
}
