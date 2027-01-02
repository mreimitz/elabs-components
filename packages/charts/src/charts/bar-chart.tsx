"use client";

import { localPoint } from "@visx/event";
import type { ChartEditingProps } from "./annotations/chart-editing-context";
import { getChartChildComponentName } from "./chart-defs";
import { ChartParentSize } from "./chart-parent-size";
import { scaleBand, scaleLinear, type scaleTime } from "@visx/scale";
import type { Transition } from "motion/react";
import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  memo,
  type ReactElement,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn, mergeRefs } from "@elabs-ai/components-ui";
import { ChartFallback } from "./chart-fallback";
import { useChartFacetScope } from "./chart-config-context"; // ChartMultiples — RM-120
import { useFacetScopedChildren } from "../multiples/facet-scope"; // ChartMultiples — RM-120
import type { BarProps } from "./bar";
import {
  type CategoryAxisFit,
  type CategoryAxisPlacement,
  type CategoryAxisPlan,
  planCategoryAxis,
} from "./category-axis-plan";
import { splitChartAnnotationsChild } from "./annotations/chart-annotations";
import { type ChartAnnotation } from "./annotations/annotation-types";
import type { ChartAnalytic } from "./analytics/types"; // Analytics — RM-138
// Analytics — RM-138
import { useAnalyticsExtents, useAnalyticsReplacedKeys } from "./analytics/analytics-context";
import { widenDomainForAnalytics } from "./analytics/resolve-analytics"; // Analytics — RM-138
import { useAnnotatedChart } from "./annotations/with-chart-annotations";
import { useDefaultChartTooltip } from "./tooltip/default-chart-tooltip";
import { findBarTooltipHint, useSeriesValueText } from "./tooltip/series-value-text";
import { withYAxisTooltipHint } from "./time-series-chart-shell";
import {
  type ChartTooltipExtraRows,
  ChartTooltipExtraRowsContext,
} from "./tooltip/tooltip-extra-rows";
import { ChartA11yLabel, type ChartA11yProps, useChartA11yContainerProps } from "./chart-a11y";
// Labels — RM-110
import { useChartAutoSummary } from "./chart-a11y";
import {
  chartCssVars,
  type ChartColorBy,
  type ChartLegendEntry,
  type ChartPalette,
  ChartProvider,
  type LineConfig,
  type Margin,
  BAR_COLOR_BY_OPTIONS,
  resolveColorBy,
  resolvePalette,
  type TooltipData,
} from "./chart-context";
import { arrangeBarGroups, BarGroupLayer, isBarGroupHeaderRow } from "./bar-groups";
// Legend engine — RM-118
import { type ContainerLegendProp, useContainerLegend } from "./legend/use-container-legend";
import { findAxisValueFormat, legendWantsValues, sumLegendValue } from "./legend/legend-values";
import { ChartLegendHoverProvider, useSharedLegendHoveredKey } from "./legend/legend-hover";
import {
  type BarComparison,
  type BarComparisonLabel,
  BarColorKey,
  BarComparisonLabels,
  BarComparisonLayer,
  type BarLayerGeometry,
  type BarOverlay,
  BarOverlayLayer,
  BarTotalsLayer,
  BarTrackLayer,
  buildBarLegendItems,
  buildBarOverlayTooltipRows,
  collectOverlayExtent,
} from "./bar-overlays";
import {
  type BarSort,
  type BarStackBounds,
  type BarStacked,
  type BarStackOrder,
  applyPercentStackAxes,
  computeBarStackLayout,
  cumulativeStackOffsets,
  insetStackSegment,
  orderBarRows,
  resolveStackDomain,
  resolveStackMode,
  stackBounds,
  stackedValueExtent,
} from "./bar-stacking";
import type { ChartDatapointClickHandler, ChartDatapointLabel } from "./chart-datapoint";
import {
  ChartDatapointLayer,
  AutoChartDatapointProvider,
  useChartDatapointsEnabled,
} from "./chart-datapoint-layer";
import {
  isGradientDefComponent,
  isPatternDefComponent,
  isPostOverlayComponent,
} from "./chart-defs";
import {
  useChartEnterReveal,
  useChartPhaseReport,
  useContainerRevealGate,
  useValueAxisConfigs,
  useValueAxisWarnings,
} from "./cartesian-shell-hooks";
import { useChartFormatters, useColorByBoundaryFormat } from "./chart-formatters";
import { ChartLoadingAnnouncement, ChartLoadingLabel } from "./chart-loading-label";
import { type ChartSelectionProps, ChartSelectionProvider } from "./chart-selection";
import {
  ChartSelectionGestureHost,
  ChartSelectionGestureLayer,
  ChartSelectionGestureScope,
  useChartSelectionGesturesEnabled,
} from "./selection/chart-gesture-layer";
import type { ChartSelectionGestureProps } from "./selection/types";
import { useContainerSelection } from "./selection/container-selection";
import {
  type ChartPhase,
  type ChartStatus,
  DEFAULT_CHART_LIFECYCLE,
  resolveRestingChartPhase,
} from "./chart-phase";
import type { ChartRevealOn } from "./chart-reveal-clip";
import { generateCategoricalSkeletonData } from "./generate-chart-skeleton-data";
import { CHART_TOUCH_ACTION } from "./gestures/touch-action";
import { useScheduledTooltip } from "./use-scheduled-tooltip";
import { useTouchTooltip } from "./use-touch-tooltip";
import { useStableValue } from "./use-stable-value";
import { useTextMeasurerOf } from "./use-text-measurer";
import {
  applyValueAxisConfigs,
  buildYScalesForLines,
  buildYScalesFromDomains,
  DEFAULT_Y_AXIS_ID,
  getPrimaryYScale,
  getSeriesYScale,
  normalizeYAxisId,
  resolveValueAxis,
  wrapSingleYScale,
} from "./y-axis-scales";
import { computeYDomainsByAxis, niceYDomain } from "./y-domain-utils";
import {
  ChartPlotRoot,
  type ChartPlotHeight,
  DEFAULT_CHART_PLOT_HEIGHT,
  type Responsive,
} from "./chart-breakpoint";
// Category scrolling — RM-141
import { maxReadableCategories } from "./category-axis-plan";
import {
  CATEGORY_NAVIGATOR_GAP,
  CategoryNavigatorStrip,
  useCategoryStripThickness,
  useCategoryWindow,
} from "./navigator/category-window";
import { CategoryZoom } from "./gestures/category-zoom";
import type { ChartCategoryNavigatorProps, ChartNavigatorProps } from "./navigator/types";

export type BarOrientation = "vertical" | "horizontal";

// BarChart — RM-113: the richness vocabulary's public types, re-exported so
// the charts barrel's `bar-chart` line carries them to consumers.
export type {
  BarComparison,
  BarComparisonLabel,
  BarOverlay,
  BarRangeOverlay,
  BarValueOverlay,
} from "./bar-overlays";
export type { BarSort, BarSortDirection, BarStacked, BarStackOrder } from "./bar-stacking";
export type { ChartColorBy, ChartLegendEntry } from "./chart-context";
import type { ResolvedProps } from "@elabs-ai/components-ui/definition";
import { BAR_CHART } from "../definitions/bar-chart.definition";
import { useAxisLabelRoom, useFitAxisLabels } from "./axis-label-room";
import { type GrowableMargin, resolveCartesianMargin } from "./chart-margin";
import type { ChartStateGroupProps } from "./props/chart-state";
import type { FrameSizeGroupProps } from "./props/frame-size";
import type { LegendGroupProps } from "./props/legend";
import type { TooltipGroupProps } from "./props/tooltip";
import { useResolvedChartProps } from "./use-resolved-chart-props";

export interface BarChartProps
  extends
    ChartSelectionProps,
    ChartSelectionGestureProps,
    FrameSizeGroupProps,
    Pick<LegendGroupProps, "legend">,
    Pick<ChartStateGroupProps, "status"> {
  /** Data array - each item should have an x-axis key and numeric values */
  data: Record<string, unknown>[];
  /** Key in data for the categorical axis. Default: "name" */
  xDataKey?: string;
  /** Chart margins: one number for every side, or per side. Default: 40 on every side. */
  margin?: number | Partial<Margin>;
  /** Animation duration in milliseconds. Default: 1100 */
  animationDuration?: number;
  /** CSS easing for bar grow transitions. */
  animationEasing?: string;
  /** Motion enter transition (spring or cubic-bezier tween). */
  enterTransition?: Transition;
  /** Signature of motion URL state — triggers enter replay when it changes. */
  revealSignature?: string;
  /**
   * When the enter reveal is allowed to play (#175). `"mount"` (default) plays
   * as soon as the chart renders — no change from today. `"inView"` holds the
   * bars at their pre-enter state until this chart's own container scrolls to
   * 30% visible.
   */
  revealOn?: ChartRevealOn;
  /** Clicking the chart body replays the enter reveal (#175). Default `false`. */
  replayOnClick?: boolean;
  /** Aspect ratio as "width / height". Default: "2 / 1" */
  aspectRatio?: string;
  /**
   * The plot's own height (ADR 0039): px, or `{ aspect }` (width ÷ height),
   * optionally per breakpoint. Wins over `aspectRatio`, which stays an alias.
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  /** Additional class name for the container */
  className?: string;
  /** Loading vs ready — shows skeleton chrome + placeholder bars while `"loading"`. Default: `"ready"`. */
  status?: ChartStatus;
  /** Centered shimmer label while loading. */
  loadingLabel?: string;
  /** Gap between bar groups as a fraction of band width (0-1). Default: 0.2 */
  barGap?: number;
  /** Fixed bar width in pixels. If not set, bars auto-size to fill the band. */
  barWidth?: number;
  /** Bar chart orientation. Default: "vertical" */
  orientation?: BarOrientation;
  /**
   * Stack bars instead of grouping them. `true` stacks raw values;
   * `"percent"` normalises each category to 100 % (value axis 0–100 %, a
   * `YAxis` without its own format prints percent, `labels` prints
   * shares); `"diverging"` centres `divergingCenter` on the zero line with the
   * series declared before it growing left/down and those after it right/up
   * (Likert rows). Default: false
   */
  stacked?: BarStacked;
  /**
   * Gap between stacked bar segments in pixels, in every `stacked` mode. It
   * is cut out of the boundaries between segments only, half from each side,
   * so every stack still starts on the baseline and ends at its total. A
   * `Bar`'s own `stackGap` overrides it for that series. Default: 0
   */
  stackGap?: number;
  /** `stacked="diverging"`: the series straddling zero (e.g. `"Neutral"`). Unset: the series split in half. */
  divergingCenter?: string;
  /** Segment order inside each stack (`stacked`/`"percent"`). Default: `"data"` (declaration order). */
  stackOrder?: BarStackOrder;
  /** Print each stack's total just past its end. Default: false */
  showTotals?: boolean;
  /** Row order: by value (`"asc"`/`"desc"`, the stack total when stacked) or `{ by, dir }`. Default: `"none"`. */
  sort?: BarSort;
  /** Reverse the (sorted) row order. Default: false */
  reverse?: boolean;
  /**
   * Gather rows by this column: horizontal bars get a bold header row per
   * group, vertical columns a header above each group; groups are separated
   * by a hairline and keep their own (sorted) order.
   */
  groupBy?: string;
  /**
   * Colour each bar by another column through `resolvePalette` (six hues,
   * then the neutral ladder with a dev warning) and show a colour key.
   *
   * One key per chart (RM-118 R4): whenever this produces a non-empty
   * colour key, the `legend` container legend below YIELDS and renders
   * nothing — `colorBy`'s own key already covers the same job, and
   * `interactive: "toggle"` has no effect in that mode (there is no
   * container legend to press).
   */
  colorBy?: ChartColorBy;
  /**
   * Paint a track behind each bar to the axis maximum ("to 100 %"). `true` uses `--chart-mono-2`,
   * a mark-weight grey; `{ fill }` names another ink — a surface tone such as
   * `var(--chart-segment-background)` when the track should read as paper, not as data.
   * Default: false
   */
  track?: boolean | { fill?: string };
  /** Value markers and range spans drawn per bar on top of the series; listed in `legendItems`. */
  overlays?: BarOverlay[];
  /** A muted prior-period column behind each main column (the main column narrows to make room). */
  comparison?: BarComparison;
  /** Grey label beside each comparison pair. Default: `"none"`. */
  comparisonLabel?: BarComparisonLabel;
  /** Child components (Bar, Grid, ChartTooltip, etc.) */
  children: ReactNode;
  /** Reports reveal lifecycle for OG screenshots and loading orchestration. */
  onPhaseChange?: (phase: ChartPhase) => void;
  /**
   * Drill-down (#349). Fires when a bar is activated by pointer OR keyboard.
   * Setting it mounts a keyboard-operable target layer OUTSIDE the aria-hidden
   * SVG — one tab stop, arrow keys to traverse. Unset changes nothing.
   */
  onDatapointClick?: ChartDatapointClickHandler;
  /**
   * Put the datapoint's exact value on the clipboard when it is activated
   * — the recovery path for a compact axis label. Default `false`; a chart
   * with no interaction props still renders byte-identical DOM. A
   * consumer-supplied `onDatapointClick` always wins.
   */
  copyValueOnActivate?: boolean;
  /** Override the accessible name of each keyboard drill-down target (#349). */
  datapointLabel?: ChartDatapointLabel;
  /** Dev-warning threshold on the number of keyboard targets. Default 500 (#349). */
  maxInteractiveDatapoints?: number;
  /** Accessible name for the chart region (announces to AT on focus). */
  accessibleLabel?: ChartA11yProps["accessibleLabel"];
  /** Supplemental description read by AT (e.g. series names + value range). */
  accessibleDescription?: ChartA11yProps["accessibleDescription"];
  /**
   * Default fill for `Bar` children that don't set their own `fill`, via
   * `resolvePalette` (RM-018) over the series count — so, for example, nine
   * unfilled `Bar` series degrade to the neutral ladder with a dev warning
   * instead of nine bars painted identically. A `Bar` with an explicit `fill`
   * is never touched. Default: `"categorical"` (`resolvePalette`'s own
   * default) — but see `applyBarPalette`: it only ever assigns colours to
   * SERIES THAT WOULD OTHERWISE COLLIDE (2+ unfilled `Bar` children), so a
   * chart with a single unfilled `Bar` keeps today's `--chart-line-primary`.
   */
  palette?: ChartPalette;
  /**
   * Legend engine (RM-118): `true` or a config object mounts `ChartLegend`
   * beside the plot via `useContainerLegend`; `{ interactive: "toggle" }`
   * turns each item into a real `aria-pressed` button that hides a series
   * on grouped OR stacked bars — the value domain (`resolveBarValueDomain`,
   * always zero-based) recomputes from the VISIBLE series only, and the
   * hidden series' `<Bar>` never mounts, so it drops out of the datapoint
   * layer too. `interactive: "hover"` (default) dims the other series via
   * the existing `ChartLegendHoverProvider` seam `Bar` already reads.
   * Unset renders NOTHING new (R1). Yields to `colorBy`'s own key — see its
   * doc (R4, one key per chart).
   * `{ values: true }` prints each series' total over every row (the
   * `comparison` column's too; overlays show none), in the value axis' format
   * (plain numbers for a percent stack, or when the series sit on value axes
   * that format differently).
   */
  legend?: ContainerLegendProp;
}

/** Stable "nothing hidden" default so an unset `hiddenKeys` never allocates. */
const EMPTY_HIDDEN_KEYS: ReadonlySet<string> = new Set();

/** `ChartLegendHoverProvider` needs a stable `onHoverChange` — bars never originate hover themselves. */
function noopLegendHoverChange(): void {
  /* Bar dimming is driven one-way, from the container legend down — bars never call this back. */
}

/** Shared "is this child a `<Bar>`" predicate — component name OR a `dataKey` prop. */
function isBarChild(child: ReactNode): child is ReactElement<BarProps> {
  if (!isValidElement(child)) {
    return false;
  }
  const componentName = getChartChildComponentName(child);
  const props = child.props as BarProps | undefined;
  return (
    componentName === "Bar" || Boolean(props && typeof props.dataKey === "string" && props.dataKey)
  );
}

// Extract bar configs from children synchronously
function extractBarConfigs(children: ReactNode): LineConfig[] {
  const configs: LineConfig[] = [];

  Children.forEach(children, (child) => {
    if (!isBarChild(child)) {
      return;
    }
    const props = child.props;

    if (props.dataKey) {
      // Use stroke for tooltip dot color if provided, otherwise fall back to fill
      // This allows gradient/pattern fills to have a solid dot color
      const dotColor = props.stroke || props.fill || "var(--chart-line-primary)";
      configs.push({
        dataKey: props.dataKey,
        name: props.name,
        stroke: dotColor,
        strokeWidth: 0,
        yAxisId: props.yAxisId,
        ...(props.fillStyle === "hatch" ? { legendMarker: "hollow" as const } : {}),
      });
    }
  });

  return configs;
}

/**
 * RM-164: the `stackGap` of each `Bar` that sets its own (it wins over the
 * chart's), so the tooltip anchors on the segment ends the bars draw. A plain
 * record, not a Map, so `useStableValue` can compare it by content.
 */
function extractBarStackGaps(children: ReactNode): Readonly<Record<string, number>> {
  const gaps: Record<string, number> = {};
  Children.forEach(children, (child) => {
    if (isBarChild(child) && child.props.dataKey && child.props.stackGap !== undefined) {
      gaps[child.props.dataKey] = child.props.stackGap;
    }
  });
  return gaps;
}

/**
 * The `groupGap` of each `Bar` that sets its own, so pointer hit-testing
 * finds a grouped bar where `Bar` paints it (default 4 px, as `Bar` uses).
 */
function extractBarGroupGaps(children: ReactNode): Readonly<Record<string, number>> {
  const gaps: Record<string, number> = {};
  Children.forEach(children, (child) => {
    if (isBarChild(child) && child.props.dataKey && child.props.groupGap !== undefined) {
      gaps[child.props.dataKey] = child.props.groupGap;
    }
  });
  return gaps;
}

/**
 * The LOWER edge column of each mark that floats (`lowerKey`, a waterfall
 * step): its `dataKey` holds only the upper edge, so without this the value
 * domain never sees how far down the bar reaches. Internal: `Bar` always
 * starts at zero and has no such prop.
 */
function extractBarLowerKeys(children: ReactNode): Readonly<Record<string, string>> {
  const keys: Record<string, string> = {};
  Children.forEach(children, (child) => {
    if (!isBarChild(child)) {
      return;
    }
    const { dataKey, lowerKey } = child.props as BarProps & { lowerKey?: string };
    if (lowerKey) {
      keys[dataKey] = lowerKey;
    }
  });
  return keys;
}

/** Default gap between the bars of one group — `Bar`'s own `groupGap` default. */
const DEFAULT_BAR_GROUP_GAP = 4;

/**
 * Assign a default `fill` (RM-027) to `Bar` children that don't set their
 * own, via `resolvePalette`. Only ever touches series that would otherwise
 * COLLIDE — a single unfilled `Bar` keeps the pre-RM-027
 * `--chart-line-primary` default untouched, so this is a no-op for the
 * overwhelmingly common one-series chart. `explicit` mirrors whether THIS
 * BarChart's caller passed `palette` — omitting it is what lets a naive
 * multi-series chart (no `palette`, no per-`Bar` `fill`) hit the soft-cap
 * warning automatically once it grows past six series.
 */
function applyBarPalette(children: ReactNode, palette: ChartPalette | undefined): ReactNode {
  const unfilledCount = Children.toArray(children).filter(
    (child) => isBarChild(child) && child.props.fill === undefined,
  ).length;
  if (unfilledCount < 2) {
    return children;
  }

  const colors = resolvePalette(palette, unfilledCount, { explicit: palette !== undefined });
  let colorIndex = 0;
  return Children.map(children, (child) => {
    if (!isBarChild(child) || child.props.fill !== undefined) {
      return child;
    }
    const color = colors[colorIndex];
    colorIndex += 1;
    return cloneElement(child, { fill: color });
  });
}

/** Each side of the band a main column gives up to its `comparison` column (RM-113). */
const COMPARISON_CROSS_INSET = 0.2;

/** Every bar of a 100 % stack is a share of it. */
const everySeries = () => true;

/**
 * `stacked="percent"` (RM-113): a direct `YAxis` child that set no format of
 * its own prints percent (`applyPercentStackAxes`, shared with `ComposedChart`),
 * and the tooltip keeps plain numbers: its rows are the raw values.
 */
function applyPercentAxisFormat(children: ReactNode, percent: boolean): ReactNode {
  return percent ? applyPercentStackAxes(children, { tooltipNumbers: true }) : children;
}

/**
 * Whether the zero baseline hairline (RM-027) should draw, gathered from
 * every `Bar` child's `zeroLine` prop: any `true` forces it on, any `false`
 * (with no `true`) forces it off, and no opinion at all leaves it to the
 * caller — `undefined` means "auto", decided from the data by `ChartCore`.
 */
function extractZeroLineSetting(children: ReactNode): boolean | undefined {
  let hasForceOn = false;
  let hasForceOff = false;
  Children.forEach(children, (child) => {
    if (!isBarChild(child)) {
      return;
    }
    if (child.props.zeroLine === true) {
      hasForceOn = true;
    } else if (child.props.zeroLine === false) {
      hasForceOff = true;
    }
  });
  if (hasForceOn) {
    return true;
  }
  if (hasForceOff) {
    return false;
  }
  return undefined;
}

/**
 * How far the categorical axis may push into the plot, per placement. Bottom is
 * one tilted line of `text-meta` plus its padding; left is a gutter wide enough
 * for a real word rather than the two characters the old hardcoded 40px allowed.
 */
const MAX_CATEGORY_AXIS_EXTENT_BOTTOM = 72;
const MAX_CATEGORY_AXIS_EXTENT_LEFT = 112;

/** The plot never shrinks below this on the axis the labels grow into. */
const MIN_PLOT_EXTENT = 48;

/**
 * Absolute floor for the plot box once the margins have been squeezed. Smaller
 * than `MIN_PLOT_EXTENT` on purpose: that one is a budget the axis must plan
 * within, this one is the last line of defence against a negative plot.
 */
const MIN_PLOT_EXTENT_HARD = 24;

/**
 * Squeeze a margin pair so the plot between them keeps a positive size.
 *
 * The margins are a fixed 40px on every side, which is correct for a card and
 * impossible for a 140×70 box: `height - top - bottom` goes NEGATIVE, every
 * `<rect>` gets an invalid height, and the chart paints nothing at all — not a
 * hidden axis, a blank chart. The pair is scaled proportionally rather than
 * clipped so the plot stays centred, and the common case (the margins already
 * fit) returns the caller's own numbers untouched.
 */
function fitMarginPair(start: number, end: number, extent: number): [number, number] {
  const available = extent - MIN_PLOT_EXTENT_HARD;
  const total = start + end;
  if (!Number.isFinite(extent) || extent <= 0 || total <= available) {
    return [start, end];
  }
  if (available <= 0) {
    return [0, 0];
  }
  const scale = available / total;
  return [Math.floor(start * scale), Math.floor(end * scale)];
}

/** {@link fitMarginPair} on both axes. */
function fitMarginToBox(margin: Margin, width: number, height: number): Margin {
  const [left, right] = fitMarginPair(margin.left, margin.right, width);
  const [top, bottom] = fitMarginPair(margin.top, margin.bottom, height);
  return { top, right, bottom, left };
}

/**
 * The value-axis domain for a bar chart (RM-027: diverging bars), given the
 * highest and lowest value present (`min` is 0 whenever nothing is negative).
 *
 * `min >= 0` reproduces the PRE-RM-027 domain exactly — `[0, (max || 100) *
 * 1.1]`, the same "no data defaults to a 100 domain" fallback the chart has
 * always used — so every all-positive chart's geometry is byte-identical to
 * before. Only once a negative value is present does the domain extend below
 * 0, padded by the same 10% headroom the positive side already had.
 */
function resolveBarValueDomain(max: number, min: number): [number, number] {
  if (min >= 0) {
    return [0, (max || 100) * 1.1];
  }
  const domainMax = max > 0 ? max * 1.1 : 0;
  return [min * 1.1, domainMax];
}

/**
 * The signed `[min, max]` of bars that do not stack, zero-including: every
 * `dataKeys` value, and the lower edge of a mark that floats (`lowerKeys`).
 */
function barValueExtent(
  data: readonly Record<string, unknown>[],
  dataKeys: readonly string[],
  lowerKeys: Readonly<Record<string, string>>,
): [number, number] {
  const columns = dataKeys.flatMap((key) => {
    const lower = lowerKeys[key];
    return lower === undefined ? [key] : [key, lower];
  });
  let max = 0;
  let min = 0;
  for (const d of data) {
    for (const column of columns) {
      const value = d[column];
      if (typeof value === "number") {
        if (value > max) {
          max = value;
        }
        if (value < min) {
          min = value;
        }
      }
    }
  }
  return [min, max];
}

/**
 * One value axis' bar domain: the signed extent of `dataKeys`, zero-based
 * (RM-027) — of their row SUMS when `stacked`, or the stack runs off the plot.
 */
function resolveBarAxisDomain(
  data: Record<string, unknown>[],
  dataKeys: string[],
  stacked: boolean,
  lowerKeys: Readonly<Record<string, string>>,
): [number, number] {
  const [min, max] = stacked
    ? stackedValueExtent(data, dataKeys)
    : barValueExtent(data, dataKeys, lowerKeys);
  return resolveBarValueDomain(max, min);
}

interface CategoryAxisChildConfig {
  placement: CategoryAxisPlacement;
  fit?: CategoryAxisFit;
  maxLabels?: number;
  showAllLabels?: boolean;
  /** `BarYAxis maxWidth`: the caller's cap on the left gutter, replacing the default. */
  maxWidth?: number;
}

/**
 * Find the categorical-axis child so the chart can RESERVE the space it needs
 * before the axis renders. Same direct-children scan as `extractBarConfigs`, and
 * with the same known limit: an axis inside a fragment is invisible here. That
 * degrades rather than breaks — the axis computes its own plan against the
 * ungrown margin, so labels still fit, the margin just doesn't grow.
 */
function extractCategoryAxisConfig(children: ReactNode): CategoryAxisChildConfig | null {
  const configs: CategoryAxisChildConfig[] = [];

  Children.forEach(children, (child) => {
    if (!isValidElement(child)) {
      return;
    }

    const componentName = getChartChildComponentName(child);

    let placement: CategoryAxisPlacement | null = null;
    if (componentName === "BarXAxis") {
      placement = "bottom";
    } else if (componentName === "BarYAxis") {
      placement = "left";
    }
    if (!placement) {
      return;
    }

    const props = child.props as CategoryAxisChildConfig | undefined;
    configs.push({
      placement,
      fit: props?.fit,
      maxLabels: props?.maxLabels,
      showAllLabels: props?.showAllLabels,
      maxWidth: placement === "left" ? props?.maxWidth : undefined,
    });
  });

  return configs[0] ?? null;
}

/** Grow the margin on the side the labels live, never shrink what the caller set. */
function reserveCategoryAxisMargin(
  base: Margin,
  config: CategoryAxisChildConfig | null,
  plan: CategoryAxisPlan | undefined,
): Margin {
  const required = plan?.requiredExtentPx ?? 0;
  if (!config || required <= 0) {
    return base;
  }
  return config.placement === "left"
    ? { ...base, left: Math.max(base.left, required) }
    : { ...base, bottom: Math.max(base.bottom, required) };
}

interface ChartInnerProps {
  width: number;
  height: number;
  data: Record<string, unknown>[];
  xDataKey: string;
  margin: GrowableMargin;
  animationDuration: number;
  animationEasing: string;
  enterTransition?: Transition;
  revealSignature?: string;
  revealOn?: ChartRevealOn;
  replayOnClick?: boolean;
  barGap: number;
  barWidthProp?: number;
  orientation: BarOrientation;
  stacked: BarStacked;
  stackGap: number;
  divergingCenter?: string;
  stackOrder: BarStackOrder;
  showTotals: boolean;
  sort: BarSort;
  reverse: boolean;
  groupBy?: string;
  colorBy?: ChartColorBy;
  track: boolean | { fill?: string };
  overlays?: BarOverlay[];
  comparison?: BarComparison;
  comparisonLabel: BarComparisonLabel;
  children: ReactNode;
  containerRef: React.RefObject<HTMLDivElement | null>;
  chartStatus: ChartStatus;
  loadingLabel?: string;
  onDatapointClick?: ChartDatapointClickHandler;
  /**
   * Put the datapoint's exact value on the clipboard when it is activated
   * — the recovery path for a compact axis label. Default `false`; a chart
   * with no interaction props still renders byte-identical DOM. A
   * consumer-supplied `onDatapointClick` always wins.
   */
  copyValueOnActivate?: boolean;
  datapointLabel?: ChartDatapointLabel;
  maxInteractiveDatapoints?: number;
  onPhaseChange?: (phase: ChartPhase) => void;
  palette?: ChartPalette;
  /** Toggled-off series keys (RM-118) — see `BarChartProps.legend`'s doc. */
  hiddenKeys?: ReadonlySet<string>;
  /** The legend item currently hovered or keyboard-focused (RM-118) — dims every other series via `ChartLegendHoverProvider`. */
  legendHoveredKey?: string | null;
  /** Category scrolling — RM-141: the container's navigator props, whole. */
  navigator?: ChartNavigatorProps;
}

function ChartInner(props: ChartInnerProps) {
  const {
    width,
    height,
    copyValueOnActivate,
    onDatapointClick,
    datapointLabel,
    maxInteractiveDatapoints,
  } = props;
  if (width < 10 || height < 10) {
    return null;
  }
  const core = <ChartCore {...props} />;
  // The provider sits ABOVE the chart body so `Bar` can publish its own bar
  // geometry as keyboard targets (#349). Its own `disabled` default makes it
  // a no-op with neither `onDatapointClick` nor `copyValueOnActivate` set.
  return (
    <AutoChartDatapointProvider
      datapointLabel={datapointLabel}
      maxInteractiveDatapoints={maxInteractiveDatapoints}
      copyValueOnActivate={copyValueOnActivate}
      onDatapointClick={onDatapointClick}
    >
      {core}
    </AutoChartDatapointProvider>
  );
}

const ChartCore = memo(function ChartCore({
  width,
  height,
  data: dataProp,
  xDataKey,
  margin: marginProp,
  animationDuration,
  animationEasing,
  enterTransition,
  revealSignature = "",
  revealOn = "mount",
  replayOnClick = false,
  barGap,
  barWidthProp,
  orientation,
  stacked,
  stackGap,
  divergingCenter,
  stackOrder,
  showTotals,
  sort,
  reverse,
  groupBy,
  colorBy,
  track,
  overlays,
  comparison,
  comparisonLabel,
  children: childrenProp,
  containerRef,
  chartStatus,
  loadingLabel,
  onPhaseChange,
  palette,
  hiddenKeys = EMPTY_HIDDEN_KEYS,
  legendHoveredKey = null,
  navigator,
}: ChartInnerProps) {
  const { tooltipData, setTooltipData, scheduleTooltip, commitTooltipNow, clearTooltip } =
    useScheduledTooltip<TooltipData>();
  const hoveredBarIndex = tooltipData?.index ?? null;

  const isHorizontal = orientation === "horizontal";
  const isLoadingStatus = chartStatus === "loading";

  // Default-fill assignment (RM-027) for `Bar` children that don't set their
  // own `fill` — a no-op unless 2+ series would otherwise collide on the same
  // default colour. Every other extraction below reads FROM this, so a
  // resolved default reaches the tooltip dot colour, the axis and the plot
  // alike.
  // RM-113: the stack layout mode. Every mode draws from `stackLayout`; a
  // "rich" chart (ordered, totalled, percent or diverging stack, overlays,
  // comparison, track) also puts everything on ONE value scale and draws
  // square segments.
  const stackMode = resolveStackMode(stacked);
  const richLayout =
    Boolean(stackMode && (stackMode !== "stacked" || stackOrder !== "data" || showTotals)) ||
    Boolean(overlays && overlays.length > 0) ||
    Boolean(comparison) ||
    Boolean(track);
  // ChartMultiples — RM-120: a facet panel's value ticks / axis visibility (no baseline on bars).
  const facet = useChartFacetScope();
  const scopedChildren = useFacetScopedChildren(childrenProp, { baseline: false });
  const children = useMemo(
    () => applyPercentAxisFormat(applyBarPalette(scopedChildren, palette), stackMode === "percent"),
    [scopedChildren, palette, stackMode],
  );

  // Extract bar configs synchronously from children. `children` gets a new
  // identity from React on every parent render even when nothing relevant
  // changed; `useStableValue` collapses the extracted result back to its
  // previous reference when the content is unchanged, so `contextValue`
  // below (and the scales it drives) don't rebuild on an unrelated re-render.
  const allLines = useStableValue(useMemo(() => extractBarConfigs(children), [children]));
  const barStackGaps = useStableValue(useMemo(() => extractBarStackGaps(children), [children]));
  const barLowerKeys = useStableValue(useMemo(() => extractBarLowerKeys(children), [children]));
  const barGroupGaps = useStableValue(useMemo(() => extractBarGroupGaps(children), [children]));
  // RM-118 toggle: every calculation BELOW this point (row order, stack
  // layout, the value domain, per-axis scales, tooltip positions and the
  // context `lines` `Bar` itself reads for its own `seriesIndex`) reads
  // `lines` — reassigned here to the VISIBLE subset so the whole pipeline
  // recomputes from the visible series only with no further touch points.
  // `legendItems` below is the one deliberate exception: it reads
  // `allLines` so a toggled-off series stays listed (struck through, still
  // pressable) rather than disappearing from its own legend.
  const lines = useStableValue(
    useMemo(
      () =>
        hiddenKeys.size === 0 ? allLines : allLines.filter((line) => !hiddenKeys.has(line.dataKey)),
      [allLines, hiddenKeys],
    ),
  );
  const zeroLineSetting = useStableValue(
    useMemo(() => extractZeroLineSetting(children), [children]),
  );

  // While loading, render layout-shaped placeholder categories/bars instead of
  // the (likely empty) real data — mirrors the chart dataKeys so the
  // user-supplied Bar/Grid/BarXAxis children keep rendering unmodified.
  const baseData = useMemo(() => {
    if (!isLoadingStatus) {
      return dataProp;
    }
    const dataKeys = lines.map((line) => line.dataKey);
    return generateCategoricalSkeletonData({
      categoryCount: dataProp.length || undefined,
      categoryKey: xDataKey,
      dataKeys: dataKeys.length > 0 ? dataKeys : undefined,
    });
  }, [dataProp, isLoadingStatus, lines, xDataKey]);

  // RM-113: `sort` / `reverse`, then `groupBy` (horizontal bars get one
  // header row per group). Neither set returns `baseData` itself.
  const data = useMemo(() => {
    if (isLoadingStatus) {
      return baseData;
    }
    const ordered = orderBarRows(baseData, {
      sort,
      reverse,
      keys: lines.map((line) => line.dataKey),
      stacked: Boolean(stackMode),
    }) as Record<string, unknown>[];
    return groupBy ? arrangeBarGroups(ordered, groupBy, xDataKey, isHorizontal) : ordered;
  }, [baseData, groupBy, isHorizontal, isLoadingStatus, lines, reverse, sort, stackMode, xDataKey]);

  const stackLayout = useMemo(
    () =>
      stackMode
        ? computeBarStackLayout({
            data,
            keys: lines.map((line) => line.dataKey),
            mode: stackMode,
            stackOrder,
            divergingCenter,
          })
        : null,
    [data, divergingCenter, lines, stackMode, stackOrder],
  );

  const formatBoundary = useColorByBoundaryFormat();
  const colorResolution = useMemo(
    () =>
      colorBy && !isLoadingStatus
        ? resolveColorBy(
            data.filter((row) => !isBarGroupHeaderRow(row)),
            colorBy,
            { ...BAR_COLOR_BY_OPTIONS, formatBoundary },
          )
        : null,
    [colorBy, data, formatBoundary, isLoadingStatus],
  );

  const legendItems = useMemo(
    () =>
      buildBarLegendItems({
        lines: allLines,
        colorKey: colorResolution?.items,
        comparison,
        overlays,
      }),
    [allLines, colorResolution, comparison, overlays],
  );

  // The margins the caller asked for, squeezed to whatever box the chart was
  // actually given. Below ~110px of height the fixed 40/40 pair alone exceeds
  // the container and the plot inverts, so this runs before anything reads a
  // margin. At every ordinary size it is the identity.
  // #514: `axisLabelRoom` has the sides widened for value-axis labels first;
  // `useFitAxisLabels` below settles it once the value scales exist.
  const axisLabelRoom = useAxisLabelRoom(marginProp, width);
  const fittedMargin = fitMarginToBox(axisLabelRoom.margin, width, height);
  // The readable-category count reads the margin from before that, so it never
  // depends on the labels of a value axis that fits itself to those categories.
  const readableMargin = fitMarginToBox(marginProp, width, height);

  // Category scrolling — RM-141. With the strip on, the plot shows the window
  // `[start, end)` only: the band scale below is built for that slice, every
  // other row stays in `data` (honesty gate, table flip, datapoint indices)
  // and the trim cascade no longer has to squeeze every category in. The
  // `"auto"` count is the most categories a READABLE band allows along the
  // category axis. Horizontal bars carry a vertical strip in the right margin.
  const { measure, lineHeightPx } = useTextMeasurerOf(containerRef);
  const categoryWindow = useCategoryWindow(
    navigator,
    data.length,
    maxReadableCategories(
      isHorizontal
        ? height - readableMargin.top - readableMargin.bottom
        : width - readableMargin.left - readableMargin.right,
      isHorizontal ? "left" : "bottom",
      lineHeightPx,
    ),
    { gestures: !isHorizontal },
  );
  // The strip mounts only while `active`; a pinch zoom slices the same window
  // with no strip (`categoryWindow.zoomed`). Vertical bars only: horizontal
  // bars keep their categories on the y axis, where a pinch is the page's.
  const windowActive = categoryWindow.active && !isLoadingStatus;
  const zoomOn = !isHorizontal && !isLoadingStatus;
  const windowSliced =
    windowActive ||
    ((zoomOn || (categoryWindow.held && !isLoadingStatus)) && categoryWindow.zoomed);
  const windowStart = windowSliced ? categoryWindow.start : 0;
  const windowEnd = windowSliced ? categoryWindow.end : data.length;
  const stripThickness = useCategoryStripThickness(categoryWindow);
  const baseMargin =
    windowActive && isHorizontal
      ? { ...fittedMargin, right: fittedMargin.right + stripThickness + CATEGORY_NAVIGATOR_GAP }
      : fittedMargin;
  const windowRows = useMemo(
    () =>
      windowStart === 0 && windowEnd === data.length ? data : data.slice(windowStart, windowEnd),
    [data, windowEnd, windowStart],
  );
  // `windowDomain="visible"` refits the value axis to the window; `"all"`
  // (default) keeps the full data's domain so the axis holds still.
  const domainData = windowSliced && categoryWindow.windowDomain === "visible" ? windowRows : data;

  // Plot extents BEFORE the categorical axis reserves its space. Only the
  // category scale reads these; see the acyclicity note below for why that is
  // exact rather than approximate.
  const baseInnerWidth = width - baseMargin.left - baseMargin.right;
  const baseInnerHeight = height - baseMargin.top - baseMargin.bottom;

  // Category accessor function - returns string for categorical scale
  const { shortDateFmt } = useChartFormatters();
  const categoryAccessor = useCallback(
    (d: Record<string, unknown>): string => {
      const value = d[xDataKey];
      if (value instanceof Date) {
        return shortDateFmt.format(value);
      }
      return String(value ?? "");
    },
    [xDataKey, shortDateFmt],
  );

  // For compatibility with ChartContext, provide a Date-based xAccessor
  const xAccessorDate = useCallback(
    (d: Record<string, unknown>): Date => {
      const value = d[xDataKey];
      if (value instanceof Date) {
        return value;
      }
      return new Date();
    },
    [xDataKey],
  );

  // Category scale (band) - for the categorical axis
  const categoryScale = useMemo(() => {
    const domain = windowRows.map((d) => categoryAccessor(d));
    const range: [number, number] = isHorizontal ? [0, baseInnerHeight] : [0, baseInnerWidth];
    return scaleBand<string>({
      range,
      domain,
      padding: barGap,
    });
  }, [baseInnerWidth, baseInnerHeight, windowRows, categoryAccessor, barGap, isHorizontal]);

  // Band width for bars - use prop if provided, otherwise use scale's bandwidth
  const bandWidth = barWidthProp ?? categoryScale.bandwidth();

  // --- Categorical axis fit: measure the labels, then RESERVE what they need ---
  //
  // ACYCLICITY (do not break this). The axis grows `margin.bottom` for vertical
  // bars and `margin.left` for horizontal ones. `categoryScale`'s range is
  // `baseInnerWidth` for vertical and `baseInnerHeight` for horizontal — the
  // OTHER axis in both cases — so the band step the plan measures against is
  // never a function of the margin the plan grows, and `baseInner*` equals
  // `inner*` on exactly the axis the scale reads. `requiredExtentPx` is likewise
  // bounded by `maxExtent`, a constant cap, never by the current margin. That is
  // what makes ONE pass exact instead of a fixpoint loop. A `ResizeObserver` on
  // the rendered label band would reintroduce the cycle and oscillate.
  const categoryAxisConfig = useStableValue(
    useMemo(() => extractCategoryAxisConfig(children), [children]),
  );

  const categoryEntries = useMemo(
    () =>
      data
        .map((d, index) => ({ label: categoryAccessor(d), index, header: isBarGroupHeaderRow(d) }))
        .filter((entry) => !entry.header && entry.index >= windowStart && entry.index < windowEnd)
        .map(({ label, index }) => ({ label, index })),
    [data, categoryAccessor, windowEnd, windowStart],
  );

  const categoryAxisPlan = useMemo(() => {
    if (!categoryAxisConfig) {
      return undefined;
    }
    const { placement, fit, maxLabels, showAllLabels, maxWidth } = categoryAxisConfig;
    const isLeft = placement === "left";
    const maxExtent = Math.min(
      isLeft ? (maxWidth ?? MAX_CATEGORY_AXIS_EXTENT_LEFT) : MAX_CATEGORY_AXIS_EXTENT_BOTTOM,
      // The plot floor is enforced HERE, by capping what the axis may ask for,
      // so the cascade trims/hides to fit instead of the chart overflowing.
      isLeft
        ? width - baseMargin.right - MIN_PLOT_EXTENT
        : height - baseMargin.top - MIN_PLOT_EXTENT,
    );
    return planCategoryAxis({
      categories: categoryEntries,
      placement,
      // `step()`, not `bandwidth()`: neighbouring labels are one step apart, and
      // a label may legitimately use the inter-band padding.
      slotSize: categoryScale.step(),
      containerWidth: width,
      maxExtent,
      lineHeightPx,
      measure,
      // `showAllLabels` has always meant "do not drop" — it keeps that meaning,
      // but no longer forces horizontal rendering (it may now tilt/trim/hide).
      allowDrop: !showAllLabels,
      maxLabels,
      fit,
    });
  }, [
    baseMargin.right,
    baseMargin.top,
    categoryAxisConfig,
    categoryEntries,
    categoryScale,
    height,
    lineHeightPx,
    measure,
    width,
  ]);

  const margin = reserveCategoryAxisMargin(baseMargin, categoryAxisConfig, categoryAxisPlan);
  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);

  // Compute value extent considering stacking AND sign (RM-027: diverging
  // bars). `min` stays 0 whenever no series has a negative value, so
  // `resolveBarValueDomain` reproduces the pre-RM-027 domain exactly for
  // every all-positive chart (see its own doc comment).
  const { maxValue: rawMaxValue, minValue: rawMinValue } = useMemo(() => {
    // RM-113: the extents layout (and every overlay / comparison column)
    // decides the extent; both stay zero-including, so the domain below is
    // still `resolveBarValueDomain`'s.
    if (richLayout) {
      const extra = collectOverlayExtent(domainData, overlays, comparison);
      let max = extra.max;
      let min = extra.min;
      if (stackLayout && domainData !== data) {
        // RM-141 `windowDomain="visible"`: only the window's segments count.
        for (let i = windowStart; i < windowEnd; i++) {
          for (const [lo, hi] of stackLayout.extents.get(i)?.values() ?? []) {
            max = Math.max(max, lo, hi);
            min = Math.min(min, lo, hi);
          }
        }
      } else if (stackLayout) {
        max = Math.max(max, stackLayout.max);
        min = Math.min(min, stackLayout.min);
      } else {
        const [low, high] = barValueExtent(
          domainData,
          lines.map((line) => line.dataKey),
          barLowerKeys,
        );
        max = Math.max(max, high);
        min = Math.min(min, low);
      }
      return { maxValue: max, minValue: min };
    }
    if (stacked) {
      const [min, max] = stackedValueExtent(
        domainData,
        lines.map((line) => line.dataKey),
      );
      return { maxValue: max, minValue: min };
    }
    // For grouped bars, find the max and min single values
    const [min, max] = barValueExtent(
      domainData,
      lines.map((line) => line.dataKey),
      barLowerKeys,
    );
    return { maxValue: max, minValue: min };
  }, [
    barLowerKeys,
    comparison,
    data,
    domainData,
    lines,
    overlays,
    richLayout,
    stackLayout,
    stacked,
    windowEnd,
    windowStart,
  ]);
  // Analytics — RM-138: `ifOverflow: "extend"` lines/bands and derived series widen the value domain.
  const analyticsExtents = useAnalyticsExtents();
  const analyticsReplaced = useAnalyticsReplacedKeys();
  const [minValue, maxValue] = useMemo(
    () =>
      widenDomainForAnalytics(
        [rawMinValue, rawMaxValue],
        analyticsExtents,
        lines.map((line) => line.dataKey),
        isHorizontal ? "x" : "y",
      ),
    [rawMinValue, rawMaxValue, analyticsExtents, lines, isHorizontal],
  );

  // Any negative value anywhere drives the zero-line auto-on default below.
  const hasNegativeValues = minValue < 0;

  // RM-108: a `YAxis domain`/`scale` request, read off the direct children.
  // Bars are a LENGTH encoding, so it goes through `resolveValueAxis` with
  // `lengthEncoding: true`: the upper bound is honoured, a lower bound above 0
  // is widened back to 0, and any non-linear scale falls back to linear — each
  // with a dev warning (charts-honesty). No request → the pre-RM-108 path.
  const facetYDomain = isHorizontal ? undefined : facet?.yDomain;
  const valueAxisConfigs = useValueAxisConfigs(children, facetYDomain);
  const hasValueAxisConfigs = Object.keys(valueAxisConfigs).length > 0;
  const primaryValueAxis = useMemo(() => {
    const config = valueAxisConfigs[DEFAULT_Y_AXIS_ID];
    if (!config) {
      return null;
    }
    return resolveValueAxis({
      autoDomain: niceYDomain(resolveBarValueDomain(maxValue, minValue)),
      dataExtent: [minValue, maxValue],
      domain: config.domain,
      scale: config.scale,
      lengthEncoding: true,
    });
  }, [maxValue, minValue, valueAxisConfigs]);

  // Value scale (linear) - for the value axis
  // Percent mode draws in fraction space on EXACTLY [0, 1] — zero-based, and
  // every stack ends at the same pixel.
  const stackDomain = resolveStackDomain(stackLayout);
  const valueScale = useMemo(() => {
    const range = isHorizontal ? [0, innerWidth] : [innerHeight, 0];
    if (stackDomain && !primaryValueAxis) {
      return scaleLinear({ range, domain: stackDomain });
    }
    if (primaryValueAxis) {
      return scaleLinear({ range, domain: primaryValueAxis.domain });
    }
    return scaleLinear({
      range,
      domain: resolveBarValueDomain(maxValue, minValue),
      nice: true,
    });
  }, [innerWidth, innerHeight, maxValue, minValue, isHorizontal, primaryValueAxis, stackDomain]);

  const verticalValueAxes = useMemo(() => {
    if (isHorizontal || !hasValueAxisConfigs) {
      return null;
    }
    return applyValueAxisConfigs({
      autoDomainsByAxis: computeYDomainsByAxis({
        lines,
        resolveDomain: (dataKeys) =>
          widenDomainForAnalytics(
            resolveBarAxisDomain(domainData, dataKeys, Boolean(stacked), barLowerKeys),
            analyticsExtents,
            dataKeys,
          ),
      }),
      configs: valueAxisConfigs,
      data: domainData,
      lines,
      lengthEncoding: true,
    });
  }, [
    analyticsExtents,
    barLowerKeys,
    domainData,
    hasValueAxisConfigs,
    isHorizontal,
    lines,
    stacked,
    valueAxisConfigs,
  ]);

  // Horizontal bars have one value scale (the `left` request); vertical
  // bars resolve per axis id.
  const valueAxisWarnings = useMemo(
    () =>
      isHorizontal
        ? { [DEFAULT_Y_AXIS_ID]: primaryValueAxis?.warnings ?? [] }
        : (verticalValueAxes?.warningsByAxis ?? {}),
    [isHorizontal, primaryValueAxis, verticalValueAxes],
  );
  useValueAxisWarnings(valueAxisWarnings, data.length > 0);

  // A stack is one length, so it reads one scale even when its series name
  // two axes: a part cannot stand on a part measured in other units.
  const stackSpansAxes =
    stackMode !== null && new Set(lines.map((line) => normalizeYAxisId(line.yAxisId))).size > 1;

  const yScales = useMemo(() => {
    // A rich layout (RM-113) is one value scale: stacks, overlays and the
    // comparison column all read the same axis.
    if (isHorizontal || richLayout || stackSpansAxes) {
      return wrapSingleYScale(valueScale);
    }
    if (verticalValueAxes) {
      return buildYScalesFromDomains({
        lines,
        innerHeight,
        domainsByAxis: verticalValueAxes.domainsByAxis,
      });
    }
    return buildYScalesForLines({
      lines,
      data: domainData,
      innerHeight,
      resolveDomain: (dataKeys) =>
        widenDomainForAnalytics(
          resolveBarAxisDomain(domainData, dataKeys, Boolean(stacked), barLowerKeys),
          analyticsExtents,
          dataKeys,
        ),
    });
  }, [
    analyticsExtents,
    barLowerKeys,
    domainData,
    innerHeight,
    isHorizontal,
    lines,
    richLayout,
    stackSpansAxes,
    stacked,
    valueScale,
    verticalValueAxes,
  ]);

  const primaryYScale = getPrimaryYScale(yScales, valueScale);

  // #514. Horizontal bars have no `YAxis`. The unscoped children: a panel that hides its
  // axis still knows the labels of the axis it shares.
  const labelledChildren = useMemo(
    () => (isHorizontal ? null : applyPercentAxisFormat(childrenProp, stackMode === "percent")),
    [childrenProp, isHorizontal, stackMode],
  );
  useFitAxisLabels(axisLabelRoom, {
    children: labelledChildren,
    defaultTicks: facet?.yTicks,
    height,
    innerHeight,
    measure,
    width,
    yScale: primaryYScale,
    yScales,
  });

  // The zero baseline in plot pixels, on whichever axis carries the value —
  // used by the zero-line hairline below. It reads an axis that has bars, not
  // always the primary one (issue 686).
  const zeroBaselineVertical = getSeriesYScale(yScales, lines, primaryYScale)(0) ?? innerHeight;
  const zeroBaselineHorizontal = valueScale(0) ?? 0;
  const showZeroLine = zeroLineSetting ?? hasNegativeValues;

  // Raw running totals, published for custom marks; bars draw from `stackLayout`.
  const stackOffsets = useMemo(() => {
    if (!stacked) {
      return undefined;
    }
    return cumulativeStackOffsets(
      data,
      lines.map((line) => line.dataKey),
    );
  }, [data, lines, stacked]);

  // Column width for tooltip indicator
  const columnWidth = useMemo(() => {
    // RM-141: one column per VISIBLE category.
    const columns = windowEnd - windowStart;
    if (columns < 1) {
      return 0;
    }
    return isHorizontal ? innerHeight / columns : innerWidth / columns;
  }, [innerWidth, innerHeight, isHorizontal, windowEnd, windowStart]);

  // Pre-compute labels for ticker animation
  const dateLabels = useMemo(() => data.map((d) => categoryAccessor(d)), [data, categoryAccessor]);

  // Create a fake time scale for compatibility with ChartContext
  const fakeTimeScale = useMemo(() => {
    const now = Date.now();
    const start = now - data.length * 24 * 60 * 60 * 1000;
    const scale = {
      ...categoryScale,
      domain: () => [new Date(start), new Date(now)],
      range: () => [0, innerWidth] as [number, number],
      invert: (x: number) => new Date(start + (x / innerWidth) * (now - start)),
      copy: () => scale,
    };
    return scale;
  }, [categoryScale, innerWidth, data.length]);

  // The SAME reveal gate `LineChart`/`AreaChart` use (#175) — bars grow on
  // their own `revealEpoch` rather than through a clip, so the chart reads the
  // gate's decision directly instead of mounting `ChartRevealClip`. Only hand
  // it a real element when a caller opted in: `useInView` observes any
  // non-null ref, so an unconditional ref would mount an
  // `IntersectionObserver` for every default `"mount"` chart.
  const revealGate = useContainerRevealGate({ containerRef, replayOnClick, revealOn });
  // revealSignature (or a gate replay) replays enter; an in-view hold keeps
  // the bars at their pre-enter state with no settle timer running. Under
  // reduced motion a replay has nothing to replay: the gate never holds
  // there, and restarting the grow would put motion back on screen for
  // someone who asked for less of it.
  const { isLoaded, revealEpoch } = useChartEnterReveal({
    animationDuration,
    revealSignature,
    held: revealGate.held,
    replayEpoch: revealGate.prefersReducedMotion ? 0 : revealGate.replayEpoch,
  });
  const chartPhase: ChartPhase = isLoadingStatus ? "loading" : isLoaded ? "ready" : "revealing";
  useChartPhaseReport(chartPhase, onPhaseChange);

  // The tooltip of the band under a point, for the mouse and a finger alike
  const resolveTooltipAt = useCallback(
    (point: { x: number; y: number }): TooltipData | null => {
      const pos = isHorizontal ? point.y - margin.top : point.x - margin.left;

      // Find which band the point is over
      const bandIndex = Math.floor(pos / columnWidth);
      // RM-141: a band index is into the WINDOW; the tooltip's row index is
      // into the full `data` (inactive, the window is the whole data).
      const clampedIndex = Math.max(windowStart, Math.min(windowEnd - 1, windowStart + bandIndex));
      const d = data[clampedIndex];

      if (!d || isBarGroupHeaderRow(d)) {
        return null;
      }
      // Every stack reads its segment ends straight off the layout.
      const extentsAt = stackLayout?.extents.get(clampedIndex);
      // RM-164: a stacked dot sits on its segment's end where `Bar` draws it,
      // `stackGap / 2` in from an internal boundary, never moved at an outer end.
      let rowBounds: BarStackBounds | undefined;
      const stackAnchor = (
        dataKey: string,
        extent: readonly [number, number],
        axisScale: (value: number) => number | undefined,
      ): number => {
        // A negative part of a plain stack hangs down: its outer end is `lo`.
        const hangs = stackMode === "stacked" && Number(d[dataKey]) < 0;
        const [start, end] = hangs ? [extent[1], extent[0]] : extent;
        const endPx = axisScale(end) ?? 0;
        const gap = barStackGaps[dataKey] ?? stackGap;
        if (!(gap > 0)) {
          return endPx;
        }
        rowBounds ??= stackBounds(extentsAt?.values() ?? []);
        return insetStackSegment([start, end], [axisScale(start) ?? 0, endPx], rowBounds, gap)[1];
      };

      // Calculate positions for each bar
      const yPositions: Record<string, number> = {};
      const xPositions: Record<string, number> = {};
      const barPos = categoryScale(categoryAccessor(d)) ?? 0;
      // A grouped bar's centre within its band, from that series' own
      // `Bar groupGap` (default 4, as in `Bar`). It spans the full band, so
      // it matches the painted bars except where `Bar` insets them for a
      // `comparison` column (`barCrossInset`), which this does not model.
      const groupedBarCentre = (dataKey: string, idx: number, seriesCount: number): number => {
        const groupGap = seriesCount > 1 ? (barGroupGaps[dataKey] ?? DEFAULT_BAR_GROUP_GAP) : 0;
        const size =
          seriesCount > 0 ? (bandWidth - groupGap * (seriesCount - 1)) / seriesCount : bandWidth;
        return idx * (size + groupGap) + size / 2;
      };

      if (isHorizontal) {
        // Horizontal bars: dots at end of bar (x = value), centered vertically in band
        const seriesCount = lines.length;

        if (stacked) {
          // Stacked horizontal: all bars same y, x at each part's end
          for (const line of lines) {
            const extent = extentsAt?.get(line.dataKey);
            if (extent) {
              const axisScale = yScales[normalizeYAxisId(line.yAxisId)] ?? valueScale;
              xPositions[line.dataKey] = stackAnchor(line.dataKey, extent, axisScale);
              yPositions[line.dataKey] = barPos + bandWidth / 2;
            }
          }
        } else {
          // Grouped horizontal: each bar at its own y position
          lines.forEach((line, idx) => {
            const value = d[line.dataKey];
            if (typeof value === "number") {
              const axisScale = yScales[normalizeYAxisId(line.yAxisId)] ?? valueScale;
              xPositions[line.dataKey] = axisScale(value) ?? 0;
              yPositions[line.dataKey] = barPos + groupedBarCentre(line.dataKey, idx, seriesCount);
            }
          });
        }
      } else if (stacked) {
        // Vertical stacked bars
        for (const line of lines) {
          const extent = extentsAt?.get(line.dataKey);
          if (extent) {
            const axisScale = yScales[normalizeYAxisId(line.yAxisId)] ?? primaryYScale;
            yPositions[line.dataKey] = stackAnchor(line.dataKey, extent, axisScale);
          }
        }
      } else {
        // Vertical grouped bars
        const seriesCount = lines.length;

        lines.forEach((line, idx) => {
          const value = d[line.dataKey];
          if (typeof value === "number") {
            const axisScale = yScales[normalizeYAxisId(line.yAxisId)] ?? primaryYScale;
            yPositions[line.dataKey] = axisScale(value) ?? 0;
            xPositions[line.dataKey] = barPos + groupedBarCentre(line.dataKey, idx, seriesCount);
          }
        });
      }

      // Tooltip position: for horizontal, position at max bar end; for vertical, center of band
      let tooltipX: number;
      if (isHorizontal) {
        // Position tooltip at the end of the longest bar
        const maxX = Math.max(...Object.values(xPositions), 0);
        tooltipX = maxX;
      } else {
        tooltipX = barPos + bandWidth / 2;
      }

      return {
        point: d,
        index: clampedIndex,
        x: tooltipX,
        yPositions,
        xPositions: Object.keys(xPositions).length > 0 ? xPositions : undefined,
      };
    },
    [
      categoryScale,
      valueScale,
      data,
      lines,
      margin.left,
      margin.top,
      categoryAccessor,
      columnWidth,
      bandWidth,
      isHorizontal,
      stacked,
      stackGap,
      barGroupGaps,
      barStackGaps,
      stackMode,
      yScales,
      primaryYScale,
      stackLayout,
      windowEnd,
      windowStart,
    ],
  );

  const handleMouseMove = useCallback(
    (event: React.MouseEvent<SVGGElement>) => {
      const point = localPoint(event);
      if (!point) {
        return;
      }
      const tooltip = resolveTooltipAt(point);
      if (tooltip) {
        scheduleTooltip(tooltip);
      } else {
        clearTooltip();
      }
    },
    [resolveTooltipAt, scheduleTooltip, clearTooltip],
  );

  const touchHandlers = useTouchTooltip({
    resolveAt: resolveTooltipAt,
    commitTooltipNow,
    scheduleTooltip,
    clearTooltip,
  });

  const canInteract = isLoaded && !isLoadingStatus;
  const datapointsEnabled = useChartDatapointsEnabled();
  const seriesValueText = useSeriesValueText(
    children,
    lines,
    stackMode === "percent" ? everySeries : undefined,
  );

  // Separate children into defs, pre-overlay, and post-overlay
  const defsChildren: ReactElement[] = [];
  const preOverlayChildren: ReactElement[] = [];
  const postOverlayChildren: ReactElement[] = [];
  // RM-111: a `ChartAnnotations` child paints ranges under the bars, the rest over them.
  const annotationBackChildren: ReactElement[] = [];
  const annotationFrontChildren: ReactElement[] = [];
  const tooltipHint = findBarTooltipHint(children, lines);

  Children.forEach(children, (rawChild, index) => {
    if (!isValidElement(rawChild)) {
      return;
    }
    // RM-109: the value axis' unit and format reach a tooltip that set none.
    const child = withYAxisTooltipHint(rawChild, tooltipHint);

    // RM-118 toggle: a hidden series' `<Bar>` never mounts at all — no
    // geometry, no datapoint targets, nothing for `seriesIndex` to
    // misresolve against the now-shorter `lines` context value above.
    if (isBarChild(child) && hiddenKeys.has((child.props as BarProps).dataKey)) {
      return;
    }
    // Analytics — RM-139: a `replace` window draws in place of its measure's bars.
    if (isBarChild(child) && analyticsReplaced.has((child.props as BarProps).dataKey)) {
      return;
    }

    const annotationLayers = splitChartAnnotationsChild(child, index);
    if (annotationLayers) {
      annotationBackChildren.push(annotationLayers[0]);
      annotationFrontChildren.push(annotationLayers[1]);
    } else if (isGradientDefComponent(child)) {
      defsChildren.push(child);
    } else if (isPatternDefComponent(child)) {
      preOverlayChildren.push(child);
    } else if (isPostOverlayComponent(child)) {
      postOverlayChildren.push(child);
    } else {
      preOverlayChildren.push(child);
    }
  });

  const contextValue = {
    ...DEFAULT_CHART_LIFECYCLE,
    data,
    renderData: data,
    xScale: fakeTimeScale as unknown as ReturnType<typeof scaleTime<number>>,
    yScale: isHorizontal ? valueScale : primaryYScale,
    yScales,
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
    isLoaded,
    animationDuration,
    animationEasing,
    enterTransition,
    revealEpoch,
    revealOn,
    replayOnClick,
    revealHeld: revealGate.held,
    xAccessor: xAccessorDate,
    dateLabels,
    // Bar-specific properties
    barScale: categoryScale,
    bandWidth,
    hoveredBarIndex,
    barXAccessor: categoryAccessor,
    // Published so the axis renders from the SAME plan the margin was reserved
    // from — reserved space and painted labels can never disagree.
    categoryAxisPlan,
    orientation,
    stacked: Boolean(stackMode),
    stackOffsets,
    // BarChart — RM-113
    stackMode: stackMode ?? undefined,
    stackExtents: stackLayout?.extents,
    stackSquare: Boolean(richLayout && stackLayout),
    barColorOf: colorResolution?.colorOf,
    barCrossInset: comparison ? COMPARISON_CROSS_INSET : undefined,
    // BarChart — RM-164: every stack mode reads it; a `Bar`'s own `stackGap` wins.
    stackGap,
    legendItems,
    // Loading chrome (Grid shimmer/loadingStroke) reads chartPhase off context.
    chartPhase,
    chartStatus,
    loadingLabel,
  };

  const layerGeometry: BarLayerGeometry = {
    rows: data,
    bandOf: (row) => categoryScale(categoryAccessor(row)),
    rowKey: categoryAccessor,
    bandWidth,
    valueScale: isHorizontal ? valueScale : primaryYScale,
    isHorizontal,
  };
  // The track runs to the value axis' own maximum — 100 % in percent mode.
  const valueAxisMax = (isHorizontal ? valueScale : primaryYScale).domain()[1] ?? 0;
  const colorKey =
    colorResolution && colorResolution.items.length > 0 ? (
      <BarColorKey items={colorResolution.items} />
    ) : null;

  const svg = (
    <svg aria-hidden="true" height={height} width={width}>
      {/* Gradient and pattern definitions */}
      {defsChildren.length > 0 && <defs>{defsChildren}</defs>}

      <rect fill="transparent" height={height} width={width} x={0} y={0} />

      <g
        {...(canInteract ? touchHandlers : undefined)}
        onMouseLeave={canInteract ? clearTooltip : undefined}
        onMouseMove={canInteract ? handleMouseMove : undefined}
        style={{
          cursor: canInteract ? "crosshair" : "default",
          touchAction: CHART_TOUCH_ACTION,
        }}
        transform={`translate(${margin.left},${margin.top})`}
      >
        {/* Background rect for mouse event detection */}
        <rect fill="transparent" height={innerHeight} width={innerWidth} x={0} y={0} />

        {/* Zero baseline (RM-027) — drawn under the bars, auto-on with any
            negative value so a diverging series always shows where it flips. */}
        {showZeroLine && (
          <line
            stroke={chartCssVars.foregroundMuted}
            strokeWidth={0.8}
            x1={isHorizontal ? zeroBaselineHorizontal : 0}
            x2={isHorizontal ? zeroBaselineHorizontal : innerWidth}
            y1={isHorizontal ? 0 : zeroBaselineVertical}
            y2={isHorizontal ? innerHeight : zeroBaselineVertical}
          />
        )}

        {annotationBackChildren}
        {/* RM-113 background layers: the track to the axis max, then the
            muted comparison column — both under the series. */}
        {track && !isLoadingStatus && (
          <BarTrackLayer
            {...layerGeometry}
            fill={typeof track === "object" ? track.fill : undefined}
            max={valueAxisMax}
          />
        )}
        {comparison && !isLoadingStatus && (
          <BarComparisonLayer {...layerGeometry} comparison={comparison} />
        )}
        {groupBy && !isLoadingStatus && (
          <BarGroupLayer
            bandOf={layerGeometry.bandOf}
            bandWidth={bandWidth}
            groupBy={groupBy}
            innerHeight={innerHeight}
            innerWidth={innerWidth}
            isHorizontal={isHorizontal}
            marginLeft={margin.left}
            rows={data}
            step={categoryScale.step()}
          />
        )}

        {/* SVG children rendered before markers */}
        {preOverlayChildren}
        {/* RM-113 foreground layers: overlays, totals and comparison labels. */}
        {overlays && overlays.length > 0 && !isLoadingStatus && (
          <BarOverlayLayer {...layerGeometry} overlays={overlays} />
        )}
        {showTotals && stackLayout && !isLoadingStatus && isLoaded && (
          <BarTotalsLayer {...layerGeometry} layout={stackLayout} />
        )}
        {comparison && comparisonLabel !== "none" && lines[0] && !isLoadingStatus && isLoaded && (
          <BarComparisonLabels
            {...layerGeometry}
            comparison={comparison}
            mainKey={lines[0].dataKey}
            mode={comparisonLabel}
          />
        )}

        {annotationFrontChildren}

        {/* Markers rendered last so they're on top for interaction */}
        {postOverlayChildren}
        {/* RM-142: renders null unless selection gestures are enabled. */}
        <ChartSelectionGestureLayer margin={margin} xDataKey={xDataKey} />
      </g>
    </svg>
  );

  // RM-118 hover: `Bar` already reads `ChartLegendHoverProvider` for its own
  // dimming (`isLegendDimmed`, built ahead of this RM) — the index has to
  // match the SAME (visible-only) `lines` `seriesIndex` resolves against,
  // not the legend's own full listing, or a series after a hidden one would
  // dim the wrong bar. `legendHoveredKey` not found among `lines` (e.g. the
  // hovered item is itself hidden) dims nothing rather than guessing.
  const legendHoveredIndexForBars = useMemo(() => {
    if (legendHoveredKey == null) {
      return null;
    }
    const idx = lines.findIndex((line) => line.dataKey === legendHoveredKey);
    return idx >= 0 ? idx : null;
  }, [legendHoveredKey, lines]);

  // RM-143/144: range bubbles, thumbs and the keyboard rectangle need the positioned wrapper.
  const gesturesOn = useChartSelectionGesturesEnabled();

  // #606: a legend toggle can hide every Bar series and still fall through
  // to a normal render — a bare axis grid with nothing plotted. `allLines` (not
  // the hiddenKeys-filtered `lines`) is the FULL key set, so a chart with no
  // Bar children at all — a pre-existing, different case — renders exactly
  // as it did before.
  const allSeriesHidden = allLines.length > 0 && lines.length === 0;

  const labelOfRow = useCallback(
    (index: number) => {
      const row = data[index];
      return row ? String(categoryAccessor(row) ?? "") : "";
    },
    [categoryAccessor, data],
  );

  // Overlays and the comparison column are not series, so the default
  // tooltip would skip them — a range plot drawn only in overlays hovered to
  // an empty box. Handed to it as extra rows instead.
  const tooltipExtraRows = useMemo<ChartTooltipExtraRows | null>(
    () =>
      (overlays && overlays.length > 0) || comparison
        ? (point, format) => buildBarOverlayTooltipRows(point, { overlays, comparison }, format)
        : null,
    [overlays, comparison],
  );

  return (
    <ChartLegendHoverProvider
      hoveredIndex={legendHoveredIndexForBars}
      onHoverChange={noopLegendHoverChange}
    >
      <ChartTooltipExtraRowsContext.Provider value={tooltipExtraRows}>
        <ChartProvider value={contextValue}>
          {allSeriesHidden ? (
            <ChartFallback
              className="w-full"
              message="Every series is hidden — select one in the legend to show the chart."
              style={{ height }}
            />
          ) : datapointsEnabled || colorKey || windowActive || gesturesOn ? (
            // Positioned SIBLING of the aria-hidden <svg>, never a child of it —
            // a focusable inside aria-hidden is the axe `aria-hidden-focus` failure.
            <div className="relative" style={{ width, height }}>
              {svg}
              {colorKey}
              {datapointsEnabled ? <ChartDatapointLayer valueText={seriesValueText} /> : null}
              <ChartSelectionGestureHost />
              {/* Category scrolling — RM-141: below the plot (outside its
                height), or on the right edge for horizontal bars. */}
              {windowActive ? (
                <CategoryNavigatorStrip
                  containerRef={containerRef}
                  count={data.length}
                  data={data}
                  inset={isHorizontal ? undefined : { start: margin.left, end: margin.right }}
                  length={isHorizontal ? innerHeight : width}
                  orientation={isHorizontal ? "vertical" : "horizontal"}
                  position={
                    isHorizontal
                      ? { left: width - stripThickness, top: margin.top }
                      : { left: 0, top: `calc(100% + ${CATEGORY_NAVIGATOR_GAP}px)` }
                  }
                  stacked={Boolean(stackMode)}
                  state={categoryWindow}
                  thickness={stripThickness}
                  valueKeys={lines.map((line) => line.dataKey)}
                />
              ) : null}
            </div>
          ) : (
            svg
          )}
          {/* Pinch zoom: a stable sibling (it must not remount mid-gesture when
            the wrapper above appears); renders nothing at rest. */}
          {allSeriesHidden ? null : (
            <CategoryZoom
              containerRef={containerRef}
              count={data.length}
              enabled={zoomOn}
              labelOf={labelOfRow}
              margin={margin}
              state={categoryWindow}
            />
          )}
        </ChartProvider>
      </ChartTooltipExtraRowsContext.Provider>
    </ChartLegendHoverProvider>
  );
});

/** The props `BarChartPlot` renders from: resolved by `BAR_CHART`, less the tooltip switch. */
type BarChartPlotProps = Omit<ResolvedProps<BarChartProps, typeof BAR_CHART>, "tooltip">;

const BarChartPlot = forwardRef<HTMLDivElement, BarChartPlotProps>(function BarChart(
  {
    data,
    xDataKey,
    margin: marginProp,
    animationDuration,
    animationEasing,
    enterTransition,
    revealSignature,
    revealOn,
    replayOnClick,
    aspectRatio,
    plotHeight,
    className,
    status,
    loadingLabel,
    barGap,
    barWidth,
    orientation,
    stacked,
    stackGap,
    divergingCenter,
    stackOrder,
    showTotals,
    sort,
    reverse,
    groupBy,
    colorBy,
    track,
    overlays,
    comparison,
    comparisonLabel,
    children,
    onPhaseChange,
    copyValueOnActivate,
    onDatapointClick,
    datapointLabel,
    maxInteractiveDatapoints,
    accessibleLabel,
    accessibleDescription,
    palette,
    selectionStates,
    dimExcluded,
    legend,
    selectionGestures,
    onSelectionIntent,
    selectionConfirm,
    selectionField,
    selectionHitRule,
    selectionToolbar,
    // Category scrolling — RM-141
    scrollbar,
    window: navigatorWindow,
    defaultWindow,
    onWindowChange,
    minSpan,
    align,
    maxVisibleItems,
    windowDomain,
    zoom,
  },
  ref,
) {
  // Internal ref anchors tooltips; merge with the forwarded ref via a callback ref.
  const containerRef = useRef<HTMLDivElement>(null);

  // Legend engine (RM-118). `children` is walked a second time here (cheap —
  // the same small tree `ChartInner` below also walks) so the legend items
  // and the container's own width measurement are both available BEFORE
  // `ChartParentSize` mounts, at the level the legend needs to sit beside the
  // plot. Runs the SAME default-fill assignment (`applyBarPalette`) the
  // inner core runs so an unfilled multi-series chart's legend swatches
  // match the painted bars instead of every item reading the one fallback
  // colour.
  const childrenForLegend = useMemo(() => applyBarPalette(children, palette), [children, palette]);
  const barConfigsForLegend = useStableValue(
    useMemo(() => extractBarConfigs(childrenForLegend), [childrenForLegend]),
  );
  // F09: `legend={{ values: true }}` prints each series' total over every row
  // (and the comparison column's); overlays are markers, not measures, so no value.
  const legendRows = useMemo(
    () => (legendWantsValues(legend) ? data.filter((row) => !isBarGroupHeaderRow(row)) : null),
    [legend, data],
  );
  const legendItems: ChartLegendEntry[] = useMemo(
    () => [
      ...barConfigsForLegend.map((line) => ({
        key: line.dataKey,
        label: line.name ?? line.dataKey,
        color: line.stroke || "var(--chart-line-primary)",
        kind: "series" as const,
        // A hatched series keys as an outline, so the swatch says which bars without hue.
        ...(line.legendMarker === "hollow" ? { marker: line.legendMarker } : {}),
        ...(legendRows ? { value: sumLegendValue(legendRows, line.dataKey) } : {}),
      })),
      // What `overlays` and `comparison` draw is not a series, but it is ink the reader has to
      // decode — a range plot has NO series at all, and its key is only these rows. They are
      // listed after the series and never toggle anything (their keys name no `Bar`).
      ...buildBarLegendItems({ lines: [], comparison, overlays }).map((entry) =>
        legendRows && comparison && entry.kind === "comparison"
          ? { ...entry, value: sumLegendValue(legendRows, comparison.key) }
          : entry,
      ),
    ],
    [barConfigsForLegend, comparison, overlays, legendRows],
  );
  // A percent stack prints its axis in percent; a raw total in that format would lie.
  // Each total reads the value axis on its series' `yAxisId` (the comparison
  // column sits on the primary one); axes that disagree leave the legend plain.
  const legendFormat = useMemo(
    () =>
      stacked === "percent"
        ? {}
        : findAxisValueFormat(
            children,
            ["YAxis", "BarValueAxis"],
            [
              ...barConfigsForLegend.map((line) => line.yAxisId),
              ...(comparison ? [undefined] : []),
            ],
          ),
    [children, stacked, barConfigsForLegend, comparison],
  );
  // R4: `colorBy`'s own key is ONE key per chart — whenever it would
  // actually paint (a non-empty resolution), the container legend below
  // yields by never seeing a `legend` prop, however the caller set it.
  const colorKeyShowing = useMemo(
    () =>
      Boolean(colorBy) &&
      resolveColorBy(
        data.filter((row) => !isBarGroupHeaderRow(row)),
        colorBy as ChartColorBy,
        BAR_COLOR_BY_OPTIONS,
      ).items.length > 0,
    [colorBy, data],
  );
  const effectiveLegend: ContainerLegendProp | undefined = colorKeyShowing ? undefined : legend;
  // R1 (moved into the engine): `useContainerLegend` itself treats an unset
  // `legend` as "off", so `BarChart` forwards `effectiveLegend` straight
  // through with no extra guard.
  const [legendHoveredIndex, setLegendHoveredIndex] = useState<number | null>(null);
  const [legendHoveredKey, setLegendHoveredKey] = useState<string | null>(null);
  // #610: a faceted AutoChart's ONE shared legend hovers every panel — its
  // key applies only while this container's own legend hover is empty.
  const sharedLegendHoveredKey = useSharedLegendHoveredKey();
  const handleLegendHoverChange = useCallback(
    (index: number | null) => {
      setLegendHoveredIndex(index);
      setLegendHoveredKey(index == null ? null : (legendItems[index]?.key ?? null));
    },
    [legendItems],
  );
  // RM-145: the selection session + toolbar; a pass-through with gestures off.
  const containerSelection = useContainerSelection(
    {
      selectionGestures,
      onSelectionIntent,
      selectionConfirm,
      selectionField,
      selectionHitRule,
      selectionToolbar,
    },
    xDataKey,
    { rows: data, selectionStates },
  );
  const containerLegend = useContainerLegend({
    legend: effectiveLegend,
    items: legendItems,
    hoveredIndex: legendHoveredIndex,
    onHoverChange: handleLegendHoverChange,
    valueFormat: legendFormat.valueFormat,
    currency: legendFormat.currency,
  });

  // Keeps `containerRef` working for tooltip positioning while still forwarding to the caller's ref.
  const mergedRef = useMemo(() => mergeRefs(containerRef, ref), [ref]);

  const margin = resolveCartesianMargin(marginProp);
  // Labels — RM-110: the auto summary stands in for a missing accessibleDescription.
  const description = useChartAutoSummary("bar", {
    accessibleLabel,
    accessibleDescription,
    children,
    data,
    xDataKey,
    hiddenKeys: containerLegend.hiddenKeys,
  });
  const {
    role,
    "aria-label": ariaLabel,
    "aria-describedby": ariaDescribedby,
    tabIndex,
    descId,
  } = useChartA11yContainerProps(accessibleLabel, description); // Labels — RM-110
  const [chartPhase, setChartPhase] = useState<ChartPhase>(() => resolveRestingChartPhase(status));
  const handlePhaseChange = useCallback(
    (phase: ChartPhase) => {
      setChartPhase(phase);
      onPhaseChange?.(phase);
    },
    [onPhaseChange],
  );

  const showLoadingLabel = Boolean(loadingLabel?.trim() && chartPhase === "loading");

  // RM-145: the selection root (toolbar + session) wraps the legend-wrapped plot.
  const legendWrapped = containerLegend.wrap(
    <ChartPlotRoot
      plotBox={{ aspectRatio, plotHeight, defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT }}
      aria-describedby={ariaDescribedby}
      aria-label={ariaLabel}
      className={cn("relative w-full", className)}
      ref={mergedRef}
      role={role}
      tabIndex={tabIndex}
    >
      <ChartA11yLabel descId={descId} description={description} />
      <ChartSelectionGestureScope
        onSelectionIntent={onSelectionIntent}
        selectionConfirm={selectionConfirm}
        selectionField={selectionField}
        selectionGestures={selectionGestures}
        selectionHitRule={selectionHitRule}
        selectionToolbar={selectionToolbar}
      >
        <ChartSelectionProvider dimExcluded={dimExcluded} selectionStates={selectionStates}>
          <ChartParentSize>
            {({ width, height }) => (
              <ChartInner
                animationDuration={animationDuration}
                animationEasing={animationEasing}
                barGap={barGap}
                barWidthProp={barWidth}
                chartStatus={status}
                containerRef={containerRef}
                data={data}
                datapointLabel={datapointLabel}
                enterTransition={enterTransition}
                height={height}
                hiddenKeys={containerLegend.hiddenKeys}
                legendHoveredKey={legendHoveredKey ?? sharedLegendHoveredKey}
                loadingLabel={loadingLabel}
                margin={margin}
                maxInteractiveDatapoints={maxInteractiveDatapoints}
                navigator={{
                  scrollbar,
                  window: navigatorWindow,
                  defaultWindow,
                  onWindowChange,
                  minSpan,
                  align,
                  maxVisibleItems,
                  windowDomain,
                  zoom,
                }}
                copyValueOnActivate={copyValueOnActivate}
                onDatapointClick={onDatapointClick}
                onPhaseChange={handlePhaseChange}
                orientation={orientation}
                palette={palette}
                replayOnClick={replayOnClick}
                revealOn={revealOn}
                revealSignature={revealSignature}
                stacked={stacked}
                stackGap={stackGap}
                divergingCenter={divergingCenter}
                stackOrder={stackOrder}
                showTotals={showTotals}
                sort={sort}
                reverse={reverse}
                groupBy={groupBy}
                colorBy={colorBy}
                track={track}
                overlays={overlays}
                comparison={comparison}
                comparisonLabel={comparisonLabel}
                width={width}
                xDataKey={xDataKey}
              >
                {children}
              </ChartInner>
            )}
          </ChartParentSize>
        </ChartSelectionProvider>
      </ChartSelectionGestureScope>
      {showLoadingLabel ? <ChartLoadingLabel exiting={false} text={loadingLabel} /> : null}
      {!showLoadingLabel && chartPhase === "loading" ? <ChartLoadingAnnouncement /> : null}
    </ChartPlotRoot>,
  );
  return containerSelection.wrap(legendWrapped);
});

// Category scrolling — RM-141: `scrollbar`, `maxVisibleItems`, `window` /
// `defaultWindow` / `onWindowChange` (kind `"index"`), `minSpan`, `align`,
// `windowDomain`. Default `scrollbar="none"`: nothing changes until asked.
export interface BarChartProps extends ChartCategoryNavigatorProps {
  /**
   * Overview strip style. Default `"none"`. `"miniChart"` / `"bar"` / `"auto"`
   * mount it once the categories overflow `maxVisibleItems`.
   */
  scrollbar?: ChartCategoryNavigatorProps["scrollbar"];
}

// Annotations — RM-111
export interface BarChartProps extends ChartEditingProps {
  /** Declarative annotations in data units: text notes, ranges, reference lines, row notes. */
  annotations?: readonly ChartAnnotation[];
}
// Analytics — RM-138 / RM-139
export interface BarChartProps {
  /**
   * Statistical overlays computed from `data` (ADR 0040 §1): computed `line`/`band`s
   * (average, median, percentile, std-dev, CI) drawn through the annotation layer,
   * and `trend`/`window`/`forecast`/`errorBars` drawn as derived series with a
   * legend entry, a tooltip row and an accessible sentence. Unset: no change.
   */
  analytics?: readonly ChartAnalytic[];
}
/** Analytics — RM-138: the analytics host reads BarChart's own `xDataKey` default. */
const BAR_ANALYTICS_DEFAULTS = { xDataKey: "name" } as const;
// Hover readout — a default `ChartTooltip` unless one is given or `tooltip={false}`
export interface BarChartProps extends Pick<TooltipGroupProps, "tooltip"> {
  /**
   * Show a hover/focus tooltip. Default `true`: with no `<ChartTooltip>` child the
   * chart adds a default one; a `<ChartTooltip>` child (for `variant`, `rows`,
   * `content`, …) replaces it. `false` turns the default off.
   */
  tooltip?: boolean;
}
/**
 * @dataShape categorical comparison of one or more measures across a small set of named
 *   categories
 * @dataShape a single signed measure around a meaningful zero, as diverging bars with a
 *   zero line
 * @avoidWhen a time axis with many points — use a line or area chart
 * @avoidWhen the zero baseline is not meaningful — plain bars read the same comparison
 */
export const BarChart = forwardRef<HTMLDivElement, BarChartProps>(function BarChart(rawProps, ref) {
  // RM-182: every default comes from the definition (`BAR_CHART`), aliases first.
  const { tooltip, ...props } = useResolvedChartProps(BAR_CHART, rawProps);
  const children = useDefaultChartTooltip(props.children, tooltip);
  return useAnnotatedChart(
    BarChartPlot,
    { ...props, children },
    ref,
    "children",
    BAR_ANALYTICS_DEFAULTS,
  );
});

BarChart.displayName = "BarChart";

export default BarChart;
