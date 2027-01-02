/**
 * chart-spec-facet.ts — what `ChartSpec.facet` applies to, the panels it makes, and the figure
 * a panel title prints.
 *
 * Pure: no React. `AutoChart` and the validator both read it.
 */

import { resolveResponsive } from "../charts/responsive";
import { type ChartValueFormat, resolveChartValueFormatSpec } from "../charts/value-format";
import { splitFacetRows } from "../multiples/facet-layout";
import type { FacetPanelStats } from "../multiples/facet-sort";
import type { ChartSpec, ChartType, FacetSpec } from "./chart-spec";

/** Spec types `ChartSpec.facet` applies to. */
export const FACETED_CHART_TYPES: ReadonlySet<ChartType> = new Set([
  "line",
  "area",
  "bar",
  "pie",
  "dumbbell",
  "scatter",
  "heatmap",
]);

/** Facet types whose panels have no line to repeat a muted `facet.baseline` behind. */
export const FACET_TYPES_WITHOUT_BASELINE: ReadonlySet<ChartType> = new Set(["scatter", "heatmap"]);

/** `facet.baseline`, or nothing for a type that cannot draw one: its panel then stays in the grid. */
export function facetBaselineOf(facet: FacetSpec, type: ChartType): FacetSpec["baseline"] {
  return FACET_TYPES_WITHOUT_BASELINE.has(type) ? undefined : facet.baseline;
}

/** The figures `facet.panelTitle.value` can name. */
export const FACET_TITLE_VALUES = ["end", "delta", "deltaPercent", "hovered"] as const;

/** The figure a panel title prints when `facet.panelTitle.value` is left out. */
export const DEFAULT_FACET_TITLE_VALUE = "hovered" satisfies (typeof FACET_TITLE_VALUES)[number];

/** Whether `facet` splits a chart of this type: a dumbbell needs both its measures in one panel. */
export function isFacetApplied(facet: FacetSpec | undefined, type: ChartType): facet is FacetSpec {
  if (!facet || !FACETED_CHART_TYPES.has(type)) return false;
  return type !== "dumbbell" || typeof facet.by === "string";
}

/** The key of every panel, in data order: the values of the `by` column, or the series keys. */
export function facetPanelKeys(
  facet: FacetSpec,
  seriesKeys: readonly string[],
  rows: ChartSpec["data"],
): string[] {
  return typeof facet.by === "string"
    ? splitFacetRows(rows, facet.by).map((group) => group.key)
    : [...seriesKeys];
}

const BREAKPOINTS = ["narrow", "medium", "wide"] as const;

/**
 * The panels of {@link facetPanelKeys} that are drawn at some width: the one repeated as the
 * baseline has no panel of its own, and `showAt` may hide one everywhere.
 */
export function drawablePanelKeys(
  facet: FacetSpec,
  type: ChartType,
  seriesKeys: readonly string[],
  rows: ChartSpec["data"],
): string[] {
  const { showAt = {} } = facet;
  const baseline = facetBaselineOf(facet, type);
  const repeated = baseline && "key" in baseline ? baseline.key : undefined;
  return facetPanelKeys(facet, seriesKeys, rows).filter((key) => {
    const rule = Object.hasOwn(showAt, key) ? showAt[key] : undefined;
    return key !== repeated && BREAKPOINTS.some((at) => resolveResponsive(rule ?? true, at));
  });
}

/**
 * The figure a panel title prints for `facet.panelTitle`, and how. A change carries its sign,
 * and a relative change is a percentage, unless `format` says otherwise.
 */
export function facetTitleFigure(
  panelTitle: NonNullable<FacetSpec["panelTitle"]>,
  stats: FacetPanelStats,
  hovered: number | null | undefined,
  valueFormat: ChartValueFormat | undefined,
): { value: number | null | undefined; format: ChartValueFormat | undefined } {
  const { value = DEFAULT_FACET_TITLE_VALUE, format } = panelTitle;
  if (value === "deltaPercent") {
    const own = format ?? { style: "percent", decimals: 1, sign: "always" };
    // The stat counts in hundredths; a percent format multiplies by 100 itself.
    const isShare = resolveChartValueFormatSpec(own).style === "percent";
    const change = stats.deltaPercent;
    return { value: change !== null && isShare ? change / 100 : change, format: own };
  }
  if (value === "delta") {
    const signed = {
      sign: "always" as const,
      ...resolveChartValueFormatSpec(valueFormat ?? "compact"),
    };
    return { value: stats.delta, format: format ?? signed };
  }
  return { value: value === "end" ? stats.end : hovered, format: format ?? valueFormat };
}
