/**
 * auto-chart barrel — own surface only.
 * Do NOT re-export anything from the parent charts barrel here.
 */

// Component + props
export { AutoChart, type AutoChartProps, ChartFallback } from "./auto-chart";

// Serializable spec types (safe to use in server-rendered contexts / LLM outputs)
export type {
  ChartSpec,
  ChartSeriesSpec,
  ChartSpecEmphasis,
  ChartSpecKind,
  ChartSpecPalette,
  ChartType,
  ValueFormat,
} from "./chart-spec";
// Axes — RM-108
export type { AxisSpec } from "./chart-spec";
// Labels — RM-110
export type { ChartLabelsSpec } from "./chart-spec";
// Highlight — #674
export type { ChartSpecFillBetween, ChartSpecHighlight } from "./chart-spec";
// View — #678
export type { ChartSpecView, ChartSpecWindow } from "./chart-spec";
// Waterfall tones — #679
export type { ChartSpecStepTones } from "./chart-spec";
// Selection chrome — RM-145
export type { ChartSpecSelection } from "./chart-spec";
// Pie/donut labels, grouping, sort, half preset — RM-114
export type {
  ChartSpecPieGroupSmall,
  ChartSpecPieLabelField,
  ChartSpecPieLabels,
} from "./chart-spec";

// Structured specs (sankey, network, tree) — #681
export type {
  AnyChartSpec,
  AnyChartType,
  NetworkChartSpec,
  NetworkSpecLink,
  NetworkSpecNode,
  SankeyChartSpec,
  SankeySpecLink,
  SankeySpecNode,
  StructuredChartSpec,
  StructuredChartSpecBase,
  StructuredChartType,
  TreeChartSpec,
} from "./chart-spec";

export { preloadStructuredCharts } from "./structured-chart-loader";

// Inference utilities (useful for pre-validation, debug panels or testing)
export {
  CALENDAR_MIN_ROWS,
  CHART_SPEC_PALETTES,
  CHART_TYPES,
  type ChartTypeExplanation,
  explainChartType,
  inferChartType,
  isCategoricalField,
  isChartSpecPalette,
  isChartType,
  isNumericField,
  isStructuredChartSpec,
  isStructuredChartType,
  isTemporalField,
  readsAsBeforeAfterPair,
  STRIP_MAX_ROWS_PER_GROUP,
  STRUCTURED_CHART_TYPES,
} from "./infer-chart-type";

// Spec validation — never throws; see `../test/contract.ts`'s
// `assertChartSpecContract` for the throwing wrapper the test double uses.
export { validateChartSpec, type ValidateChartSpecOptions } from "./validate-chart-spec";
