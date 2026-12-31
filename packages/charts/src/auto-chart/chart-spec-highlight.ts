/**
 * chart-spec-highlight.ts — reads `ChartSpec.highlight` (#674).
 *
 * One rule for every chart family: a highlighted mark keeps its own paint and the rest step
 * back. This module decides WHICH marks step back; each family decides how it dims one.
 *
 * Pure: no React. The validator reads the applicability sets too.
 */

import type { ChartSpec, ChartSpecHighlight, ChartType } from "./chart-spec";
import { waterfallRowKind } from "./infer-chart-type";

/** Chart types that can set a whole series apart. */
export const HIGHLIGHT_SERIES_TYPES: ReadonlySet<ChartType> = new Set([
  "bar",
  "diverging-bar",
  "line",
  "area",
  "stream",
]);

/** Chart types that can set one category (`x` value) apart. */
export const HIGHLIGHT_CATEGORY_TYPES: ReadonlySet<ChartType> = new Set([
  "bar",
  "diverging-bar",
  "waterfall",
  "dumbbell",
  "heatmap",
]);

/** Chart types that can set a row of the grid apart: the ones whose `x` is only its column. */
export const HIGHLIGHT_ROW_TYPES: ReadonlySet<ChartType> = new Set(["heatmap"]);

/** Chart types that read `highlight` without a facet (`panels` works on every facet type). */
export const HIGHLIGHT_TYPES: ReadonlySet<ChartType> = new Set([
  ...HIGHLIGHT_SERIES_TYPES,
  ...HIGHLIGHT_CATEGORY_TYPES,
]);

/** How one series takes part in a highlight. */
export interface SeriesHighlight {
  /** Every mark of this series steps back. */
  dimmed: boolean;
  /** The highlight picks series, and this is one of them (so its description names it). */
  named: boolean;
  /** The rows of this series that keep their paint. Unset: all of them. */
  isHighlighted?: (row: Record<string, unknown>) => boolean;
  /** Heatmap only: the columns and rows it outlines. Both: the cells where they cross. */
  grid?: { y: string; columns?: ReadonlySet<string>; rows?: ReadonlySet<string> };
}

/** The part of a series in a facet panel that is context around a highlighted panel. */
export const CONTEXT_PANEL_SERIES: SeriesHighlight = { dimmed: true, named: false };

/**
 * The entries of `wanted` that exist; `null` when `wanted` leaves nothing out — it is empty, or
 * it names every mark, and a chart with nothing set apart is a plain chart.
 */
export function pick(wanted: unknown, existing: ReadonlySet<string>): ReadonlySet<string> | null {
  if (!Array.isArray(wanted) || wanted.length === 0) return null;
  const found = new Set(wanted.map(String).filter((value) => existing.has(value)));
  return found.size === existing.size ? null : found;
}

/**
 * The data row a waterfall's `start` or `end` acts on, or `-1` when it acts on another one: an
 * inserted subtotal closes a grouped chart, and a sort may move the first or last step.
 */
function endpointIndex(spec: ChartSpec, end: "start" | "end"): number {
  const index = end === "start" ? 0 : spec.data.length - 1;
  const row = spec.data[index];
  const moves = spec.sort !== undefined && spec.sort !== "data";
  if (!row || (end === "end" && spec.groupBy !== undefined)) return -1;
  return moves && waterfallRowKind(spec, row) === "step" ? -1 : index;
}

/**
 * The rows `type` really draws: a waterfall without a hidden first or last column, a heatmap
 * without the values its order leaves out. A mark that is not drawn cannot be highlighted.
 */
export function drawnRows(
  spec: ChartSpec,
  type: ChartType | null,
  y: string | null,
): ChartSpec["data"] {
  if (type === "waterfall" && (spec.start?.show === false || spec.end?.show === false)) {
    const first = spec.start?.show === false ? endpointIndex(spec, "start") : -1;
    const last = spec.end?.show === false ? endpointIndex(spec, "end") : -1;
    return spec.data.filter((_row, index) => index !== first && index !== last);
  }
  if (type === "heatmap" && (Array.isArray(spec.xOrder) || Array.isArray(spec.yOrder))) {
    return spec.data.filter(
      (row) =>
        spec.xOrder?.includes(String(row?.[spec.x])) !== false &&
        (y === null || spec.yOrder?.includes(String(row?.[y])) !== false),
    );
  }
  return spec.data;
}

/** The new names `start` and `end` give two steps of a waterfall, by their name in the data. */
export function relabelledSteps(spec: ChartSpec): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const end of ["start", "end"] as const) {
    const label = spec[end]?.label;
    const row = label === undefined ? undefined : spec.data[endpointIndex(spec, end)];
    if (row && label !== undefined) names.set(String(row[spec.x] ?? ""), label);
  }
  return names;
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
    y,
    seriesKeys,
    rows,
  }: {
    type: ChartType;
    x: string;
    /** Heatmap: the column that holds the row of a cell. */
    y?: string | null;
    /** The series the chart draws. */
    seriesKeys: readonly string[];
    rows: ChartSpec["data"];
  },
): ((seriesKey: string) => SeriesHighlight) | null {
  if (typeof highlight !== "object" || highlight === null) return null;
  if (!HIGHLIGHT_TYPES.has(type) || seriesKeys.length === 0 || rows.length === 0) return null;
  const series = HIGHLIGHT_SERIES_TYPES.has(type)
    ? pick(highlight.series, new Set(seriesKeys))
    : null;
  const categories = HIGHLIGHT_CATEGORY_TYPES.has(type)
    ? pick(highlight.categories, new Set(rows.map((row) => String(row?.[x]))))
    : null;
  const gridRows =
    y && HIGHLIGHT_ROW_TYPES.has(type)
      ? pick(highlight.rows, new Set(rows.map((row) => String(row?.[y]))))
      : null;
  const picked = [series, categories, gridRows].filter((names) => names !== null);
  if (picked.length === 0 || picked.some((names) => names.size === 0)) return null;
  if (y && HIGHLIGHT_ROW_TYPES.has(type)) {
    const grid = { y, columns: categories ?? undefined, rows: gridRows ?? undefined };
    return () => ({
      dimmed: false,
      named: false,
      isHighlighted: (row) =>
        categories?.has(String(row?.[x])) !== false && gridRows?.has(String(row?.[y])) !== false,
      grid,
    });
  }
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
  const grid = series[0]?.highlight?.grid;
  if (grid) {
    // Every cell of a heatmap is drawn, also one without a number. Its rows take the place the
    // series have in a bar chart: "West in Q3".
    const cells = rows.filter((row) => series[0]?.highlight?.isHighlighted?.(row));
    if (cells.length === 0) return null;
    const names = (key: string) => [...new Set(cells.map((row) => String(row[key])))];
    return { series: grid.rows ? names(grid.y) : [], categories: grid.columns ? names(x) : [] };
  }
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
