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
  /** The highlight picks series, and this is one of them (so its description names it). */
  named: boolean;
  /** The rows of this series that keep their paint. Unset: all of them. */
  isHighlighted?: (row: Record<string, unknown>) => boolean;
}

/**
 * The entries of `wanted` that exist; `null` when `wanted` leaves nothing out — it is empty, or
 * it names every mark, and a chart with nothing set apart is a plain chart.
 */
function pick(wanted: unknown, existing: ReadonlySet<string>): ReadonlySet<string> | null {
  if (!Array.isArray(wanted) || wanted.length === 0) return null;
  const found = new Set(wanted.map(String).filter((value) => existing.has(value)));
  return found.size === existing.size ? null : found;
}

/**
 * `highlight` read against the data: how each series takes part, or `null` when nothing is
 * highlighted. A dimension that names only marks the data does not have highlights nothing —
 * dimming every mark for a hero that is not there would hide the chart. A dimension `type`
 * does not read is ignored.
 */
export function resolveSpecHighlight(
  highlight: ChartSpecHighlight | undefined,
  {
    type,
    x,
    seriesKeys,
    rows,
  }: {
    type: ChartType;
    x: string;
    /** The series the chart draws. */
    seriesKeys: readonly string[];
    rows: ChartSpec["data"];
  },
): ((seriesKey: string) => SeriesHighlight) | null {
  if (typeof highlight !== "object" || highlight === null) return null;
  if (!HIGHLIGHT_SERIES_TYPES.has(type) || seriesKeys.length === 0 || rows.length === 0) {
    return null;
  }
  const series = pick(highlight.series, new Set(seriesKeys));
  const categories = HIGHLIGHT_CATEGORY_TYPES.has(type)
    ? pick(highlight.categories, new Set(rows.map((row) => String(row?.[x]))))
    : null;
  if ((!series && !categories) || series?.size === 0 || categories?.size === 0) return null;
  const isHighlighted = categories
    ? (row: Record<string, unknown>) => categories.has(String(row[x]))
    : undefined;
  return (seriesKey) => {
    const named = series?.has(seriesKey) ?? false;
    return series && !named ? { dimmed: true, named } : { dimmed: false, named, isHighlighted };
  };
}

/**
 * The highlighted marks one chart (or one facet panel) really draws, by name: a mark counts
 * only when its row holds a number. An empty list is a dimension the highlight leaves alone.
 * `null` when none of the marks is here.
 */
export function highlightedMarkNames(
  series: readonly { key: string; label: string; highlight: SeriesHighlight | undefined }[],
  rows: readonly Record<string, unknown>[],
  x: string,
): { series: string[]; categories: string[] } | null {
  const seriesNames = new Set<string>();
  const categoryNames = new Set<string>();
  for (const { key, label, highlight } of series) {
    if (!highlight || highlight.dimmed) continue;
    for (const row of rows) {
      const drawn = typeof row?.[key] === "number" && Number.isFinite(row[key]);
      if (!drawn || highlight.isHighlighted?.(row) === false) continue;
      if (highlight.named) seriesNames.add(label);
      if (highlight.isHighlighted) categoryNames.add(String(row[x]));
    }
  }
  if (seriesNames.size === 0 && categoryNames.size === 0) return null;
  return { series: [...seriesNames], categories: [...categoryNames] };
}
