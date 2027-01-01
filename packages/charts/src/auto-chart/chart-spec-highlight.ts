/**
 * chart-spec-highlight.ts — reads `ChartSpec.highlight` (#674).
 *
 * One rule for every chart family: a highlighted mark keeps its own paint and the rest step
 * back. This module decides WHICH marks step back; each family decides how it dims one.
 *
 * Pure: no React. The validator reads the applicability sets too.
 */

import type { WaterfallDatum } from "../charts/waterfall-chart";
import { type WaterfallSort, waterfallSteps } from "../charts/waterfall-steps";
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
  grid?: { columns?: ReadonlySet<string>; rows?: ReadonlySet<string> };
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

/** `spec.sort` where it is a waterfall's: the one field also holds the orders of other charts. */
export function waterfallSortOf(spec: ChartSpec): WaterfallSort | undefined {
  const { sort } = spec;
  return sort === "data" || sort === "increasesFirst" || sort === "decreasesFirst"
    ? sort
    : undefined;
}

/** One data row as a waterfall step. */
export function waterfallDatum(
  spec: ChartSpec,
  row: Record<string, unknown>,
  valueKey: string,
): WaterfallDatum {
  const value = row[valueKey];
  return {
    label: String(row[spec.x] ?? ""),
    value: typeof value === "number" && Number.isFinite(value) ? value : 0,
    // Same classifier the `waterfall` rule used to recognise the shape.
    kind: waterfallRowKind(spec, row),
  };
}

/** One column a waterfall draws. */
export interface DrawnStep {
  /** Its name in the data; an inserted subtotal has only the name it is drawn with. */
  name: string;
  /** The name it is drawn with: `start` and `end` may give it a new one. */
  label: string;
  /** Its data row. Unset for an inserted subtotal. */
  row?: Record<string, unknown>;
}

/**
 * The columns a waterfall draws, in drawn order, from the same steps `WaterfallChart` computes:
 * subtotals, a sort and a hidden end all decide which row ends up first or last.
 */
export function drawnSteps(spec: ChartSpec): DrawnStep[] {
  const first: unknown = spec.series?.[0];
  const valueKey = typeof first === "string" ? first : ((first as { key?: string })?.key ?? "");
  const data = spec.data.map((row, source) => ({
    ...waterfallDatum(spec, row ?? {}, valueKey),
    group: spec.groupBy ? row?.[spec.groupBy] : undefined,
    source,
  }));
  return waterfallSteps(data, {
    dataFormat: spec.dataFormat,
    subtotalBy: spec.groupBy ? "group" : undefined,
    sort: waterfallSortOf(spec),
    start: spec.start,
    end: spec.end,
  }).map(({ label, source }) => {
    const row = typeof source === "number" ? spec.data[source] : undefined;
    return row ? { name: String(row[spec.x] ?? ""), label, row } : { name: label, label };
  });
}

/** What a chart draws, as far as `highlight` can name it. */
export interface DrawnMarks {
  /** The data rows with a mark. */
  rows: ChartSpec["data"];
  /** The names `highlight.categories` can hold. */
  categories: ReadonlySet<string>;
  /** Heatmap: the names `highlight.rows` can hold. */
  gridRows?: ReadonlySet<string>;
  /** Waterfall: the name a row is drawn with, where it is not the one in the data. */
  renamed?: ReadonlyMap<Record<string, unknown>, string>;
}

/**
 * The marks `type` really draws: a waterfall without a hidden first or last column, a heatmap in
 * the order it is given. A mark that is not drawn cannot be highlighted. `y` is the column with
 * the rows of a heatmap.
 */
export function drawnMarks(spec: ChartSpec, type: ChartType, y: string | null): DrawnMarks {
  if (type === "waterfall") {
    const steps = drawnSteps(spec).flatMap(({ row, ...step }) => (row ? [{ ...step, row }] : []));
    return {
      rows: steps.map(({ row }) => row),
      categories: new Set(steps.map(({ name }) => name)),
      renamed: new Map(
        steps.flatMap(({ name, label, row }) => (name === label ? [] : [[row, label] as const])),
      ),
    };
  }
  if (type === "heatmap" && y !== null) {
    // Every column crosses every row, whether or not the data has that cell.
    const labels = (key: string) => spec.data.map((row) => String(row?.[key] ?? ""));
    return {
      rows: spec.data,
      categories: new Set(Array.isArray(spec.xOrder) ? spec.xOrder : labels(spec.x)),
      gridRows: new Set(Array.isArray(spec.yOrder) ? spec.yOrder : labels(y)),
    };
  }
  return { rows: spec.data, categories: new Set(spec.data.map((row) => String(row?.[spec.x]))) };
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
    drawn,
  }: {
    type: ChartType;
    x: string;
    /** The series the chart draws. */
    seriesKeys: readonly string[];
    drawn: DrawnMarks;
  },
): ((seriesKey: string) => SeriesHighlight) | null {
  if (typeof highlight !== "object" || highlight === null) return null;
  if (!HIGHLIGHT_TYPES.has(type) || seriesKeys.length === 0 || drawn.rows.length === 0) return null;
  const series = HIGHLIGHT_SERIES_TYPES.has(type)
    ? pick(highlight.series, new Set(seriesKeys))
    : null;
  const categories = HIGHLIGHT_CATEGORY_TYPES.has(type)
    ? pick(highlight.categories, drawn.categories)
    : null;
  const gridRows = drawn.gridRows ? pick(highlight.rows, drawn.gridRows) : null;
  const picked = [series, categories, gridRows].filter((names) => names !== null);
  if (picked.length === 0 || picked.some((names) => names.size === 0)) return null;
  if (drawn.gridRows) {
    const grid = { columns: categories ?? undefined, rows: gridRows ?? undefined };
    return () => ({ dimmed: false, named: false, grid });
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
  renamed?: DrawnMarks["renamed"],
): { series: string[]; categories: string[] } | null {
  const grid = series[0]?.highlight?.grid;
  if (grid) {
    // Every cell of a heatmap is drawn, also one without a data row, so the picked names are the
    // outlined ones. Its rows take the place the series have in a bar chart: "West in Q3".
    return { series: [...(grid.rows ?? [])], categories: [...(grid.columns ?? [])] };
  }
  const seriesNames = new Set<string>();
  const categoryNames = new Set<string>();
  for (const { key, label, highlight } of series) {
    if (!highlight || highlight.dimmed) continue;
    for (const row of rows) {
      const drawn = typeof row?.[key] === "number" && Number.isFinite(row[key]);
      if (!drawn || highlight.isHighlighted?.(row) === false) continue;
      if (highlight.named) seriesNames.add(label);
      if (highlight.isHighlighted) categoryNames.add(renamed?.get(row) ?? String(row[x]));
    }
  }
  if (seriesNames.size === 0 && categoryNames.size === 0) return null;
  return { series: [...seriesNames], categories: [...categoryNames] };
}
