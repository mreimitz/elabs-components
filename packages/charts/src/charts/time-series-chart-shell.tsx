"use client";

import { scaleLinear, scaleTime } from "@visx/scale";
import { useChartLocale } from "./chart-locale";
import { getChartChildComponentName } from "./chart-defs";
import { extent } from "d3-array";
import type { Transition } from "motion/react";
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  memo,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useControllableState } from "@elabs-ai/components-ui";
// Navigator — RM-140
import { ChartNavigator, navigatorThickness } from "./navigator/chart-navigator";
import {
  clampWindow,
  countRowsInWindow,
  defaultMinSpan,
  indexWindowToTimeWindow,
  initialWindow,
  type NumericWindow,
  medianStep,
  toNumericWindow,
  windowInExtent,
} from "./navigator/navigator-window";
import { useMovedWindow, useNavigatorView } from "./navigator/navigator-view";
import { ChartZoomControls } from "./gestures/chart-zoom-controls";
import { CHART_ZOOM_STEP, useWindowZoom } from "./gestures/use-window-zoom";
import type { ChartNavigatorProps, NavigatorChangeMeta, NavigatorWindow } from "./navigator/types";
import { CategorySeriesNavigatorHost } from "./navigator/category-series-host"; // RM-141
import { DEFAULT_ANIMATION_EASING, DEFAULT_CHART_ENTER_TRANSITION } from "./animation";
import { useChartBreakpoint } from "./chart-breakpoint";
import {
  useChartConfig,
  useChartFacetScope,
  useChartInteractionPolicy,
} from "./chart-config-context";
import {
  ChartHoverLinkIndicator,
  ChartHoverLinkProvider,
  useChartHoverLink,
} from "./chart-hover-link"; // ChartMultiples — RM-120
import { useFacetScopedChildren } from "../multiples/facet-scope"; // ChartMultiples — RM-120
import { getDateFormat, makeValueSetFmt } from "./chart-formatters";
import {
  type AreaBandOf,
  areaPlottedValue,
  type AreaStackOffset,
  useAreaStackConfig,
  useAreaStacked,
} from "./area-stacked";
import { lineExitY } from "./labels/line-exit";
import { SeriesEndLabels, SeriesKeyRow } from "./labels/series-end-labels";
import {
  ChartSeriesKeyProvider,
  collectLabelRequests,
  placeChartLabels,
  reserveChartLabels,
} from "./labels/use-chart-labels";
import {
  UnpaintedLabels,
  UnpaintedLabelsProvider,
  useUnpaintedLabelsStore,
} from "./labels/unpainted-labels";
import { ValueLabels } from "./labels/value-labels";
import { useTextMeasurerOf } from "./use-text-measurer";
import { resolveChartChildElement } from "./chart-child-passthrough";
import {
  chartCssVars,
  ChartProvider,
  type LineConfig,
  type Margin,
  type TooltipData,
} from "./chart-context";
import { stackedValueExtent } from "./bar-stacking";
import { useChartPartSelect } from "./annotations/chart-editing-context";
import {
  ChartDatapointLayer,
  type ChartDatapointTarget,
  clampDatapointRectToPlot,
  MIN_DATAPOINT_TARGET_SIZE,
  padDatapointRect,
  useActivateDatapoint,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "./chart-datapoint-layer";
import {
  isGradientDefComponent,
  isPatternDefComponent,
  isPostOverlayComponent,
} from "./chart-defs";
import {
  useChartPhaseReport,
  useContainerRevealGate,
  useDateBisector,
  useValueAxisConfigs,
  useValueAxisWarnings,
} from "./cartesian-shell-hooks";
import { splitChartAnnotationsChild } from "./annotations/chart-annotations";
import {
  placementRects,
  usePublishAnnotationObstacles,
} from "./annotations/annotation-layout-context"; // Annotations — RM-111
import { ChartFallback } from "./chart-fallback";
import {
  type ChartPhase,
  type ChartStatus,
  DEFAULT_CHART_STATUS,
  DEFAULT_Y_DOMAIN_TWEEN_MS,
  isChartInteractionPhase,
} from "./chart-phase";
import { type ChartRevealOn, ChartRevealClipView } from "./chart-reveal-clip";
import { hasTimeOfDay, isInvalidDate, parseDateValue } from "./chart-x-value-utils";
import { decimateTimeSeries, maxRenderPointsForWidth } from "./decimate-time-series";
import { filterDataByXDomain } from "./filter-data-by-x-domain";
import {
  generateChartSkeletonData,
  generateChartSkeletonFromTarget,
} from "./generate-chart-skeleton-data";
import { SeriesBarStackExtentsContext } from "./series-bar";
import {
  computeSeriesBarGroupWidth,
  computeSeriesBarInset,
  computeSeriesBarWidth,
} from "./series-bar-layout";
import { useStaticChartPreview } from "./static-chart-preview-context";
import { useAnimatedYDomainState } from "./use-animated-y-domains";
import {
  type AxisLabelRoom,
  useAxisLabelRoom,
  useFitAxisLabels,
  useReportedAxisLabelRoom,
  withAxisLabelRoom,
} from "./axis-label-room"; // #514
import type { GrowableMargin } from "./chart-margin";
import { useChartInteraction } from "./use-chart-interaction";
import {
  ChartSelectionGestureHost,
  ChartSelectionGestureLayer,
  ChartSelectionGestureScope,
  isSelectionGestureEnabled,
} from "./selection/chart-gesture-layer";
import type { ChartSelectionGestureProps } from "./selection/types";
import { useChartPhaseOrchestrator } from "./use-chart-phase-orchestrator";
import { buildXValueEncoder, type ChartXScaleType, resolveXScaleType } from "./x-scale-mode";
import {
  buildYScalesFromDomains,
  DEFAULT_Y_AXIS_ID,
  getPrimaryYScale,
  applyValueAxisConfigs,
  groupLinesByYAxisId,
  normalizeYAxisId,
  valueExtent,
} from "./y-axis-scales";
import {
  computeYDomainsByAxis,
  isLoadingChromePhase,
  niceYDomain,
  resolveValueDomain,
} from "./y-domain-utils";
// Analytics — RM-138 / RM-139
import {
  useAnalyticsExtents,
  useAnalyticsHorizonX,
  useAnalyticsReplacedKeys,
} from "./analytics/analytics-context";
import { widenDomainForAnalytics } from "./analytics/resolve-analytics";
import { collectAreaBandTargets, isAreaBandOn, withPositiveTargets } from "./area-band-targets";
import { useStableValue } from "./use-stable-value";
import { useSeriesValueText } from "./tooltip/series-value-text";
import type { ChartValueFormat } from "./value-format";

/** How near a line a click must land to select its series, in px (a 24px target). */
const SERIES_HIT_RADIUS = 12;
/**
 * How far from a stacked band a click still counts as on its edge line, in px: half the line
 * (`Area`'s default `strokeWidth` is 2), plus the up to 1px a browser takes off a click's
 * position when it rounds it down to a whole pixel.
 */
const STACK_EDGE_REACH = 2;

function distanceToSegment(
  x: number,
  y: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.min(Math.max(((x - a.x) * dx + (y - a.y) * dy) / length, 0), 1);
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

/** Stable empty array so a non-interactive chart never re-registers targets. */
const EMPTY_DATAPOINT_TARGETS: ChartDatapointTarget[] = [];

function collectNumericExtents(data: Record<string, unknown>[], dataKeys: string[]) {
  let minValue = Number.POSITIVE_INFINITY;
  let maxValue = Number.NEGATIVE_INFINITY;

  for (const d of data) {
    for (const key of dataKeys) {
      const value = d[key];
      if (typeof value === "number") {
        if (value < minValue) {
          minValue = value;
        }
        if (value > maxValue) {
          maxValue = value;
        }
      }
    }
  }

  if (minValue === Number.POSITIVE_INFINITY) {
    return { minValue: 0, maxValue: 100 };
  }

  return { minValue, maxValue };
}

/**
 * Analytics — RM-139: the x-domain end that keeps every forecast horizon step
 * visible — the latest projected step, or `dataMax` when there is none (a
 * category step such as `"+1"` has no position and is skipped).
 */
function analyticsHorizonMax(
  horizon: readonly unknown[],
  toPosition: (raw: unknown) => Date,
  dataMax: number,
): number {
  let max = dataMax;
  for (const raw of horizon) {
    if (!(raw instanceof Date) && typeof raw !== "number") continue;
    const t = toPosition(raw).getTime();
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}

/**
 * The domain of an axis that carries bars. A stack counts as its two towers
 * (`stackedValueExtent`, the sum the parts are laid out with). `domain` stays as
 * it is while the bars and the lines beside them fit it; when they do not, or a
 * bar goes below zero, the axis is fitted to all of them, zero included.
 */
function resolveBarAxisDomain(
  data: Record<string, unknown>[],
  barKeys: string[],
  otherKeys: string[],
  stacked: boolean,
  domain: [number, number],
): [number, number] {
  if (barKeys.length === 0) return domain;
  const bars = stacked ? stackedValueExtent(data, barKeys) : valueExtent(data, barKeys);
  const values = [...bars, ...valueExtent(data, otherKeys)];
  const [lo, hi] = niceYDomain(domain);
  return bars[0] < 0 || Math.min(...values) < lo || Math.max(...values) > hi
    ? resolveValueDomain(values, { includeZero: true })
    : domain;
}

function resolveTimeSeriesYDomain(
  data: Record<string, unknown>[],
  dataKeys: string[],
  yScaleDomainMax: number | undefined,
): [number, number] {
  if (yScaleDomainMax != null && yScaleDomainMax > 0) {
    return [0, yScaleDomainMax * 1.1];
  }

  const { minValue, maxValue } = collectNumericExtents(data, dataKeys);
  return padValueExtent(minValue, maxValue);
}

/** Headroom over the data; the axis stays anchored at zero unless a value is negative. */
function padValueExtent(minValue: number, maxValue: number): [number, number] {
  if (minValue >= 0) {
    const top = maxValue <= 0 ? 100 : maxValue * 1.1;
    return [0, top];
  }

  const padding = (maxValue - minValue) * 0.05 || 1;
  return [minValue - padding, maxValue + padding];
}

/** `[min, max]` of what is drawn: both edges of a stacked band, else the value itself. */
function areaStackValueExtent(
  rows: Record<string, unknown>[],
  dataKeys: string[],
  bandOf: AreaBandOf,
): [number, number] | undefined {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    for (const key of dataKeys) {
      for (const value of bandOf(row, key) ?? [row[key]]) {
        if (typeof value !== "number" || !Number.isFinite(value)) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
  }
  return min <= max ? [min, max] : undefined;
}

/**
 * The value domain of a stacked `AreaChart` axis (#664), from the bands as drawn:
 * - `"none"`: the running sums, with the same headroom and zero anchor as raw values.
 * - `"expand"`: exactly 0 to 1, each band's share of its row.
 * - `"silhouette"` / `"wiggle"`: the stream's own extent around its moving
 *   baseline. A band's thickness reads off the axis; its position means nothing.
 */
function resolveAreaStackYDomain(
  rows: Record<string, unknown>[],
  dataKeys: string[],
  bandOf: AreaBandOf,
  offset: AreaStackOffset,
): [number, number] {
  const extent = areaStackValueExtent(rows, dataKeys, bandOf);
  if (offset === "expand") {
    return [Math.min(0, extent?.[0] ?? 0), Math.max(1, extent?.[1] ?? 1)];
  }
  if (!extent) {
    return [0, 100];
  }
  if (offset === "none") {
    return padValueExtent(extent[0], extent[1]);
  }
  return extent[0] === extent[1] ? [extent[0] - 1, extent[1] + 1] : extent;
}

const CLIP_EXCLUDED_COMPONENT_NAMES = new Set([
  "Grid",
  "ReferenceLine",
  "XAxis",
  "YAxis",
  "BarXAxis",
  "BarYAxis",
  "LiveXAxis",
  "LiveYAxis",
]);

/** Grid and axes stay visible during series clip reveal (e.g. loading → ready). */
export function isClipExcludedComponent(child: ReactElement): boolean {
  return CLIP_EXCLUDED_COMPONENT_NAMES.has(getChartChildComponentName(child));
}

/** `<YAxis>`'s `unit`/`valueFormat`/`currency`, carried to the default `ChartTooltip` row builder (RM-109). */
export interface YAxisTooltipHint {
  unit?: string;
  valueFormat?: ChartValueFormat;
  currency?: string;
}

/**
 * Reads the first `<YAxis unit|valueFormat>` found in `children` (RM-109) so
 * the default `ChartTooltip` row builder can carry the SAME unit/format the
 * axis painted, without the caller re-stating it on `<ChartTooltip>` too.
 * Only the FIRST `<YAxis>` is used — a multi-axis chart (more than one
 * `<YAxis yAxisId>`) needs an explicit `<ChartTooltip unit>` (or its own
 * `rows` renderer) to disambiguate per series.
 */
export function findYAxisTooltipHint(children: ReactNode): YAxisTooltipHint | undefined {
  let hint: YAxisTooltipHint | undefined;
  Children.forEach(children, (child) => {
    if (hint || !isValidElement(child) || getChartChildComponentName(child) !== "YAxis") {
      return;
    }
    const { unit, valueFormat, currency } = child.props as YAxisTooltipHint;
    if (unit == null && valueFormat == null) {
      return;
    }
    hint = { unit, valueFormat, currency };
  });
  return hint;
}

/**
 * Injects `hint` onto a `<ChartTooltip>` child that did not already set its
 * own `unit`/`valueFormat` (RM-109) — an explicit prop on `<ChartTooltip>`
 * always wins outright. A no-op for every other child.
 */
export function withYAxisTooltipHint(
  child: ReactElement,
  hint: YAxisTooltipHint | undefined,
): ReactElement {
  if (!hint || getChartChildComponentName(child) !== "ChartTooltip") {
    return child;
  }
  const props = child.props as YAxisTooltipHint;
  if (props.unit != null || props.valueFormat != null) {
    return child;
  }
  return cloneElement(child as ReactElement<YAxisTooltipHint>, {
    unit: hint.unit,
    valueFormat: hint.valueFormat,
    currency: hint.currency,
  });
}

function ensureChildKey(child: ReactElement, index: number): ReactElement {
  if (child.key != null) {
    return child;
  }
  return cloneElement(child, { key: `chart-child-${index}` });
}

export interface TimeSeriesChartInnerProps extends ChartSelectionGestureProps {
  width: number;
  height: number;
  data: Record<string, unknown>[];
  xDataKey: string;
  /**
   * How `xDataKey` values are interpreted (#352). Omit for the historical
   * time-scale behaviour; see `x-scale-mode.ts`.
   */
  xScaleType?: ChartXScaleType;
  margin: GrowableMargin;
  animationDuration: number;
  animationEasing?: string;
  enterTransition?: Transition;
  /** Signature of motion URL state — triggers reveal replay when it changes. */
  revealSignature?: string;
  children: ReactNode;
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** Series keys driving y-domain and tooltip (Line / Area / SeriesBar configs). */
  lines: LineConfig[];
  /**
   * Toggled-off series keys (RM-118, `legend={{ interactive: "toggle" }}`).
   * Filtered out of `lines` before EVERY downstream y-domain/scale/tooltip
   * calculation below reads it, so a hidden series drops out of the tween'd
   * y-domain and the keyboard drill-down layer's accessible targets exactly
   * like it was never in `lines` to begin with; its `Line`/`Area`/`SeriesBar`
   * child is also dropped from paint. Unset (default) — today's behaviour,
   * byte-identical.
   */
  hiddenKeys?: ReadonlySet<string>;
  /**
   * The container legend engine's own `visible` (RM-118, sitting 3, R4:
   * "the key row must yield" to a visible container legend). Unlike the
   * pre-RM-118 inline `<ChartLegend>` child `collectLabelRequests`'s
   * `hasLegend` detects — which hides itself at narrow through the
   * `ChartConfigProvider` density downgrade (ADR 0039), letting RM-110's
   * own `SeriesKeyRow` take over there — `useContainerLegend`'s legend
   * stays visible (stacked) at narrow by design (Acceptance bullet 1). So
   * rendering BOTH would double the swatch+name row; this prop suppresses
   * `SeriesKeyRow` outright whenever the container legend already covers
   * that job. It only gates the render, never the margin reserve, so the
   * plot keeps the same right/top margin either way. Unset (default) is
   * byte-identical to before this prop existed.
   */
  legendVisible?: boolean;
  /**
   * F09: receives the container's rows that sit inside the visible x window
   * (the navigator window, a pinch zoom, `xDomain` or a facet's shared
   * extent) whenever that slice changes, or `null` while every row is
   * visible. The container legend's "last visible point" values read it.
   * Unset (the default): nothing is filtered or reported.
   */
  onVisibleRowsChange?: (rows: readonly Record<string, unknown>[] | null) => void;
  /** SVG clipPath id for grow animation. */
  clipPathId: string;
  /** Optional ComposedChart bar layout (forwarded into context). */
  composedBarDataKeys?: string[];
  /**
   * Inset the x range by half a slot so edge columns stay inside the plot.
   * ON by default (a-3): a point scale hangs the end columns half outside the
   * plot. Pass `false` for the old, overhanging geometry.
   */
  composedBarInset?: boolean;
  composedBarSize?: number;
  composedMaxBarSize?: number;
  composedBarGap?: number;
  composedStacked?: boolean;
  composedStackOffsets?: Map<number, Map<string, number>>;
  composedStackGap?: number;
  /** When set, drives the y-axis max instead of scanning `lines` (e.g. stacked bar totals). */
  yScaleDomainMax?: number;
  /** Loading vs ready — drives chart phase until transition orchestration lands. */
  chartStatus?: ChartStatus;
  loadingLabel?: string;
  /** Animate y-domain on status / data transitions. Default: true */
  yDomainTween?: boolean;
  yDomainTweenDuration?: number;
  /** Visible x-domain for brush zoom. When set, y-domain and series use data in this range. */
  xDomain?: [Date, Date];
  /** Full dataset length for x-scale padding when `xDomain` is set. */
  xDomainSlotCount?: number;
  /** Tween y-domain when the visible x-range changes during the ready phase. */
  tweenYDomainOnXDomainChange?: boolean;
  onPhaseChange?: (phase: ChartPhase) => void;
  /**
   * When the enter reveal is allowed to play (#175, RM-020's public-API
   * follow-up). `"mount"` (default) is byte-identical to pre-#175 behaviour.
   * `"inView"` holds the clip-reveal at width 0 until this chart's own
   * container scrolls to `amount: 0.3` in the viewport — see
   * `ChartRevealClip`'s `revealOn`.
   */
  revealOn?: ChartRevealOn;
  /** Clicking the chart body replays the enter reveal (#175). Default `false`. */
  replayOnClick?: boolean;
  /**
   * Navigator — RM-140 (ADR 0040 §2). The container's `ChartNavigatorProps`,
   * handed on whole. When the strip is active the shell owns the window
   * (controlled / uncontrolled), feeds it into `xDomain` / `xDomainSlotCount`
   * and mounts `ChartNavigator` BELOW the plot, outside `plotHeight`. Unset (or
   * `scrollbar: "none"`, or too few rows) renders byte-identical DOM.
   */
  navigator?: ChartNavigatorProps;
  /**
   * Category scrolling — RM-141: while an index window narrows `xDomain`,
   * keep the value axis on the FULL data (`windowDomain: "all"`).
   */
  yDomainFromAllRows?: boolean;
}

// ── Navigator host (RM-140) ─────────────────────────────────────────────────

/** Gap (px) between the plot box and the navigator strip. */
export const NAVIGATOR_PLOT_GAP = 8;

/** Rows above which `scrollbar="auto"` shows the strip (the associative BI suite's cap). */
export const DEFAULT_MAX_VISIBLE_POINTS = 2000;

const EMPTY_NAVIGATOR_PROPS: ChartNavigatorProps = {};

function coerceTime(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" || typeof value === "string")
    return parseDateValue(value).getTime();
  return Number.NaN;
}

export interface TimeSeriesNavigatorDomain {
  xDomain?: [Date, Date];
  xDomainSlotCount?: number;
}

export interface TimeSeriesNavigatorHostProps {
  navigator?: ChartNavigatorProps;
  width: number;
  /** The plot box height (the strip sits below it, outside it). */
  height: number;
  data: Record<string, unknown>[];
  xDataKey: string;
  xScaleType?: ChartXScaleType;
  /** Series pooled into the strip's shadow. */
  valueKeys: readonly string[];
  /** Shadow pools stack totals (stacked area / stacked composed bars). */
  stacked?: boolean;
  /** The plot margin — the strip's window lines up with the plot's inner range. */
  margin: Margin;
  /** The container root (`ChartPlotRoot`); it reserves the strip's space below itself. */
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** The caller's own `xDomain` / `xDomainSlotCount`, used verbatim while the strip is off. */
  xDomain?: [Date, Date];
  xDomainSlotCount?: number;
  children: (domain: TimeSeriesNavigatorDomain) => ReactNode;
}

/**
 * Holds a time-series container's navigator window and mounts the strip.
 * Inactive, it renders `children({ xDomain, xDomainSlotCount })` with the
 * caller's own values and nothing else — no wrapper, no DOM. Active, the strip
 * is absolutely positioned just below the container root (which reserves the
 * room with a bottom margin), so the plot box — `plotHeight` — never changes.
 */
export function TimeSeriesNavigatorHost({
  navigator = EMPTY_NAVIGATOR_PROPS,
  width,
  data,
  xDataKey,
  xScaleType,
  valueKeys,
  stacked = false,
  margin,
  containerRef,
  xDomain: xDomainProp,
  xDomainSlotCount: xDomainSlotCountProp,
  children,
}: TimeSeriesNavigatorHostProps) {
  const {
    scrollbar,
    window: windowProp,
    defaultWindow,
    onWindowChange,
    minSpan: minSpanProp,
    align = "start",
    maxVisiblePoints = DEFAULT_MAX_VISIBLE_POINTS,
    zoom = true,
  } = navigator;
  const facet = useChartFacetScope();
  const breakpoint = useChartBreakpoint();
  const { locale, dateOptions, t } = useChartLocale();

  const explicit = scrollbar === "miniChart" || scrollbar === "bar";
  const windowGiven = windowProp !== undefined || defaultWindow !== undefined;
  // `"auto"` is opt-in (ADR 0040 decision b): a chart that renders 10 000 rows today
  // keeps rendering them; only a caller who asked for the associative BI suite behaviour gets the
  // strip once the rows exceed `maxVisiblePoints`.
  const autoByRows =
    scrollbar === "auto" &&
    data.length > maxVisiblePoints &&
    xDomainProp === undefined &&
    facet?.xDomain === undefined;
  const timeX = (xScaleType === undefined || xScaleType === "time") && data.length > 1;
  // A stored view (#678): see `navigator-view.tsx`. It reads the window its own way and, in a
  // faceted grid, narrows the extent every panel shares.
  const view = useNavigatorView();
  const held = view?.held === true && timeX && xDomainProp === undefined;
  const candidate =
    scrollbar !== "none" && timeX && (explicit || (windowGiven && !held) || autoByRows);
  // Pinch zoom narrows the same window with no strip mounted. A caller (or a
  // facet grid) driving `xDomain` owns the axis, so the gestures stay off; so
  // does a host policy with `active: false` (RM-167).
  const { active: activeLayer } = useChartInteractionPolicy();
  const zoomCandidate =
    zoom && activeLayer && timeX && xDomainProp === undefined && facet?.xDomain === undefined;

  const times = useMemo(() => {
    if (!candidate && !zoomCandidate && !held) return null;
    const out = data.map((row) => coerceTime(row[xDataKey]));
    return out.every(Number.isFinite) ? out : null;
  }, [candidate, zoomCandidate, held, data, xDataKey]);
  const timesValid = times !== null && times.length > 1;
  const active = candidate && timesValid;
  const zoomable = zoomCandidate && timesValid;

  const first = times?.[0] ?? 0;
  const dataLast = times?.[times.length - 1] ?? 0;
  // Analytics — RM-139 × RM-140: a forecast's horizon is part of the navigable
  // axis, or a windowed chart could never show the projection it computed.
  // The strip's shadow still condenses the rows alone — the tail past the
  // last reading stays empty, which is the honest reading of "not yet".
  const horizonX = useAnalyticsHorizonX();
  const last = useMemo(
    () => analyticsHorizonMax(horizonX, (raw) => new Date(coerceTime(raw)), dataLast),
    [dataLast, horizonX],
  );
  const facetFirst = held ? facet?.xDomain?.[0].getTime() : undefined;
  const facetLast = held ? facet?.xDomain?.[1].getTime() : undefined;
  const extent = useMemo<[number, number]>(
    () => [facetFirst ?? first, facetLast ?? last],
    [facetFirst, facetLast, first, last],
  );
  const minSpan = useMemo(
    () => minSpanProp ?? (times ? defaultMinSpan("time", times) : 0),
    [minSpanProp, times],
  );

  const toTimeWindow = useCallback(
    (w: NavigatorWindow): NumericWindow =>
      w.kind === "time" ? toNumericWindow(w) : indexWindowToTimeWindow(w, times ?? []),
    [times],
  );

  // The automatic first window: `maxVisiblePoints` rows at `align`, else everything.
  const defaultNumeric = useMemo<NumericWindow>(() => {
    if (!times) return { start: 0, end: 0 };
    if (defaultWindow) return toTimeWindow(defaultWindow);
    if (times.length > maxVisiblePoints) {
      const n = times.length;
      const span =
        align === "end"
          ? (times[n - 1] as number) - (times[n - maxVisiblePoints] as number)
          : (times[maxVisiblePoints - 1] as number) - (times[0] as number);
      return initialWindow(align, extent, span);
    }
    return initialWindow(align, extent);
  }, [align, defaultWindow, extent, maxVisiblePoints, times, toTimeWindow]);

  // The shared controlled/uncontrolled primitive. Uncontrolled, the stored value
  // stays `null` until the user moves the window, so the automatic default keeps
  // following the data (align="end" on a live feed); controlled `null` = no window.
  const [storedWindow, setStoredWindow] = useControllableState<NumericWindow | null>(
    windowProp === undefined ? undefined : windowProp ? toTimeWindow(windowProp) : null,
    null,
  );
  const restWindow: NumericWindow =
    windowProp === undefined || (held && active)
      ? defaultNumeric
      : { start: extent[0], end: extent[1] };
  const viewWindow = useMemo<NumericWindow | null>(() => {
    if (!held || !windowProp || !timesValid) return null;
    if (windowProp.kind === "time") return windowInExtent(toNumericWindow(windowProp), extent);
    const rows = windowInExtent(windowProp, [0, times.length]);
    const span = rows && indexWindowToTimeWindow(rows, times);
    // One row is an instant: show its surroundings.
    return span && (span.end > span.start ? span : clampWindow(span, extent, minSpan));
  }, [extent, held, minSpan, times, timesValid, windowProp]);
  const [shownWindow, stopMove] = useMovedWindow(
    held ? viewWindow : storedWindow,
    restWindow,
    view?.moveId,
  );
  const settled = clampWindow(shownWindow ?? restWindow, extent, held ? 0 : minSpan);
  const windowStart = settled.start;
  const windowEnd = settled.end;

  const navigatorXDomain = useMemo<[Date, Date]>(
    () => [new Date(windowStart), new Date(windowEnd)],
    [windowStart, windowEnd],
  );
  const navigatorSlotCount = useMemo(
    () =>
      times ? Math.max(2, countRowsInWindow({ start: windowStart, end: windowEnd }, times)) : 0,
    [times, windowStart, windowEnd],
  );
  const stripWindow = useMemo<NavigatorWindow>(
    () => ({ kind: "time", start: new Date(windowStart), end: new Date(windowEnd) }),
    [windowStart, windowEnd],
  );

  const handleWindowChange = useCallback(
    (next: NavigatorWindow, meta: NavigatorChangeMeta) => {
      stopMove();
      setStoredWindow(toNumericWindow(next));
      onWindowChange?.(next, meta);
    },
    [onWindowChange, setStoredWindow, stopMove],
  );

  // ── Pinch / trackpad / keyboard zoom (on by default) ──────────────────────
  // Without a strip the chart rests on the full extent with `storedWindow`
  // null — the DOM and `xDomain` are exactly what they were before zoom
  // existed. A zoom stores a window; zooming back out to everything clears it.
  const zoomed = !active && (zoomable || held) && timesValid && shownWindow !== null;
  const zoomWindowNow: NumericWindow =
    active || zoomed ? settled : { start: extent[0], end: extent[1] };
  // `null` until the first zoom: the live region then mounts EMPTY on that
  // gesture's first frame, so its commit text is a change AT announces.
  const [zoomAnnouncement, setZoomAnnouncement] = useState<string | null>(null);
  // Once the host moves the view (#678) the text would name a range no longer shown; what is
  // shown then is named by `AutoChart`'s own region.
  const [announcedMove, setAnnouncedMove] = useState(view?.moveId);
  if (announcedMove !== view?.moveId) {
    setAnnouncedMove(view?.moveId);
    setZoomAnnouncement((prev) => prev && "");
  }
  const describeWindow = useCallback(
    (w: NumericWindow) => {
      const step = times ? medianStep(times) : 0;
      const fmt = getDateFormat(
        locale,
        {
          year: "numeric",
          month: "short",
          day: "numeric",
          ...(step > 0 && step < 86_400_000 && times?.some(hasTimeOfDay)
            ? { hour: "2-digit", minute: "2-digit" }
            : {}),
        },
        dateOptions,
      );
      return t("charts.navigator.announce", {
        start: fmt.format(new Date(w.start)),
        end: fmt.format(new Date(w.end)),
      });
    },
    [locale, dateOptions, t, times],
  );
  const handleZoomChange = useCallback(
    (next: NumericWindow, meta: NavigatorChangeMeta) => {
      stopMove();
      const full = next.start <= extent[0] && next.end >= extent[1];
      if (full && !active) {
        setStoredWindow(null);
        onWindowChange?.(null, meta);
      } else {
        setStoredWindow(next);
        onWindowChange?.(
          { kind: "time", start: new Date(next.start), end: new Date(next.end) },
          meta,
        );
      }
      if (active) return;
      if (meta.phase === "commit") setZoomAnnouncement(describeWindow(next));
      else setZoomAnnouncement((prev) => prev ?? "");
    },
    [active, describeWindow, extent, onWindowChange, setStoredWindow, stopMove],
  );
  const { zoomBy, reset: resetZoom } = useWindowZoom({
    enabled: zoomable,
    containerRef,
    margin,
    extent,
    minSpan,
    window: zoomWindowNow,
    onChange: handleZoomChange,
  });

  const xAccessor = useCallback(
    (row: Record<string, unknown>) => coerceTime(row[xDataKey]),
    [xDataKey],
  );

  const thickness = navigatorThickness(scrollbar === "bar" ? "bar" : "miniChart", breakpoint);
  // Reserve the strip's room BELOW the container root: the root's own box
  // (the plot) keeps its size; only its margin box grows.
  // `containerRef` attaches in the root's own commit, AFTER this descendant's
  // layout effect on the first mount, so fall back to the strip's root.
  const stripRef = useRef<HTMLDivElement | null>(null);
  const stripMounted = active && width >= 10;
  useLayoutEffect(() => {
    if (!active) return undefined;
    const root =
      containerRef.current ??
      stripRef.current?.closest<HTMLElement>("[data-chart-breakpoint]") ??
      null;
    if (!root) return undefined;
    const previous = root.style.marginBottom;
    root.style.marginBottom = `${thickness + NAVIGATOR_PLOT_GAP}px`;
    return () => {
      root.style.marginBottom = previous;
    };
  }, [active, containerRef, stripMounted, thickness]);

  if (!active) {
    if (!zoomable && !zoomed) {
      return <>{children({ xDomain: xDomainProp, xDomainSlotCount: xDomainSlotCountProp })}</>;
    }
    return (
      <>
        {zoomed
          ? children({ xDomain: navigatorXDomain, xDomainSlotCount: navigatorSlotCount })
          : children({ xDomain: xDomainProp, xDomainSlotCount: xDomainSlotCountProp })}
        {zoomed && zoomable ? (
          <ChartZoomControls
            canZoomIn={settled.end - settled.start > minSpan}
            onReset={() => {
              resetZoom();
              // The buttons unmount with the zoom: hand focus back to the chart.
              containerRef.current?.focus({ preventScroll: true });
            }}
            onZoomIn={() => zoomBy(1 / CHART_ZOOM_STEP)}
            onZoomOut={() => zoomBy(CHART_ZOOM_STEP)}
            style={{ top: margin.top + 4, insetInlineEnd: margin.right + 4 }}
          />
        ) : null}
        {zoomAnnouncement !== null ? (
          <span aria-live="polite" className="sr-only" role="status">
            {zoomAnnouncement}
          </span>
        ) : null}
      </>
    );
  }

  return (
    <>
      {children({ xDomain: navigatorXDomain, xDomainSlotCount: navigatorSlotCount })}
      {width >= 10 ? (
        <ChartNavigator
          align={align}
          data={data}
          extent={[new Date(extent[0]), new Date(extent[1])]}
          inset={{ start: margin.left, end: margin.right }}
          kind="time"
          length={width}
          minSpan={minSpan}
          onWindowChange={handleWindowChange}
          ref={stripRef}
          scrollbar={scrollbar === "bar" ? "bar" : "miniChart"}
          stacked={stacked}
          style={{ position: "absolute", left: 0, top: `calc(100% + ${NAVIGATOR_PLOT_GAP}px)` }}
          thickness={thickness}
          valueKeys={valueKeys}
          window={stripWindow}
          xAccessor={xAccessor}
        />
      ) : null}
    </>
  );
}

// ── Series mode context (RM-112: `nulls` default + `focusOnHover`) ─────────

/**
 * How a `Line`/`Area` draws a non-numeric (`null`/`undefined`/`NaN`) sample.
 * `"gap"` (default) breaks the path there — the honest "we have no data
 * here" reading (Datawrapper's "connect all points" toggle, inverted: this
 * is the toggle OFF). `"connect"` skips the missing sample so the path draws
 * straight across it — Datawrapper's "connect all points" ON. `"zero"` is
 * this package's pre-RM-112 behaviour (a silent honesty failure — a missing
 * value drew as if it were the pixel origin) kept only for callers that
 * relied on it.
 */
export type NullsMode = "gap" | "zero" | "connect";

interface ChartSeriesModeValue {
  /** Container-level `nulls` default; a `Line`/`Area`'s own `nulls` prop wins. */
  nulls: NullsMode | undefined;
  /**
   * `LineChart`/`AreaChart` `focusOnHover` OR'd with a `<ChartTooltip focus>`
   * that registered itself via {@link ChartSeriesModeValue.setFocusRequested}
   * (RM-119) — dim every series but the hovered one.
   */
  focusOnHover: boolean;
  /** `dataKey` of the series currently hovered/tapped, or `null`. */
  hoveredKey: string | null;
  setHoveredKey: (key: string | null) => void;
  /**
   * RM-119: a `<ChartTooltip focus>` calls this so the hover dim works with
   * no `focusOnHover` on the container — `focusOnHover` above becomes
   * `focusOnHoverProp || focusRequested`. Outside a provider this is a noop.
   */
  setFocusRequested: (requested: boolean) => void;
}

const ChartSeriesModeContext = createContext<ChartSeriesModeValue | undefined>(undefined);
/** `nulls` alone, so the chart core can read it without re-rendering on hover. */
const ChartNullsContext = createContext<NullsMode | undefined>(undefined);

export interface ChartSeriesModeProviderProps {
  /** Container-level `nulls` default. Unset — every series keeps its own default. */
  nulls?: NullsMode;
  /**
   * Hovering (or, on touch, tapping) one series dims every other series to
   * the shared selection-excluded opacity (`SELECTION_EXCLUDED_OPACITY`,
   * `chart-selection.ts`) — Datawrapper's line-chart hover fade
   * (`dw-river.md` §2.3). Default false — today's behaviour (only the
   * chart-wide tooltip dim and legend hover apply).
   */
  focusOnHover?: boolean;
  /**
   * The container legend's currently hovered/keyboard-focused item key
   * (RM-118, `useContainerLegend`, `Refs #545`) — merged with the
   * pointer-driven `hoveredKey` below so a legend hover reuses the SAME
   * `focusOnHover` fade a pointer hovering the line/area itself already
   * draws. Wins over the internal pointer state while set; unset (default,
   * every caller before RM-118) changes nothing.
   */
  legendHoveredKey?: string | null;
  children: ReactNode;
}

/**
 * Wraps the chart body — mounted OUTSIDE `TimeSeriesChartInner` by
 * `LineChart`/`AreaChart`, mirroring `AreaStackProvider` (`./area`), so a
 * `hoveredKey` change re-renders only this provider and its consumers, never
 * the memoised `TimeSeriesChartCore` tree.
 */
export function ChartSeriesModeProvider({
  nulls,
  focusOnHover: focusOnHoverProp = false,
  legendHoveredKey = null,
  children,
}: ChartSeriesModeProviderProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const effectiveHoveredKey = legendHoveredKey ?? hoveredKey;
  // RM-119: a `<ChartTooltip focus>` registers itself here — `focus` alone,
  // with no `focusOnHover` prop on the container, still produces the dim.
  const [focusRequested, setFocusRequested] = useState(false);
  const focusOnHover = focusOnHoverProp || focusRequested;
  const value = useMemo<ChartSeriesModeValue>(
    () => ({
      nulls,
      focusOnHover,
      hoveredKey: focusOnHover ? effectiveHoveredKey : null,
      setHoveredKey,
      setFocusRequested,
    }),
    [nulls, focusOnHover, effectiveHoveredKey],
  );
  return (
    <ChartNullsContext.Provider value={nulls}>
      <ChartSeriesModeContext.Provider value={value}>{children}</ChartSeriesModeContext.Provider>
    </ChartNullsContext.Provider>
  );
}

const DEFAULT_SERIES_MODE: ChartSeriesModeValue = {
  nulls: undefined,
  focusOnHover: false,
  hoveredKey: null,
  setHoveredKey: () => {
    /* noop outside ChartSeriesModeProvider */
  },
  setFocusRequested: () => {
    /* noop outside ChartSeriesModeProvider */
  },
};

/** Reads {@link ChartSeriesModeProvider}'s value; safe defaults outside one. */
export function useChartSeriesMode(): ChartSeriesModeValue {
  return useContext(ChartSeriesModeContext) ?? DEFAULT_SERIES_MODE;
}

export function TimeSeriesChartInner(props: TimeSeriesChartInnerProps) {
  const { navigator, ...coreProps } = props;
  const { width, height, lines, hiddenKeys } = props;
  // #514: the strip and the zoom controls follow the room the plot made for its axis labels.
  const [axisLabelRoom, onAxisLabelRoom] = useReportedAxisLabelRoom();
  const margin = withAxisLabelRoom(props.margin, axisLabelRoom, width);
  // Navigator — RM-140: the shadow pools the visible series (stack totals when
  // stacked, without a `Line` that stands beside the stack).
  const areaStacked = useAreaStacked();
  const valueKeys = useMemo(
    () =>
      lines
        .filter((line) => !hiddenKeys?.has(line.dataKey))
        .filter((line) => !areaStacked || line.stacked !== false)
        .map((line) => line.dataKey),
    [areaStacked, lines, hiddenKeys],
  );
  // Category scrolling — RM-141: a band x scrolls by INDEX, through the same
  // `xDomain` seam; the value axis stays on the full data unless asked.
  // An unset `xScale` that falls back to band (#352) scrolls by index too;
  // the O(n) resolution runs only when a strip was asked for.
  const wantsStrip =
    navigator !== undefined &&
    navigator.scrollbar !== "none" &&
    (navigator.scrollbar !== undefined ||
      navigator.window !== undefined ||
      navigator.defaultWindow !== undefined);
  // Under `AutoChart` the axis decides alone: a view that comes or goes must not swap the host
  // below, which would remount the chart (#678).
  const view = useNavigatorView();
  const readsAxis = props.xScaleType === undefined && (wantsStrip || view !== null);
  const fallsBackToBand = useMemo(
    () =>
      readsAxis &&
      resolveXScaleType({ data: props.data, xDataKey: props.xDataKey, xScaleType: undefined })
        .type === "band",
    [props.data, props.xDataKey, readsAxis],
  );
  const bandX = props.xScaleType === "band" || fallsBackToBand;
  if (bandX) {
    return (
      <CategorySeriesNavigatorHost
        containerRef={props.containerRef}
        data={props.data}
        margin={margin}
        // No strip and no stored view: the gestures stay off, as they always were here.
        navigator={wantsStrip || !view || view.held ? navigator : { ...navigator, zoom: false }}
        readableMargin={props.margin}
        stacked={areaStacked || Boolean(props.composedStacked)}
        valueKeys={valueKeys}
        width={width}
        xDataKey={props.xDataKey}
        xDomain={props.xDomain}
        xDomainSlotCount={props.xDomainSlotCount}
      >
        {(domain) =>
          width < 10 || height < 10 ? null : (
            <TimeSeriesChartCore
              {...coreProps}
              onAxisLabelRoom={onAxisLabelRoom}
              xDomain={domain.xDomain}
              xDomainSlotCount={domain.xDomainSlotCount}
              yDomainFromAllRows={domain.valueDomainFromAllRows}
            />
          )
        }
      </CategorySeriesNavigatorHost>
    );
  }
  return (
    <TimeSeriesNavigatorHost
      containerRef={props.containerRef}
      data={props.data}
      height={height}
      margin={margin}
      navigator={navigator}
      stacked={areaStacked || Boolean(props.composedStacked)}
      valueKeys={valueKeys}
      width={width}
      xDataKey={props.xDataKey}
      xDomain={props.xDomain}
      xDomainSlotCount={props.xDomainSlotCount}
      xScaleType={props.xScaleType}
    >
      {(domain) =>
        width < 10 || height < 10 ? null : (
          <TimeSeriesChartCore
            {...coreProps}
            onAxisLabelRoom={onAxisLabelRoom}
            xDomain={domain.xDomain}
            xDomainSlotCount={domain.xDomainSlotCount}
            yDomainFromAllRows={view?.held}
          />
        )
      }
    </TimeSeriesNavigatorHost>
  );
}

const TimeSeriesChartCore = memo(function TimeSeriesChartCore({
  width,
  height,
  data,
  xDataKey,
  xScaleType,
  margin: marginProp,
  animationDuration,
  animationEasing = DEFAULT_ANIMATION_EASING,
  enterTransition,
  revealSignature = "",
  children: childrenProp,
  containerRef,
  lines: linesProp,
  hiddenKeys,
  legendVisible,
  clipPathId,
  composedBarDataKeys,
  composedBarInset = true,
  composedBarSize,
  composedMaxBarSize,
  composedBarGap,
  composedStacked,
  composedStackOffsets,
  composedStackGap,
  yScaleDomainMax,
  chartStatus = DEFAULT_CHART_STATUS,
  loadingLabel,
  yDomainTween = true,
  yDomainTweenDuration = DEFAULT_Y_DOMAIN_TWEEN_MS,
  xDomain: xDomainProp,
  xDomainSlotCount,
  tweenYDomainOnXDomainChange = false,
  onPhaseChange,
  revealOn = "mount",
  replayOnClick = false,
  yDomainFromAllRows = false, // Category scrolling — RM-141
  onVisibleRowsChange, // F09
  onAxisLabelRoom, // #514
  // RM-142: `selectionGestures` & co., handed to the gesture scope below.
  ...gestureProps
}: TimeSeriesChartInnerProps & { onAxisLabelRoom?: (room: AxisLabelRoom) => void }) {
  const staticPreview = useStaticChartPreview();

  // RM-118: shadow `lines` with the toggled-off series filtered out, BEFORE
  // the value-axis domain below is computed — every calculation past this
  // point already reads a variable named `lines`, so filtering it here once
  // is the whole seam (mirrors RM-120's facet transform on `children`).
  const lines = useMemo(
    () =>
      hiddenKeys && hiddenKeys.size > 0
        ? linesProp.filter((line) => !hiddenKeys.has(line.dataKey))
        : linesProp,
    [linesProp, hiddenKeys],
  );

  // A stacked area sizes its axis from the stack, over the same bands `Area`
  // draws (#664). `stackRows` are the rows stacked TOGETHER: a brushed slice
  // still reads the full stack, whose `"wiggle"` baseline depends on every row.
  const areaStack = useAreaStackConfig();
  const areaStacker = useMemo(() => areaStack?.createStacker(lines), [areaStack, lines]);
  const areaStackOffset = areaStack?.offset;

  // ChartMultiples — RM-120: a facet panel supplies DEFAULTS — the shared x
  // extent, the panel's value domain/ticks, axis visibility, a muted baseline
  // and synced hover. An explicit prop on this chart or its children wins.
  const panelScope = useChartFacetScope();
  // Only this chart knows how it stacks, so it tells the grid what a panel's rows
  // cover on the primary axis. A baseline is drawn at its raw value, which has a
  // place only on the running-total axis.
  const reportStackExtent = panelScope?.onStackExtent;
  const facetPanelKey = panelScope?.panelKey;
  const facetBaselineKey = panelScope?.baselineKey;
  const facetStackExtentOf = useMemo(() => {
    if (!reportStackExtent || !areaStacker) return undefined;
    const primaryLines = groupLinesByYAxisId(lines).get(DEFAULT_Y_AXIS_ID) ?? [];
    if (primaryLines.length === 0) return undefined;
    const keys = primaryLines.map((line) => line.dataKey);
    if (areaStackOffset === "none" && facetBaselineKey) keys.push(facetBaselineKey);
    return (rows: Record<string, unknown>[]): [number, number] | null =>
      areaStackOffset === "expand"
        ? [0, 1]
        : (areaStackValueExtent(rows, keys, areaStacker(rows)) ?? null);
  }, [areaStackOffset, areaStacker, facetBaselineKey, lines, reportStackExtent]);
  // A server render has no effect to report in, so there the chart resolves the
  // grid's scale itself, while it renders (#647).
  const resolveStackScale = panelScope?.resolveStackScale;
  const stillStackScale = useMemo(
    () => (facetStackExtentOf ? resolveStackScale?.(facetStackExtentOf) : undefined),
    [facetStackExtentOf, resolveStackScale],
  );
  const facet = useMemo(
    () =>
      panelScope && stillStackScale
        ? { ...panelScope, yDomain: stillStackScale.domain, yTicks: stillStackScale.ticks }
        : panelScope,
    [panelScope, stillStackScale],
  );
  const hoverLink = useChartHoverLink();
  const facetHoverLinked = facet?.onHoverCategory != null && hoverLink === null;
  const scopedChildren = useFacetScopedChildren(childrenProp, { scope: facet });
  const children = useMemo(
    () =>
      facetHoverLinked ? (
        <>
          {scopedChildren}
          <ChartHoverLinkIndicator />
        </>
      ) : (
        scopedChildren
      ),
    [facetHoverLinked, scopedChildren],
  );
  const xDomain = xDomainProp ?? facet?.xDomain;

  // RM-110 label engine, reserve half: decide each series' end-label / key
  // mode for this breakpoint and grow the margin ONCE for what they need,
  // before any scale exists (the bar category-axis pattern — the reserve
  // depends on label TEXT widths only, never on positions, so it is acyclic).
  const breakpoint = useChartBreakpoint();
  const unpaintedStore = useUnpaintedLabelsStore();
  const { locale, dateOptions } = useChartLocale();
  const { currency: configCurrency } = useChartConfig();
  const { measure: measureLabel } = useTextMeasurerOf(containerRef);
  // #514: widened for value-axis labels; `useFitAxisLabels` below settles it.
  const axisLabelRoom = useAxisLabelRoom(marginProp, width, onAxisLabelRoom);
  const axisMargin = axisLabelRoom.margin;
  const areaStacked = useAreaStacked();
  const containerNulls = useContext(ChartNullsContext);
  const labelRequests = useMemo(
    () => collectLabelRequests(children, { skipAreas: areaStacked }),
    [children, areaStacked],
  );
  const labelReserve = useMemo(
    () =>
      reserveChartLabels(
        labelRequests,
        breakpoint,
        measureLabel,
        marginProp.right,
        width - axisMargin.left - axisMargin.right,
      ),
    [labelRequests, breakpoint, measureLabel, marginProp.right, axisMargin, width],
  );
  const margin = useMemo(
    () =>
      labelReserve.right === 0 && labelReserve.top === 0
        ? axisMargin
        : {
            ...axisMargin,
            right: Math.max(axisMargin.right, marginProp.right + labelReserve.right),
            top: axisMargin.top + labelReserve.top,
          },
    [axisMargin, marginProp.right, labelReserve.right, labelReserve.top],
  );
  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);

  // Analytics — RM-138 / RM-139: extents to include, a forecast's horizon, replaced measures.
  const analyticsExtents = useAnalyticsExtents();
  const analyticsHorizonX = useAnalyticsHorizonX();
  const analyticsReplaced = useAnalyticsReplacedKeys();
  const barStackExtents = useContext(SeriesBarStackExtentsContext);
  // The value an `AreaBand` shades to belongs on the axis (#680).
  const bandTargets = useStableValue(collectAreaBandTargets(children, lines, hiddenKeys));
  const resolveYDomain = useCallback(
    (
      sourceData: Record<string, unknown>[],
      dataKeys: string[],
      stackRows: Record<string, unknown>[] = sourceData,
    ) => {
      // An axis that carries only unstacked lines keeps its ordinary domain.
      const stacksAreas = lines.some(
        (line) => line.stacked !== false && dataKeys.includes(line.dataKey),
      );
      const axisGroups = groupLinesByYAxisId(lines);
      const usesDefaultOnly = axisGroups.size === 1 && axisGroups.has(DEFAULT_Y_AXIS_ID);
      const composedBarKeys = dataKeys.filter((key) => composedBarDataKeys?.includes(key));
      // A percent stack draws in fractions: its raw values say nothing about the
      // axis, which ends at the whole whatever the other axes hold.
      const holdsPercentStack = barStackExtents != null && composedBarKeys.length > 0;
      const barKeys = holdsPercentStack ? [] : composedBarKeys;
      const domainMax = usesDefaultOnly || holdsPercentStack ? yScaleDomainMax : undefined;
      const otherKeys = dataKeys.filter((key) => !barKeys.includes(key));
      // Analytics — RM-138: `ifOverflow: "extend"` and derived series widen the domain.
      return widenDomainForAnalytics(
        resolveBarAxisDomain(
          // All rows, as the axis holds still while a window pans over them.
          composedStacked ? stackRows : sourceData,
          barKeys,
          otherKeys,
          Boolean(composedStacked),
          areaStacker && areaStackOffset && stacksAreas
            ? resolveAreaStackYDomain(sourceData, dataKeys, areaStacker(stackRows), areaStackOffset)
            : resolveTimeSeriesYDomain(sourceData, dataKeys, domainMax),
        ),
        [...analyticsExtents, ...bandTargets],
        dataKeys,
      );
    },
    [
      analyticsExtents,
      areaStacker,
      areaStackOffset,
      bandTargets,
      barStackExtents,
      composedBarDataKeys,
      composedStacked,
      lines,
      yScaleDomainMax,
    ],
  );

  const skeletonData = useMemo(() => {
    const primaryKey = lines[0]?.dataKey ?? "value";
    if (data.length === 0) {
      return generateChartSkeletonData({ dataKey: primaryKey });
    }
    return generateChartSkeletonFromTarget(data, primaryKey);
  }, [data, lines]);

  // ONE reveal gate (#175) drives both the clip below and the phase timer, so
  // an in-view hold cannot lapse into "ready" off-screen and a replay also
  // replays after the reveal has settled. Only hand it a real element when a
  // caller actually opted in — `useInView` observes any non-null
  // `viewportRef.current` regardless of `revealOn`, so passing it
  // unconditionally would mount an `IntersectionObserver` for every default
  // `"mount"` chart (a behaviour change, and undefined in environments — like
  // this package's own jsdom unit tests — with no `IntersectionObserver`).
  const revealGate = useContainerRevealGate({ containerRef, replayOnClick, revealOn });
  // Hold the phase only when a clip reveal will actually render (mirrors
  // `useClipReveal` below); with no clip there is nothing to hold back.
  const holdReveal = revealGate.held && !staticPreview && animationDuration > 0 && data.length > 1;

  const {
    chartPhase,
    plotData,
    revealEpoch,
    concealEpoch,
    isLoaded,
    notifyLoadingPulseComplete,
    notifyRevealConcealComplete,
    notifyYDomainTweenComplete,
  } = useChartPhaseOrchestrator({
    animationDuration,
    chartStatus,
    revealSignature,
    skeletonData,
    holdReveal,
    replayEpoch: revealGate.replayEpoch,
    skipEnterReveal: staticPreview,
    targetData: data,
    yDomainTweenDuration,
  });

  useChartPhaseReport(chartPhase, onPhaseChange);

  // #352 — which axis kind are we actually drawing? An explicit `xScaleType`
  // is a contract (time data is bit-for-bit unaffected); with none, only an
  // all-non-Date dataset changes anything, and then it degrades to an ordinal
  // axis instead of a collapsed one. See `x-scale-mode.ts` for the encoding.
  const xScaleResolution = useMemo(
    () => resolveXScaleType({ data, xDataKey, xScaleType }),
    [data, xDataKey, xScaleType],
  );

  // The ordinal/extent source is the FULL dataset (or the skeleton when there is
  // no data yet), never the decimated or brushed slice — otherwise a category's
  // slot would move as the visible window changes.
  const encoderSource = data.length > 0 ? data : skeletonData;
  const { xAccessor, labelOf, xValueToPosition, xPositionToValue, xCategories } = useMemo(
    () =>
      buildXValueEncoder({
        data: encoderSource,
        type: xScaleResolution.type,
        xDataKey,
        locale,
        dateOptions,
      }),
    [encoderSource, xScaleResolution.type, xDataKey, locale, dateOptions],
  );

  const bisectDate = useDateBisector(xAccessor);

  const visiblePlotData = useMemo(() => {
    if (!xDomain) {
      return plotData;
    }
    return filterDataByXDomain(plotData, xDomain, xAccessor);
  }, [plotData, xDomain, xAccessor]);

  // A stack is laid out once, for every row of the data; a window shows only some.
  const composedRowIndexes = useMemo(() => {
    if (!(composedStacked && xDomain)) {
      return undefined;
    }
    const indexOf = new Map(plotData.map((row, index) => [row, index]));
    return visiblePlotData.map((row) => indexOf.get(row) ?? 0);
  }, [composedStacked, plotData, visiblePlotData, xDomain]);

  // F09: the container legend's "last visible point" values. The caller's
  // own rows (never the skeleton or the decimated slice) inside the visible
  // window, reported up only while a legend asks for them. `null` = no
  // window, so every row is visible and nothing needs filtering.
  const legendVisibleRows = useMemo(
    () => (onVisibleRowsChange && xDomain ? filterDataByXDomain(data, xDomain, xAccessor) : null),
    [onVisibleRowsChange, data, xDomain, xAccessor],
  );
  useLayoutEffect(() => {
    onVisibleRowsChange?.(legendVisibleRows);
  }, [onVisibleRowsChange, legendVisibleRows]);

  const hasComposedBars = (composedBarDataKeys?.length ?? 0) > 0;

  /** Slots along x — the brush's pinned count while brushing, else the rows. */
  const xSlotCount =
    xDomain && xDomainSlotCount != null ? xDomainSlotCount : visiblePlotData.length;

  // a-3: a column is a BAND, not a point. A point scale puts the first and
  // last data point ON the plot's two edges, so a bar centred there hangs half
  // its width outside — measured at 900 px on `DualAxisSpec`, 29.3 px off each
  // end, which also gave the page a 23 px horizontal scrollbar and printed the
  // axis ticks over the bar fill. Insetting the RANGE by half a band turns the
  // point scale into the band scale the columns need, and does it for every
  // mark at once: the line, the ticks, the grid and the hit targets all stay
  // on the same x they always shared with the bars. Zero without bars, so a
  // line- or area-only chart is byte-identical.
  // `insetBars` is the explicit opt-OUT on top of that always-correct default:
  // the inset ships on, and a caller that truly wants the overhanging point
  // scale back passes `insetBars={false}`.
  const insetComposedBars = hasComposedBars && composedBarInset;

  const columnWidth = useMemo(() => {
    if (xSlotCount < 2) {
      return 0;
    }
    // With bars the slot IS a band (`innerWidth / n`, the gap between two inset
    // centres while the bars fit their bands); without them it is the point-to-point gap.
    return insetComposedBars ? innerWidth / xSlotCount : innerWidth / (xSlotCount - 1);
  }, [insetComposedBars, innerWidth, xSlotCount]);

  /** Drawn width of one bar group, from the same layout maths `SeriesBar` draws with. */
  const barGroupWidth = useMemo(() => {
    const seriesCount = composedBarDataKeys?.length ?? 0;
    if (seriesCount === 0) {
      return 0;
    }
    const barWidth = computeSeriesBarWidth({
      columnWidth,
      composedBarGap,
      composedBarSize,
      composedMaxBarSize,
      dataLength: visiblePlotData.length,
      innerWidth,
      seriesCount,
      stacked: composedStacked,
    });
    return computeSeriesBarGroupWidth({
      barWidth,
      gap: composedBarGap,
      seriesCount,
      stacked: composedStacked,
    });
  }, [
    columnWidth,
    composedBarDataKeys,
    composedBarGap,
    composedBarSize,
    composedMaxBarSize,
    composedStacked,
    innerWidth,
    visiblePlotData.length,
  ]);

  // #513: a group wider than its band (`barSize`, dense grouped data) needs more
  // than half a band. Not circular: the band is `innerWidth / n`, never read back
  // from the inset range.
  const barBandInset = insetComposedBars
    ? computeSeriesBarInset({ innerWidth, slotCount: xSlotCount, groupWidth: barGroupWidth })
    : 0;

  const xScale = useMemo(() => {
    const minTime = xDomain
      ? xDomain[0].getTime()
      : (extent(plotData, (d) => xAccessor(d).getTime())[0] ?? 0);
    const dataMaxTime = xDomain
      ? xDomain[1].getTime()
      : (extent(plotData, (d) => xAccessor(d).getTime())[1] ?? minTime);
    // Analytics — RM-139: a forecast's horizon stays visible (time / linear x only).
    const maxTime = xDomain
      ? dataMaxTime
      : analyticsHorizonMax(analyticsHorizonX, xValueToPosition, dataMaxTime);

    return scaleTime({
      range: [barBandInset, innerWidth - barBandInset],
      domain: [minTime, maxTime],
    });
  }, [analyticsHorizonX, barBandInset, innerWidth, plotData, xAccessor, xDomain, xValueToPosition]);

  // When brushing, keep the full series for path rendering so edge fades stay
  // anchored to the viewport while the line pans through them. Y-domain and
  // interaction still use the filtered visible slice.
  const seriesSourceData = xDomain ? plotData : visiblePlotData;

  const renderData = useMemo(() => {
    const valueKeys = lines.map((line) => line.dataKey);
    return decimateTimeSeries(seriesSourceData, maxRenderPointsForWidth(innerWidth), valueKeys);
  }, [seriesSourceData, innerWidth, lines]);

  const yDomainSkeletonByAxis = useMemo(
    () =>
      computeYDomainsByAxis({
        lines,
        resolveDomain: (dataKeys) => resolveYDomain(skeletonData, dataKeys),
      }),
    [lines, resolveYDomain, skeletonData],
  );

  const yDomainTargetByAxis = useMemo(
    () =>
      computeYDomainsByAxis({
        lines,
        resolveDomain: (dataKeys) =>
          xDomain && !yDomainFromAllRows
            ? resolveYDomain(visiblePlotData, dataKeys, plotData)
            : resolveYDomain(data, dataKeys),
      }),
    [data, lines, plotData, resolveYDomain, visiblePlotData, xDomain, yDomainFromAllRows],
  );

  // RM-118 (validator FAIL 1a): a content signature of `hiddenKeys`, not the
  // Set reference itself — an interactive legend's toggle hands back a new
  // Set object on every click even when nothing else about the selection
  // changed, and `useAnimatedYDomains` only needs to re-tween when the
  // MEMBERSHIP actually differs. `""` (nothing hidden, or no toggleable
  // legend at all) is stable, so this never fires for a chart that never
  // toggles anything.
  const hiddenKeysSignature = useMemo(
    () => (hiddenKeys && hiddenKeys.size > 0 ? Array.from(hiddenKeys).sort().join(",") : ""),
    [hiddenKeys],
  );

  // #672: new data moves the value axis, a pan alone does not (unless opted in).
  // The rows' own signature tells the two apart when both change at once.
  const yDomainFollowsWindow = Boolean(xDomain) && !yDomainFromAllRows;
  const yDomainAllRowsByAxis = useMemo(
    () =>
      yDomainFollowsWindow
        ? computeYDomainsByAxis({
            lines,
            resolveDomain: (dataKeys) => resolveYDomain(data, dataKeys),
          })
        : yDomainTargetByAxis,
    [data, lines, resolveYDomain, yDomainFollowsWindow, yDomainTargetByAxis],
  );
  const rowsSignature = useMemo(() => {
    const [first] = data;
    const last = data.at(-1);
    const span = first && last ? `${xAccessor(first).getTime()}:${xAccessor(last).getTime()}` : "";
    return `${data.length}:${span}:${JSON.stringify(yDomainAllRowsByAxis)}`;
  }, [data, xAccessor, yDomainAllRowsByAxis]);

  const { animatedByAxis: animatedYDomainsByAxis, restingByAxis } = useAnimatedYDomainState({
    allRowsByAxis: yDomainAllRowsByAxis,
    chartPhase,
    dataSignature: rowsSignature,
    durationMs: yDomainTweenDuration,
    enabled: yDomainTween,
    hiddenKeysSignature,
    onSettled: notifyYDomainTweenComplete,
    skeletonByAxis: yDomainSkeletonByAxis,
    targetByAxis: yDomainTargetByAxis,
    tweenOnTargetChange: tweenYDomainOnXDomainChange && xDomain != null,
    windowSignature: xDomain ? `${xDomain[0].getTime()}:${xDomain[1].getTime()}` : "",
  });

  // RM-108: `YAxis domain` / `scale` requests, read off the direct children.
  // Applied AFTER the domain tween so pinned ends stay put while `"auto"` ends
  // keep animating; a log axis resolves from the data extent and never tweens
  // through zero.
  const valueAxisConfigs = useValueAxisConfigs(children, facet?.yDomain);
  const hasValueAxisConfigs = Object.keys(valueAxisConfigs).length > 0;
  const valueAxisData = xDomain && !yDomainFromAllRows ? visiblePlotData : data;
  const areaBandOf = useMemo(() => areaStacker?.(plotData), [areaStacker, plotData]);
  const facetStackExtent = useMemo(() => facetStackExtentOf?.(data), [data, facetStackExtentOf]);
  const facetStackLow = facetStackExtent?.[0];
  const facetStackHigh = facetStackExtent?.[1];
  useLayoutEffect(() => {
    if (!reportStackExtent || facetPanelKey === undefined) return undefined;
    if (facetStackLow === undefined || facetStackHigh === undefined) return undefined;
    reportStackExtent(facetPanelKey, [facetStackLow, facetStackHigh]);
    return () => reportStackExtent(facetPanelKey, null);
  }, [facetPanelKey, facetStackHigh, facetStackLow, reportStackExtent]);
  const valueAxesFor = useCallback(
    (autoDomainsByAxis: Record<string, [number, number]>) =>
      hasValueAxisConfigs
        ? applyValueAxisConfigs({
            autoDomainsByAxis,
            configs: valueAxisConfigs,
            data: withPositiveTargets(valueAxisData, bandTargets),
            // Stacked areas start at their baseline, so a log request is refused.
            extentOf: areaStacker
              ? (dataKeys) =>
                  areaStackValueExtent(
                    valueAxisData,
                    dataKeys,
                    areaStacker(valueAxisData === data ? data : plotData),
                  ) ?? [0, 0]
              : undefined,
            lines,
            // A ComposedChart with bars draws LENGTHS: every axis stays
            // zero-based and linear under any `domain`/`scale` request
            // (charts-honesty). Conservative — it also covers a line-only axis
            // beside the bars.
            lengthEncoding: hasComposedBars,
          })
        : null,
    [
      areaStacker,
      bandTargets,
      data,
      hasComposedBars,
      hasValueAxisConfigs,
      lines,
      plotData,
      valueAxisConfigs,
      valueAxisData,
    ],
  );
  const valueAxes = useMemo(
    () => valueAxesFor(animatedYDomainsByAxis),
    [animatedYDomainsByAxis, valueAxesFor],
  );
  useValueAxisWarnings(valueAxes?.warningsByAxis, data.length > 0);

  const yDomainsForScales = valueAxes?.domainsByAxis ?? animatedYDomainsByAxis;
  const scaleKindsByAxis = valueAxes?.scaleKindsByAxis;

  const yScales = useMemo(
    () =>
      buildYScalesFromDomains({
        domainsByAxis: yDomainsForScales,
        innerHeight,
        lines,
        scaleKindsByAxis,
      }),
    [yDomainsForScales, innerHeight, lines, scaleKindsByAxis],
  );

  const yScale = getPrimaryYScale(
    yScales,
    scaleLinear({ range: [innerHeight, 0], domain: [0, 100], nice: true }),
  );

  // #514: fit the margin to the labels the axis ends on, never to a tween's passing ones.
  const restingYScales = useMemo(() => {
    if (restingByAxis === animatedYDomainsByAxis) return yScales;
    const resting = valueAxesFor(restingByAxis);
    return buildYScalesFromDomains({
      domainsByAxis: resting?.domainsByAxis ?? restingByAxis,
      innerHeight,
      lines,
      scaleKindsByAxis: resting?.scaleKindsByAxis,
    });
  }, [animatedYDomainsByAxis, innerHeight, lines, restingByAxis, valueAxesFor, yScales]);
  useFitAxisLabels(axisLabelRoom, {
    children: childrenProp,
    defaultTicks: facet?.yTicks,
    height,
    innerHeight,
    measure: measureLabel,
    quantitativeX: xScaleResolution.type === "linear",
    width,
    yScale: getPrimaryYScale(restingYScales, yScale),
    yScales: restingYScales,
  });

  // Per-row x labels. In `time` mode these are formatted dates (with a text
  // fallback for an odd unparseable row); in `band`/`linear` mode they are the
  // caller's OWN x values, which is what makes those modes real categorical
  // support rather than a synthetic-date workaround (#352).
  const dateLabelInfo = useMemo(() => {
    const isTimeMode = xScaleResolution.type === "time";
    let invalidCount = 0;
    const labels = visiblePlotData.map((d) => {
      if (isTimeMode && isInvalidDate(xAccessor(d))) {
        invalidCount += 1;
      }
      return labelOf(d);
    });
    return { hasInvalid: invalidCount > 0, labels };
  }, [labelOf, visiblePlotData, xAccessor, xScaleResolution.type]);

  const dateLabels = dateLabelInfo.labels;

  // Dev-only, once-per-mount diagnostic (matches the DataTable #227 idiom).
  // Two distinct situations, two distinct messages:
  //   * `autoFellBack` — the caller passed no `xScale` and EVERY x value is
  //     categorical, so the chart silently switched to an ordinal axis. It
  //     renders correctly, but the caller should say so explicitly.
  //   * `hasInvalid` (time mode) — a MIXED dataset: the chart still anchors a
  //     real time domain on the good rows and prints the raw value for the bad
  //     ones, but those points sit at a degenerate x position.
  const warnedInvalidXRef = useRef(false);
  useEffect(() => {
    if (warnedInvalidXRef.current || process.env.NODE_ENV === "production") {
      return;
    }
    if (xScaleResolution.autoFellBack) {
      warnedInvalidXRef.current = true;
      console.warn(
        `[LineChart/AreaChart] xDataKey "${xDataKey}" holds no Date-coercible values, so the chart fell ` +
          'back to an ordinal (categorical) x-axis. Pass xScale="band" to make that explicit (or ' +
          'xScale="linear" for numeric x values).',
      );
      return;
    }
    if (dateLabelInfo.hasInvalid) {
      warnedInvalidXRef.current = true;
      console.warn(
        `[LineChart/AreaChart] xDataKey "${xDataKey}" contains a value that could not be parsed as a Date. ` +
          "The chart renders a text fallback for the affected point(s) instead of crashing, but their x " +
          'positions are degenerate. Pass xScale="band" for a categorical x-axis.',
      );
    }
  }, [dateLabelInfo.hasInvalid, xDataKey, xScaleResolution.autoFellBack]);

  const canInteract = isLoaded && isChartInteractionPhase(chartPhase);

  // ── Drill-down (#349) ────────────────────────────────────────────────────
  // Continuous families have no per-datapoint DOM element to hang a click on
  // (a `Line` is ONE path), so the pointer path reuses the bisector lookup the
  // tooltip already runs, and picks the closest SERIES by vertical distance.
  const activateDatapoint = useActivateDatapoint();
  const datapointsEnabled = useChartDatapointsEnabled();

  // Where a value sits on its axis: a stacked column's own outer edge, not its raw
  // value. In a percent stack the axis runs 0–1, so a raw 112 would put the
  // keyboard target far above the plot, where focus finds no mark (#610).
  const plottedValue = useCallback(
    (rowIndex: number, dataKey: string, value: number): number => {
      if (!(composedStacked && composedBarDataKeys?.includes(dataKey))) {
        // A stacked area's band edge (#664), or the value itself.
        const row = visiblePlotData[rowIndex];
        return row ? areaPlottedValue(areaBandOf, row, dataKey, value) : value;
      }
      const dataRow = composedRowIndexes?.[rowIndex] ?? rowIndex;
      const extent = barStackExtents?.get(dataRow)?.get(dataKey);
      return extent ? extent[1] : value + (composedStackOffsets?.get(dataRow)?.get(dataKey) ?? 0);
    },
    [
      areaBandOf,
      barStackExtents,
      composedBarDataKeys,
      composedRowIndexes,
      composedStacked,
      composedStackOffsets,
      visiblePlotData,
    ],
  );

  // A 100 % stack's axis counts in shares; its rows hold the raw values.
  const isShareOfStack = useCallback(
    (line: LineConfig) =>
      (barStackExtents != null && composedBarDataKeys?.includes(line.dataKey) === true) ||
      (areaStackOffset === "expand" && line.stacked !== false),
    [areaStackOffset, barStackExtents, composedBarDataKeys],
  );
  const seriesValueText = useSeriesValueText(children, lines, isShareOfStack);

  const buildTarget = useCallback(
    (rowIndex: number, seriesIndex: number): ChartDatapointTarget | null => {
      const row = visiblePlotData[rowIndex];
      const line = lines[seriesIndex];
      if (!(row && line)) {
        return null;
      }
      const value = row[line.dataKey];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return null;
      }
      const axisScale = yScales[normalizeYAxisId(line.yAxisId)] ?? yScale;
      const centerX = (xScale(xAccessor(row)) ?? 0) + margin.left;
      const centerY = (axisScale(plottedValue(rowIndex, line.dataKey, value)) ?? 0) + margin.top;
      // Widen to the full column so horizontal traversal is contiguous — a 2px
      // line stroke is not a usable hit target (#349 AC3).
      const width = Math.max(columnWidth, MIN_DATAPOINT_TARGET_SIZE);
      return {
        id: `${line.dataKey}:${rowIndex}`,
        index: rowIndex,
        seriesIndex,
        seriesKey: line.dataKey,
        seriesLabel: line.name ?? line.dataKey,
        datum: row,
        value,
        category: row[xDataKey] as string | number | Date | undefined,
        // The clamp below moves an end band off its point; hover stays on the point.
        pointX: centerX,
        // a-7: the band is centred on the point, so the first and last point
        // of a series would hang half a band outside the plot — clamp it back.
        rect: clampDatapointRectToPlot(
          padDatapointRect({
            x: centerX - width / 2,
            y: centerY - MIN_DATAPOINT_TARGET_SIZE / 2,
            width,
            height: MIN_DATAPOINT_TARGET_SIZE,
          }),
          { x: margin.left, width: innerWidth },
        ),
      };
    },
    [
      columnWidth,
      innerWidth,
      lines,
      margin.left,
      margin.top,
      plottedValue,
      visiblePlotData,
      xAccessor,
      xDataKey,
      xScale,
      yScale,
      yScales,
    ],
  );

  const datapointTargets = useMemo(() => {
    if (!datapointsEnabled) {
      return EMPTY_DATAPOINT_TARGETS;
    }
    const collected: ChartDatapointTarget[] = [];
    for (let seriesIndex = 0; seriesIndex < lines.length; seriesIndex++) {
      for (let rowIndex = 0; rowIndex < visiblePlotData.length; rowIndex++) {
        const target = buildTarget(rowIndex, seriesIndex);
        if (target) {
          collected.push(target);
        }
      }
    }
    return collected;
  }, [buildTarget, datapointsEnabled, lines.length, visiblePlotData.length]);

  useRegisterDatapointTargets("series", datapointTargets);

  // `onPartSelect`: the series drawn under the pointer, or `null` over empty plot.
  const partSelect = useChartPartSelect();
  const seriesAt = useCallback(
    (x: number, y: number, rowIndex: number, target: EventTarget): string | null => {
      const mark = target instanceof Element ? target.closest("[data-series-key]") : null;
      const markKey = mark?.getAttribute("data-series-key") ?? null;
      const isBand = areaStacked && (mark === null || mark.matches("path"));
      if (markKey !== null && !isBand) return markKey;
      if (isBand) {
        // A stacked band is drawn at running totals: ask the painted shapes. The event
        // target is not enough, because a band's edge line and its neighbour overlap.
        const bands =
          containerRef.current?.querySelectorAll<SVGPathElement>("path[data-series-key]");
        if (!bands || typeof DOMPoint !== "function") return markKey;
        // The edge line is centred on the band's boundary, so half of it lies outside the
        // band: look just below the pointer first, then at it, then just above.
        for (const dy of [STACK_EDGE_REACH, 0, -STACK_EDGE_REACH]) {
          const point = new DOMPoint(x, y + dy);
          const hit = [...bands].find((band) => band.isPointInFill?.(point));
          if (hit) return hit.getAttribute("data-series-key");
        }
        return markKey;
      }
      let best: string | null = null;
      let bestDistance = SERIES_HIT_RADIUS;
      for (const line of lines) {
        if (composedBarDataKeys?.includes(line.dataKey) || hiddenKeys?.has(line.dataKey)) continue;
        const axisScale = yScales[normalizeYAxisId(line.yAxisId)] ?? yScale;
        const pointAt = (index: number) => {
          const row = visiblePlotData[index];
          const value = row?.[line.dataKey];
          return row && typeof value === "number"
            ? { x: xScale(xAccessor(row)) ?? 0, y: axisScale(value) ?? 0 }
            : null;
        };
        const at = pointAt(rowIndex);
        if (!at) continue;
        for (const end of [pointAt(rowIndex - 1), at, pointAt(rowIndex + 1)]) {
          const distance = end ? distanceToSegment(x, y, at, end) : Number.POSITIVE_INFINITY;
          if (distance <= bestDistance) {
            bestDistance = distance;
            best = line.dataKey;
          }
        }
      }
      return best;
    },
    [
      areaStacked,
      composedBarDataKeys,
      containerRef,
      hiddenKeys,
      lines,
      visiblePlotData,
      xAccessor,
      xScale,
      yScale,
      yScales,
    ],
  );

  const handlePlotClick = useCallback(
    (
      { pointerX, pointerY, tooltip }: { tooltip: TooltipData; pointerX: number; pointerY: number },
      event: React.MouseEvent<SVGGElement>,
    ) => {
      if (!activateDatapoint) {
        return;
      }
      // Nearest series by vertical distance — on a multi-line chart the row is
      // shared, so y is the only thing that says WHICH series was clicked.
      let bestIndex = -1;
      let bestDistance = Number.POSITIVE_INFINITY;
      lines.forEach((line, seriesIndex) => {
        const y = tooltip.yPositions[line.dataKey];
        if (y == null) {
          return;
        }
        const distance = Math.abs(y - pointerY);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = seriesIndex;
        }
      });
      if (partSelect) {
        const hit = seriesAt(pointerX, pointerY, tooltip.index, event.target);
        if (hit !== null) {
          partSelect({ kind: "series", key: hit });
          return;
        }
      }
      const target = buildTarget(tooltip.index, bestIndex < 0 ? 0 : bestIndex);
      if (target) {
        // A click on the empty plot selects no series: it stays a datapoint click.
        activateDatapoint(target, event, "pointer", true);
      }
    },
    [activateDatapoint, buildTarget, lines, partSelect, seriesAt],
  );

  const { tooltipData, setTooltipData, interactionHandlers, interactionStyle } =
    useChartInteraction({
      bisectDate,
      canInteract,
      data: visiblePlotData,
      lines,
      margin,
      onPlotClick: activateDatapoint ? handlePlotClick : undefined,
      plottedValue,
      xAccessor,
      xScale,
      yScale,
      yScales,
    });

  // The zero line of each axis that carries bars, as in `BarChart`: drawn only
  // where zero is not the plot's own floor, so nowhere on an all-positive chart.
  const zeroLines = isLoadingChromePhase(chartPhase)
    ? []
    : Array.from(
        new Set(
          lines
            .filter((line) => composedBarDataKeys?.includes(line.dataKey))
            .map((line) => (yScales[normalizeYAxisId(line.yAxisId)] ?? yScale)(0) ?? innerHeight),
        ),
      ).filter((y) => y >= 0 && y < innerHeight);

  const defsChildren: ReactElement[] = [];
  const clipExcludedChildren: ReactElement[] = [];
  const preOverlayChildren: ReactElement[] = [];
  const postOverlayChildren: ReactElement[] = [];
  // RM-111: a `ChartAnnotations` child paints twice — ranges under everything,
  // notes and lines over the series (outside the reveal clip, so they never wipe in).
  const annotationBackChildren: ReactElement[] = [];
  const annotationFrontChildren: ReactElement[] = [];
  const yAxisTooltipHint = findYAxisTooltipHint(children);

  Children.forEach(children, (child, index) => {
    if (!isValidElement(child)) {
      return;
    }

    // RM-118: a toggled-off series paints nothing — its `Line`/`Area`/
    // `SeriesBar` child (identified the same way `lines` itself was built,
    // by `dataKey`) is dropped before any other classification below.
    const childDataKey = (child.props as { dataKey?: unknown } | null)?.dataKey;
    if (hiddenKeys?.size && typeof childDataKey === "string" && hiddenKeys.has(childDataKey)) {
      return;
    }
    // Analytics — RM-139: a `replace` window paints in place of its measure.
    if (typeof childDataKey === "string" && analyticsReplaced.has(childDataKey)) {
      return;
    }
    // #680: a band on a series that is not painted would shade up to nothing.
    const childName = getChartChildComponentName(child);
    if (
      isAreaBandOn(childName, child.props as object, hiddenKeys) ||
      isAreaBandOn(childName, child.props as object, analyticsReplaced)
    ) {
      return;
    }

    const annotationLayers = splitChartAnnotationsChild(child, index);
    if (annotationLayers) {
      annotationBackChildren.push(annotationLayers[0]);
      annotationFrontChildren.push(annotationLayers[1]);
      return;
    }

    const keyedChild = ensureChildKey(child, index);
    const resolvedChild = withYAxisTooltipHint(
      resolveChartChildElement(keyedChild),
      yAxisTooltipHint,
    );

    if (isGradientDefComponent(resolvedChild)) {
      defsChildren.push(resolvedChild);
    } else if (isPatternDefComponent(resolvedChild)) {
      preOverlayChildren.push(resolvedChild);
    } else if (isPostOverlayComponent(resolvedChild)) {
      postOverlayChildren.push(resolvedChild);
    } else if (isClipExcludedComponent(resolvedChild)) {
      clipExcludedChildren.push(resolvedChild);
    } else {
      preOverlayChildren.push(resolvedChild);
    }
  });

  const contextValue = useMemo(
    () => ({
      data: visiblePlotData,
      renderData,
      xScale,
      yScale,
      yScales,
      areaBandOf,
      width,
      height,
      innerWidth,
      innerHeight,
      margin,
      columnWidth,
      tooltipData,
      setTooltipData,
      containerRef,
      lines,
      chartPhase,
      chartStatus,
      loadingLabel,
      yDomainTweenDuration,
      yDomainSkeletonByAxis,
      yDomainTargetByAxis,
      isLoaded,
      animationDuration,
      animationEasing,
      enterTransition,
      revealEpoch,
      revealOn,
      replayOnClick,
      notifyLoadingPulseComplete,
      xAccessor,
      xValueToPosition,
      xPositionToValue,
      xCategories,
      xScaleType: xScaleResolution.type,
      dateLabels,
      xDomain,
      xDomainSlotCount,
      composedBarDataKeys,
      composedBarSize,
      composedMaxBarSize,
      composedBarGap,
      composedStacked,
      composedStackOffsets,
      composedRowIndexes,
      composedStackGap,
    }),
    [
      visiblePlotData,
      renderData,
      xScale,
      yScale,
      yScales,
      areaBandOf,
      width,
      height,
      innerWidth,
      innerHeight,
      margin,
      columnWidth,
      tooltipData,
      setTooltipData,
      containerRef,
      lines,
      chartPhase,
      chartStatus,
      loadingLabel,
      yDomainTweenDuration,
      yDomainSkeletonByAxis,
      yDomainTargetByAxis,
      isLoaded,
      animationDuration,
      animationEasing,
      enterTransition,
      revealEpoch,
      revealOn,
      replayOnClick,
      notifyLoadingPulseComplete,
      xAccessor,
      xValueToPosition,
      xPositionToValue,
      xCategories,
      xScaleResolution.type,
      dateLabels,
      xDomain,
      xDomainSlotCount,
      composedBarDataKeys,
      composedBarSize,
      composedMaxBarSize,
      composedBarGap,
      composedStacked,
      composedStackOffsets,
      composedRowIndexes,
      composedStackGap,
    ],
  );

  const useClipReveal =
    !staticPreview && renderData.length > 1 && innerWidth > 0 && animationDuration > 0;
  const isRevealAnimating = chartPhase === "revealing";
  const isRevealConcealing = chartPhase === "exitingReady" && animationDuration > 0;

  const effectiveEnterTransition: Transition =
    enterTransition ??
    ({
      ...DEFAULT_CHART_ENTER_TRANSITION,
      duration: animationDuration / 1000,
    } satisfies Transition);

  // #698: a window that leaves rows out draws the paths past the plot, so they
  // are clipped at its edges: a name beside the plot must not be crossed by its
  // own line. Bars keep the room they need beyond the inset they already have.
  const windowCutsRows = visiblePlotData.length < plotData.length;
  const clipsSeries = useClipReveal || (windowCutsRows && innerWidth > 0);
  const revealClipPadding = Math.ceil(
    Math.max(0, barGroupWidth / 2 - (windowCutsRows ? barBandInset : 0)),
  );

  const labelsVisible =
    chartPhase === "revealing" || chartPhase === "ready" || chartPhase === "exitingReady";
  const labelPlan = useMemo(() => {
    // RM-118: a toggled-off series paints no labels either. Filtered here, not
    // in the reserve, so the margin stays where it was and nothing shifts.
    const shown = (s: { dataKey: string }) => !hiddenKeys?.has(s.dataKey);
    const endSeries = labelReserve.endSeries.filter(shown);
    const valueSeries = labelRequests.series.filter((s) => s.valueLabels && shown(s));
    if (!labelsVisible || (endSeries.length === 0 && valueSeries.length === 0)) {
      return null;
    }
    const x = (row: Record<string, unknown>) => xScale(xAccessor(row)) ?? 0;
    const y = (value: number, request: { yAxisId: string | number | undefined }) => {
      const id =
        request.yAxisId == null || request.yAxisId === ""
          ? DEFAULT_Y_AXIS_ID
          : String(request.yAxisId);
      return (yScales[id] ?? yScale)(value) ?? 0;
    };
    return placeChartLabels({
      endSeries,
      valueSeries,
      data: visiblePlotData,
      x,
      y,
      exit: windowCutsRows
        ? (request) => {
            const exitY = lineExitY({
              rows: renderData,
              value: (row) => row[request.dataKey],
              x,
              y: (value) => y(value, request),
              curve: request.curve,
              nulls: request.nulls ?? containerNulls,
              edge: innerWidth,
            });
            // A line that left through the top or bottom is named at that corner.
            return exitY === null
              ? null
              : { x: innerWidth, y: Math.min(innerHeight, Math.max(0, exitY)) };
          }
        : undefined,
      measure: measureLabel,
      formatSet: (values, format) => makeValueSetFmt(locale, values, format, configCurrency),
      bounds: {
        x: 0,
        y: -margin.top + labelReserve.top,
        width: innerWidth + margin.right,
        height: innerHeight + margin.top - labelReserve.top + margin.bottom,
      },
    });
  }, [
    labelsVisible,
    labelRequests,
    labelReserve,
    hiddenKeys,
    visiblePlotData,
    renderData,
    windowCutsRows,
    containerNulls,
    xScale,
    xAccessor,
    yScales,
    yScale,
    measureLabel,
    locale,
    configCurrency,
    margin.top,
    margin.right,
    margin.bottom,
    innerWidth,
    innerHeight,
  ]);
  const unpaintedLabels =
    labelPlan?.dropped.map((d) => (d.kind === "end" ? d.text : `${d.dataKey}: ${d.text}`)) ?? [];
  // Annotations — RM-111: the labels placed above are obstacles for annotation text.
  const annotationObstacles = useMemo(() => placementRects(labelPlan?.placed), [labelPlan]);
  usePublishAnnotationObstacles("series-labels", annotationObstacles);

  // #352: the x values are neither Date-coercible NOR labellable (all null /
  // undefined / empty), so there is no time scale to draw with AND no category
  // to name — an ordinal axis would just be a row of blank ticks. Render the
  // library's own "nothing usable to show" panel instead — the same
  // `ChartFallback` `AutoChart` already uses for bad/empty data — so the honest
  // signal is visible on the page, not only in the dev console.
  // Categorical x values do NOT land here: they resolve to `band` and render a
  // real chart (see `resolveXScaleType`). Neither does a MIXED dataset, which
  // keeps a real time domain plus per-point fallback labels.
  if (xScaleResolution.unplottable) {
    return (
      <ChartFallback
        className="w-full"
        message={`xDataKey "${xDataKey}" has no plottable values — nothing to show.`}
        style={{ height }}
      />
    );
  }

  // #606: a legend toggle (RM-118) can hide every series and still fall
  // through to a normal render — `lines` above is already the hiddenKeys-
  // filtered Line/Area list, but a ComposedChart's bars are a SEPARATE key
  // set (`composedBarDataKeys`, filtered per-child below, not through
  // `lines`), so the "all hidden" check has to cover both rather than just
  // `lines.length === 0`, or hiding every Line/Area while a Bar stays visible
  // would blank the chart. `linesProp`/`composedBarDataKeys` (not the
  // filtered `lines`) give the FULL key set so a chart with no series at all
  // to begin with — a pre-existing, different case — is untouched.
  const allSeriesKeys = [...linesProp.map((line) => line.dataKey), ...(composedBarDataKeys ?? [])];
  const allSeriesHidden =
    allSeriesKeys.length > 0 &&
    hiddenKeys != null &&
    allSeriesKeys.every((key) => hiddenKeys.has(key));
  if (allSeriesHidden) {
    return (
      <ChartFallback
        className="w-full"
        message="Every series is hidden — select one in the legend to show the chart."
        style={{ height }}
      />
    );
  }

  const svg = (
    <svg aria-hidden="true" height={height} width={width}>
      <defs>
        {defsChildren}
        {useClipReveal ? (
          <ChartRevealClipView
            animating={isRevealAnimating || isRevealConcealing}
            clipPathId={clipPathId}
            enterTransition={effectiveEnterTransition}
            gate={revealGate}
            height={innerHeight + 20}
            mode={isRevealConcealing ? "conceal" : "reveal"}
            onComplete={isRevealConcealing ? notifyRevealConcealComplete : undefined}
            padding={revealClipPadding}
            revealEpoch={isRevealConcealing ? concealEpoch : revealEpoch}
            targetWidth={innerWidth}
          />
        ) : clipsSeries ? (
          <clipPath id={clipPathId}>
            <rect
              height={innerHeight + 20 + revealClipPadding * 2}
              width={innerWidth + revealClipPadding * 2}
              x={-revealClipPadding}
              y={-revealClipPadding}
            />
          </clipPath>
        ) : null}
      </defs>

      <rect fill="transparent" height={height} width={width} x={0} y={0} />

      <g
        {...interactionHandlers}
        style={interactionStyle}
        transform={`translate(${margin.left},${margin.top})`}
      >
        <rect fill="transparent" height={innerHeight} width={innerWidth} x={0} y={0} />

        {annotationBackChildren}
        {clipExcludedChildren}
        {zeroLines.map((y) => (
          <line
            key={y}
            stroke={chartCssVars.foregroundMuted}
            strokeWidth={0.8}
            x1={0}
            x2={innerWidth}
            y1={y}
            y2={y}
          />
        ))}
        {clipsSeries ? (
          <g clipPath={`url(#${clipPathId})`}>{preOverlayChildren}</g>
        ) : (
          preOverlayChildren
        )}
        {annotationFrontChildren}
        {postOverlayChildren}
        {/* RM-142: renders null unless selection gestures are enabled. */}
        <ChartSelectionGestureLayer margin={margin} xDataKey={xDataKey} />
        {labelPlan ? (
          <>
            <ValueLabels placements={labelPlan.placed.filter((p) => p.label.kind === "value")} />
            <SeriesEndLabels placements={labelPlan.placed.filter((p) => p.label.kind === "end")} />
          </>
        ) : null}
        {/* R4 (sitting 3): a visible container legend already shows this
            job's swatch+name row — see `legendVisible`'s doc above. */}
        {legendVisible ? null : <SeriesKeyRow items={labelReserve.keyLayout} top={-margin.top} />}
      </g>
    </svg>
  );
  const body = (
    <ChartSeriesKeyProvider value={labelReserve.keyItems}>
      <UnpaintedLabelsProvider store={unpaintedStore}>
        <ChartProvider value={contextValue}>
          {datapointsEnabled || isSelectionGestureEnabled(gestureProps) ? (
            // The keyboard layer must be a POSITIONED SIBLING of the aria-hidden
            // <svg>, never a child of it (axe `aria-hidden-focus`). The wrapper only
            // exists on the interactive path, so a chart without `onDatapointClick`
            // keeps byte-identical DOM.
            <div className="relative" style={{ width, height }}>
              {svg}
              <ChartDatapointLayer valueText={seriesValueText} />
              {/* RM-143/144: range bubbles, thumbs, keyboard rectangle; null when gestures are off. */}
              <ChartSelectionGestureHost />
            </div>
          ) : (
            svg
          )}
          {/* Labels the solver (or a mark) dropped, restated for AT — the category-axis precedent. */}
          <UnpaintedLabels extra={unpaintedLabels} store={unpaintedStore} />
        </ChartProvider>
      </UnpaintedLabelsProvider>
    </ChartSeriesKeyProvider>
  );
  // ChartMultiples — RM-120: synced hover through the existing shared-crosshair seam.
  const plot = facetHoverLinked ? (
    <ChartHoverLinkProvider
      hoverCategory={facet?.hoverCategory ?? null}
      onHoverCategory={facet?.onHoverCategory}
    >
      {body}
    </ChartHoverLinkProvider>
  ) : (
    body
  );
  // RM-142: a pass-through unless gestures AND a handler are set.
  return (
    <ChartSelectionGestureScope
      onSelectionIntent={gestureProps.onSelectionIntent}
      selectionConfirm={gestureProps.selectionConfirm}
      selectionField={gestureProps.selectionField}
      selectionGestures={gestureProps.selectionGestures}
      selectionHitRule={gestureProps.selectionHitRule}
      selectionToolbar={gestureProps.selectionToolbar}
    >
      {plot}
    </ChartSelectionGestureScope>
  );
});
