/**
 * chart-spec-fields.ts — the facts about `ChartSpec` fields that the type cannot say (#677):
 * which chart types read a field, its default, and the limits a stored spec must keep.
 *
 * `chart-spec.schema.json` is generated from the type plus this module. Every value here is
 * the constant that the validator or a chart reads; none is typed a second time. A fact that
 * the code states nowhere, or in several places, is left out.
 *
 * Paths read like `SpecIssue.path`, with `[]` for "every entry". Build time and tests only:
 * nothing in the package imports this module.
 */

import { DEFAULT_OTHER_LABEL } from "../charts/pie-grouping";
import { PARALLEL_COORDINATES_MIN_DIMENSIONS } from "../charts/parallel-coordinates/dimension-value";
import { FACET_DEFAULT_PANEL_HEIGHT, FACET_MIN_PANEL_WIDTH } from "../multiples/facet-layout";
import type { ChartType } from "./chart-spec";
import { DEFAULT_FACET_TITLE_VALUE, FACETED_CHART_TYPES } from "./chart-spec-facet";
import { DEFAULT_FILL_TONES, FILL_BETWEEN_TYPES } from "./chart-spec-fill";
import {
  HIGHLIGHT_CATEGORY_TYPES,
  HIGHLIGHT_ROW_TYPES,
  HIGHLIGHT_SERIES_TYPES,
  HIGHLIGHT_TYPES,
} from "./chart-spec-highlight";
import { VIEW_TYPES } from "./chart-spec-view";
import { CHART_TYPES } from "./infer-chart-type";
import { DEFAULT_NETWORK_LAYOUT, STRUCTURED_SPEC_LIMITS } from "./structured-spec";
import {
  CANDLESTICK_MEASURE_FIELDS,
  DISTRIBUTION_SPEC_TYPES,
  FILL_STYLE_SPEC_TYPES,
  HIERARCHY_SPEC_TYPES,
  minSeriesFor,
  OPTION_SPEC_TYPES,
  PALETTE_SPEC_TYPE,
  TONE_SPEC_TYPES,
  UNDER_MIN_SERIES_IS_WARNING_ONLY,
  Y2_APPLICABLE_SPEC_TYPES,
} from "./validate-chart-spec";
import { ISO_DATE_START } from "./validate-chart-spec-view";

type Types = ReadonlySet<ChartType>;
const union = (...sets: Types[]): Types => new Set(sets.flatMap((set) => [...set]));
const flatOnly = (types: ReadonlySet<string>): Types =>
  new Set(CHART_TYPES.filter((type) => types.has(type)));

/** The chart types that read a field, by path. A field that is not here has no stated list. */
export const CHART_SPEC_FIELD_TYPES: Readonly<Record<string, Types>> = {
  "series[].tone": TONE_SPEC_TYPES,
  "series[].fillStyle": FILL_STYLE_SPEC_TYPES,
  hierarchy: flatOnly(HIERARCHY_SPEC_TYPES),
  y2: flatOnly(Y2_APPLICABLE_SPEC_TYPES),
  group: flatOnly(DISTRIBUTION_SPEC_TYPES),
  palette: new Set([PALETTE_SPEC_TYPE]),
  // A facet adds its panels to what can be highlighted.
  highlight: union(HIGHLIGHT_TYPES, FACETED_CHART_TYPES),
  "highlight.series": HIGHLIGHT_SERIES_TYPES,
  "highlight.categories": HIGHLIGHT_CATEGORY_TYPES,
  "highlight.rows": HIGHLIGHT_ROW_TYPES,
  "highlight.panels": FACETED_CHART_TYPES,
  view: union(VIEW_TYPES, HIGHLIGHT_TYPES, FACETED_CHART_TYPES),
  "view.window": VIEW_TYPES,
  facet: FACETED_CHART_TYPES,
  fillBetween: FILL_BETWEEN_TYPES,
  ...Object.fromEntries(
    Object.entries(OPTION_SPEC_TYPES).map(([path, type]) => [path, new Set([type])]),
  ),
};

/** What the chart uses when a field is left out, by path. */
export const CHART_SPEC_DEFAULTS: Readonly<Record<string, string | number>> = {
  "fillBetween[].above": DEFAULT_FILL_TONES.above,
  "fillBetween[].below": DEFAULT_FILL_TONES.below,
  "facet.minPanelWidth": FACET_MIN_PANEL_WIDTH,
  "facet.panelHeight": FACET_DEFAULT_PANEL_HEIGHT,
  "facet.panelTitle.value": DEFAULT_FACET_TITLE_VALUE,
  "groupSmall.label": DEFAULT_OTHER_LABEL,
  "network.layout": DEFAULT_NETWORK_LAYOUT,
};

/** What `validateChartSpec` demands of a spec beyond the type. */
export const CHART_SPEC_RULES = {
  /** Types that carry their rows in `hierarchy`. */
  hierarchyTypes: [...HIERARCHY_SPEC_TYPES],
  paletteType: PALETTE_SPEC_TYPE,
  /** The series a candlestick must name, in any case. */
  candlestickSeries: CANDLESTICK_MEASURE_FIELDS,
  /** The fewest series of each type that is refused below it. */
  minSeries: Object.fromEntries(
    CHART_TYPES.filter((t) => t !== "candlestick" && !UNDER_MIN_SERIES_IS_WARNING_ONLY.has(t))
      .map((t) => [t, t === "parallel" ? PARALLEL_COORDINATES_MIN_DIMENSIONS : minSeriesFor(t)])
      .filter(([, count]) => Number(count) > 0),
  ) as Partial<Record<ChartType, number>>,
  structuredLimits: STRUCTURED_SPEC_LIMITS,
  defaultNetworkLayout: DEFAULT_NETWORK_LAYOUT,
  isoDateStart: ISO_DATE_START.source,
};
