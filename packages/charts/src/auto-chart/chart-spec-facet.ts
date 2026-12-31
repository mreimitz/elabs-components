/**
 * chart-spec-facet.ts — what `ChartSpec.facet` applies to, and the panels it makes.
 *
 * Pure: no React. `AutoChart` and the validator both read it.
 */

import { splitFacetRows } from "../multiples/facet-layout";
import type { ChartSpec, ChartType, FacetSpec } from "./chart-spec";

/** Spec types `ChartSpec.facet` applies to. */
export const FACETED_CHART_TYPES: ReadonlySet<ChartType> = new Set(["line", "area", "bar", "pie"]);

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
