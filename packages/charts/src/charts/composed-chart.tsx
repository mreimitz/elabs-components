"use client";

import type { ChartEditingProps } from "./annotations/chart-editing-context";
import { type LegendDashedSeries, legendMarkerFields } from "./legend/chart-legend-item";
import { getChartChildComponentName } from "./chart-defs";
import { ChartLegendHoverProvider } from "./legend/legend-hover";
import { ChartParentSize } from "./chart-parent-size";
import { useChartConfig } from "./chart-config-context";
import type { GridProps } from "./grid";
import { tickTargetForHeight } from "./tick-targets";
import type { ChartTooltipProps } from "./tooltip/chart-tooltip";
import type { TooltipRow } from "./tooltip/tooltip-content";
import {
  type ChartTooltipTableAxisGroup,
  ChartTooltipTableAxisGroupsContext,
} from "./tooltip/tooltip-table";
import { DualAxisContext, useSideLabel, type YAxisProps } from "./y-axis";
import {
  DEFAULT_Y_AXIS_ID,
  type DualAxisOptions,
  type DualAxisResolved,
  normalizeYAxisId,
  resolveDualAxisDomains,
  valueExtent,
} from "./y-axis-scales";
import type { Transition } from "motion/react";
import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSvgId } from "./svg-id";
import { cn, mergeRefs } from "@elabs-ai/components-ui";
import { Area, type AreaProps } from "./area";
import { type ChartAnnotation } from "./annotations/annotation-types";
import type { ChartAnalytic } from "./analytics/types"; // Analytics — RM-138
import { useAnnotatedChart } from "./annotations/with-chart-annotations";
import { useDefaultChartTooltip } from "./tooltip/default-chart-tooltip";
import {
  ChartA11yLabel,
  type ChartA11yProps,
  useChartA11yContainerProps,
  useDescriptionWithNote,
} from "./chart-a11y";
import {
  applySeriesPalette,
  type ChartPalette,
  type LineConfig,
  type Margin,
  type SeriesPaletteSlots,
} from "./chart-context";
import type { ChartDatapointClickHandler, ChartDatapointLabel } from "./chart-datapoint";
import { AutoChartDatapointProvider } from "./chart-datapoint-layer";
import {
  type ChartHoverLinkProps,
  ChartHoverLinkIndicator,
  ChartHoverLinkProvider,
} from "./chart-hover-link";
import { ChartLoadingAnnouncement, ChartLoadingLabel } from "./chart-loading-label";
import {
  type ChartSelectionProps,
  ChartSelectionProvider,
  ChartSelectionSeriesLayer,
} from "./chart-selection";
import { type ChartPhase, type ChartStatus, resolveRestingChartPhase } from "./chart-phase";
import { type ContainerLegendProp, useContainerLegend } from "./legend/use-container-legend";
import { findAxisValueFormat, lastLegendValue, legendWantsValues } from "./legend/legend-values";
import type { ChartLegendEntry } from "./chart-context";
import { Line, type LineProps } from "./line";
import { SeriesBar, type SeriesBarProps, SeriesBarStackExtentsContext } from "./series-bar";
import {
  applyPercentStackAxes,
  computeBarStackLayout,
  stackedValueExtent,
  stackStartOffsets,
} from "./bar-stacking";
import { ChartSeriesModeProvider, TimeSeriesChartInner } from "./time-series-chart-shell";
import type { ChartNavigatorProps } from "./navigator/types"; // Navigator — RM-140
import type { ChartSelectionGestureProps } from "./selection/types"; // Selection gestures — RM-142
import { useContainerSelection } from "./selection/container-selection"; // Selection chrome — RM-145
import { useStableValue } from "./use-stable-value";
import type { ChartXScaleType } from "./x-scale-mode";
import {
  ChartPlotRoot,
  type ChartPlotHeight,
  DEFAULT_CHART_PLOT_HEIGHT,
  type Responsive,
} from "./chart-breakpoint";
import { CHART_TOUCH_ACTION } from "./gestures/touch-action";
import type { ResolvedProps } from "@elabs-ai/components-ui/definition";
import { COMPOSED_CHART } from "../definitions/composed-chart.definition";
import { DEFAULT_CARTESIAN_MARGIN, resolveChartMargin } from "./chart-margin";
import type { ChartStateGroupProps } from "./props/chart-state";
import type { FrameSizeGroupProps } from "./props/frame-size";
import type { LegendGroupProps } from "./props/legend";
import type { TooltipGroupProps } from "./props/tooltip";
import { useResolvedChartProps } from "./use-resolved-chart-props";

export interface ComposedChartProps
  extends
    ChartSelectionProps,
    ChartHoverLinkProps,
    ChartNavigatorProps,
    ChartSelectionGestureProps,
    FrameSizeGroupProps,
    Pick<LegendGroupProps, "legend">,
    Pick<ChartStateGroupProps, "status"> {
  /** Data array — each row typically has a date and multiple numeric series */
  data: Record<string, unknown>[];
  /** Key for the x-axis (time). Default: "date" */
  xDataKey?: string;
  /**
   * How `xDataKey` values are interpreted (#352). Default: `"time"`.
   * `"band"` = categorical x, `"linear"` = numeric x. See `LineChart.xScale`.
   */
  xScale?: ChartXScaleType;
  /** Chart margins: one number for every side, or per side. Default: 40 on every side. */
  margin?: number | Partial<Margin>;
  animationDuration?: number;
  animationEasing?: string;
  enterTransition?: Transition;
  /** Signature of motion URL state — triggers reveal replay when it changes. */
  revealSignature?: string;
  /**
   * Animate the y-domain over this duration (ms), including a legend
   * toggle's re-tween (RM-118, validator FAIL 1a). Default: 500, same as
   * `LineChart`/`AreaChart`.
   */
  yDomainTweenDuration?: number;
  aspectRatio?: string;
  /**
   * The plot's own height (ADR 0039): px, or `{ aspect }` (width ÷ height),
   * optionally per breakpoint. Wins over `aspectRatio`, which stays an alias.
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  className?: string;
  /** Loading vs ready — drives chart phase and loading chrome. Default: `"ready"`. */
  status?: ChartStatus;
  /** Centered shimmer label while loading. */
  loadingLabel?: string;
  children: ReactNode;
  /** Target bar width in px (the React chart library-style `barSize`). */
  barSize?: number;
  /** Maximum bar width in px (`maxBarSize`). */
  maxBarSize?: number;
  /** Gap between grouped `SeriesBar` series in px. Default: 4 */
  groupGap?: number;
  /** @deprecated Since 6.0.0, use `groupGap`. Removed in 7.0.0. */
  barGap?: number;
  /**
   * Stack `SeriesBar` segments in child order at each x (line/area are not
   * stacked). `"percent"` (RM-121) stacks each x to 100 % through
   * `bar-stacking.ts`: the primary `YAxis` is pinned to 0–100 % and prints
   * percent unless it sets its own format, and the tooltip keeps the raw
   * values. Put line/area series on another `yAxisId` beside it.
   */
  stacked?: boolean | "percent";
  /**
   * Gap in px between stacked segments. It is cut out of the boundaries
   * between segments only, half from each side, so every stack still starts
   * on the baseline and ends at its total. Default: 0
   */
  stackGap?: number;
  /**
   * Keep the first and last column inside the plot: the x range is inset by half a slot, or
   * by half the bar group when that is wider (at most a quarter of the plot), so no column
   * runs over an axis. Default `true` — a point scale centres the end columns ON the plot
   * edges and hangs half of each one outside it (a-3). Pass `false` for that older,
   * overhanging geometry.
   */
  insetBars?: boolean;
  onPhaseChange?: (phase: ChartPhase) => void;
  /**
   * Drill-down (#349). Fires when a datapoint is activated by pointer OR
   * keyboard. Setting it mounts a keyboard-operable target layer OUTSIDE the
   * aria-hidden SVG — one tab stop, arrow keys to traverse. Leaving it unset
   * changes nothing: no extra DOM, no new focusables.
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
   * Legend engine (RM-118): `true` or a config object mounts `ChartLegend`
   * beside the plot via `useContainerLegend`; `{ interactive: "toggle" }`
   * hides a series and re-tweens the y-domain. Unset (default) renders
   * NOTHING new — same R1 as `LineChart`/`AreaChart`.
   * `{ values: true }` prints each series' last point inside the visible x
   * window, in the format of the `YAxis` on that series' `yAxisId`. The
   * legend formats every entry alike, so on dual axes whose `valueFormat` or
   * `currency` differ (currency left, percent right), and on a percent stack,
   * it prints plain numbers rather than one axis' unit on the other's series.
   */
  legend?: ContainerLegendProp;
}

function upsertLineConfig(lines: LineConfig[], config: LineConfig): void {
  const index = lines.findIndex((line) => line.dataKey === config.dataKey);
  if (index === -1) {
    lines.push(config);
    return;
  }
  // Area+Line pairs share a dataKey — keep the later config (Line over Area).
  lines[index] = config;
}

/** `ChartLegendHoverProvider` needs a stable `onHoverChange` — plot marks never drive the legend hover back. */
function noopLegendHoverChange(): void {
  /* no-op */
}

function tryAppendSeriesBar(
  child: ReactElement,
  lines: LineConfig[],
  barDataKeys: string[],
): boolean {
  const name = getChartChildComponentName(child);
  if (!(child.type === SeriesBar || name === "SeriesBar")) {
    return false;
  }
  const props = child.props as SeriesBarProps;
  if (!props.dataKey) {
    return true;
  }
  barDataKeys.push(props.dataKey);
  upsertLineConfig(lines, {
    dataKey: props.dataKey,
    name: props.name,
    stroke: props.stroke || props.fill || "var(--chart-line-primary)",
    strokeWidth: 0,
    yAxisId: props.yAxisId,
    ...(props.fillStyle === "hatch" ? { legendMarker: "hollow" as const } : {}),
  });
  return true;
}

function tryAppendLine(child: ReactElement, lines: LineConfig[]): boolean {
  const name = getChartChildComponentName(child);
  if (!(child.type === Line || name === "Line")) {
    return false;
  }
  const props = child.props as LineProps;
  if (props.dataKey) {
    upsertLineConfig(lines, {
      dataKey: props.dataKey,
      name: props.name,
      stroke: props.stroke || "var(--chart-line-primary)",
      strokeWidth: props.strokeWidth ?? 2.5,
      yAxisId: props.yAxisId,
      ...(props.dashFromIndex === 0 ? { legendMarker: "dashed" as const } : {}),
    });
  }
  return true;
}

function tryAppendArea(child: ReactElement, lines: LineConfig[]): boolean {
  const name = getChartChildComponentName(child);
  if (!(child.type === Area || name === "Area")) {
    return false;
  }
  const props = child.props as AreaProps;
  if (props.dataKey) {
    upsertLineConfig(lines, {
      dataKey: props.dataKey,
      name: props.name,
      stroke: props.stroke || props.fill || "var(--chart-line-primary)",
      strokeWidth: props.strokeWidth ?? 2,
      yAxisId: props.yAxisId,
      ...(props.dashFromIndex === 0 ? { legendMarker: "dashed" as const } : {}),
    });
  }
  return true;
}

function extractComposedSeries(children: ReactNode): {
  lines: LineConfig[];
  barDataKeys: string[];
} {
  const lines: LineConfig[] = [];
  const barDataKeys: string[] = [];

  Children.forEach(children, (child) => {
    if (!isValidElement(child)) {
      return;
    }
    if (tryAppendSeriesBar(child, lines, barDataKeys)) {
      return;
    }
    if (tryAppendLine(child, lines)) {
      return;
    }
    tryAppendArea(child, lines);
  });

  return { lines, barDataKeys };
}

function computeComposedYScaleDomainMax(
  data: Record<string, unknown>[],
  lines: LineConfig[],
  barDataKeys: string[],
): number | undefined {
  const otherKeys = lines.map((line) => line.dataKey).filter((key) => !barDataKeys.includes(key));
  const max = Math.max(stackedValueExtent(data, barDataKeys)[1], valueExtent(data, otherKeys)[1]);
  return max > 0 ? max : undefined;
}

// Dual-axis — RM-121
/** One plotted series as the dual-axis planner sees it. */
interface DualAxisSeries {
  dataKey: string;
  axisId: string;
  /** Columns and areas are lengths: their axis always includes 0 (`charts-honesty`). */
  length: boolean;
  bar: boolean;
}

function collectDualAxisSeries(children: ReactNode): DualAxisSeries[] {
  const series: DualAxisSeries[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const name = getChartChildComponentName(child);
    const props = child.props as { dataKey?: string; yAxisId?: string | number };
    if (!props.dataKey) return;
    if (child.type === SeriesBar || name === "SeriesBar") {
      series.push({
        dataKey: props.dataKey,
        axisId: normalizeYAxisId(props.yAxisId),
        length: true,
        bar: true,
      });
    } else if (child.type === Area || name === "Area") {
      series.push({
        dataKey: props.dataKey,
        axisId: normalizeYAxisId(props.yAxisId),
        length: true,
        bar: false,
      });
    } else if (child.type === Line || name === "Line") {
      series.push({
        dataKey: props.dataKey,
        axisId: normalizeYAxisId(props.yAxisId),
        length: false,
        bar: false,
      });
    }
  });
  return series;
}

/** `[min, max]` of an axis' values, counting a stacked column set as its two towers. */
function dualAxisExtent(
  data: Record<string, unknown>[],
  series: DualAxisSeries[],
  stacked: boolean,
): [number, number] {
  const barKeys = stacked ? series.filter((s) => s.bar).map((s) => s.dataKey) : [];
  const otherKeys = series.filter((s) => !barKeys.includes(s.dataKey)).map((s) => s.dataKey);
  const others = valueExtent(data, otherKeys);
  if (barKeys.length === 0) return others;
  // Zero-including, like every axis that carries a column.
  const [lo, hi] = stackedValueExtent(data, barKeys);
  return [Math.min(lo, others[0]), Math.max(hi, others[1])];
}

/** The two resolved axes of a dual-axis `ComposedChart`, keyed by their ids. */
interface DualAxisPlan {
  leftId: string;
  rightId: string;
  left: DualAxisResolved;
  right: DualAxisResolved;
}

function pinnedDomainOf(children: ReactNode, axisId: string): [number, number] | undefined {
  let pinned: [number, number] | undefined;
  Children.forEach(children, (child) => {
    if (!isValidElement(child) || getChartChildComponentName(child) !== "YAxis") return;
    const props = child.props as YAxisProps;
    if (normalizeYAxisId(props.yAxisId) !== axisId || !props.domain) return;
    const [lo, hi] = props.domain;
    if (typeof lo === "number" && typeof hi === "number") pinned = [lo, hi];
  });
  return pinned;
}

/**
 * Plan both value axes (RM-121). `null` unless `yAxes` is set AND the
 * visible series sit on exactly two axis groups, one of them the primary.
 */
function planDualAxes({
  children,
  data,
  hiddenKeys,
  stacked,
  yAxes,
  innerHeight,
  maxTicks,
}: {
  children: ReactNode;
  data: Record<string, unknown>[];
  hiddenKeys?: ReadonlySet<string>;
  stacked: boolean;
  yAxes?: DualAxisOptions;
  innerHeight: number;
  maxTicks: number;
}): DualAxisPlan | null {
  if (!yAxes) return null;
  const series = collectDualAxisSeries(children).filter((s) => !hiddenKeys?.has(s.dataKey));
  const ids = Array.from(new Set(series.map((s) => s.axisId)));
  const rightId = ids.find((id) => id !== DEFAULT_Y_AXIS_ID);
  if (ids.length !== 2 || !ids.includes(DEFAULT_Y_AXIS_ID) || !rightId) return null;
  const inputFor = (axisId: string) => {
    const own = series.filter((s) => s.axisId === axisId);
    return {
      extent: pinnedDomainOf(children, axisId) ?? dualAxisExtent(data, own, stacked),
      lengthEncoding: own.some((s) => s.length),
    };
  };
  const { left, right } = resolveDualAxisDomains(inputFor(DEFAULT_Y_AXIS_ID), inputFor(rightId), {
    ...yAxes,
    targetTicks: tickTargetForHeight(innerHeight),
    maxTicks,
  });
  return { leftId: DEFAULT_Y_AXIS_ID, rightId, left, right };
}

/**
 * Hand each direct `YAxis` its planned `domain`/`ticks` and the `Grid` the
 * shared rows (RM-121). An explicit `ticks`/`rowTickValues` prop wins.
 */
function applyDualAxisPlan(children: ReactNode, plan: DualAxisPlan): ReactNode {
  const axisFor = (id: string) =>
    id === plan.rightId ? plan.right : id === plan.leftId ? plan.left : undefined;
  return Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    const name = getChartChildComponentName(child);
    if (name === "YAxis") {
      const props = child.props as YAxisProps;
      const axis = axisFor(normalizeYAxisId(props.yAxisId));
      if (!axis) return child;
      return cloneElement(child as ReactElement<YAxisProps>, {
        domain: axis.domain,
        ticks: props.ticks ?? axis.ticks,
      });
    }
    if (name === "Grid") {
      const props = child.props as GridProps;
      const axis = axisFor(normalizeYAxisId(props.yAxisId));
      if (!axis?.ticks || props.rowTickValues) return child;
      return cloneElement(child as ReactElement<GridProps>, { rowTickValues: axis.ticks });
    }
    return child;
  });
}

// Dual-axis — RM-121
/**
 * A default `ChartTooltip` borrows ONE `YAxis unit` for every row (RM-109),
 * so on two axes the right axis' "%" would land on the left series too. In
 * dual mode a tooltip that set no `rows`/`content`/`unit` gets a row builder
 * whose rows each carry their OWN axis' unit.
 */
function withDualAxisTooltipRows(
  children: ReactNode,
  lines: LineConfig[],
  hiddenKeys: ReadonlySet<string> | undefined,
): ReactNode {
  const unitByAxis = new Map<string, string | undefined>();
  Children.forEach(children, (child) => {
    if (!isValidElement(child) || getChartChildComponentName(child) !== "YAxis") return;
    const props = child.props as YAxisProps;
    unitByAxis.set(normalizeYAxisId(props.yAxisId), props.unit);
  });
  const visible = lines.filter((line) => !hiddenKeys?.has(line.dataKey));
  const rows = (point: Record<string, unknown>): TooltipRow[] =>
    visible.map((line) => ({
      color: line.stroke,
      label: line.name ?? line.dataKey,
      value: (point[line.dataKey] as number) ?? 0,
      unit: unitByAxis.get(normalizeYAxisId(line.yAxisId)),
    }));
  return Children.map(children, (child) => {
    if (!isValidElement(child) || getChartChildComponentName(child) !== "ChartTooltip")
      return child;
    const props = child.props as ChartTooltipProps;
    if (props.rows || props.content || props.unit != null) return child;
    return cloneElement(child as ReactElement<ChartTooltipProps>, { rows });
  });
}

// Percent stacking — RM-121
/**
 * `stacked="percent"`: the bars draw in fraction space, so the primary
 * `YAxis` is pinned to exactly `[0, 1]` (`resolveStackDomain`) and prints
 * percent unless it set its own format — the same rule as `BarChart`. A
 * `ChartTooltip` that set no format keeps plain numbers: its rows are the raw
 * values, which the axis' percent style would misprint.
 */
function applyPercentStack(children: ReactNode): ReactNode {
  return applyPercentStackAxes(children, {
    isStackAxis: (props) => normalizeYAxisId((props as YAxisProps).yAxisId) === DEFAULT_Y_AXIS_ID,
    pinDomain: true,
    tooltipNumbers: true,
  });
}

interface ChartInnerProps {
  width: number;
  height: number;
  data: Record<string, unknown>[];
  xDataKey: string;
  xScaleType?: ChartXScaleType;
  margin: Margin;
  animationDuration: number;
  animationEasing?: string;
  enterTransition?: Transition;
  revealSignature?: string;
  yDomainTweenDuration?: number;
  children: ReactNode;
  containerRef: React.RefObject<HTMLDivElement | null>;
  barSize?: number;
  maxBarSize?: number;
  groupGap?: number;
  stacked?: boolean | "percent";
  stackGap?: number;
  insetBars?: boolean;
  chartStatus?: ChartStatus;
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
  /** Toggled-off series keys (RM-118) — see `TimeSeriesChartInnerProps.hiddenKeys`. */
  hiddenKeys?: ReadonlySet<string>;
  /**
   * The legend item currently hovered or keyboard-focused (RM-118, `Refs
   * #545`) — same seam `LineChart`/`AreaChart` forward into
   * `ChartSeriesModeProvider`.
   */
  legendHoveredKey?: string | null;
  /**
   * The container legend engine's own `visible` (RM-118, sitting 3, R4) —
   * see `TimeSeriesChartInnerProps.legendVisible`'s doc for why this
   * suppresses RM-110's `SeriesKeyRow` fallback at narrow widths.
   */
  legendVisible?: boolean;
  /** F09 — see `TimeSeriesChartInnerProps.onVisibleRowsChange`. */
  onVisibleRowsChange?: (rows: readonly Record<string, unknown>[] | null) => void;
  /** Dual-axis — RM-121: see `ComposedChartProps.yAxes`. */
  yAxes?: DualAxisOptions;
  /** Dual-axis — RM-121: the per-axis column groups of `ChartTooltip variant="table"`. */
  tooltipAxisGroups?: readonly ChartTooltipTableAxisGroup[];
  /** Navigator — RM-140: the container's navigator props, handed to the shell whole. */
  navigator?: ChartNavigatorProps;
  /** Selection gestures — RM-142: handed to the shell whole. */
  gestures?: ChartSelectionGestureProps;
}

function ChartInner({
  width,
  height,
  data,
  xDataKey,
  xScaleType,
  margin,
  animationDuration,
  animationEasing,
  enterTransition,
  revealSignature,
  yDomainTweenDuration,
  children,
  containerRef,
  barSize,
  maxBarSize,
  groupGap,
  stacked = false,
  stackGap = 0,
  insetBars = true,
  chartStatus,
  loadingLabel,
  copyValueOnActivate,
  onDatapointClick,
  datapointLabel,
  maxInteractiveDatapoints,
  onPhaseChange,
  hiddenKeys,
  legendHoveredKey,
  legendVisible,
  onVisibleRowsChange,
  yAxes,
  tooltipAxisGroups,
  navigator,
  gestures,
}: ChartInnerProps) {
  // Dual-axis — RM-121: plan both value axes, then hand the plan to the
  // direct `YAxis`/`Grid` children as ordinary `domain`/`ticks` props — the
  // shell's RM-108 value-axis path pins them, so nothing below changes.
  const { density } = useChartConfig();
  const percentChildren = useMemo(
    () => (stacked === "percent" ? applyPercentStack(children) : children),
    [children, stacked],
  );
  const dualInnerHeight = height - margin.top - margin.bottom;
  const dualPlan = useMemo(
    () =>
      planDualAxes({
        children: percentChildren,
        data,
        hiddenKeys,
        stacked: Boolean(stacked),
        yAxes,
        innerHeight: dualInnerHeight,
        maxTicks: density === "sm" || density === "xs" ? 4 : 7,
      }),
    [percentChildren, data, hiddenKeys, stacked, yAxes, dualInnerHeight, density],
  );
  const plotChildren = useMemo(
    () => (dualPlan ? applyDualAxisPlan(percentChildren, dualPlan) : percentChildren),
    [percentChildren, dualPlan],
  );
  // See `use-stable-value.ts`: collapses back to the previous reference when
  // the extracted series content is unchanged, even though `children` gets a
  // fresh identity from React on every parent render.
  const { lines, barDataKeys: allBarDataKeys } = useStableValue(
    useMemo(() => extractComposedSeries(children), [children]),
  );
  // As in `BarChart`, a series toggled off in the legend leaves the stack (or the
  // group) and the axis: the others close up.
  const barDataKeys = useMemo(
    () => allBarDataKeys.filter((key) => !hiddenKeys?.has(key)),
    [allBarDataKeys, hiddenKeys],
  );
  const shellChildren = useMemo(
    () => (dualPlan ? withDualAxisTooltipRows(plotChildren, lines, hiddenKeys) : plotChildren),
    [dualPlan, plotChildren, lines, hiddenKeys],
  );

  // The layout `BarChart` stacks with: positive and negative parts apart, or
  // (RM-121) each x's segments as shares of its positive total.
  const stackLayout = useMemo(
    () =>
      stacked && barDataKeys.length > 0
        ? computeBarStackLayout({
            data,
            keys: barDataKeys,
            mode: stacked === "percent" ? "percent" : "stacked",
          })
        : null,
    [data, barDataKeys, stacked],
  );
  const percentLayout = stackLayout?.mode === "percent" ? stackLayout : null;

  const composedStackOffsets = useMemo(
    () => (stackLayout ? stackStartOffsets(stackLayout.extents) : undefined),
    [stackLayout],
  );

  const visibleLines = useMemo(
    () => lines.filter((line) => !hiddenKeys?.has(line.dataKey)),
    [lines, hiddenKeys],
  );
  const yScaleDomainMax = useMemo(
    () =>
      percentLayout
        ? 1
        : stacked && barDataKeys.length > 0
          ? computeComposedYScaleDomainMax(data, visibleLines, barDataKeys)
          : undefined,
    [data, visibleLines, barDataKeys, stacked, percentLayout],
  );

  // With every bar toggled off the columns keep their room, so the lines stay put.
  const layoutBarDataKeys = barDataKeys.length > 0 ? barDataKeys : allBarDataKeys;

  // One clip per chart instance: a fixed id makes every chart on a page
  // clip to the FIRST chart's rect (`url(#…)` resolves document-wide).
  const clipPathId = `composed-chart-grow-clip-${useSvgId()}`;
  // #610: `SeriesBar` and `Line`/`Area`'s `SeriesHoverDim` dim through
  // `ChartLegendHoverProvider`, by position among the series on show (the
  // shell drops the hidden ones) — map the hovered legend KEY to that index
  // (same seam `ScatterChart` mounts). A hidden series dims nothing.
  const legendHoveredIndex = useMemo(() => {
    if (legendHoveredKey == null) return null;
    const index = visibleLines.findIndex((line) => line.dataKey === legendHoveredKey);
    return index >= 0 ? index : null;
  }, [legendHoveredKey, visibleLines]);
  const chart = (
    // Same seam Line/Area mount `ChartSeriesModeProvider` at (RM-118): wraps
    // the WHOLE `TimeSeriesChartInner` tree so `legendHoveredKey` reaches the
    // shared hover-dim fade. `ComposedChart` has no `focusOnHover`/`nulls`
    // prop of its own yet, so both stay at the provider's own defaults —
    // this wiring is additive, byte-identical when `legend` is unset.
    <ChartSeriesModeProvider legendHoveredKey={legendHoveredKey}>
      <ChartLegendHoverProvider
        hoveredIndex={legendHoveredIndex}
        onHoverChange={noopLegendHoverChange}
      >
        <TimeSeriesChartInner
          animationDuration={animationDuration}
          animationEasing={animationEasing}
          clipPathId={clipPathId}
          composedBarDataKeys={layoutBarDataKeys.length > 0 ? layoutBarDataKeys : undefined}
          composedBarGap={groupGap}
          composedBarInset={insetBars}
          composedBarSize={barSize}
          composedMaxBarSize={maxBarSize}
          composedStacked={Boolean(stacked)}
          composedStackGap={stackGap}
          composedStackOffsets={composedStackOffsets}
          containerRef={containerRef}
          chartStatus={chartStatus}
          data={data}
          enterTransition={enterTransition}
          height={height}
          hiddenKeys={hiddenKeys}
          legendVisible={legendVisible}
          lines={lines}
          loadingLabel={loadingLabel}
          margin={margin}
          navigator={navigator}
          {...gestures}
          onPhaseChange={onPhaseChange}
          onVisibleRowsChange={onVisibleRowsChange}
          revealSignature={revealSignature}
          width={width}
          xDataKey={xDataKey}
          xScaleType={xScaleType}
          yDomainTweenDuration={yDomainTweenDuration}
          yScaleDomainMax={yScaleDomainMax}
        >
          {shellChildren}
        </TimeSeriesChartInner>
      </ChartLegendHoverProvider>
    </ChartSeriesModeProvider>
  );
  const chartWithStack = percentLayout ? (
    <SeriesBarStackExtentsContext.Provider value={percentLayout.extents}>
      {chart}
    </SeriesBarStackExtentsContext.Provider>
  ) : (
    chart
  );
  const chartWithAxes = dualPlan ? (
    <DualAxisContext.Provider value={true}>
      <ChartTooltipTableAxisGroupsContext.Provider value={tooltipAxisGroups}>
        {chartWithStack}
      </ChartTooltipTableAxisGroupsContext.Provider>
    </DualAxisContext.Provider>
  ) : (
    chartWithStack
  );

  // The provider sits ABOVE the chart body so the shell (and every shape
  // primitive under it) can read the drill-down registry from context. Its
  // own `disabled` default makes it a no-op with neither prop set.
  return (
    <AutoChartDatapointProvider
      datapointLabel={datapointLabel}
      maxInteractiveDatapoints={maxInteractiveDatapoints}
      copyValueOnActivate={copyValueOnActivate}
      onDatapointClick={onDatapointClick}
    >
      {chartWithAxes}
    </AutoChartDatapointProvider>
  );
}

/** The props `ComposedChartPlot` renders from: resolved by `COMPOSED_CHART`, less the tooltip switch. */
type ComposedChartPlotProps = Omit<
  ResolvedProps<ComposedChartProps, typeof COMPOSED_CHART>,
  "tooltip"
>;

const ComposedChartPlot = forwardRef<HTMLDivElement, ComposedChartPlotProps>(function ComposedChart(
  {
    data,
    xDataKey,
    xScale: xScaleType,
    margin: marginProp,
    animationDuration,
    animationEasing,
    enterTransition,
    revealSignature,
    yDomainTweenDuration,
    aspectRatio,
    plotHeight,
    className,
    status,
    loadingLabel,
    children,
    barSize,
    maxBarSize,
    groupGap,
    stacked,
    stackGap,
    insetBars,
    onPhaseChange,
    copyValueOnActivate,
    onDatapointClick,
    datapointLabel,
    maxInteractiveDatapoints,
    accessibleLabel,
    accessibleDescription: authoredDescription,
    hoverCategory,
    onHoverCategory,
    selectionStates,
    dimExcluded,
    legend,
    yAxes,
    // Navigator — RM-140
    scrollbar,
    window: navigatorWindow,
    defaultWindow,
    onWindowChange,
    minSpan,
    align,
    maxVisiblePoints,
    maxVisibleItems, // Category scrolling — RM-141 (band x)
    windowDomain,
    zoom,
    // Selection gestures — RM-142
    selectionGestures,
    onSelectionIntent,
    selectionConfirm,
    selectionField,
    selectionHitRule,
    selectionToolbar,
    ...props
  },
  forwardedRef,
) {
  const hoverLinked = hoverCategory !== undefined || onHoverCategory !== undefined;
  const internalRef = useRef<HTMLDivElement>(null);
  const margin = resolveChartMargin(marginProp, DEFAULT_CARTESIAN_MARGIN);

  // Legend engine (RM-118) — see the identical comment in `line-chart.tsx`.
  // `children` is walked a second time here (cheap) so the legend items and
  // the container's own width measurement are both available BEFORE
  // `ChartParentSize` mounts, at the level the legend needs to sit beside the plot.
  const composedSeriesForLegend = useStableValue(
    useMemo(() => extractComposedSeries(children), [children]),
  );
  // F09: `legend={{ values: true }}` prints each series' last point inside the
  // visible x window; the shell reports that window's rows (null = all rows).
  const legendValues = legendWantsValues(legend);
  const [visibleRows, setVisibleRows] = useState<readonly Record<string, unknown>[] | null>(null);
  const legendRows = legendValues ? (visibleRows ?? data) : null;
  const legendItems: (ChartLegendEntry & LegendDashedSeries)[] = useMemo(
    () =>
      composedSeriesForLegend.lines.map((line) => ({
        key: line.dataKey,
        label: line.name ?? line.dataKey,
        color: line.stroke || "var(--chart-line-primary)",
        kind: "series" as const,
        ...legendMarkerFields(line.legendMarker),
        ...(legendRows ? { value: lastLegendValue(legendRows, line.dataKey) } : {}),
      })),
    [composedSeriesForLegend, legendRows],
  );
  // A percent stack puts a percent format on its axis; raw values would lie in it.
  // Each series reads the `YAxis` on its own `yAxisId`; two axes that format
  // differently leave the legend plain (see `findAxisValueFormat`).
  const legendFormat = useMemo(
    () =>
      stacked === "percent"
        ? {}
        : findAxisValueFormat(
            children,
            ["YAxis"],
            composedSeriesForLegend.lines.map((line) => line.yAxisId),
          ),
    [children, stacked, composedSeriesForLegend],
  );
  const [legendHoveredIndex, setLegendHoveredIndex] = useState<number | null>(null);
  const [legendHoveredKey, setLegendHoveredKey] = useState<string | null>(null);
  const handleLegendHoverChange = useCallback(
    (index: number | null) => {
      setLegendHoveredIndex(index);
      setLegendHoveredKey(index == null ? null : (legendItems[index]?.key ?? null));
    },
    [legendItems],
  );
  // split layout — RM-121: one legend row per value axis, each named by its
  // side label. Only read when `legend.layout` resolves to `"split"`.
  const leftSideLabel = useSideLabel("auto", "left");
  const rightSideLabel = useSideLabel("auto", "right");
  const legendSplitGroups = useMemo(() => {
    const keysByAxis = new Map<string, string[]>();
    for (const line of composedSeriesForLegend.lines) {
      const axisId = normalizeYAxisId(line.yAxisId);
      keysByAxis.set(axisId, [...(keysByAxis.get(axisId) ?? []), line.dataKey]);
    }
    const rightId = Array.from(keysByAxis.keys()).find((id) => id !== DEFAULT_Y_AXIS_ID);
    if (keysByAxis.size !== 2 || !keysByAxis.has(DEFAULT_Y_AXIS_ID) || !rightId) return undefined;
    return [
      { id: DEFAULT_Y_AXIS_ID, label: leftSideLabel, keys: keysByAxis.get(DEFAULT_Y_AXIS_ID)! },
      { id: rightId, label: rightSideLabel, keys: keysByAxis.get(rightId)!, align: "end" as const },
    ];
  }, [composedSeriesForLegend, leftSideLabel, rightSideLabel]);
  // The tooltip table sorts its rows by what they SAY, so a named series must be
  // listed by its name here, not by its column key.
  const tooltipAxisGroups = useMemo(() => {
    const labels = new Map(
      composedSeriesForLegend.lines.map((line) => [line.dataKey, line.name ?? line.dataKey]),
    );
    return legendSplitGroups?.map((group) => ({
      ...group,
      keys: group.keys.map((key) => labels.get(key) ?? key),
    }));
  }, [composedSeriesForLegend, legendSplitGroups]);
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
  // Inside a session a provisional set paints through the series layer too.
  const sessionPaint = containerSelection.session.enabled;
  const containerLegend = useContainerLegend({
    legend,
    splitGroups: legendSplitGroups,
    items: legendItems,
    hoveredIndex: legendHoveredIndex,
    onHoverChange: handleLegendHoverChange,
    valueFormat: legendFormat.valueFormat,
    currency: legendFormat.currency,
  });
  const accessibleDescription = useDescriptionWithNote(
    accessibleLabel,
    authoredDescription,
    containerLegend.hiddenKeys,
  );

  // Merge the forwarded ref with the internal containerRef (used for tooltip anchoring).
  const mergedRef = useMemo(() => mergeRefs(internalRef, forwardedRef), [forwardedRef]);

  const {
    role,
    "aria-label": ariaLabel,
    "aria-describedby": ariaDescribedby,
    tabIndex,
    descId,
  } = useChartA11yContainerProps(accessibleLabel, accessibleDescription);
  const [chartPhase, setChartPhase] = useState<ChartPhase>(() => resolveRestingChartPhase(status));
  const handlePhaseChange = useCallback(
    (phase: ChartPhase) => {
      setChartPhase(phase);
      onPhaseChange?.(phase);
    },
    [onPhaseChange],
  );

  const showLoadingLabel = Boolean(
    loadingLabel?.trim() &&
    (chartPhase === "loading" ||
      chartPhase === "exiting" ||
      chartPhase === "gridTweenReady" ||
      chartPhase === "revealingLoading"),
  );

  // RM-145: the selection root (toolbar + session) wraps the legend-wrapped plot.
  const legendWrapped = containerLegend.wrap(
    <ChartPlotRoot
      plotBox={{ aspectRatio, plotHeight, defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT }}
      aria-describedby={ariaDescribedby}
      aria-label={ariaLabel}
      className={cn("relative w-full", className)}
      ref={mergedRef}
      role={role}
      style={{ touchAction: CHART_TOUCH_ACTION }}
      tabIndex={tabIndex}
      {...props}
    >
      <ChartA11yLabel descId={descId} description={accessibleDescription} />
      <ChartSelectionProvider dimExcluded={dimExcluded} selectionStates={selectionStates}>
        <ChartHoverLinkProvider hoverCategory={hoverCategory} onHoverCategory={onHoverCategory}>
          <ChartParentSize>
            {({ width, height }) => (
              <ChartInner
                animationDuration={animationDuration}
                animationEasing={animationEasing}
                groupGap={groupGap}
                barSize={barSize}
                chartStatus={status}
                containerRef={internalRef}
                data={data}
                datapointLabel={datapointLabel}
                enterTransition={enterTransition}
                height={height}
                hiddenKeys={containerLegend.hiddenKeys}
                legendHoveredKey={legendHoveredKey}
                legendVisible={containerLegend.visible}
                loadingLabel={loadingLabel}
                margin={margin}
                navigator={{
                  scrollbar,
                  window: navigatorWindow,
                  defaultWindow,
                  onWindowChange,
                  minSpan,
                  align,
                  maxVisiblePoints,
                  maxVisibleItems,
                  windowDomain,
                  zoom,
                }}
                gestures={{
                  selectionGestures,
                  onSelectionIntent,
                  selectionConfirm,
                  selectionField,
                  selectionHitRule,
                  selectionToolbar,
                }}
                maxInteractiveDatapoints={maxInteractiveDatapoints}
                copyValueOnActivate={copyValueOnActivate}
                onDatapointClick={onDatapointClick}
                maxBarSize={maxBarSize}
                onPhaseChange={handlePhaseChange}
                onVisibleRowsChange={legendValues ? setVisibleRows : undefined}
                revealSignature={revealSignature}
                stacked={stacked}
                insetBars={insetBars}
                stackGap={stackGap}
                width={width}
                xDataKey={xDataKey}
                xScaleType={xScaleType}
                yAxes={yAxes}
                tooltipAxisGroups={tooltipAxisGroups}
                yDomainTweenDuration={yDomainTweenDuration}
              >
                {children}
                {selectionStates || sessionPaint ? <ChartSelectionSeriesLayer /> : null}
                {hoverLinked ? <ChartHoverLinkIndicator /> : null}
              </ChartInner>
            )}
          </ChartParentSize>
        </ChartHoverLinkProvider>
      </ChartSelectionProvider>
      {showLoadingLabel ? (
        <ChartLoadingLabel exiting={chartPhase !== "loading"} text={loadingLabel} />
      ) : null}
      {!showLoadingLabel && chartPhase === "loading" ? <ChartLoadingAnnouncement /> : null}
    </ChartPlotRoot>,
  );
  return containerSelection.wrap(legendWrapped);
});

// Dual-axis — RM-121
export interface ComposedChartProps {
  /**
   * Two value axes (RM-121). Set it, give each series a `yAxisId` (`SeriesBar`
   * draws on the primary `"left"` axis) and place both `YAxis` as direct
   * children: `align: "ticks"` (default) gives both axes one tick count on the
   * same pixel rows, `proportional` makes them grow by the same factor, and
   * `zero` applies the "both or neither" baseline rule. Columns and areas stay
   * zero-based whatever is asked (`charts-honesty`). Both axes stay visible
   * at the narrow tier. Unset: every axis is independent, as before.
   */
  yAxes?: DualAxisOptions;
}

// Annotations — RM-111
export interface ComposedChartProps extends ChartEditingProps {
  /** Declarative annotations in data units: text notes, ranges, reference lines, row notes. */
  annotations?: readonly ChartAnnotation[];
}
// Analytics — RM-138 / RM-139
export interface ComposedChartProps {
  /**
   * Statistical overlays computed from `data` (ADR 0040 §1): computed `line`/`band`s
   * (average, median, percentile, std-dev, CI) drawn through the annotation layer,
   * and `trend`/`window`/`forecast`/`errorBars` drawn as derived series with a
   * legend entry, a tooltip row and an accessible sentence. Unset: no change.
   */
  analytics?: readonly ChartAnalytic[];
}
// Hover readout — a default `ChartTooltip` unless one is given or `tooltip={false}`
export interface ComposedChartProps extends Pick<TooltipGroupProps, "tooltip"> {
  /**
   * Show a hover/focus tooltip. Default `true`: with no `<ChartTooltip>` child the
   * chart adds a default one; a `<ChartTooltip>` child (for `variant`, `rows`,
   * `content`, …) replaces it. `false` turns the default off.
   */
  tooltip?: boolean;
}
/** Which prop a series child's palette colour lands on (RM-186). */
const COMPOSED_PALETTE_SLOTS: SeriesPaletteSlots = {
  SeriesBar: "fill",
  Line: "stroke",
  Area: "fill",
};

/**
 * @dataShape mixed marks on one shared axis — bars with a line target, for example
 * @avoidWhen a single mark type would do — reach for that container directly
 */
export const ComposedChart = forwardRef<HTMLDivElement, ComposedChartProps>(
  function ComposedChart(rawProps, ref) {
    // RM-182: every default comes from the definition (`COMPOSED_CHART`), aliases first.
    const { tooltip, palette, ...props } = useResolvedChartProps(COMPOSED_CHART, rawProps);
    const seriesChildren = useMemo(
      () => applySeriesPalette(props.children, palette, COMPOSED_PALETTE_SLOTS),
      [props.children, palette],
    );
    const children = useDefaultChartTooltip(seriesChildren, tooltip);
    return useAnnotatedChart(ComposedChartPlot, { ...props, children }, ref);
  },
);

ComposedChart.displayName = "ComposedChart";

export default ComposedChart;

// Palette — RM-186
export interface ComposedChartProps {
  /**
   * Colour ramp for the series (RM-186): each series child that sets no
   * colour of its own takes the next colour of `resolvePalette(palette, n)`.
   * Unset: every such series keeps `--chart-line-primary`, as before.
   */
  palette?: ChartPalette;
}
