"use client";

/**
 * auto-chart.tsx — Smart, data-driven chart renderer for @elabs-ai/components-charts.
 *
 * Given a serializable `ChartSpec` (the shape an LLM tool-call emits),
 * AutoChart picks and renders the correct existing chart container.
 * Supports every `ChartType` (`CHART_TYPES`) from a flat spec, and the specs
 * made of connections — sankey, network, tree (#681) — which `StructuredChart`
 * draws from their own shape, its code fetched on first use. Those three and
 * `parallel` are never inferred: see the `ChartType` docblock in `./chart-spec`.
 *
 * Design constraints:
 * - Never throws — empty/malformed data and unsupported types → ChartFallback.
 * - Token-driven colors only. Per-series `color` is honored only when it is a
 *   `var(--chart-N)` reference; raw hex/url(…) falls back to the palette.
 * - No raw hex in component source. The ONE inline color usage is the legend
 *   swatch, which uses a `var(--chart-N)` token string as the CSS `background`.
 * - `"use client"` — uses hooks and relies on ResizeObserver internally.
 */

import {
  type AnnotationChangeHandler,
  ChartEditingProvider,
  type ChartPartSelectHandler,
  useChartPartSelect,
} from "../charts/annotations/chart-editing-context";
import { ChartTitlePart } from "../charts/chart-title-part";
import type { ScatterLabels } from "../charts/labels/point-labels";
import { hasDisplayName, resolveSeriesLabelMode } from "../charts/labels/use-chart-labels";
import {
  Component,
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { cn, Skeleton, useLocale } from "@elabs-ai/components-ui";
import { AnnotationKey } from "../charts/annotations/annotation-key";
import { AnnotationLayoutProvider } from "../charts/annotations/annotation-layout-context";
import { withAnnotationDescription } from "../charts/annotations/annotation-types";
import { ChartAnnotations } from "../charts/annotations/chart-annotations";
import type { ChartDatapointClickHandler } from "../charts/chart-datapoint";
import type { ChartHoverCategory } from "../charts/chart-hover-link";
import type {
  ChartSelectionCategory,
  ChartSelectionStatesResolver,
} from "../charts/chart-selection";
import { sourceRowOf, withSourceRow } from "../charts/source-row";
import type { ChartSelectionIntentHandler } from "../charts/selection/types"; // Selection chrome — RM-145
import { chartCssVars, resolvePalette } from "../charts/chart-context";
import { useChartValueFormatter, useColorByBoundaryFormat } from "../charts/chart-formatters";
import { isDateOnly, parseDateValue } from "../charts/chart-x-value-utils";

import {
  AreaChart,
  Area,
  AreaBand,
  BarChart,
  Bar,
  BarXAxis,
  BarYAxis,
  BumpChart,
  Candlestick,
  CandlestickChart,
  ChartLegend,
  type LegendItem,
  ChartTooltip,
  // Choropleth — RM-124
  ChoroplethChart,
  type ChoroplethFeature,
  ChoroplethFeatureComponent,
  type ChoroplethScaleSpec,
  type ChoroplethSymbolsConfig,
  ChoroplethTooltip,
  DistributionChart,
  DumbbellChart,
  type DumbbellSortBy,
  FunnelChart,
  type FunnelStage,
  Grid,
  HeatmapChart,
  ParallelCoordinatesChart, // #681
  Line,
  LineChart,
  type OHLCDataPoint,
  PieCenter,
  PieChart,
  type PieData,
  PieSlice,
  RadarArea,
  RadarAxis,
  RadarChart,
  RadarGrid,
  RadarLabels,
  type RadarData,
  type RadarMetric,
  ReferenceLine,
  ScatterChart,
  Scatter,
  CustomShapes,
  TreemapChart,
  type TreemapNode,
  UnitChart,
  type UnitChartDatum,
  WaterfallChart,
  type WaterfallDatum,
  type WaterfallStep,
  XAxis,
  YAxis,
} from "../charts";
import { ChartFallback } from "../charts/chart-fallback";
import {
  useChartFrameChrome,
  useChartFrameShowsChromeTitle,
} from "../chart-frame/chart-frame-context";
import { type BarSort, orderBarRows } from "../charts/bar-stacking";
import type { GridMode } from "../charts/grid";
import type {
  ContainerLegendConfig,
  ContainerLegendInteractive,
  ContainerLegendProp,
} from "../charts/legend/use-container-legend";
import { SharedLegendHoverProvider } from "../charts/legend/legend-hover";
import { HeatmapFacetLegend } from "../charts/heatmap/heatmap-facet-legend";
import { resolveColorBy } from "../charts/scatter-encodings";
import { splitFacetRows } from "../multiples/facet-layout";
import type { XAxisProps } from "../charts/x-axis";
import { useChartConfig } from "../charts/chart-config-context";
import { FILL_BETWEEN_OPACITY } from "../charts/chart-opacity";
import { chartRowDate } from "../charts/chart-x-value-utils";
import {
  ChartDateScope,
  ChartLocaleScope,
  type ChartLocaleValue,
  useChartLocale,
  useOwnChartLocale,
} from "../charts/chart-locale";
import type { YAxisProps } from "../charts/y-axis";
import {
  ChartPlotRoot,
  DEFAULT_CHART_PLOT_HEIGHT,
  resolvePlotBoxStyle,
  useChartFramePlotHeight,
  useChartHostPlotHeight,
  warnChartOnce,
  type ChartPlotHeight,
  type Responsive,
} from "../charts/chart-breakpoint";

import type {
  AnyChartSpec,
  AxisSpec,
  ChartLabelsSpec,
  ChartSpec,
  ChartSeriesSpec,
  // Choropleth — RM-124
  ChartSpecView, // View — #678
  ChartType,
  FacetSpec,
} from "./chart-spec";
// Choropleth — RM-124
import {
  BUNDLED_GEO_SETS,
  type ChartGeoCollection,
  type ChartGeoSets,
  type ChartDuplicateRows,
  type ChartUnmatchedRows,
  duplicateRowsMessage,
  findGeoSet,
  joinGeoRows,
  knownGeoNames,
  readGeoCollection,
  unknownGeoMessage,
  unmatchedRowsMessage,
} from "../charts/choropleth/geo-sets";
import type { SeriesSymbolsSpec } from "../charts/series-markers";
import type { SeriesFillStyle } from "../charts/series-pattern";
import type { BarProps } from "../charts/bar";
import { arrangeBarGroups } from "../charts/bar-groups";
import { spacedTopK } from "../charts/line";
import { resolveChartValueFormatSpec } from "../charts/value-format";
import { type ChartDescriptionNote, ChartDescriptionNoteContext } from "../charts/chart-a11y";
import {
  CONTEXT_PANEL_SERIES,
  HIGHLIGHT_TYPES,
  drawnMarks,
  type DrawnMarks,
  drawnSteps,
  highlightedMarkNames,
  pick,
  resolveSpecHighlight,
  type SeriesHighlight,
  waterfallDatum,
  waterfallSortOf,
} from "./chart-spec-highlight";
// View — #678
import type { NavigatorWindow } from "../charts/navigator/types";
import { NavigatorViewProvider } from "../charts/navigator/navigator-view";
import { describeViewRange, VIEW_TYPES } from "./chart-spec-view";
import { type ChartSpecViewState, useChartSpecView } from "./use-chart-spec-view";
import {
  drawablePanelKeys,
  facetBaselineOf,
  facetTitleFigure,
  isFacetApplied,
} from "./chart-spec-facet";
import { FacetPanelTitle } from "../multiples/facet-panel-title";
import { fillTargetsBySeries, resolveSpecFills, type SpecFill } from "./chart-spec-fill";
import {
  isChartSeriesToken,
  isChartTone,
  isNegativeTone,
  resolveChartTone,
  type ChartTone,
} from "../charts/chart-tone";
import { ChartMultiples, type ChartMultiplesProps } from "../multiples/chart-multiples"; // ChartMultiples — RM-120
import { useStableValue } from "../charts/use-stable-value";
import { ComposedChart } from "../charts/composed-chart"; // Dual-axis — RM-121
import { SeriesBar } from "../charts/series-bar"; // Dual-axis — RM-121
import {
  facetHint,
  inferChartType,
  isChartSpecPalette,
  isChartType,
  readsAsBeforeAfterPair,
  secondCategoricalField,
  isStructuredChartSpec,
} from "./infer-chart-type";
import { parallelSpecIssue } from "./parallel-spec";
import { LoadedStructuredChart, preloadStructuredCharts } from "./structured-chart-loader";
import { isStructuredSpecEmpty, structuredSpecIssue } from "./structured-spec";

// ---------------------------------------------------------------------------
// Palette cycling
// ---------------------------------------------------------------------------

/** Series colour `index`: the categorical palette through `resolvePalette`, cycling all
 * twelve series colours (RM-186). */
function paletteColor(index: number): string {
  return resolvePalette("categorical", index + 1, { explicit: true })[index] as string;
}

/**
 * Resolve a series color:
 * - A named role (`tone`, #675) wins.
 * - Honor the spec color ONLY if it is a `var(--chart-N)` token.
 * - Anything else (raw hex, rgb, url, empty) → cycle palette by index;
 *   `validateChartSpec` is what reports it.
 */
function resolveSeriesColor(spec: ChartSeriesSpec, index: number): string {
  if (isChartTone(spec.tone)) return resolveChartTone(spec.tone);
  if (isChartSeriesToken(spec.color)) return spec.color;
  return paletteColor(index);
}

// ---------------------------------------------------------------------------
// Normalize series
// ---------------------------------------------------------------------------

interface NormalizedSeries {
  key: string;
  label: string;
  color: string;
  /** `Bar fillStyle`; a negative tone is hatched unless the spec says otherwise (#675). */
  fillStyle: SeriesFillStyle | undefined;
  /** `Line` / `Area dashFromIndex`: a negative tone is dashed from its first point (#675). */
  dashFromIndex: number | undefined;
  /** The same cue where there is no bar and no line: a diamond point, a dashed radar outline. */
  isNegative: boolean;
  /** This series' part in `ChartSpec.highlight` (#674). Unset: nothing is highlighted. */
  highlight: SeriesHighlight | undefined;
}

function normalizeSeries(
  series: Array<ChartSeriesSpec | string>,
  highlightOf: ReturnType<typeof resolveSpecHighlight>,
): NormalizedSeries[] {
  return series.map((s, i) => {
    const spec: ChartSeriesSpec = typeof s === "string" ? { key: s } : s;
    return {
      key: spec.key,
      label: spec.label ?? spec.key,
      color: resolveSeriesColor(spec, i),
      fillStyle: spec.fillStyle ?? (isNegativeTone(spec.tone) ? "hatch" : undefined),
      dashFromIndex: isNegativeTone(spec.tone) ? 0 : undefined,
      isNegative: isNegativeTone(spec.tone),
      highlight: highlightOf?.(spec.key),
    };
  });
}

// ---------------------------------------------------------------------------
// Date coercion
// ---------------------------------------------------------------------------

/**
 * Coerce ISO-string x values → Date objects in a copy of the data array.
 * Called once before passing data to time-series containers (LineChart,
 * AreaChart, ScatterChart) which expect Date for their xDataKey values.
 */
function coerceDatesToDate(
  data: Record<string, unknown>[],
  xKey: string,
): Record<string, unknown>[] {
  return data.map((row) => {
    const d = typeof row[xKey] === "string" ? chartRowDate(row[xKey]) : undefined;
    return d ? { ...row, [xKey]: d } : row;
  });
}

// ---------------------------------------------------------------------------
// ChartFallback — re-exported for backward compatibility (moved to
// `../charts/chart-fallback` in #352 so the cartesian chart shells can reach
// it too; see that module's doc comment for why).
// ---------------------------------------------------------------------------

export { ChartFallback };

/**
 * The developer channel for an unsupported `spec.type` (#304). The rendered
 * fallback only says the chart can’t be displayed — the type name is a fact
 * about the spec, for whoever wrote it, so it goes to the console instead.
 */
function warnUnsupportedChartType(type: unknown): void {
  const name = String(type);
  warnChartOnce(
    `auto-chart-unsupported-type:${name}`,
    `[AutoChart] Chart type "${name}" is not a ChartType, so AutoChart rendered its fallback. ` +
      "Use one of CHART_TYPES, or render that chart's own container directly.",
  );
}

// Labels — RM-110
/** `ChartSpec.labels.points` → `Scatter labels` (a `priorityKey` field becomes the priority reader). */
function scatterPointLabels(points: ChartLabelsSpec["points"]): ScatterLabels | undefined {
  if (!points) return undefined;
  const { key, mode, priorityKey } = points;
  return {
    key,
    mode,
    priority: priorityKey
      ? (d) => {
          const v = Number(d[priorityKey]);
          return Number.isFinite(v) ? v : 0;
        }
      : undefined,
  };
}

/**
 * True when every Line/Area series the spec draws paints an end label at the
 * wide tier (maintainer decision 7: two or more series, each with a real
 * display name, or an explicit `labels.series`). Only then is a legend
 * redundant. Stacked areas name their bands themselves, never with end labels.
 */
function everySeriesEndLabelled(
  spec: ChartSpec,
  type: ChartType,
  series: NormalizedSeries[],
): boolean {
  const drawsLines = type === "line" || (type === "area" && !spec.stacked);
  if (!drawsLines || series.length === 0) return false;
  const context = { hasLegend: false, seriesCount: series.length };
  return series.every(
    (s) =>
      resolveSeriesLabelMode(
        { seriesLabel: spec.labels?.series, hasDisplayName: hasDisplayName(s.label, s.key) },
        context,
        "wide",
      ) === "end",
  );
}

// ---------------------------------------------------------------------------
// Legend
// ---------------------------------------------------------------------------

/**
 * Chart types whose container renders its own legend via `useContainerLegend`
 * (RM-118, "the legend group"). `AutoChart` forwards the SAME show/hide
 * decision into that container's own `legend` prop — one legend per chart,
 * never two.
 *
 * A type not yet in this set (candlestick, waterfall, histogram, box, strip,
 * bump) has no legend group of its own — `AutoChart` draws the static
 * `AutoLegend` row (below) for those instead, so a multi-series spec of that
 * type still shows a key. `heatmap`, `calendar`, `choropleth` and `unit`'s `"waffle"` layout draw
 * their own, separate, in-container key and get neither engine.
 *
 * #610: radar (one entry per polygon, hover dims the others) and funnel (one
 * entry for its one measure, static) joined. Dumbbell joined too — EVERY
 * variant now: `"dots"` keys one row per `ChartSpec.valueKeys` entry (as
 * before); `"dumbbell"`/`"slope"`/`"arrow"` key their two ends by marker
 * shape (hollow start / filled end) instead, via `DumbbellChart`'s
 * `startLabel`/`endLabel` (see the dumbbell branch in `renderChart` below) —
 * `AutoLegend`'s old before/after `<li>` list is retired for dumbbell
 * entirely, not just the `"dots"` case. `diverging-bar` joined too, forwarded
 * to both the Likert-stack and single-measure `BarChart` branches below.
 */
const LEGEND_ENGINE_TYPES = new Set<ChartType>([
  "line",
  "area",
  "stream",
  // RM-118 Part B
  "bar",
  "pie",
  "scatter",
  "treemap",
  // #610
  "radar",
  "funnel",
  "dumbbell",
  "diverging-bar",
]);

/**
 * Chart types with no legend group of their own (no `useContainerLegend`
 * support) that still get a spec-driven key: the static `ChartLegend` row
 * `AutoLegend` draws, using the same show/hide default the legend
 * engine uses (2+ series, or explicit `spec.legend: true`; `candlestick` only
 * when asked). `heatmap`,
 * `calendar`, `choropleth` and `unit` are deliberately absent — each already
 * draws its own in-container key, and an `AutoLegend` there would duplicate
 * it.
 */
const AUTO_LEGEND_FALLBACK_TYPES = new Set<ChartType>([
  "candlestick",
  "waterfall",
  "histogram",
  "box",
  "strip",
  "bump",
]);

/**
 * The dumbbell variant `renderChart` draws: an explicit `spec.variant` wins;
 * `kind: "change"` alone reads as `"arrow"` (RM-116).
 */
function dumbbellVariantOf(spec: ChartSpec): ChartSpec["variant"] {
  return spec.variant ?? (spec.kind === "change" ? "arrow" : undefined);
}

/**
 * Whether this spec's legend is the container's own (the RM-118 engine)
 * rather than the `AutoLegend` fallback. #610: now every `LEGEND_ENGINE_TYPES`
 * member, dumbbell included — see that set's own doc for the per-variant
 * detail.
 */
function usesLegendEngine(type: ChartType): boolean {
  return LEGEND_ENGINE_TYPES.has(type);
}

/** What a legend row needs of a series (or of a pie slice). */
type AutoLegendItem = Pick<NormalizedSeries, "key" | "label" | "color"> &
  Partial<Pick<NormalizedSeries, "fillStyle" | "dashFromIndex" | "isNegative">> & {
    /** A hollow swatch, like the start marker of a dumbbell. */
    isHollow?: boolean;
  };

interface AutoLegendProps {
  series: AutoLegendItem[];
  title?: ContainerLegendConfig["title"];
}

/**
 * The key `AutoChart` draws itself for `AUTO_LEGEND_FALLBACK_TYPES` — the
 * container types with no `useContainerLegend` support of their own. #610: the
 * same `ChartLegend` row, above the plot, that the legend engine mounts, so
 * two charts side by side never show two legend looks. Static: these
 * containers have no series to dim or hide.
 */
function AutoLegend({ series, title }: AutoLegendProps) {
  const { t } = useLocale();
  return (
    <ChartLegend
      aria-label={t("charts.legend.label")}
      className="mb-4 w-full"
      hideAtDensity={["xs"]}
      itemClassName="cursor-default"
      items={series.map((s) => ({
        key: s.key,
        label: s.label,
        color: s.color,
        value: Number.NaN,
      }))}
      labelClassName="text-meta"
      layout="row"
      showValue={false}
      title={title as string | undefined}
      titleClassName="text-meta font-semibold"
    />
  );
}

// ---------------------------------------------------------------------------
// Row readers shared by the RM-038 families
// ---------------------------------------------------------------------------

/** A row's numeric cell, or `0` — the containers all take real numbers. */
function numberAt(row: Record<string, unknown>, key: string): number {
  const v = row[key];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/**
 * The dumbbell's `[startKey, endKey]`, resolved exactly as the `dumbbell` rule
 * resolved them: an explicit `spec.y2` is the "after" measure, otherwise the
 * two declared series are put in reading order by their before/after names.
 * Falls back to declaration order, which is what a caller who set `type:
 * "dumbbell"` by hand most likely meant.
 */
function dumbbellKeys(spec: ChartSpec, series: NormalizedSeries[]): [string, string] {
  const first = series[0]?.key ?? "";
  if (spec.y2) {
    return [first, spec.y2];
  }
  const second = series[1]?.key ?? first;
  const ordered = readsAsBeforeAfterPair(series[0]?.label ?? first, series[1]?.label ?? second);
  if (!ordered) {
    return [first, second];
  }
  const keyOf = (label: string) => series.find((x) => x.label === label)?.key ?? label;
  return [keyOf(ordered[0]), keyOf(ordered[1])];
}

/** The columns a dumbbell measures: its dots, or its two ends. */
function dumbbellMeasures(spec: ChartSpec, series: NormalizedSeries[]): string[] {
  const ends = dumbbellKeys(spec, series);
  return dumbbellVariantOf(spec) === "dots" ? (spec.valueKeys ?? ends) : ends;
}

/**
 * The one legend a faceted dumbbell shares, with the entries `DumbbellChart` draws for itself:
 * one per dot column, or a hollow start and a filled end.
 */
function dumbbellLegendItems(spec: ChartSpec, series: NormalizedSeries[]): AutoLegendItem[] {
  const keys = dumbbellMeasures(spec, series);
  if (dumbbellVariantOf(spec) === "dots") {
    const colors = resolvePalette("categorical", keys.length, { explicit: true });
    return keys.map((key, i) => ({ key, label: key, color: colors[i % colors.length] ?? "" }));
  }
  return keys.map((key, i) => ({
    key: `${i === 0 ? "start" : "end"}-${key}`,
    label: series.find((s) => s.key === key)?.label ?? key,
    color: chartCssVars.foreground,
    isHollow: i === 0,
  }));
}

/**
 * The colours of a faceted scatter's `colorBy`, as `ScatterChart` keys them for itself: read
 * over the rows of every panel, in panel order, as the points are. Empty without one.
 */
function facetColorByItems(
  spec: ChartSpec,
  formatBoundary: (value: number) => string,
): AutoLegendItem[] {
  if (!spec.colorBy || !spec.facet) return [];
  const { by } = spec.facet;
  const rows =
    typeof by === "string" ? splitFacetRows(spec.data, by).flatMap((g) => g.rows) : spec.data;
  return resolveColorBy(rows, spec.colorBy, { formatBoundary }).legend.map(
    ({ label, color }, i) => ({ key: `${label}-${i}`, label, color: color ?? "var(--chart-1)" }),
  );
}

// ---------------------------------------------------------------------------
// renderChart switch
// ---------------------------------------------------------------------------

/**
 * `ChartSpec.axes` (RM-108) → the `XAxis`/`YAxis`/`Grid` props every
 * cartesian family spreads. Unset fields stay unset, so a spec without `axes`
 * renders exactly as before.
 */
function resolveAxisSpecProps(
  axes: ChartSpec["axes"],
  isHorizontal: boolean,
): { x: XAxisProps; y: YAxisProps; gridMode: GridMode | undefined } {
  const x: AxisSpec = axes?.x ?? {};
  const y: AxisSpec = axes?.y ?? {};
  const numericTicks = (ticks: AxisSpec["ticks"]) =>
    ticks?.filter((tick): tick is number => typeof tick === "number");
  const xTicks = x.ticks?.every((tick) => typeof tick === "number")
    ? numericTicks(x.ticks)
    : x.ticks?.map((tick) => parseDateValue(tick)).filter((date) => !Number.isNaN(date.getTime()));
  return {
    x: {
      domain: x.domain,
      scale: x.scale,
      ticks: xTicks && xTicks.length > 0 ? xTicks : undefined,
      title: x.title,
      titlePlacement: x.titlePlacement,
      // RM-192 (ADR 0042 A.2, row 10): XAxis now names this `position`.
      position: x.position === "top" ? "top" : x.position === "bottom" ? "bottom" : undefined,
    },
    y: {
      domain: y.domain,
      scale: y.scale,
      ticks: numericTicks(y.ticks),
      title: y.title,
      titlePlacement: y.titlePlacement,
      // RM-192 (ADR 0042 A.2, row 11): YAxis now names this `position`.
      position: y.position === "right" ? "right" : y.position === "left" ? "left" : undefined,
    },
    gridMode: (isHorizontal ? x.gridMode : y.gridMode) ?? undefined,
  };
}

// Annotations — RM-111
/** The spec's annotation layer, for a container that publishes cartesian scales. */
function annotationLayer(spec: ChartSpec): ReactNode {
  return spec.annotations?.length ? <ChartAnnotations annotations={spec.annotations} /> : null;
}

/** Families whose container paints `ChartSpec.annotations` (the cartesian chart context). */
const ANNOTATED_CHART_TYPES: ReadonlySet<ChartType> = new Set(["line", "area", "stream", "bar"]);

// Tooltip presets — RM-119
/**
 * `spec.tooltip` plus the spec's value format, for the `<ChartTooltip>` every cartesian
 * family renders. The axis prints through `formatValue`, which carries no format to borrow.
 */
function tooltipSpecProps(spec: ChartSpec) {
  const { valueFormat, currency } = spec;
  // A 100 % stack: "percent" styles its axis, while a tooltip row holds the raw value.
  const isAxisShare =
    spec.stacked === "percent" &&
    valueFormat !== undefined &&
    resolveChartValueFormatSpec(valueFormat).style === "percent";
  return {
    ...(isAxisShare ? {} : { valueFormat, currency }),
    variant: spec.tooltip?.variant,
    focus: spec.tooltip?.focus,
    pin: spec.tooltip?.pin,
  };
}

// Dual-axis — RM-121
/** `ComposedChart` owns the dual-axis legend (the split layout), like line/area. */
LEGEND_ENGINE_TYPES.add("dual-axis");

interface DualAxisSeriesSpec extends NormalizedSeries {
  axis: "left" | "right";
  mark: "line" | "area" | "column";
}

/** `series[].axis`/`.mark` with their defaults, in declaration order. */
function dualAxisSeries(spec: ChartSpec, series: NormalizedSeries[]): DualAxisSeriesSpec[] {
  return series.map((s, i) => {
    const raw = spec.series[i];
    const own = typeof raw === "string" ? undefined : raw;
    return {
      ...s,
      axis: own?.axis === "right" ? "right" : "left",
      mark: own?.mark === "area" || own?.mark === "column" ? own.mark : "line",
    };
  });
}

/**
 * Why a `"dual-axis"` spec cannot be drawn, or `null`: it needs at least one
 * line. (A column may sit on either axis — `SeriesBar` takes a `yAxisId`, #610.)
 */
function dualAxisSpecProblem(spec: ChartSpec): string | null {
  const series = spec.series.map((s) => (typeof s === "string" ? { key: s } : s));
  if (!series.some((s) => (s.mark ?? "line") === "line")) {
    return 'a "dual-axis" spec needs at least one series with mark "line"';
  }
  return null;
}

/**
 * `type: "dual-axis"`: a `ComposedChart` with both value axes planned
 * (`axes.y2` carries `align`/`proportional`/`zero`), colour-matched axis
 * labels, a split legend and the table tooltip by default.
 */
function renderDualAxisChart(
  spec: ChartSpec,
  series: NormalizedSeries[],
  timeData: Record<string, unknown>[],
  plotHeight: Responsive<ChartPlotHeight> | undefined,
  yFormat: (value: number) => string,
  copyValueOnActivate: boolean,
  links: AutoChartLinkProps,
  containerLegend: ContainerLegendProp | undefined,
): ReactNode {
  const dual = dualAxisSeries(spec, series);
  const axisProps = resolveAxisSpecProps(spec.axes, false);
  const rightAxisProps = resolveAxisSpecProps({ y: spec.axes?.y2 }, false).y;
  const y2 = spec.axes?.y2;
  const legend =
    containerLegend === true
      ? { layout: "split" as const }
      : containerLegend && typeof containerLegend === "object"
        ? { layout: "split" as const, ...containerLegend }
        : containerLegend;
  return (
    <ComposedChart
      analytics={spec.analytics} // Analytics — RM-138 / RM-139
      data={timeData}
      xDataKey={spec.x}
      plotHeight={plotHeight}
      legend={legend}
      yAxes={{ align: y2?.align, proportional: y2?.proportional, zero: y2?.zero }}
      stacked={spec.stacked === "percent" ? "percent" : Boolean(spec.stacked)}
      accessibleLabel={spec.title}
      accessibleDescription={spec.description ?? spec.altText}
      copyValueOnActivate={copyValueOnActivate}
      hoverCategory={links.hoverCategory}
      onHoverCategory={links.onHoverCategory}
      dimExcluded={links.dimExcluded}
      selectionStates={links.selectionStates}
      onDatapointClick={links.onDatapointClick}
      {...links.view} // View — #678
    >
      <Grid horizontal mode={axisProps.gridMode} />
      {dual
        .filter((s) => s.mark === "column")
        .map((s) => (
          <SeriesBar
            dataKey={s.key}
            fill={s.color}
            fillStyle={s.fillStyle}
            key={s.key}
            name={s.label}
            yAxisId={s.axis}
          />
        ))}
      {dual
        .filter((s) => s.mark === "area")
        .map((s) => (
          <Area
            dashFromIndex={s.dashFromIndex}
            dataKey={s.key}
            fill={s.color}
            key={s.key}
            name={s.label}
            stroke={s.color}
            yAxisId={s.axis}
          />
        ))}
      {dual
        .filter((s) => s.mark === "line")
        .map((s) => (
          <Line
            curve={spec.curve}
            dashFromIndex={s.dashFromIndex}
            dataKey={s.key}
            key={s.key}
            name={s.label}
            stroke={s.color}
            yAxisId={s.axis}
          />
        ))}
      <XAxis dateFormat={spec.dateFormat} {...axisProps.x} />
      <YAxis formatValue={yFormat} matchSeriesColor {...axisProps.y} position="left" />
      {dual.some((s) => s.axis === "right") ? (
        <YAxis
          formatValue={yFormat}
          matchSeriesColor
          {...rightAxisProps}
          position="right"
          yAxisId="right"
        />
      ) : null}
      <ChartTooltip {...tooltipSpecProps(spec)} variant={spec.tooltip?.variant ?? "table"} />
    </ComposedChart>
  );
}

// Choropleth — RM-124
// ---------------------------------------------------------------------------
// A thematic map from a flat spec: rows joined to regions by `match`, coloured
// by `scale` (the `colorScaleFor` ramps), with the ramp legend, place labels
// and proportional symbols the container already owns.

type ChoroplethGeoCollection = ChartGeoCollection;

/**
 * Why a `"choropleth"` spec cannot be drawn, or `null`. One thing is fatal:
 * no map. Everything else (no `match`, no `scale`) has a documented default.
 */
function choroplethSpecProblem(spec: ChartSpec, sets: ChartGeoSets | undefined): string | null {
  const geo = spec.geo;
  if (typeof geo === "string") {
    return findGeoSet(geo, sets) ? null : unknownGeoMessage(geo, Object.keys(sets ?? {}));
  }
  if (!geo || !Array.isArray((geo as ChoroplethGeoCollection).features)) {
    return `a "choropleth" spec needs \`geo\`: a GeoJSON FeatureCollection or the name of a region set (${knownGeoNames(Object.keys(sets ?? {})).join(", ")})`;
  }
  return null;
}

/** `spec.symbols` read as the choropleth's proportional-symbol layer, not line markers. */
function choroplethSymbolsSpec(spec: ChartSpec): ChoroplethSymbolsConfig | undefined {
  const symbols = spec.symbols;
  if (!symbols) return undefined;
  const config = symbols as ChoroplethSymbolsConfig & SeriesSymbolsSpec;
  // `placement`/`style` belong to the line/area reading of the same field and
  // mean nothing on a map; everything else is the symbol layer's own.
  const { key, sizeKey, shape, colorBy, maxSize, points } = config;
  return { key, sizeKey, shape, colorBy, maxSize, points };
}

interface AutoChoroplethProps {
  spec: ChartSpec;
  series: NormalizedSeries[];
  plotHeight: Responsive<ChartPlotHeight> | undefined;
  yFormat: (value: number) => string;
  onUnmatchedRows?: AutoChartProps["onUnmatchedRows"];
  onDuplicateRows?: AutoChartProps["onDuplicateRows"];
}

/**
 * Tells the host and the console about rows the map leaves out (#682): once per outcome, not
 * per render, since a host building its spec inline hands over a new `data` array every time.
 */
function useLeftOutRows(
  report: ChartUnmatchedRows,
  message: string,
  onReport: ((report: ChartUnmatchedRows) => void) | undefined,
): void {
  const onReportRef = useRef(onReport);
  onReportRef.current = onReport;
  const reportedRef = useRef("");
  const outcome = report.rows.length > 0 ? `${message}|${report.values.join("|")}` : "";
  useEffect(() => {
    if (reportedRef.current === outcome) return;
    reportedRef.current = outcome;
    if (outcome) warnChartOnce(`AutoChart.rows:${message}`, `[AutoChart] ${message}.`);
    onReportRef.current?.(report);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `outcome` IS the identity of `report` and `message`.
  }, [outcome]);
}

/** `type: "choropleth"` with an inline — or already loaded — map. */
function AutoChoroplethMap({
  spec,
  geo,
  setKey,
  isNamedSet = false,
  fitToData,
  series,
  plotHeight,
  yFormat,
  onUnmatchedRows,
  onDuplicateRows,
}: AutoChoroplethProps & {
  geo: ChoroplethGeoCollection;
  setKey?: string;
  /** A registered or bundled set: its own properties are never the chart's data. */
  isNamedSet?: boolean;
  fitToData?: boolean;
}): ReactNode {
  const valueKey = spec.scale?.key ?? series[0]?.key ?? "value";
  const matchRow = spec.match?.row ?? spec.x;
  const matchFeature = spec.match?.feature ?? setKey ?? "id";
  const rows = spec.data;
  const symbols = choroplethSymbolsSpec(spec);
  const dataKeys = isNamedSet
    ? [
        valueKey,
        ...series.map((item) => item.key),
        symbols && (symbols.key ?? "value"),
        symbols?.sizeKey,
        symbols?.colorBy,
      ]
        .filter((key) => key !== undefined)
        .join("\n")
    : "";
  const { data, unmatched, duplicates } = useMemo(
    () =>
      joinGeoRows(geo, rows ?? [], matchRow, matchFeature, dataKeys ? dataKeys.split("\n") : []),
    [geo, rows, matchRow, matchFeature, dataKeys],
  );
  const total = rows?.length ?? 0;
  useLeftOutRows(unmatched, unmatchedRowsMessage(unmatched, total), onUnmatchedRows);
  useLeftOutRows(duplicates, duplicateRowsMessage(duplicates, total), onDuplicateRows);
  const scale: ChoroplethScaleSpec = { type: "continuous", ...spec.scale, key: valueKey };
  const valueLabel = series[0]?.label ?? valueKey;
  const readValue = (feature: ChoroplethFeature): number | undefined => {
    const raw = feature.properties?.[valueKey];
    return typeof raw === "number" && Number.isFinite(raw) ? raw : undefined;
  };
  return (
    <ChoroplethChart
      data={data}
      plotHeight={plotHeight}
      fitToData={fitToData}
      scale={scale}
      legend={
        spec.legend === false
          ? false
          : { title: valueLabel, valueFormat: spec.valueFormat, currency: spec.currency }
      }
      labels={spec.labels?.places}
      symbols={symbols}
      annotations={spec.annotations}
      accessibleLabel={spec.title}
      accessibleDescription={withAnnotationDescription(
        spec.description ?? spec.altText,
        spec.annotations,
      )}
      keyboardNav={{
        getFeatureValue: (feature) => {
          const value = readValue(feature);
          // Without a `valueFormat` the tooltip compacts; a spoken name keeps every digit.
          return value === undefined || spec.valueFormat === undefined ? value : yFormat(value);
        },
        valueLabel,
      }}
    >
      <ChoroplethFeatureComponent />
      <ChoroplethTooltip
        formatValue={yFormat}
        getFeatureValue={readValue}
        valueLabel={valueLabel}
      />
    </ChoroplethChart>
  );
}

/**
 * A named region set is fetched on mount; until it lands the box is a skeleton of
 * the same size, so the map does not shift the page when it arrives.
 */
function AutoChoroplethSet({ name, ...rest }: AutoChoroplethProps & { name: string }): ReactNode {
  const { t } = useLocale();
  const set = findGeoSet(name, useChartConfig().geo);
  // A host may build its `geo` value inline, so the set's identity says nothing: a name
  // loads once per chart, with the loader current at that moment.
  const setRef = useRef(set);
  setRef.current = set;
  const [result, setResult] = useState<{
    name: string;
    geo: ChoroplethGeoCollection | null;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    // `async`, so a loader that throws before it returns a promise lands in `catch` too.
    const load = async () => readGeoCollection(name, await setRef.current?.load());
    load().then(
      (geo) => {
        if (!cancelled) setResult({ name, geo });
      },
      (error: unknown) => {
        if (cancelled) return;
        warnChartOnce(
          `AutoChart.geo:${name}`,
          `[AutoChart] could not load the region set ${JSON.stringify(name)}: ${error instanceof Error ? error.message : String(error)}`,
        );
        setResult({ name, geo: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [name]);
  const plotBox = { plotHeight: rest.plotHeight, defaultPlotHeight: "16 / 9" } as const;
  if (result?.name === name) {
    if (result.geo) {
      // The bundled maps keep their fixed scale. An app's own set can be one city's
      // districts, a dot at that scale, so it is framed on the regions with data.
      const isRegistered = !Object.values(BUNDLED_GEO_SETS).some((bundled) => bundled === set);
      return (
        <AutoChoroplethMap
          {...rest}
          geo={result.geo}
          isNamedSet
          setKey={set?.key}
          fitToData={isRegistered}
        />
      );
    }
    return (
      <ChartPlotRoot className="w-full" plotBox={plotBox}>
        <ChartFallback className="size-full" kind="unsupported" />
      </ChartPlotRoot>
    );
  }
  return (
    <ChartPlotRoot className="w-full" plotBox={plotBox} role="status" aria-live="polite">
      <span className="sr-only">{t("charts.chart.loading")}</span>
      <Skeleton className="size-full" />
    </ChartPlotRoot>
  );
}

/** `type: "choropleth"` (RM-124) — explicit only; never inferred. */
function renderChoroplethChart(props: AutoChoroplethProps): ReactNode {
  const geo = props.spec.geo;
  return typeof geo === "string" ? (
    <AutoChoroplethSet {...props} name={geo} />
  ) : (
    <AutoChoroplethMap {...props} geo={geo as ChoroplethGeoCollection} />
  );
}

function renderChart(
  type: ChartType,
  spec: ChartSpec,
  series: NormalizedSeries[],
  resolvedData: Record<string, unknown>[],
  /**
   * `resolvedData` with `spec.x` ISO-date strings coerced to `Date` — computed
   * ONCE per `(spec.data, spec.x)` pair in the component body (memoised), so
   * `line`/`area`/`stream`/`candlestick` (and `scatter` under `xType: "time"`)
   * don't each re-walk + re-allocate the whole dataset on every render.
   */
  timeCoercedData: Record<string, unknown>[],
  plotHeight: Responsive<ChartPlotHeight> | undefined,
  /**
   * Resolved in the component body, not here: `renderChart` is a plain function
   * and cannot call the hook that reads the active locale and currency.
   */
  yFormat: (value: number) => string,
  /** Put the exact value on the clipboard when a datapoint is activated. */
  copyValueOnActivate: boolean,
  links: AutoChartLinkProps = {},
  /**
   * RM-118: the SAME show/hide decision `AutoLegend` below used to render
   * itself with (`spec.legend` if set, else "more than one series and not
   * every series end-labelled") — forwarded, unchanged, into `LineChart`'s/
   * `AreaChart`'s own `legend` prop for the families wired to
   * `useContainerLegend` internally. `AutoChart` itself never calls that hook.
   */
  containerLegend?: ContainerLegendProp,
): ReactNode {
  // `groupSmall`/`half` (RM-114) — pie/donut only, ignored elsewhere. Slice
  // labels live under the shared label engine's `labels.slices` (RM-110's
  // `ChartLabelsSpec`, `chart-spec.ts`), not a top-level field.
  const { x, stacked, orientation, donut, groupSmall, half, nulls, curve } = spec;
  // Choropleth — RM-124: `symbols` carries two readings of one concept —
  // line/area point markers, and a map's proportional symbols. The type is
  // the union; the family picks the reading, so the cast is the narrowing
  // TypeScript cannot do from a sibling field.
  const symbols =
    type === "choropleth" ? undefined : (spec.symbols as SeriesSymbolsSpec | undefined);
  const pieLabels = spec.labels?.slices;
  // Slice order shares `ChartSpec.sort` with BarChart's row order
  // (orchestrator ruling — one `sort` field, narrowed per family here, not
  // a `pieSort`). Pie only honours the two string literals; anything else
  // (an object `{ by, dir }`, `"asc"`) is ignored and the default `"none"`
  // (data order) applies, so an existing spec renders byte-identical wedges.
  const pieSort = spec.sort === "desc" || spec.sort === "none" ? spec.sort : undefined;
  const axisProps = resolveAxisSpecProps(spec.axes, orientation === "horizontal");
  // Distribution charts size themselves from their data; a numeric plot
  // height still fixes their box, as the deprecated `height` did. `UnitChart`
  // no longer belongs here (RM-183 review round 2, F1): it now takes its own
  // `plotHeight` prop and is forwarded directly, below, instead of through
  // this fixed-box hack — which used to set the whole root's CSS height
  // (legend included) and let the legend spill past it once the box was
  // shorter than the plot's natural content.
  // charts-responsive-exempt: a pixel number is the documented fixed-box form for the families that take no plotHeight
  const fixedHeight = typeof plotHeight === "number" ? plotHeight : undefined;

  switch (type) {
    // ── Line ─────────────────────────────────────────────────────────────────
    case "line": {
      const timeData = timeCoercedData;
      return (
        <LineChart
          {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          data={timeData}
          xDataKey={x}
          nulls={nulls}
          plotHeight={plotHeight}
          legend={containerLegend}
          accessibleLabel={spec.title}
          accessibleDescription={withAnnotationDescription(
            spec.description ?? spec.altText,
            spec.annotations,
          )}
          copyValueOnActivate={copyValueOnActivate}
          hoverCategory={links.hoverCategory}
          onHoverCategory={links.onHoverCategory}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          {...categoryScrollProps(spec)}
          {...links.view} // View — #678
        >
          <Grid horizontal mode={axisProps.gridMode} />
          {fillBands(resolveSpecFills(spec, type, series, timeData), series, curve)}
          {series.map((s) => (
            <Line
              curve={curve}
              dashFromIndex={s.dashFromIndex}
              dimmed={s.highlight?.dimmed}
              dataKey={s.key}
              key={s.key}
              stroke={s.color}
              symbols={symbols}
              // Labels — RM-110
              name={s.label}
              seriesLabel={spec.labels?.series}
              valueLabels={spec.labels?.values}
            />
          ))}
          <XAxis dateFormat={spec.dateFormat} {...axisProps.x} />
          <YAxis formatValue={yFormat} {...axisProps.y} />
          {annotationLayer(spec)}
          <ChartTooltip {...tooltipSpecProps(spec)} />
        </LineChart>
      );
    }

    // ── Area / Stream ─────────────────────────────────────────────────────────
    //    One case, two baselines: a `stream` is the same stacked bands with
    //    d3's wiggle offset (RM-029), which is the whole difference between the
    //    two readings — so forking the JSX would only duplicate it.
    case "area":
    case "stream": {
      const timeData = timeCoercedData;
      const fills = resolveSpecFills(spec, type, series, timeData);
      return (
        <AreaChart
          {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          data={timeData}
          xDataKey={x}
          nulls={nulls}
          offset={type === "stream" ? "wiggle" : stacked ? "none" : undefined}
          plotHeight={plotHeight}
          legend={containerLegend}
          accessibleLabel={spec.title}
          accessibleDescription={withAnnotationDescription(
            spec.description ?? spec.altText,
            spec.annotations,
          )}
          copyValueOnActivate={copyValueOnActivate}
          hoverCategory={links.hoverCategory}
          onHoverCategory={links.onHoverCategory}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          {...categoryScrollProps(spec)}
          {...links.view} // View — #678
        >
          <Grid horizontal mode={axisProps.gridMode} />
          {fillBands(fills, series, curve)}
          {series.map((s) => (
            <Area
              curve={curve}
              dashFromIndex={s.dashFromIndex}
              dimmed={s.highlight?.dimmed}
              dataKey={s.key}
              fill={s.color}
              // The shading to the target takes the place of the wash down to the axis.
              fillOpacity={
                fills.some((fill) => fill.hasArea && fill.seriesKey === s.key) ? 0 : undefined
              }
              key={s.key}
              stroke={s.color}
              symbols={symbols}
              // Labels — RM-110
              name={s.label}
              seriesLabel={spec.labels?.series}
              valueLabels={spec.labels?.values}
            />
          ))}
          <XAxis dateFormat={spec.dateFormat} {...axisProps.x} />
          <YAxis formatValue={yFormat} {...axisProps.y} />
          {annotationLayer(spec)}
          <ChartTooltip {...tooltipSpecProps(spec)} />
        </AreaChart>
      );
    }

    // ── Bar ───────────────────────────────────────────────────────────────────
    case "bar": {
      const isHorizontal = (orientation ?? "vertical") === "horizontal";
      // BarChart does not accept a style prop; wrap in a sized div instead.
      return (
        <BarChart
          {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          plotHeight={plotHeight}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          data={resolvedData}
          xDataKey={x}
          stacked={stacked ?? false}
          orientation={orientation ?? "vertical"}
          legend={containerLegend}
          accessibleLabel={spec.title}
          accessibleDescription={withAnnotationDescription(
            spec.description ?? spec.altText,
            spec.annotations,
          )}
          copyValueOnActivate={copyValueOnActivate}
          // BarChart — RM-113
          {...barRichnessProps(spec)}
          {...categoryScrollProps(spec)}
          {...links.view} // View — #678
        >
          {/* Gridlines run ACROSS the value axis, so they swap with orientation. */}
          <Grid horizontal={!isHorizontal} mode={axisProps.gridMode} vertical={isHorizontal} />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color}
              fillStyle={s.fillStyle}
              lineCap="round"
              {...barMarkProps(spec, s, series, resolvedData)}
            />
          ))}
          {isHorizontal ? <BarYAxis /> : <BarXAxis />}
          {/*
            A value scale, at last — bars used to render with categories and no
            way to read a magnitude off the chart.

            Vertical only, deliberately: with `orientation="horizontal"` the
            chart sets `yScale = valueScale` over a range of `[0, innerWidth]`,
            and `YAxis` paints scale OUTPUT as a `top` coordinate — so it would
            plot x-pixels vertically. The bottom value axis a horizontal bar
            chart wants is its own component; tracked separately.
          */}
          {isHorizontal ? null : (
            // A percent stack's axis is in fraction space: let BarChart format it.
            <YAxis formatValue={stacked === "percent" ? undefined : yFormat} {...axisProps.y} />
          )}
          {annotationLayer(spec)}
          <ChartTooltip {...tooltipSpecProps(spec)} />
        </BarChart>
      );
    }

    // ── Pie / Donut ───────────────────────────────────────────────────────────
    case "pie": {
      const firstSeries = series[0];
      const valueKey = firstSeries?.key ?? "";
      const pieData: PieData[] = resolvedData.map((row, i) => ({
        label: String(row[x] ?? `Slice ${i + 1}`),
        value: typeof row[valueKey] === "number" ? (row[valueKey] as number) : 0,
      }));

      const innerRadius = donut ? 80 : 0;

      // PieChart uses aspect-square by default; size it via a wrapper div
      return (
        <PieChart
          plotHeight={plotHeight}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          data={withSourceRows(spec, pieData, resolvedData)}
          innerRadius={innerRadius}
          legend={containerLegend}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          // pieLabels/groupSmall/pieSort/half — RM-114
          labels={pieLabels}
          groupSmall={groupSmall}
          sort={pieSort}
          half={half}
        >
          {pieData.map((_d, i) => (
            // pie slices are position-indexed, so the index is a stable key
            <PieSlice key={i} dimmed={series[0]?.highlight?.dimmed} index={i} />
          ))}
          {donut ? <PieCenter /> : null}
        </PieChart>
      );
    }

    // ── Scatter ───────────────────────────────────────────────────────────────
    case "scatter": {
      // ScatterChart does not accept a style prop; wrap in a sized div.
      // Coerce strings → Date only when xType is "time"; otherwise pass numeric x as-is.
      const scatterData = spec.xType === "time" ? timeCoercedData : resolvedData;
      // #302: a numeric x (`xType: "number"`) needs ScatterChart's non-temporal
      // scale, or the axis prints epoch dates — see `scatter-chart-shell.tsx`.
      return (
        <ScatterChart
          {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          plotHeight={plotHeight}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          data={scatterData}
          legend={containerLegend}
          xDataKey={x}
          xScale={spec.xType === "number" ? "linear" : "time"}
          copyValueOnActivate={copyValueOnActivate}
          onDatapointClick={links.onDatapointClick}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
        >
          <Grid horizontal mode={axisProps.gridMode} />
          {spec.shapes && spec.shapes.length > 0 ? <CustomShapes shapes={spec.shapes} /> : null}
          {series.map((s) => (
            <Scatter
              key={s.key}
              colorBy={spec.colorBy}
              dataKey={s.key}
              dimmed={s.highlight?.dimmed}
              name={s.label}
              fill={s.color}
              // #675: no ring, so a small diamond does not read as a round dot.
              {...(s.isNegative ? { shape: "diamond" as const, strokeWidth: 0 } : {})}
              // Labels — RM-110 (priority defaults to `spec.size.key` inside
              // `Scatter` itself when `size` is set and `points.priorityKey`
              // is not — see `scatter.tsx`'s `effectiveLabels`.)
              labels={scatterPointLabels(spec.labels?.points)}
              shapeBy={spec.shapeBy}
              sizeKey={spec.size?.key}
              sizeRange={spec.size?.range}
              trend={spec.trend ?? false}
            />
          ))}
          <XAxis dateFormat={spec.dateFormat} {...axisProps.x} />
          <YAxis formatValue={yFormat} {...axisProps.y} />
          <ChartTooltip {...tooltipSpecProps(spec)} />
        </ScatterChart>
      );
    }

    // ── Radar ─────────────────────────────────────────────────────────────────
    case "radar": {
      /**
       * RadarChart requires:
       * - `data: RadarData[]` — each item is a series (polygon), has a `label`,
       *   optional `color`, and `values: Record<string, number>`.
       * - `metrics: RadarMetric[]` — the spoke definitions (`key` + `label`).
       *
       * We pivot from the tabular spec:
       * - `spec.x` field in each row is the metric label (spoke name).
       * - Each series key provides values per-metric.
       *
       * So for each series we produce one RadarData entry whose `values` map
       * each x-value (metric key) to the series value at that row.
       */
      const metrics: RadarMetric[] = resolvedData.map((row) => ({
        key: String(row[x] ?? ""),
        label: String(row[x] ?? ""),
      }));

      const radarData: RadarData[] = series.map((s) => ({
        label: s.label,
        color: s.color,
        ...(s.isNegative ? { outline: "dashed" as const } : {}),
        values: Object.fromEntries(
          resolvedData.map((row) => {
            const v = row[s.key];
            return [String(row[x] ?? ""), typeof v === "number" ? v : 0];
          }),
        ),
      }));

      // RadarChart defaults to aspect-square; size via wrapper div
      return (
        <RadarChart
          plotHeight={plotHeight}
          data={radarData}
          metrics={metrics}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          legend={containerLegend}
        >
          <RadarGrid />
          <RadarAxis />
          <RadarLabels />
          {radarData.map((d, i) => (
            <RadarArea key={d.label} index={i} />
          ))}
        </RadarChart>
      );
    }

    // ── Funnel ────────────────────────────────────────────────────────────────
    case "funnel": {
      const firstSeries = series[0];
      const valueKey = firstSeries?.key ?? "";
      const funnelData: FunnelStage[] = resolvedData.map((row) => ({
        label: String(row[x] ?? ""),
        value: typeof row[valueKey] === "number" ? (row[valueKey] as number) : 0,
      }));

      return (
        <FunnelChart
          data={withSourceRows(spec, funnelData, resolvedData)}
          color={series[0]?.color ?? "var(--chart-1)"}
          orientation={(orientation as "horizontal" | "vertical" | undefined) ?? "horizontal"}
          plotHeight={plotHeight}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          onDatapointClick={links.onDatapointClick}
          legend={containerLegend}
          seriesLabel={firstSeries?.label}
        />
      );
    }

    // ── Candlestick ───────────────────────────────────────────────────────────
    //    `CandlestickChart` plots real `Date`s and four fixed columns, so the
    //    spec's own column names are mapped onto them here.
    //    NOTE: it is the one container in this switch with no
    //    `copyValueOnActivate` — it does not extend `ChartInteractionProps`.
    case "candlestick": {
      const named = (want: string) => series.find((s) => s.key.toLowerCase() === want)?.key ?? want;
      const openKey = named("open");
      const highKey = named("high");
      const lowKey = named("low");
      const closeKey = named("close");
      const ohlc: OHLCDataPoint[] = timeCoercedData
        .map((row) => ({
          date: parseDateValue(row[x] instanceof Date ? row[x] : String(row[x] ?? "")),
          open: numberAt(row, openKey),
          high: numberAt(row, highKey),
          low: numberAt(row, lowKey),
          close: numberAt(row, closeKey),
        }))
        .filter((d) => !Number.isNaN(d.date.getTime()));
      return (
        <CandlestickChart
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          data={ohlc}
          xDataKey="date"
          plotHeight={plotHeight}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
        >
          <Grid horizontal mode={axisProps.gridMode} />
          <Candlestick />
          <XAxis dateFormat={spec.dateFormat} {...axisProps.x} />
          <YAxis formatValue={yFormat} {...axisProps.y} />
          <ChartTooltip {...tooltipSpecProps(spec)} />
        </CandlestickChart>
      );
    }

    // ── Heatmap / Calendar ────────────────────────────────────────────────────
    //    One container, two grids (RM-021). The row key is resolved by the SAME
    //    helper the inference rule used, so the picture and the explanation
    //    cannot name different columns. `variant="calendar"` ignores `y`.
    case "heatmap":
    case "calendar": {
      const valueKey = series[0]?.key ?? "";
      const yKey = links.heatmapPanel?.rowKey ?? secondCategoricalField(spec) ?? "";
      return (
        // The heatmap draws its cells into its own plot box, so a plot height
        // resizes the cells rather than clipping them.
        <HeatmapChart
          {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
          plotHeight={plotHeight}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          data={resolvedData}
          xDataKey={x}
          yDataKey={yKey}
          valueKey={valueKey}
          variant={type === "calendar" ? "calendar" : "matrix"}
          xOrder={spec.xOrder}
          yOrder={spec.yOrder}
          labels={spec.labels?.values?.placement === "all" ? true : undefined}
          legend={links.heatmapPanel?.legend}
          {...heatmapHighlightProps(series[0]?.highlight)}
          valueFormat={spec.valueFormat}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          {...categoryScrollProps(spec)}
        />
      );
    }

    // ── Waterfall ─────────────────────────────────────────────────────────────
    case "waterfall": {
      const valueKey = series[0]?.key ?? "";
      const isHighlighted = series[0]?.highlight?.isHighlighted;
      const callouts = Array.isArray(spec.callouts) ? spec.callouts : [];
      // The chart knows a step by its drawn name, the spec by the one in the data.
      const drawnAs = isHighlighted || callouts.length > 0 ? drawnSteps(spec) : [];
      const drawnCallouts = callouts.flatMap(({ label: name, note }) => {
        const step = drawnAs.find((entry) => entry.name === name);
        return step ? [{ label: step.label, note }] : [];
      });
      const steps: WaterfallDatum[] = resolvedData.map((row) => ({
        ...waterfallDatum(spec, row, valueKey),
        // RM-122: `spec.groupBy` (the one shared grouping field, D-rules "one ChartSpec field per
        // concept") carries the row's own group value through so `WaterfallChart subtotalBy` —
        // reading it generically off every datum — can group by it. A no-op when it is unset.
        ...(spec.groupBy ? { [spec.groupBy]: row[spec.groupBy] } : null),
      }));
      return (
        <WaterfallChart
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          data={withSourceRows(spec, steps, resolvedData)}
          dataFormat={spec.dataFormat}
          plotHeight={plotHeight}
          orientation={orientation ?? "vertical"}
          highlightKey={
            isHighlighted
              ? (step: WaterfallStep) => {
                  const row = drawnAs[step.index]?.row;
                  return row !== undefined && isHighlighted(row);
                }
              : undefined
          }
          sort={waterfallSortOf(spec)}
          subtotalBy={spec.groupBy}
          valueFormat={spec.valueFormat}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          annotations={spec.annotations} // Annotations — RM-111: the prop paints, keys and describes.
          copyValueOnActivate={copyValueOnActivate}
          zoomToDifferences={spec.zoomToDifferences}
          connectors={spec.connectors}
          start={spec.start}
          end={spec.end}
          labels={spec.labels?.steps}
          callouts={drawnCallouts.length > 0 ? drawnCallouts : undefined}
          // A note stands above its step, so the tallest one needs headroom.
          margin={
            drawnCallouts.length > 0 && orientation !== "horizontal"
              ? { top: CALLOUT_HEADROOM }
              : undefined
          }
          {...stepToneProps(spec.stepTones)}
          // WaterfallChart types its handler on its own `WaterfallStep` datum; the spec-driven
          // link is family-agnostic, so it is cast the same way `WaterfallChart` itself casts
          // an internal handler (see its own `onDatapointClick={onDatapointClick as
          // ChartDatapointClickHandler | undefined}`).
          onDatapointClick={
            links.onDatapointClick as unknown as ChartDatapointClickHandler<WaterfallStep>
          }
          selectionStates={
            links.selectionStates as unknown as ChartSelectionStatesResolver<WaterfallStep>
          }
          dimExcluded={links.dimExcluded}
        />
      );
    }

    // ── Dumbbell ──────────────────────────────────────────────────────────────
    case "dumbbell": {
      const [startKey, endKey] = dumbbellKeys(spec, series);
      // RM-116: an explicit `spec.variant` always wins; a declared
      // `kind: "change"` with no explicit variant reads as "arrow" — the
      // same reading `infer-chart-type.ts`'s rule 7 records (as `rule:
      // "arrow"`) when it picked "dumbbell" for a spec with no explicit type.
      const variant = dumbbellVariantOf(spec);
      // #610: `variant: "dots"` draws `spec.valueKeys` (default: the same two
      // measures as before) and takes the shared legend, one entry per key.
      // Every other variant takes the same shared legend now too, keyed by
      // marker shape (hollow start / filled end) instead — `startLabel`/
      // `endLabel` read the series' display names (`spec.series[].label`),
      // the "before"/"after" names a spec author gave them, falling back to
      // the bare key inside `DumbbellChart` itself when a series has none.
      const dots = variant === "dots";
      const { dimmed = false, isHighlighted } = series[0]?.highlight ?? {};
      return (
        <DumbbellChart
          highlightKey={
            dimmed ? NOTHING_HIGHLIGHTED : isHighlighted && ((row) => isHighlighted(row.datum))
          }
          valueKeys={dots ? (spec.valueKeys ?? [startKey, endKey]) : undefined}
          legend={containerLegend}
          startLabel={dots ? undefined : series.find((s) => s.key === startKey)?.label}
          endLabel={dots ? undefined : series.find((s) => s.key === endKey)?.label}
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          plotHeight={plotHeight}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          data={resolvedData}
          category={x}
          startKey={startKey}
          endKey={endKey}
          orientation={orientation ?? "horizontal"}
          valueFormat={spec.valueFormat}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          annotations={spec.annotations} // Annotations — RM-111: the prop paints, keys and describes.
          copyValueOnActivate={copyValueOnActivate}
          variant={variant}
          // `spec.sort` is `BarSort | DumbbellSortBy` (see chart-spec.ts) — in
          // the dumbbell branch it is only ever authored as a
          // `DumbbellSortBy` literal.
          sortBy={spec.sort as DumbbellSortBy | undefined}
          groupBy={spec.groupBy}
          delta={spec.delta}
        />
      );
    }

    // ── Unit (waffle) ─────────────────────────────────────────────────────────
    case "unit": {
      const valueKey = series[0]?.key ?? "";
      const unitData: UnitChartDatum[] = resolvedData.map((row, i) => ({
        label: String(row[x] ?? `Part ${i + 1}`),
        value: numberAt(row, valueKey),
      }));
      return (
        <UnitChart
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          data={withSourceRows(spec, unitData, resolvedData)}
          layout="waffle"
          palette={isChartSpecPalette(spec.palette) ? spec.palette : undefined}
          // RM-183 review round 2 (F1): `UnitChart`'s own `plotHeight` prop
          // sizes its plot box only — forwarded directly instead of the old
          // `style={{ height: fixedHeight }}`, which forced the WHOLE root
          // (legend included) into that box and let the legend spill past it.
          plotHeight={plotHeight}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
        />
      );
    }

    // ── Treemap ───────────────────────────────────────────────────────────────
    //    The one type that reads `spec.hierarchy` instead of `spec.data`; with
    //    no hierarchy there is nothing to draw, so it falls back.
    case "treemap": {
      const hierarchy: TreemapNode | undefined = spec.hierarchy;
      if (!hierarchy) {
        return null;
      }
      return (
        // A treemap is shape-sensitive — its whole quality depends on tile
        // aspect ratios — so a pixel height is a FLOOR here rather than a fixed
        // box that can force a wide container into a degenerate row of
        // slivers (#306).
        <TreemapChart
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          data={categoryFieldOf(spec) ? withSourceNodes(hierarchy) : hierarchy}
          // A spec is model output: an invented palette falls back to the
          // documented mono default rather than reaching the layout (#306).
          palette={isChartSpecPalette(spec.palette) ? spec.palette : "mono"}
          // A pixel height stays a floor over the treemap's own 16:9 box (#306);
          // an aspect or per-breakpoint value is passed through as-is.
          plotHeight={fixedHeight === undefined ? plotHeight : undefined}
          style={fixedHeight === undefined ? undefined : { minHeight: fixedHeight }}
          valueFormat={spec.valueFormat}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          // RM-118 Part B: forwarded as-is — TreemapChart itself decides what
          // it means per `palette` (categorical group key, sequential ramp,
          // or nothing for mono).
          legend={containerLegend}
        />
      );
    }

    // ── Distribution: histogram / box / strip ─────────────────────────────────
    //    One container, three marks (RM-026) — `kind` IS the chart type here,
    //    which is why the three share a case.
    case "histogram":
    case "box":
    case "strip": {
      const valueKey = series[0]?.key ?? "";
      return (
        <DistributionChart
          {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          style={fixedHeight === undefined ? undefined : { height: fixedHeight }}
          data={resolvedData}
          valueKey={valueKey}
          groupKey={spec.group}
          kind={type}
          valueFormat={spec.valueFormat}
          currency={spec.currency}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          onDatapointClick={links.onDatapointClick}
        />
      );
    }

    // ── Bump ──────────────────────────────────────────────────────────────────
    case "bump": {
      const measure = series[0]?.key ?? "";
      const isRank = /^(rank|position|place)$/i.test(measure.trim());
      return (
        <BumpChart
          plotHeight={plotHeight}
          data={resolvedData}
          period={x}
          entity={secondCategoricalField(spec) ?? ""}
          // A column literally called "rank" IS the rank; anything else is a
          // magnitude the container ranks for us.
          rankKey={isRank ? measure : undefined}
          valueKey={isRank ? undefined : measure}
          valueFormat={spec.valueFormat}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          onDatapointClick={links.onDatapointClick}
        />
      );
    }

    // ── Diverging bar ─────────────────────────────────────────────────────────
    //    A single signed measure around the zero baseline (RM-027). The signed
    //    value labels are what separates it from `bar`: the crossing is the
    //    story, so each bar states which side of zero it landed on.
    case "diverging-bar": {
      // RM-113: a named middle series makes this a Likert stack, every
      // series centred on the neutral one.
      if (stacked === "diverging" && series.length >= 2) {
        return (
          <BarChart
            {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
            analytics={spec.analytics} // Analytics — RM-138 / RM-139
            plotHeight={plotHeight}
            dimExcluded={links.dimExcluded}
            selectionStates={links.selectionStates}
            onDatapointClick={links.onDatapointClick}
            data={resolvedData}
            xDataKey={x}
            orientation="horizontal"
            accessibleLabel={spec.title}
            accessibleDescription={spec.description ?? spec.altText}
            copyValueOnActivate={copyValueOnActivate}
            {...barRichnessProps(spec)}
            {...categoryScrollProps(spec)}
            {...links.view} // View — #678
            stacked="diverging"
            legend={containerLegend}
          >
            <Grid mode={axisProps.gridMode} vertical />
            {series.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color}
                fillStyle={s.fillStyle}
                lineCap="butt"
                {...barMarkProps(spec, s, series, resolvedData)}
              />
            ))}
            <BarYAxis />
            <ChartTooltip {...tooltipSpecProps(spec)} />
          </BarChart>
        );
      }
      const valueKey = series[0]?.key ?? "";
      const valueLabel = series[0]?.label ?? valueKey;
      const color = series[0]?.color ?? "var(--chart-1)";
      return (
        <BarChart
          {...selectionSpecProps(spec, links)} // Selection chrome — RM-145
          analytics={spec.analytics} // Analytics — RM-138 / RM-139
          plotHeight={plotHeight}
          dimExcluded={links.dimExcluded}
          selectionStates={links.selectionStates}
          onDatapointClick={links.onDatapointClick}
          data={resolvedData}
          xDataKey={x}
          orientation={orientation ?? "vertical"}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          {...categoryScrollProps(spec)}
          {...links.view} // View — #678
          legend={containerLegend}
        >
          <Grid horizontal mode={axisProps.gridMode} />
          <Bar
            dataKey={valueKey}
            name={valueLabel}
            fill={color}
            fillStyle={series[0]?.fillStyle}
            lineCap="round"
            labels
            zeroLine
            {...(series[0] ? barMarkProps(spec, series[0], series, resolvedData) : {})}
          />
          <BarXAxis />
          <YAxis formatValue={yFormat} {...axisProps.y} />
          <ChartTooltip {...tooltipSpecProps(spec)} />
        </BarChart>
      );
    }

    // Dual-axis — RM-121
    case "dual-axis": {
      return renderDualAxisChart(
        spec,
        series,
        timeCoercedData,
        plotHeight,
        yFormat,
        copyValueOnActivate,
        links,
        containerLegend,
      );
    }

    // Choropleth — RM-124
    case "choropleth": {
      return renderChoroplethChart({
        spec,
        series,
        plotHeight,
        yFormat,
        onUnmatchedRows: links.onUnmatchedRows,
        onDuplicateRows: links.onDuplicateRows,
      });
    }

    // Parallel coordinates — #681: `x` names the entity, each series is an axis.
    case "parallel": {
      return (
        <ParallelCoordinatesChart
          plotHeight={plotHeight}
          data={resolvedData}
          entity={x}
          dimensions={series.map((s) => ({
            key: s.key,
            label: s.label,
            format: spec.valueFormat,
          }))}
          accessibleLabel={spec.title}
          accessibleDescription={spec.description ?? spec.altText}
          copyValueOnActivate={copyValueOnActivate}
          onDatapointClick={links.onDatapointClick}
        />
      );
    }

    // ── Unsupported / deferred ────────────────────────────────────────────────
    default: {
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// Local error boundary (review finding)
// ---------------------------------------------------------------------------
// The `try/catch` around `renderChart(...)` below only covers errors thrown
// while BUILDING the element tree (the synchronous `createElement` calls).
// It cannot catch an error thrown later, when React actually renders/commits
// one of those chart containers (a hook throwing on a malformed value deep in
// a container, for instance) — only a class component's `componentDidCatch`/
// `getDerivedStateFromError` can. Without this, that error unmounts the
// nearest ancestor boundary (or the whole app), breaking AutoChart's documented
// "never throws" contract.
interface AutoChartErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}
interface AutoChartErrorBoundaryState {
  hasError: boolean;
}
class AutoChartErrorBoundary extends Component<
  AutoChartErrorBoundaryProps,
  AutoChartErrorBoundaryState
> {
  override state: AutoChartErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AutoChartErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error("AutoChart: chart render failed, showing fallback", error);
  }

  override render(): ReactNode {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

// ---------------------------------------------------------------------------
// AutoChart
// ---------------------------------------------------------------------------

export interface AutoChartProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /**
   * The serializable chart specification produced by an LLM tool-call.
   *
   * `spec.type` is optional; omit it and the data shape decides (see
   * `explainChartType`). The full `ChartType` union AutoChart renders is:
   * `line` | `area` | `bar` | `pie` | `scatter` | `radar` | `funnel` |
   * `candlestick` | `heatmap` | `calendar` | `waterfall` | `dumbbell` |
   * `unit` | `treemap` | `histogram` | `box` | `strip` | `bump` | `stream` |
   * `diverging-bar` | `dual-axis` | `choropleth` | `parallel`.
   *
   * Three more types have a spec shape of their own, because connections do not
   * fit rows and columns: `sankey` and `network` take `nodes` and `links`,
   * `tree` takes rows with an `idKey` and a `parentKey`. Name the type; these
   * three and `parallel` are never inferred. A link to a missing node, a
   * duplicate id, or a loop where none is allowed renders `ChartFallback`;
   * `validateChartSpec` says which.
   *
   * Any other type renders `ChartFallback` too.
   *
   * That list is not hand-kept prose: `auto-chart.test.tsx` parses it back out
   * of this comment and asserts it equals `CHART_TYPES`, so a type added to the
   * union without being documented here fails the suite.
   */
  spec: AnyChartSpec;
  /**
   * Height of the drawing area only; the title and legend stack around it.
   * A number of pixels, `{ aspect }` (width / height), or a per-breakpoint
   * `{ base, medium?, narrow? }`. Default: the chart family's own default
   * (`{ aspect: 2 }` wide, `{ aspect: 1.25 }` narrow for the 2:1 families).
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  /**
   * @deprecated Use `plotHeight`. Removed in 7.0.0. Until then it is read as
   * `plotHeight` and logs one development warning per page.
   */
  height?: number;
  /**
   * Loading vs ready — renders a layout-shaped skeleton at the normal chart
   * height instead of resolving `spec`. Default: `false`.
   */
  loading?: boolean;
  /**
   * Copy a datapoint's EXACT value to the clipboard when it is activated by
   * pointer or keyboard. Default **`true`** here, unlike the raw chart
   * containers, which default it to `false`.
   *
   * The asymmetry is deliberate. `AutoChart` renders compact axis labels
   * (`1.5M`) from a spec its caller never sees the axis config for, so without
   * this there is no way to recover the exact figure. A raw container's caller
   * owns the axis and can format it themselves, and turning this on mounts the
   * datapoint interaction layer — which would break the documented guarantee
   * that a chart with no interaction props renders byte-identical DOM.
   *
   * Set `false` to keep `AutoChart`'s pre-existing DOM (no interaction layer,
   * no keyboard targets).
   */
  copyValueOnActivate?: boolean;
  /**
   * Selection input (RM-073), forwarded to the chosen container. The resolver's
   * `category` is read from `spec.fields.category` (default `spec.x`; on a treemap
   * that field of the hierarchy node, default its `name`), so a host maps selection
   * without knowing the chart type.
   */
  selectionStates?: ChartSelectionStatesResolver;
  /** Dim `excluded` marks. Default `true`. Forwarded with `selectionStates`. */
  dimExcluded?: boolean;
  /** Shared-crosshair category from a sibling chart (RM-073). */
  hoverCategory?: ChartHoverCategory;
  /** Fires with the hovered category on pointer move, `null` on leave (RM-073). */
  onHoverCategory?: (category: ChartHoverCategory) => void;
  /**
   * Forwarded to the chosen container's own `onDatapointClick` (RM-075), when that
   * family accepts one (bar, line, area/stream, pie, waterfall, heatmap/calendar,
   * dumbbell, unit, treemap, histogram/box/strip, bump, funnel, diverging-bar,
   * parallel, network, tree, scatter). A tree's `datum.data` is the row from the spec.
   * Absent on radar/candlestick/sankey — those containers don't accept it yet.
   * Unset by default, so the default render stays byte-identical (#349's own rule:
   * "with it unset the chart renders exactly as before").
   *
   * `point.category` is the value `selectionStates` is asked for: the mark's
   * `spec.fields.category` when that is set, else its `x`.
   */
  onDatapointClick?: ChartDatapointClickHandler;
  /**
   * Selection intents from the gestures `spec.selection.gestures` enables
   * (RM-145, ADR 0040 §3) — on bar, line, area, scatter, heatmap and the
   * distribution families. With `spec.selection` unset nothing mounts.
   */
  onSelectionIntent?: ChartSelectionIntentHandler;
  // View — #678
  /**
   * Called when the reader changes what the chart shows, once per zoom or pan when it ends,
   * with the whole `view` to store: put it in `spec.view` and the chart draws the same picture
   * again, also after `JSON.stringify`. Back at all of the data the view has no `window`.
   *
   * Setting it makes the view CONTROLLED: the chart always shows `spec.view`, so a host that
   * does not store the report puts the reader back. Without it `spec.view` is a start the
   * reader can change, and the chart moves again when `spec.view` changes.
   *
   * In a `facet` over dates a reader can zoom, and the zoom is reported, when the panels share
   * one date range; when their ranges differ there is no zoom and nothing is reported.
   *
   * Never called for a change the host made, so storing every report does not loop. Highlight
   * is not changed by any gesture; it comes back as it was given.
   */
  onViewChange?: (view: ChartSpecView) => void;
  /**
   * Lets the reader move every `spec.annotations` entry that has an `id`, on
   * the families that draw annotations, except `choropleth`: a note on a map can
   * neither be moved nor selected. Write the position back into the spec:
   * `{ ...annotation, ...position }`.
   */
  onAnnotationChange?: AnnotationChangeHandler;
  /**
   * Reports which part was selected: an axis, a series, a legend entry, an
   * annotation with an `id`, or the title `AutoChart` draws itself. A title a
   * `ChartFrame` draws is reported by the frame's own `onPartSelect`. With
   * `spec.facet`, a part inside a panel also names its `panel`. These types report
   * their title only: `sankey`, `network`, `tree`, `parallel`, `heatmap`,
   * `calendar`, `unit`, `histogram`, `box`, `choropleth` and `funnel` (plus its
   * legend entry when it shows a legend). A `strip` adds its series, a `bump` one
   * series per entity, keyed by the entity's name.
   */
  onPartSelect?: ChartPartSelectHandler;
  /**
   * `type: "choropleth"` only: the data rows that matched no region (#682). The map can
   * only leave them out, so this is where a host learns that numbers are missing from it.
   * Called after the map loaded, again whenever the outcome changes, and with empty `rows`
   * once a report no longer holds. Never called for a map that matched from the start.
   *
   * WHEN TO USE. In an editor or an import check, to show which keys to fix. In
   * development the same facts are a console warning without it.
   */
  onUnmatchedRows?: (report: ChartUnmatchedRows) => void;
  /**
   * `type: "choropleth"` only: rows left out because a later row names the same region, for
   * example a country listed once per year. Called like `onUnmatchedRows`.
   *
   * WHEN TO USE. With `onUnmatchedRows`, wherever a host checks a chart's data.
   */
  onDuplicateRows?: (report: ChartDuplicateRows) => void;
}

/** The link inputs `AutoChart` forwards to its container. */
type AutoChartLinkProps = Pick<
  AutoChartProps,
  | "dimExcluded"
  | "hoverCategory"
  | "onHoverCategory"
  | "selectionStates"
  | "onDatapointClick"
  | "onSelectionIntent"
  | "onUnmatchedRows"
  | "onDuplicateRows"
> & {
  /** View — #678: the stored window, for the containers that have one. */
  view?: ChartSpecViewState["windowProps"];
  /**
   * A heatmap panel of a facet — #695: the row column found in the whole data (one panel may
   * hold a single row), and whether the panel keys its own ramp.
   */
  heatmapPanel?: { rowKey: string | null; legend: boolean };
};

/**
 * `spec.selection` → the container's gesture props (RM-145). Empty unless the
 * spec lists gestures AND the host passed `onSelectionIntent` — so a spec an
 * agent wrote never mounts a gesture layer nobody listens to.
 */
function selectionSpecProps(spec: ChartSpec, links: AutoChartLinkProps) {
  const selection = spec.selection;
  if (!selection?.gestures?.length || !links.onSelectionIntent) return {};
  return {
    selectionGestures: selection.gestures,
    selectionConfirm: selection.confirm,
    selectionField: selection.field,
    onSelectionIntent: links.onSelectionIntent,
  };
}

/** `spec.fields.category` (RM-073) when it names another column than `x`. */
function categoryFieldOf(spec: ChartSpec): string | undefined {
  const field = spec.fields?.category;
  return field && field !== spec.x ? field : undefined;
}

/** Families that build their own datums: only a marked one has a row, never read the datum itself. */
const BUILT_DATUM_TYPES: ReadonlySet<ChartType> = new Set([
  "pie",
  "funnel",
  "waterfall",
  "unit",
  "treemap",
]);

/** Marks each datum a family builds with its row, for `specCategoryReader` (#687). */
function withSourceRows<T extends object>(
  spec: ChartSpec,
  data: T[],
  rows: Record<string, unknown>[],
): T[] {
  return categoryFieldOf(spec) ? data.map((datum, i) => withSourceRow(datum, rows[i])) : data;
}

const MARKED_HIERARCHIES = new WeakMap<TreemapNode, TreemapNode>();

/** A treemap's nodes, each marked with itself. One copy per tree: a new one resets the zoom. */
function withSourceNodes(node: TreemapNode): TreemapNode {
  const known = MARKED_HIERARCHIES.get(node);
  if (known) return known;
  const copy = withSourceRow(
    node.children ? { ...node, children: node.children.map(withSourceNodes) } : node,
    { ...node },
  );
  MARKED_HIERARCHIES.set(node, copy);
  return copy;
}

/**
 * Reads a mark's category from `spec.fields.category`, or `undefined` when the
 * spec names no such column. A mark without a value there (a fold into "Other",
 * an inserted subtotal) keeps its label.
 */
function specCategoryReader(spec: ChartSpec, type: ChartType) {
  const field = categoryFieldOf(spec);
  if (!field) return undefined;
  // A heatmap cell without a row of its own takes the value of its column.
  let rowByLabel: Map<string, Record<string, unknown>> | undefined;
  const rowLabelled = (label: unknown) => {
    if (!rowByLabel) {
      rowByLabel = new Map();
      for (const row of spec.data ?? []) {
        const key = String(row[spec.x]);
        if (!rowByLabel.has(key)) rowByLabel.set(key, row);
      }
    }
    return rowByLabel.get(String(label));
  };
  return <T extends ChartSelectionCategory | undefined>(
    category: T,
    datum: Record<string, unknown> | undefined,
  ): T | ChartSelectionCategory => {
    const row = BUILT_DATUM_TYPES.has(type) ? sourceRowOf(datum) : (datum ?? rowLabelled(category));
    const value = row?.[field];
    return value instanceof Date || typeof value === "string" || typeof value === "number"
      ? value
      : category;
  };
}

/**
 * Re-keys a selection resolver onto `spec.fields` (RM-073). With no `fields`
 * (or `fields.category === x`) the host's resolver passes through untouched.
 */
function resolveSpecSelection(
  spec: ChartSpec,
  type: ChartType,
  resolver: ChartSelectionStatesResolver | undefined,
): ChartSelectionStatesResolver | undefined {
  const read = specCategoryReader(spec, type);
  if (!resolver || !read) return resolver;
  return (category, seriesKey, datum) => resolver(read(category, datum), seriesKey, datum);
}

/** Reports a click or key press with the category `selectionStates` is asked for (#687). */
function resolveSpecDatapointClick(
  spec: ChartSpec,
  type: ChartType,
  handler: ChartDatapointClickHandler | undefined,
): ChartDatapointClickHandler | undefined {
  const read = specCategoryReader(spec, type);
  if (!handler || !read) return handler;
  return (point, event) =>
    handler({ ...point, category: read(point.category, point.datum) }, event);
}

/** The title `AutoChart` draws outside a frame, selectable when a host listens. */
function AutoChartTitle({ children }: { children: ReactNode }) {
  return (
    <ChartTitlePart onPartSelect={useChartPartSelect()}>
      <p className="mb-1 wrap-anywhere text-subtitle text-foreground">{children}</p>
    </ChartTitlePart>
  );
}

/** What the flat-spec hooks read while a structured spec is on screen (#681). */
const NO_FLAT_SPEC: ChartSpec = { data: [], x: "", series: [] };

/**
 * AutoChart — smart, data-driven chart renderer.
 *
 * Reads a `ChartSpec`, picks the right chart container (Core-7), and renders it.
 * Never throws — bad data / unsupported types render `ChartFallback` instead.
 *
 * The component is intentionally bare: no built-in ChartFrame wrapper.
 * Consumers add expand / flip / download by wrapping with `<ChartFrame>`.
 */
export const AutoChart = forwardRef<HTMLDivElement, AutoChartProps>(function AutoChart(props, ref) {
  // A sankey, network or tree spec has a `locale` but no x column and no dates.
  const flat = isStructuredChartSpec(props.spec) ? NO_FLAT_SPEC : props.spec;
  // #676: one scope at the root, so every hook below (this component's own included)
  // formats in the spec's locale and no family needs a prop for it.
  return (
    <ChartLocaleScope dateFormat={flat.dateFormat} locale={props.spec.locale}>
      <ChartDateScope data={flat.data} xDataKey={flat.x}>
        <AutoChartBody {...props} ref={ref} />
      </ChartDateScope>
    </ChartLocaleScope>
  );
});

const AutoChartBody = forwardRef<HTMLDivElement, AutoChartProps>(function AutoChartBody(
  {
    spec: anySpec,
    plotHeight,
    height,
    loading = false,
    copyValueOnActivate = true,
    className,
    dimExcluded,
    hoverCategory,
    onHoverCategory,
    selectionStates,
    onDatapointClick,
    onSelectionIntent,
    onViewChange,
    onAnnotationChange,
    onPartSelect,
    onUnmatchedRows,
    onDuplicateRows,
    ...props
  },
  ref,
) {
  const { t } = useLocale();
  const { geo: geoSets } = useChartConfig();
  const { dateOptions } = useChartLocale();
  // Structured specs — #681: drawn by `StructuredChart` below. The hooks still
  // run, over a flat spec with nothing in it.
  const structured = isStructuredChartSpec(anySpec) ? anySpec : null;
  const flatSpec = isStructuredChartSpec(anySpec) ? NO_FLAT_SPEC : anySpec;
  // View — #678: the highlight of the view takes the place of the spec's own, so everything
  // below reads one `spec.highlight`.
  const viewHighlight = flatSpec.view?.highlight;
  const spec = useMemo(
    () => (viewHighlight ? { ...flatSpec, highlight: viewHighlight } : flatSpec),
    [flatSpec, viewHighlight],
  );
  const structuredIssue = useMemo(
    () => (structured ? structuredSpecIssue(structured) : null),
    [structured],
  );
  // Fetch the code while the data is still loading, so the reader waits once.
  const needsStructuredChart = structured !== null;
  useEffect(() => {
    if (needsStructuredChart) void preloadStructuredCharts();
  }, [needsStructuredChart]);
  // RM-117: inside a ChartFrame, the spec's title, notes, byline and source
  // join the frame's own header/footer (the frame's own props win). No-op
  // outside a frame — see the standalone title paragraph below.
  // `showsChromeTitle` is only ever `true` once the frame has actually
  // confirmed it is drawing this title as its own header (never during SSR
  // or the matching first client paint) — so the in-body title below never
  // goes missing, it only yields once something else is genuinely showing it.
  const showsChromeTitle = useChartFrameShowsChromeTitle();
  useChartFrameChrome({
    title: anySpec.title,
    notes: anySpec.notes,
    byline: anySpec.byline,
    source: anySpec.source,
    locale: useOwnChartLocale(),
    dateOptions,
    dateColumn: spec.x,
  });
  // `height` is the deprecated alias; `plotHeight` wins when both are set.
  if (height !== undefined) {
    warnChartOnce(
      "AutoChart.height",
      '[AutoChart] "height" is deprecated and will be removed in 7.0.0. Use "plotHeight": it sets the chart\'s own height, and the title and legend are added around it.',
    );
  }
  const effectivePlotHeight = plotHeight ?? height;
  // Loading and fallback boxes reserve the box the chart will draw, at the
  // wide tier (they render before any chart measures its container).
  const framePlotHeight = useChartFramePlotHeight();
  const hostPlotHeight = useChartHostPlotHeight();
  const fallbackStyle = resolvePlotBoxStyle(
    {
      plotHeight: effectivePlotHeight,
      defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT,
      framePlotHeight,
      hostPlotHeight,
    },
    "wide",
  );
  // In a fill-host frame (a dashboard tile) the chart's plot box is
  // `height: 100%`, which only resolves if every box between the frame body and
  // the plot is definite — this root included. The chart then takes what the
  // title and legend leave (`flex-1 min-h-0`). A filling host (an expand view)
  // overrides the chart's own height, so it fills whatever `plotHeight` says.
  const fillsFrame =
    framePlotHeight === "fill" && (effectivePlotHeight === undefined || hostPlotHeight === "fill");
  // Resolved here, above every early return, because it is a hook. `renderChart`
  // is a plain function and receives the result.
  const yFormat = useChartValueFormatter(spec.valueFormat, spec.currency);
  const formatBoundary = useColorByBoundaryFormat();
  // Memoised above every early return (rules of hooks) so a re-render that
  // doesn't change `spec.series`/`spec.data`/`spec.x` (e.g. a `height` or
  // `className` change from the caller) doesn't re-walk + re-allocate either —
  // both were previously recomputed unconditionally on every render.
  //
  // A spec that is still ARRIVING (an agent streaming an A2UI surface) has `data` before it has
  // `series`, or neither yet. These run above the guards below, so they must take a partial spec
  // without throwing; the guards then draw the empty box until the rest lands.
  // View — #678
  const usesView = spec.view !== undefined || onViewChange !== undefined;
  const arrivedType = spec.highlight || usesView ? arrivedChartType(spec) : null;
  const dateOnly = useMemo(
    () =>
      usesView && Array.isArray(spec.data) && spec.data.every((row) => isDateOnly(row?.[spec.x])),
    [spec.data, spec.x, usesView],
  );
  const view = useChartSpecView({
    view: spec.view,
    onViewChange,
    supported: VIEW_TYPES.has(spec.type ?? arrivedType ?? "pie"),
    dateOnly,
    timeZone: dateOptions?.timeZone,
  });
  const highlightType =
    arrivedType && spec.highlight && HIGHLIGHT_TYPES.has(arrivedType) ? arrivedType : null;
  const highlightRowKey = highlightType === "heatmap" ? secondCategoricalField(spec) : null;
  const drawn = useMemo(
    () => (highlightType ? drawnMarks(spec, highlightType, highlightRowKey) : null),
    [spec, highlightType, highlightRowKey],
  );
  const series = useMemo(() => {
    const specSeries = Array.isArray(spec.series) ? spec.series : [];
    const keys = specSeries.map((s) => (typeof s === "string" ? s : s.key));
    // Read against the WHOLE data, once: every panel of a facet then dims alike.
    const highlightOf =
      highlightType && drawn
        ? resolveSpecHighlight(spec.highlight, {
            type: highlightType,
            x: spec.x,
            // A diverging bar that is not a stack draws its first series only.
            seriesKeys:
              highlightType === "diverging-bar" && spec.stacked !== "diverging"
                ? keys.slice(0, 1)
                : keys,
            drawn,
          })
        : null;
    return normalizeSeries(specSeries, highlightOf);
  }, [spec.series, spec.highlight, spec.x, spec.stacked, drawn, highlightType]);
  const timeCoercedData = useMemo(
    () => coerceDatesToDate(Array.isArray(spec.data) ? spec.data : [], spec.x),
    [spec.data, spec.x],
  );

  // ── Loading vs ready ───────────────────────────────────────────────────────
  // Same box shape as ChartFallback, but a skeleton instead of message text —
  // one status region for the whole box, not one per skeleton box.
  if (loading) {
    return (
      <div
        ref={ref}
        className={cn("w-full rounded-md", className)}
        style={fallbackStyle}
        role="status"
        aria-live="polite"
        {...props}
      >
        <span className="sr-only">{t("charts.chart.loading")}</span>
        <Skeleton className="size-full" />
      </div>
    );
  }

  // Structured specs — #681
  if (structured) {
    const empty = isStructuredSpecEmpty(structured);
    if (empty || structuredIssue) {
      if (!empty && structuredIssue) {
        const { path, message } = structuredIssue;
        warnChartOnce(
          `AutoChart.${structured.type}:${path}:${message}`,
          `[AutoChart] "${structured.type}" spec, ${path}: ${message}.`,
        );
      }
      return (
        <ChartFallback
          ref={ref}
          kind={empty ? "empty" : "unsupported"}
          message={
            !empty && structuredIssue?.code === "too-large" ? t("charts.chart.tooLarge") : undefined
          }
          className={cn("w-full", className)}
          style={fallbackStyle}
          {...props}
        />
      );
    }
    const chart = (
      <LoadedStructuredChart
        spec={structured}
        plotHeight={effectivePlotHeight}
        copyValueOnActivate={copyValueOnActivate}
        onDatapointClick={onDatapointClick}
      />
    );
    return (
      <div
        ref={ref}
        className={cn("flex w-full flex-col", fillsFrame && "h-full min-h-0", className)}
        {...props}
      >
        {structured.title && !showsChromeTitle ? (
          <ChartEditingProvider onPartSelect={onPartSelect}>
            <AutoChartTitle>{structured.title}</AutoChartTitle>
          </ChartEditingProvider>
        ) : null}
        <AutoChartErrorBoundary
          fallback={<ChartFallback message="Unable to display this chart" style={fallbackStyle} />}
        >
          {fillsFrame ? <div className="min-h-0 flex-1">{chart}</div> : chart}
        </AutoChartErrorBoundary>
      </div>
    );
  }

  // ── Guard: empty or clearly invalid data ──────────────────────────────────
  // A treemap spec carries its rows in `hierarchy`, so an empty `data`/`series`
  // pair is correct there rather than a missing dataset.
  const readsHierarchy = Boolean(spec.hierarchy);

  if (!readsHierarchy && (!Array.isArray(spec.data) || spec.data.length === 0)) {
    return (
      <ChartFallback
        ref={ref}
        kind="empty"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  if (!readsHierarchy && (!Array.isArray(spec.series) || spec.series.length === 0)) {
    return (
      <ChartFallback
        ref={ref}
        kind="empty"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  // ── Resolve type (explicit wins) ──────────────────────────────────────────
  let type: ChartType;
  let isUnsupported = false;

  if (spec.type) {
    // Every `ChartType` member has a branch in `renderChart`, so the guard is
    // now "is this a member at all" — a spec cast past the type (`"sankey" as
    // any`, a model inventing a name) still lands on the fallback.
    if (isChartType(spec.type)) {
      type = spec.type;
    } else {
      isUnsupported = true;
      type = "bar"; // unused — we render fallback below
    }
  } else {
    type = inferChartType(spec);
  }
  // Facet hint — RM-120: ≥ 6 line series → suggest small multiples (dev only, never a switch).
  const spaghetti = isUnsupported ? null : facetHint(spec, type);
  if (spaghetti) warnChartOnce("AutoChart.facet-hint", spaghetti);

  if (isUnsupported) {
    warnUnsupportedChartType(spec.type);
    return (
      <ChartFallback
        ref={ref}
        kind="unsupported"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  // Dual-axis — RM-121: explicit only; a spec it cannot draw honestly is unsupported.
  const dualAxisProblem = type === "dual-axis" ? dualAxisSpecProblem(spec) : null;
  if (dualAxisProblem) {
    warnChartOnce(`AutoChart.dual-axis:${dualAxisProblem}`, `[AutoChart] ${dualAxisProblem}.`);
    return (
      <ChartFallback
        ref={ref}
        kind="unsupported"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  // Choropleth — RM-124: explicit only; without a map there is nothing to draw.
  const choroplethProblem = type === "choropleth" ? choroplethSpecProblem(spec, geoSets) : null;
  if (choroplethProblem) {
    warnChartOnce(`AutoChart.choropleth:${choroplethProblem}`, `[AutoChart] ${choroplethProblem}.`);
    return (
      <ChartFallback
        ref={ref}
        kind="unsupported"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  // Parallel coordinates — #681
  const parallelProblem = type === "parallel" ? parallelSpecIssue(spec) : null;
  if (parallelProblem) {
    const { message } = parallelProblem;
    warnChartOnce(`AutoChart.parallel:${message}`, `[AutoChart] ${message}.`);
    return (
      <ChartFallback
        ref={ref}
        kind="unsupported"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  // ── Legend items ───────────────────────────────────────────────────────────
  // Pie/donut slices are colored by DATA ROW (the `x` value), not by series, so
  // the legend must map each slice label to its palette color. Every other chart
  // type colors by series, so the normalized series ARE the legend items.
  const pieRows =
    type === "pie" && spec.facet && typeof spec.facet.by === "string"
      ? // ChartMultiples — RM-120: multiple pies share slice labels; key each label once.
        spec.data.filter(
          (row, i) =>
            spec.data.findIndex((other) => other[spec.x] === row[spec.x]) === i &&
            row[spec.x] != null,
        )
      : spec.data;
  const legendItems: AutoLegendItem[] =
    type === "pie"
      ? pieRows.map((row, i) => ({
          key: `${String(row[spec.x] ?? i)}-${i}`,
          label: String(row[spec.x] ?? `Slice ${i + 1}`),
          color: paletteColor(i),
        }))
      : series;

  // ── Legend visibility ──────────────────────────────────────────────────────
  // Labels — RM-110: a line/area chart whose every series paints an end label
  // does not repeat those names in a legend below it, unless the spec asks.
  // A candlestick is coloured by direction (rising / falling), so a key of its
  // open/high/low/close columns names colours the plot never draws: opt-in only.
  const colorByItems =
    type === "scatter" && isFacetApplied(spec.facet, type)
      ? facetColorByItems(spec, formatBoundary)
      : [];
  const showLegend =
    spec.legend ??
    (type !== "candlestick" &&
      Math.max(legendItems.length, colorByItems.length) > 1 &&
      !everySeriesEndLabelled(spec, type, series));

  // Facet + legend engine (RM-118 × RM-120, orchestrator ruling): a faceted
  // spec of a type this wave's legend engine covers — every faceted type but
  // heatmap, which keys a ramp instead (#695, `FacetedAutoChart`) — whose
  // legend is shown gets ONE shared `ChartLegend` above the
  // whole grid, never one per panel. This generic `LEGEND_ENGINE_TYPES.has(type)`
  // check is what restored the wave-2-merge regression for line/area (before
  // that merge, `AutoLegend` rendered this same single shared legend; the
  // merge's `LEGEND_ENGINE_TYPES` exclusion silently dropped it for facets
  // because `renderFacetedChart`'s per-panel `renderChart` calls never
  // forward a `containerLegend`) AND, for free, gives bar/pie the same fix
  // once Part B's sitting-2 merge added them to `LEGEND_ENGINE_TYPES` (RM-118
  // Part B × RM-120 sitting 2) — no extra branch needed, only the
  // `legendItems`-not-`series` fix below for pie's per-slice items. Same
  // show/hide decision (`showLegend`) and the same object-config shape
  // (`ContainerLegendConfig`) the non-faceted container legend engine reads —
  // `values`/`title` only; `position`/`layout`/`interactive` don't apply to a
  // single grid-level legend, so they're read but otherwise inert here.
  // #610: `interactive` DOES apply — hovering an item dims the other series
  // (pie: the other slices) in EVERY panel at once, and `"toggle"` hides a
  // series from every panel (pie caps at `"hover"`, as `PieChart` does).
  const legendConfig =
    typeof showLegend === "object" && showLegend !== null ? showLegend : undefined;
  const showFacetLegend =
    usesLegendEngine(type) && (showLegend === true || legendConfig !== undefined);
  const facetLegend: FacetLegend | undefined = showFacetLegend
    ? {
        // RM-118 Part B × RM-120 (sitting 2 integration): `legendItems`, not
        // `series` — `series` is `spec.series` normalized (right for
        // line/area/bar, which colour by SERIES), but a faceted PIE colours by
        // slice/category (`legendItems` already branches on `type === "pie"`
        // using the deduped `pieRows`, same source `AutoLegend` used pre-merge).
        // Using `series` here for pie would have listed the value column(s)
        // instead of the slice categories — one shared legend for the grid,
        // but the wrong items in it.
        // F09: one legend spans every panel, so no single number is each
        // entry's own yet. NaN is `ChartLegend`'s "no value": with
        // `legend: { values: true }` the column stays blank, never a false 0.
        items: (type === "dumbbell"
          ? dumbbellLegendItems(spec, series)
          : colorByItems.length > 0
            ? colorByItems
            : legendItems
        ).map((s) => ({
          key: s.key,
          label: s.label,
          color: s.color,
          value: Number.NaN,
          // The same swatches the containers' own legends draw: hollow for hatched bars,
          // dashed for a dashed line or area.
          ...(type === "bar" && s.fillStyle === "hatch" ? { marker: "hollow" as const } : {}),
          ...((type === "line" || type === "area") && s.dashFromIndex === 0
            ? { marker: "dashed" as const }
            : {}),
          ...(type === "dumbbell" && s.isHollow ? { marker: "hollow" as const } : {}),
          ...(type === "scatter" && s.isNegative ? { shape: "diamond" as const } : {}),
        })),
        showValue: legendConfig?.values === true,
        title: legendConfig?.title as string | undefined,
        "aria-label": t("charts.legend.label"),
        interactive:
          // A dumbbell legend keys the two ends of every row, so there is no mark to single out.
          // Nor does a colour of `colorBy` name a series.
          type === "dumbbell" || colorByItems.length > 0
            ? "none"
            : (type === "pie" || type === "scatter") && legendConfig?.interactive === "toggle"
              ? "hover"
              : (legendConfig?.interactive ?? "hover"),
      }
    : undefined;

  // ── Chart title ───────────────────────────────────────────────────────────
  const title = spec.title;
  const links: AutoChartLinkProps = {
    dimExcluded,
    hoverCategory,
    onHoverCategory,
    selectionStates: resolveSpecSelection(spec, type, selectionStates),
    onDatapointClick: resolveSpecDatapointClick(spec, type, onDatapointClick),
    onSelectionIntent,
    view: view.windowProps,
    onUnmatchedRows,
    onDuplicateRows,
  };

  // ── Render ────────────────────────────────────────────────────────────────
  let chartNode: ReactNode = null;
  try {
    chartNode = isFacetApplied(spec.facet, type) ? (
      <FacetedAutoChart
        type={type}
        spec={spec}
        facet={spec.facet}
        series={series}
        timeCoercedData={timeCoercedData}
        yFormat={yFormat}
        copyValueOnActivate={copyValueOnActivate}
        links={links}
        facetLegend={facetLegend}
        window={view.window}
      />
    ) : (
      renderChart(
        type,
        spec,
        series,
        spec.data,
        timeCoercedData,
        effectivePlotHeight,
        yFormat,
        copyValueOnActivate,
        links,
        usesLegendEngine(type) ? showLegend : undefined,
      )
    );
    // Around every chart, not only a highlighted one: a wrapper that came and went with the
    // field would remount the chart and replay its entrance.
    if (chartNode !== null && !isFacetApplied(spec.facet, type)) {
      chartNode = (
        <MarksNote
          fills={resolveSpecFills(spec, type, series, spec.data)}
          rows={drawn?.rows ?? spec.data}
          renamed={drawn?.renamed}
          series={series}
          valueFormat={yFormat}
          spec={spec}
          type={type}
          window={view.window}
        >
          {chartNode}
        </MarksNote>
      );
    }
    if (chartNode !== null) {
      chartNode = (
        <NavigatorViewProvider value={view.navigatorView}>{chartNode}</NavigatorViewProvider>
      );
    }
  } catch {
    return (
      <ChartFallback
        ref={ref}
        kind="empty"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  if (chartNode === null) {
    // renderChart returned null → unsupported type branch hit at runtime
    warnUnsupportedChartType(type);
    return (
      <ChartFallback
        ref={ref}
        kind="unsupported"
        className={cn("w-full", className)}
        style={fallbackStyle}
        {...props}
      />
    );
  }

  // The `try/catch` above only covers errors thrown while BUILDING this
  // element tree; an error thrown once React actually renders/commits one
  // of these chart containers only a class boundary can catch (see
  // `AutoChartErrorBoundary`'s doc comment) — without it, that error would
  // escape AutoChart's documented "never throws" contract.
  const chartBody = (
    <AutoChartErrorBoundary
      fallback={<ChartFallback message="Unable to display this chart" style={fallbackStyle} />}
    >
      {fillsFrame ? <div className="min-h-0 flex-1">{chartNode}</div> : chartNode}
    </AutoChartErrorBoundary>
  );
  return (
    <ChartEditingProvider onAnnotationChange={onAnnotationChange} onPartSelect={onPartSelect}>
      <div
        ref={ref}
        className={cn("flex w-full flex-col", fillsFrame && "h-full min-h-0", className)}
        {...props}
      >
        {/* Outside a frame, with no frame yet drawing this title as its
          own header (bare, a tile with `headerSlot`, an explicit frame
          title, first paint before the frame confirms), or during SSR — this
          paragraph is the title. Once the frame confirms it draws the same
          title, this yields to it, never the other way around. */}
        {title && !showsChromeTitle ? <AutoChartTitle>{title}</AutoChartTitle> : null}
        {showLegend && AUTO_LEGEND_FALLBACK_TYPES.has(type) ? (
          <AutoLegend series={legendItems} title={legendConfig?.title} />
        ) : null}
        {spec.annotations?.length && ANNOTATED_CHART_TYPES.has(type) ? (
          // Annotations — RM-111: one layout scope for the plot and its key, so
          // the key lists the notes the layer had to demote to a marker.
          <AnnotationLayoutProvider>
            {chartBody}
            <AnnotationKey annotations={spec.annotations} />
          </AnnotationLayoutProvider>
        ) : (
          chartBody
        )}
        {usesView || view.changes > 0 ? (
          // Reads the same spec as the chart, so it may fail where the chart does.
          <AutoChartErrorBoundary fallback={null}>
            <ViewStatus
              changes={view.changes}
              type={type}
              spec={spec}
              series={series}
              drawn={drawn}
              window={view.window}
            />
          </AutoChartErrorBoundary>
        ) : null}
      </div>
    </ChartEditingProvider>
  );
});

// Highlight — #674
/** The chart type a spec draws; `null` while the spec is still arriving. */
function arrivedChartType(spec: ChartSpec): ChartType | null {
  if (spec.type) return spec.type;
  if (!Array.isArray(spec.data) || spec.data.length === 0) return null;
  if (!Array.isArray(spec.series) || spec.series.length === 0) return null;
  return spec.type ?? inferChartType(spec);
}

// Fill to a target — #680
/** Words `ReferenceLine label` reads as an instruction; SVG drops the space that makes them text. */
const LABEL_KEYWORDS = new Set(["none", "value", "computation"]);

/** The shadings of `fillBetween`, and a dashed line for each named fixed target. */
function fillBands(
  fills: readonly SpecFill[],
  series: readonly NormalizedSeries[],
  curve: ChartSpec["curve"],
): ReactNode[] {
  const named = new Set<string>();
  return fills.flatMap(({ id, seriesKey, target, above, below }) => {
    const isFixed = "value" in target;
    const band = (
      <AreaBand
        curve={curve}
        dimmed={series.find((s) => s.key === seriesKey)?.highlight?.dimmed}
        fill={above.color}
        fillOpacity={FILL_BETWEEN_OPACITY}
        fillStyle={above.style}
        from={isFixed ? target.value : undefined}
        highKey={seriesKey}
        key={`fill-${id}`}
        lowKey={isFixed ? undefined : target.seriesKey}
        negativeFill={below.color}
        negativeFillStyle={below.style}
      />
    );
    if (!isFixed || target.label === undefined) return [band];
    // Two series against one budget: one line.
    const rule = `${target.value}:${target.label}`;
    if (named.has(rule)) return [band];
    named.add(rule);
    return [
      band,
      <ReferenceLine
        key={`fill-target-${rule}`}
        label={LABEL_KEYWORDS.has(target.label) ? `${target.label} ` : target.label}
        value={target.value}
      />,
    ];
  });
}

type Translate = ReturnType<typeof useLocale>["t"];

/** What `highlight` sets apart, as a sentence. `panels` are the titles of highlighted panels. */
function highlightSentence(
  t: Translate,
  locale: string,
  names: ReturnType<typeof highlightedMarkNames>,
  panels: readonly string[] = [],
): string | undefined {
  const series = names?.series ?? [];
  const categories = names?.categories ?? [];
  const list = (items: readonly string[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  const marks =
    series.length > 0 && categories.length > 0 && panels.length === 0
      ? { what: series, where: categories }
      : { what: [...series, ...categories], where: panels };
  if (marks.what.length === 0 && marks.where.length === 0) return undefined;
  return marks.what.length > 0 && marks.where.length > 0
    ? t("charts.highlight.marksIn", {
        series: list(marks.what),
        categories: list(marks.where),
      })
    : t("charts.highlight.marks", { marks: list([...marks.what, ...marks.where]) });
}

// View — #678
/** The range a stored window shows, as a sentence; `undefined` when the chart shows all. */
function viewSentence(
  t: Translate,
  { locale, dateOptions }: ChartLocaleValue,
  type: ChartType,
  spec: ChartSpec,
  series: readonly NormalizedSeries[],
  rows: Record<string, unknown>[],
  window: NavigatorWindow | null,
): string | undefined {
  // Each panel counts its own rows, so no row name holds for the whole grid.
  if (window?.kind === "index" && isFacetApplied(spec.facet, type)) return t("charts.view.part");
  const seriesKeys = series.map((s) => s.key);
  const range = describeViewRange(window, { type, spec, seriesKeys, rows, locale, dateOptions });
  if (!range) return undefined;
  return range.start === range.end
    ? t("charts.view.one", { item: range.start })
    : t("charts.view.window", { start: range.start, end: range.end });
}
/**
 * Says what `fillBetween` shades, which range the chart shows and what `highlight` sets apart, at
 * the end of the description of the chart inside: all three are only drawn, so a screen reader
 * would never hear of them. The container inside hands in the series its legend hides, and they
 * are left out (#696).
 */
function MarksNote({
  type,
  spec,
  series,
  fills,
  valueFormat,
  rows,
  window,
  panel,
  renamed,
  children,
}: {
  type: ChartType;
  /** The spec of this chart; in a facet, the panel's. */
  spec: ChartSpec;
  series: readonly NormalizedSeries[];
  fills: readonly SpecFill[];
  valueFormat: (value: number) => string;
  /** The rows with a mark. */
  rows: readonly Record<string, unknown>[];
  /** View — #678: the stored window the chart rests on. */
  window: NavigatorWindow | null;
  /** The title of a highlighted facet panel, when the panel itself is all that is set apart. */
  panel?: string;
  /** Rows drawn under another name than the one in the data. */
  renamed?: DrawnMarks["renamed"];
  children: ReactNode;
}) {
  const { t, locale } = useLocale();
  const chartLocale = useChartLocale();
  const writeNote: ChartDescriptionNote = (hiddenKeys) => {
    const shown = series.filter((s) => !hiddenKeys.has(s.key));
    // A shading goes with either of its two series.
    const shaded = fills.filter(
      ({ hasArea, seriesKey, target }) =>
        hasArea &&
        !hiddenKeys.has(seriesKey) &&
        !("seriesKey" in target && hiddenKeys.has(target.seriesKey)),
    );
    const fillNotes = shaded.map(({ seriesLabel, target, above }) => {
      const value = "value" in target ? valueFormat(target.value) : undefined;
      const name =
        value === undefined || target.label === undefined
          ? (value ?? target.label ?? "")
          : t("charts.fillBetween.labelledTarget", { label: target.label, value });
      return t(
        above.style === "hatch"
          ? "charts.fillBetween.hatchedAbove"
          : "charts.fillBetween.hatchedBelow",
        { series: seriesLabel, target: name },
      );
    });
    const note = [
      ...fillNotes,
      viewSentence(t, chartLocale, type, spec, shown, spec.data, window),
      panel === undefined
        ? highlightSentence(t, locale, highlightedMarkNames(shown, rows, spec.x, renamed))
        : highlightSentence(t, locale, null, [panel]),
    ]
      .filter(Boolean)
      .join(" ");
    return note || undefined;
  };
  return <ChartDescriptionNoteContext value={writeNote}>{children}</ChartDescriptionNoteContext>;
}

/** The titles of the panels `highlight.panels` names; none when it leaves no panel out. */
function highlightedPanelTitles(
  spec: ChartSpec,
  type: ChartType,
  series: readonly NormalizedSeries[],
): string[] {
  if (!isFacetApplied(spec.facet, type)) return [];
  const keys = series.map((s) => s.key);
  const drawn = new Set(drawablePanelKeys(spec.facet, type, keys, spec.data));
  const wanted = [...(pick(spec.highlight?.panels, drawn) ?? [])];
  return typeof spec.facet.by === "string"
    ? wanted
    : wanted.map((key) => series.find((s) => s.key === key)?.label ?? key);
}

/**
 * Announces a view the host moved to, once. It mounts empty and is filled afterwards, or a
 * screen reader would miss the first one; a later zoom by the reader empties it again (the
 * chart announces that one itself).
 */
function ViewStatus({
  changes,
  type,
  spec,
  series,
  drawn,
  window,
}: {
  changes: number;
  type: ChartType;
  spec: ChartSpec;
  series: readonly NormalizedSeries[];
  drawn: DrawnMarks | null;
  window: NavigatorWindow | null;
}) {
  const { t, locale } = useLocale();
  const chartLocale = useChartLocale();
  const range = viewSentence(t, chartLocale, type, spec, series, spec.data, window);
  const marks = highlightSentence(
    t,
    locale,
    highlightedMarkNames(series, drawn?.rows ?? spec.data, spec.x, drawn?.renamed),
    highlightedPanelTitles(spec, type, series),
  );
  // A chart without a window shows all of its data anyway: news only when nothing else is.
  const all = VIEW_TYPES.has(type) || !marks ? t("charts.view.all") : undefined;
  const text = [range ?? all, marks].filter(Boolean).join(" ");
  const [said, setSaid] = useState("");
  const last = useRef({ changes: 0, text });
  useEffect(() => {
    if (last.current.changes !== changes) setSaid(text);
    else if (last.current.text !== text) setSaid("");
    last.current = { changes, text };
  }, [changes, text]);
  return (
    <span role="status" aria-live="polite" className="sr-only" data-slot="auto-chart-view-status">
      {said}
    </span>
  );
}

// ChartMultiples — RM-120
/**
 * `facetLegend` → the one shared `ChartLegend` `FacetedAutoChart` mounts
 * above the grid of a faceted spec (a heatmap has its ramp key there) — same show/hide
 * decision and object-config shape (`values`/`title`/`interactive`) the
 * non-faceted container legend engine reads, built once from `legendItems`
 * (the spec's full, unfiltered series for line/area/bar; the deduped
 * slice/category rows for pie) so it stays correct even when
 * `{ series: true }` gives each panel only one of them.
 */
interface FacetLegend {
  items: LegendItem[];
  showValue: boolean;
  title?: string;
  "aria-label": string;
  /** Resolved `interactive` — pie is already capped at `"hover"`. */
  interactive: ContainerLegendInteractive;
}

/** A highlighted heatmap panel (#695): nothing in it dims, and its peak ring gives way. */
const NAMED_PANEL_SERIES: SeriesHighlight = { dimmed: false, named: false };

interface FacetedAutoChartProps {
  type: ChartType;
  spec: ChartSpec;
  facet: FacetSpec;
  series: NormalizedSeries[];
  timeCoercedData: Record<string, unknown>[];
  yFormat: (value: number) => string;
  copyValueOnActivate: boolean;
  links: AutoChartLinkProps;
  facetLegend?: FacetLegend;
  window: NavigatorWindow | null;
}

const NO_HIDDEN_KEYS: ReadonlySet<string> = new Set();

/**
 * `ChartSpec.facet` → `ChartMultiples`: one `renderChart` per panel, with the
 * panel's rows and title (its accessible label). `{ series: true }` keeps one
 * series per panel. The spec's `title` stays outside the grid; `facetLegend`
 * set (see `AutoChart`'s `showFacetLegend`) mounts ONE shared `ChartLegend` above
 * the whole grid, never one per panel; a heatmap mounts its one ramp key there, unless
 * `scales.y: "independent"` gives each panel a ramp of its own (#695).
 *
 * #610: that shared legend drives every panel. Hover (or keyboard focus) on
 * an item publishes its key through `SharedLegendHoverProvider`, which each
 * panel's container reads as a fallback for its own legend hover — so every
 * panel dims its other series (pie: other slices, matched by label) at once.
 * `interactive: "toggle"` hides the series from every panel (a
 * `{ series: true }` facet drops that series' panel) — the same hide a
 * single chart's legend toggle does, applied grid-wide.
 */
function FacetedAutoChart({
  type,
  spec,
  facet,
  series,
  timeCoercedData,
  yFormat,
  copyValueOnActivate,
  links,
  facetLegend,
  window,
}: FacetedAutoChartProps) {
  const onPartSelect = useChartPartSelect();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hiddenKeys, setHiddenKeys] = useState<ReadonlySet<string>>(NO_HIDDEN_KEYS);
  const interactive = facetLegend?.interactive ?? "none";
  const toggleKey = useCallback((key: string) => {
    setHiddenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const hoveredItem =
    interactive !== "none" && hoveredIndex !== null ? facetLegend?.items[hoveredIndex] : undefined;
  // Pie panels match slices by LABEL (each panel holds its own rows, so the
  // shared legend's `${label}-${i}` key would never line up); every other
  // family matches the series `dataKey`, which is the item's key.
  const sharedHoveredKey = hoveredItem
    ? type === "pie"
      ? hoveredItem.label
      : (hoveredItem.key ?? hoveredItem.label)
    : null;
  const effectiveHidden = interactive === "toggle" ? hiddenKeys : NO_HIDDEN_KEYS;
  const visibleSeries =
    effectiveHidden.size === 0 ? series : series.filter((s) => !effectiveHidden.has(s.key));

  const bySeries = typeof facet.by !== "string";
  const isTimeScatter = type === "scatter" && spec.xType !== "number";
  const data = type === "line" || type === "area" || isTimeScatter ? timeCoercedData : spec.data;
  // #695: a heatmap draws its first series only, so the others must not stretch its ramp.
  const drawnSeries = type === "heatmap" && !bySeries ? visibleSeries.slice(0, 1) : visibleSeries;
  const heatmapRowKey = type === "heatmap" ? secondCategoricalField(spec) : null;
  const sharesRamp = type === "heatmap" && facet.scales?.y !== "independent";
  const panelLinks: AutoChartLinkProps =
    type === "heatmap"
      ? { ...links, heatmapPanel: { rowKey: heatmapRowKey, legend: !sharesRamp } }
      : links;
  const { showAt, panelTitle: titleSpec } = facet;
  const panelTitle: ChartMultiplesProps["panelTitle"] = titleSpec
    ? (panel, hovered) => (
        <FacetPanelTitle
          title={panel.title}
          {...facetTitleFigure(titleSpec, panel.stats, hovered?.value, spec.valueFormat)}
          currency={spec.currency}
        />
      )
    : undefined;
  // Fill to a target — #680: the axis the panels share holds every target.
  const fillTargets = useStableValue(
    fillTargetsBySeries(resolveSpecFills(spec, type, visibleSeries, data)),
  );
  const grid = (
    <ChartMultiples
      baseline={facetBaselineOf(facet, type)}
      by={facet.by}
      columns={facet.columns}
      data={data}
      dataKeys={
        type === "dumbbell" ? dumbbellMeasures(spec, series) : drawnSeries.map((s) => s.key)
      }
      minPanelWidth={facet.minPanelWidth}
      panelHeight={facet.panelHeight}
      panelTitle={panelTitle}
      reverse={facet.reverse}
      scales={{ ...facet.scales, yDomain: spec.axes?.y?.domain, include: fillTargets }}
      showAt={
        showAt
          ? (panel) => (Object.hasOwn(showAt, panel.key) ? showAt[panel.key] : undefined) ?? true
          : undefined
      }
      sort={facet.sort}
      syncHover={facet.syncHover}
      xDataKey={spec.x}
    >
      {(panel, drawnPanels) => {
        // Highlight — #679: read against the panels drawn at this width. A list that names none
        // of them (the baseline, or one that is hidden here) highlights nothing.
        const wanted = pick(spec.highlight?.panels, new Set(drawnPanels.map(({ key }) => key)));
        const highlightedPanels = wanted?.size ? wanted : null;
        const ownSeries = bySeries
          ? visibleSeries.filter((s) => s.key === panel.key)
          : visibleSeries;
        const panelSpec = { ...spec, data: panel.data, facet: undefined, title: panel.title };
        const isContext = highlightedPanels?.has(panel.key) === false;
        const panelSeries = isContext
          ? ownSeries.map((s) => ({ ...s, highlight: CONTEXT_PANEL_SERIES }))
          : type === "heatmap" && highlightedPanels
            ? ownSeries.map((s) => ({ ...s, highlight: s.highlight ?? NAMED_PANEL_SERIES }))
            : ownSeries;
        const isNamed = highlightedPanels !== null && !isContext;
        const chart = renderChart(
          type,
          panelSpec,
          panelSeries,
          panel.data,
          panel.data,
          undefined,
          yFormat,
          copyValueOnActivate,
          panelLinks,
        );
        return (
          <MarksNote
            fills={resolveSpecFills(spec, type, panelSeries, panel.data)}
            panel={isNamed && ownSeries.every((s) => !s.highlight) ? panel.title : undefined}
            rows={panel.data}
            series={panelSeries}
            valueFormat={yFormat}
            spec={panelSpec}
            type={type}
            window={window}
          >
            {/* A heatmap's shade is its value, so a named panel is outlined, never the rest faded. */}
            {type === "heatmap" && isNamed && ownSeries.every((s) => !s.highlight) ? (
              <div
                className="rounded-md outline-1 outline-offset-4 outline-chart-foreground outline-dashed"
                data-slot="auto-chart-highlighted-panel"
              >
                {chart}
              </div>
            ) : (
              chart
            )}
          </MarksNote>
        );
      }}
    </ChartMultiples>
  );
  if (sharesRamp) {
    return (
      <div className="flex w-full flex-col gap-4" data-slot="auto-chart-facet-legend-root">
        <HeatmapFacetLegend
          panels={
            typeof facet.by === "string"
              ? splitFacetRows(data, facet.by).map(({ rows }) => ({
                  rows,
                  valueKey: drawnSeries[0]?.key ?? "",
                }))
              : drawnSeries.map((s) => ({ rows: data, valueKey: s.key }))
          }
          valueFormat={spec.valueFormat}
          xDataKey={spec.x}
          xOrder={spec.xOrder}
          yDataKey={heatmapRowKey ?? ""}
          yOrder={spec.yOrder}
        />
        {grid}
      </div>
    );
  }
  if (!facetLegend) return grid;
  return (
    <div className="flex w-full flex-col gap-4" data-slot="auto-chart-facet-legend-root">
      <ChartLegend
        aria-label={facetLegend["aria-label"]}
        className="w-full"
        items={facetLegend.items}
        // RM-118 fix round 2: this is the one direct `<ChartLegend>` mount
        // outside `useContainerLegend` (the non-faceted path's shared
        // engine) — it needs the same override that engine already passes,
        // never `ChartLegend`'s own bare-caller default for this prop (see
        // `use-container-legend.ts` for the matching call site and the
        // reasoning this mirrors).
        labelClassName="text-meta"
        titleClassName="text-meta font-semibold"
        valueClassName="text-meta tabular-nums"
        layout="row"
        showValue={facetLegend.showValue}
        title={facetLegend.title}
        hoveredIndex={interactive === "none" ? undefined : hoveredIndex}
        onHover={interactive === "none" ? undefined : setHoveredIndex}
        hiddenKeys={interactive === "toggle" ? hiddenKeys : undefined}
        onToggleKey={interactive === "toggle" ? toggleKey : undefined}
        toggleControl={interactive === "toggle" && onPartSelect ? "checkbox" : undefined}
        onItemClick={
          onPartSelect
            ? (item) => onPartSelect({ kind: "legend-item", key: item.key ?? item.label })
            : undefined
        }
      />
      <SharedLegendHoverProvider hoveredKey={sharedHoveredKey}>{grid}</SharedLegendHoverProvider>
    </div>
  );
}
// BarChart — RM-113
/** The `ChartSpec` bar-richness fields, as `BarChart` props (unset stays unset). */
/**
 * Category scrolling — RM-141: `spec.scrollbar` / `spec.maxVisibleItems`. A
 * `maxVisibleItems` alone asks for the strip (`"auto"`: shown only on
 * overflow); neither set changes nothing.
 */
function categoryScrollProps(spec: ChartSpec) {
  const scrollbar =
    spec.scrollbar ?? (typeof spec.maxVisibleItems === "number" ? "auto" : undefined);
  return scrollbar === undefined ? {} : { scrollbar, maxVisibleItems: spec.maxVisibleItems };
}

function barRichnessProps(spec: ChartSpec) {
  return {
    divergingCenter: spec.divergingCenter,
    // `spec.sort` is `BarSort | DumbbellSortBy` (see chart-spec.ts) — in the
    // bar branch it is only ever authored as a `BarSort` literal.
    sort: spec.sort as BarSort | undefined,
    groupBy: spec.groupBy,
    colorBy: spec.colorBy,
    overlays: spec.overlays,
    comparison: spec.comparison
      ? { key: spec.comparison.key, label: spec.comparison.label }
      : undefined,
    comparisonLabel: spec.labels?.comparison,
  };
}

// Highlight — #679
/**
 * `highlight` as the props of a heatmap. Its shade is the value, so nothing dims: rows, columns
 * or cells are outlined, and the ring on the largest value gives way. So it does in a facet
 * panel next to a highlighted one (#695), which has nothing of its own to outline.
 */
function heatmapHighlightProps(highlight: NormalizedSeries["highlight"]) {
  if (!highlight) return {};
  const { rows, columns } = highlight.grid ?? {};
  return {
    highlight: "none" as const,
    ...(rows ? { rowHighlight: (label: string) => rows.has(label) } : {}),
    ...(columns ? { columnHighlight: (label: string) => columns.has(label) } : {}),
  };
}

// Waterfall — #679
/** The top margin (px) that fits a callout above the tallest step. */
const CALLOUT_HEADROOM = 64;

/**
 * `stepTones` as the fills of a `WaterfallChart`. The negative tone also hatches its step, as it
 * does a bar. A name that is not a role paints nothing: the chart keeps its own fill.
 */
function stepToneProps(tones: ChartSpec["stepTones"]) {
  const fill = (tone: ChartTone | undefined) =>
    isChartTone(tone) ? resolveChartTone(tone) : undefined;
  const style = (tone: ChartTone | undefined) => (isNegativeTone(tone) ? "hatch" : undefined);
  const { increase, decrease, total } = tones ?? {};
  return {
    positiveFill: fill(increase),
    negativeFill: fill(decrease),
    totalFill: fill(total),
    stepFillStyle: [increase, decrease, total].some(isNegativeTone)
      ? ({ increase: style(increase), decrease: style(decrease), total: style(total) } as const)
      : undefined,
  };
}

// Marks — #674
/** The `highlightKey` of a series, or a whole chart, that steps back. */
const NOTHING_HIGHLIGHTED = () => false;

/** `highlight` and `labels.values` as the props of one `Bar`. Neither set: no props. */
function barMarkProps(
  spec: ChartSpec,
  own: NormalizedSeries,
  series: readonly NormalizedSeries[],
  rows: Record<string, unknown>[],
): Pick<BarProps, "highlightKey" | "highlightMode" | "labels" | "valueFormat"> {
  const { highlight } = own;
  const highlightKey = highlight?.dimmed ? NOTHING_HIGHLIGHTED : highlight?.isHighlighted;
  return {
    ...(highlightKey ? { highlightKey, highlightMode: "dim" as const } : {}),
    ...barValueLabelProps(spec, own.key, series, rows),
  };
}

/** `ChartSpec.labels.values` → `Bar labels`: which bars print their value, and how. */
function barValueLabelProps(
  spec: ChartSpec,
  key: string,
  series: readonly NormalizedSeries[],
  rows: Record<string, unknown>[],
): Pick<BarProps, "labels" | "valueFormat"> {
  const values = spec.labels?.values;
  if (!values) return {};
  let valueFormat = values.format ?? spec.valueFormat;
  if (valueFormat !== undefined && spec.currency) {
    const format = resolveChartValueFormatSpec(valueFormat);
    if (format.style === "currency") valueFormat = { currency: spec.currency, ...format };
  }
  if (values.placement === "all") return { labels: "outside", valueFormat };

  // "first" and "last" mean the bars as drawn, so order the rows as BarChart does.
  const ordered = orderBarRows(rows, {
    sort: spec.sort as BarSort | undefined,
    keys: series.map((s) => s.key),
    stacked: Boolean(spec.stacked),
  });
  const drawn = (
    spec.groupBy ? arrangeBarGroups(ordered, spec.groupBy, spec.x, false) : [...ordered]
  ).filter((row) => typeof row[key] === "number");
  const picked =
    values.placement === "peaks"
      ? spacedTopK(
          drawn.map((row) => row[key] as number),
          values.count ?? 1,
          // Bars stand apart already; a line needs the wider default gap.
          values.minGap ?? 1,
        )
      : [values.placement === "first" ? 0 : drawn.length - 1];
  const labelled = new Set(picked.map((i) => drawn[i]));
  return {
    labels: { placement: "outside", filter: (row) => labelled.has(row) },
    valueFormat,
  };
}
