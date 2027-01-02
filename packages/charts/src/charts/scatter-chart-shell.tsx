"use client";

import {
  UnpaintedLabels,
  UnpaintedLabelsProvider,
  useUnpaintedLabelsStore,
} from "./labels/unpainted-labels";
import { scaleLinear, scaleTime } from "d3-scale";
import type { Transition } from "motion/react";
import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { DEFAULT_ANIMATION_EASING } from "./animation";
import { splitChartAnnotationsChild } from "./annotations/chart-annotations";
import { type ChartContextValue, ChartProvider, type LineConfig } from "./chart-context";
import { useAxisLabelRoom, useFitAxisLabels } from "./axis-label-room";
import type { GrowableMargin } from "./chart-margin";
import { useTextMeasurerOf } from "./use-text-measurer";
import {
  isGradientDefComponent,
  isPatternDefComponent,
  isPostOverlayComponent,
} from "./chart-defs";
import {
  useChartEnterReveal,
  useChartPhaseReport,
  useDateBisector,
  useValueAxisConfigs,
  useValueAxisWarnings,
} from "./cartesian-shell-hooks";
import {
  ChartDatapointLayer,
  DEFAULT_MAX_INTERACTIVE_DATAPOINTS,
  useActivateDatapoint,
  useChartDatapointsEnabled,
} from "./chart-datapoint-layer";
import { warnChartOnce } from "./chart-breakpoint";
import { useChartFacetScope } from "./chart-config-context";
import { useChartFormatters } from "./chart-formatters";
import { useChartLocale } from "./chart-locale";
import { type ChartPhase, DEFAULT_CHART_LIFECYCLE } from "./chart-phase";
import { fallbackXLabel, isInvalidDate, parseDateValue } from "./chart-x-value-utils";
import { findYAxisTooltipHint, withYAxisTooltipHint } from "./time-series-chart-shell";
import { type ScatterTargets, ScatterTargetsContext, scatterTargetAt } from "./scatter-targets";
import { useSeriesValueText } from "./tooltip/series-value-text";
import { useChartInteraction } from "./use-chart-interaction";
import {
  ChartSelectionGestureHost,
  ChartSelectionGestureLayer,
} from "./selection/chart-gesture-layer";
import { buildXValueEncoder, type NumericXRuler, NumericXRulerContext } from "./x-scale-mode";
import {
  applyValueAxisConfigs,
  buildYScalesFromDomains,
  collectValueAxisConfigs,
  DEFAULT_Y_AXIS_ID,
  getPrimaryYScale,
  resolveValueAxis,
  valueExtent,
  warnValueAxisOnce,
} from "./y-axis-scales";
import { computeYDomainsByAxis, niceYDomain, resolveValueDomain } from "./y-domain-utils";
// Analytics — RM-138 / RM-139
import { useAnalyticsExtents } from "./analytics/analytics-context";
import { widenDomainForAnalytics } from "./analytics/resolve-analytics";
// Facet scope — RM-120 (#695)
import { useFacetScopedChildren } from "../multiples/facet-scope";

/**
 * How `ScatterChart` interprets `xDataKey` values (#302 — the non-temporal
 * half of #352's `x-scale-mode.ts` work, scoped to Scatter's own two real
 * cases). `"band"` is deliberately NOT offered here: a categorical x for a
 * "two continuous measures" container is a design question (bar/dumbbell
 * territory), not a bug fix, so it stays unsupported and keeps warning.
 */
export type ScatterXScaleType = "time" | "linear";

/**
 * Picks `"linear"` only when EVERY x value is already a `number` — a
 * numeric-looking STRING keeps today's `new Date(...)` coercion (so
 * `xScale` unset/`"time"` stays byte-for-byte unchanged). Explicit
 * `xScaleType` always wins.
 */
export function resolveScatterXScaleType({
  data,
  xDataKey,
  xScaleType,
}: {
  data: Record<string, unknown>[];
  xDataKey: string;
  xScaleType: ScatterXScaleType | undefined;
}): ScatterXScaleType {
  if (xScaleType) {
    return xScaleType;
  }
  if (data.length === 0) {
    return "time";
  }
  const everyValueIsNumber = data.every((d) => typeof d[xDataKey] === "number");
  return everyValueIsNumber ? "linear" : "time";
}

export interface ScatterChartInnerProps {
  width: number;
  height: number;
  data: Record<string, unknown>[];
  xDataKey: string;
  /**
   * How `xDataKey` values are interpreted (#302). Default: `"time"`, unless
   * every value is a `number`, which infers `"linear"`.
   */
  xScaleType?: ScatterXScaleType;
  margin: GrowableMargin;
  animationDuration: number;
  animationEasing?: string;
  enterTransition?: Transition;
  revealSignature?: string;
  children: ReactNode;
  containerRef: React.RefObject<HTMLDivElement | null>;
  lines: LineConfig[];
  onPhaseChange?: (phase: ChartPhase) => void;
  /** Above this many points the keyboard layer is not mounted. Default 500. */
  maxInteractiveDatapoints?: number;
}

export function ScatterChartInner({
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
  children,
  containerRef,
  lines,
  onPhaseChange,
  maxInteractiveDatapoints = DEFAULT_MAX_INTERACTIVE_DATAPOINTS,
}: ScatterChartInnerProps) {
  const unpaintedStore = useUnpaintedLabelsStore(); // Labels — RM-110

  // #514: widened for value-axis labels; `useFitAxisLabels` below settles it.
  const axisLabelRoom = useAxisLabelRoom(marginProp, width);
  const { margin } = axisLabelRoom;
  const { measure } = useTextMeasurerOf(containerRef);
  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);

  // #695: a `ChartMultiples` panel takes the grid's x and y ranges instead of its own rows'.
  // The axes are read off the raw `children`: the scope drops the repeated ones further down,
  // and every panel has to keep the log scale or the pinned end a dropped axis asked for.
  const facet = useChartFacetScope();
  const facetXExtent = facet?.xExtent;

  const resolvedXScaleType = useMemo(
    // A grid of numeric x values is linear in every panel, one with no rows included.
    () =>
      resolveScatterXScaleType({
        data,
        xDataKey,
        xScaleType: xScaleType ?? (facetXExtent ? "linear" : undefined),
      }),
    [data, xDataKey, xScaleType, facetXExtent],
  );

  // `"linear"` reuses #352's synthetic-instant encoder (see `x-scale-mode.ts`)
  // so every downstream consumer — `xScale`, `Grid`, `XAxis`, `ChartTooltip`,
  // the drop lines / extremes in `scatter.tsx` — keeps treating x as a Date
  // and needs no change; only the position math and the label differ.
  // RM-108: `XAxis domain`/`scale` on a numeric x — resolved in raw units the
  // same way a value axis is (pinned ends exact, auto ends niced, log refuses
  // data touching 0), then handed to the encoder as the projection domain.
  const xAxisRequest = useMemo(
    () => collectValueAxisConfigs(children, ["XAxis"])[DEFAULT_Y_AXIS_ID] ?? null,
    [children],
  );
  const numericXAxis = useMemo(() => {
    // The bottom panel's x labels speak for the panels above it, so a shared range always
    // gets round ticks of its own, never one label per row of that one panel.
    const sharesRange = facetXExtent !== undefined && facetXExtent[0] < facetXExtent[1];
    if (resolvedXScaleType !== "linear" || !(xAxisRequest || sharesRange)) {
      return null;
    }
    const extent = facetXExtent ?? valueExtent(data, [xDataKey]);
    return resolveValueAxis({
      autoDomain: niceYDomain(extent),
      dataExtent: extent,
      domain: xAxisRequest?.domain,
      scale: xAxisRequest?.scale,
    });
  }, [data, facetXExtent, resolvedXScaleType, xAxisRequest, xDataKey]);
  useEffect(() => {
    if (numericXAxis && data.length > 0) {
      warnValueAxisOnce("x", numericXAxis.warnings, "XAxis");
    }
  }, [numericXAxis, data.length]);

  const { locale } = useChartLocale();
  const linearEncoder = useMemo(
    () =>
      resolvedXScaleType === "linear"
        ? buildXValueEncoder({
            data,
            type: "linear",
            xDataKey,
            locale,
            numericAxis: numericXAxis
              ? { domain: numericXAxis.domain, scale: numericXAxis.scale }
              : undefined,
          })
        : null,
    [resolvedXScaleType, data, xDataKey, numericXAxis, locale],
  );

  const numericXRuler = useMemo<NumericXRuler | null>(
    () =>
      numericXAxis && linearEncoder
        ? {
            domain: numericXAxis.domain,
            scale: numericXAxis.scale,
            toPosition: (value: number) => linearEncoder.xValueToPosition(value),
          }
        : null,
    [linearEncoder, numericXAxis],
  );

  const xAccessor = useCallback(
    (d: Record<string, unknown>): Date => {
      if (linearEncoder) {
        return linearEncoder.xAccessor(d);
      }
      const value = d[xDataKey];
      return parseDateValue(value);
    },
    [xDataKey, linearEncoder],
  );

  const bisectDate = useDateBisector(xAccessor);

  const xRangePadding = useMemo(() => {
    if (lines.length === 0) {
      return 12;
    }
    const maxRadius = Math.max(...lines.map((line) => line.strokeWidth ?? 5));
    return maxRadius + 10;
  }, [lines]);

  const facetXDomain = facet?.xDomain;
  const xScale = useMemo(() => {
    const dates = numericXRuler
      ? numericXRuler.domain.map((value) => numericXRuler.toPosition(value))
      : resolvedXScaleType === "time" && (facetXDomain || facetXExtent)
        ? (facetXDomain ?? (facetXExtent ?? []).map((time) => new Date(time)))
        : data.map((d) => xAccessor(d));
    const minTime = Math.min(...dates.map((d) => d.getTime()));
    const maxTime = Math.max(...dates.map((d) => d.getTime()));

    return scaleTime<number>()
      .range([xRangePadding, Math.max(xRangePadding, innerWidth - xRangePadding)])
      .domain([minTime, maxTime]);
  }, [
    innerWidth,
    data,
    xAccessor,
    xRangePadding,
    numericXRuler,
    resolvedXScaleType,
    facetXDomain,
    facetXExtent,
  ]);

  const columnWidth = useMemo(() => {
    if (data.length < 2) {
      return 0;
    }
    return innerWidth / (data.length - 1);
  }, [innerWidth, data.length]);

  // RM-108: the data-derived domains first (niced, exactly what
  // `buildYScalesForLines` used to build), then any `YAxis domain`/`scale`
  // request read off the direct children on top.
  const valueAxisConfigs = useValueAxisConfigs(children);
  const analyticsExtents = useAnalyticsExtents(); // Analytics — RM-138
  const facetYDomain = facet?.yDomain;
  const facetYExtent = facet?.yExtent;
  const valueAxes = useMemo(() => {
    const autoDomainsByAxis = computeYDomainsByAxis({
      lines,
      resolveDomain: (dataKeys) => {
        // RM-165: the zero baseline holds only while every value is >= 0
        // (all-positive data keeps `[0, max * 1.1]`); a negative value fits
        // the domain to the data instead of clipping the point below the plot.
        const extent = valueExtent(data, dataKeys);
        const domain = resolveValueDomain(extent, { includeZero: extent[0] >= 0, pad: 0.1 });
        // Analytics — RM-138 / RM-139: `ifOverflow: "extend"` and derived series widen it.
        return widenDomainForAnalytics(domain, analyticsExtents, dataKeys);
      },
    });
    const ownDomain = autoDomainsByAxis[DEFAULT_Y_AXIS_ID];
    if (facetYDomain && ownDomain) autoDomainsByAxis[DEFAULT_Y_AXIS_ID] = facetYDomain;
    return applyValueAxisConfigs({
      autoDomainsByAxis,
      configs: valueAxisConfigs,
      data,
      // A log axis cannot start at the grid's zero, so it fits the grid's raw values (#695).
      extentOf: facetYExtent ? () => facetYExtent : undefined,
      lines,
    });
  }, [analyticsExtents, data, facetYDomain, facetYExtent, lines, valueAxisConfigs]);
  useValueAxisWarnings(valueAxes.warningsByAxis, data.length > 0);

  const yScales = useMemo(
    () =>
      buildYScalesFromDomains({
        lines,
        innerHeight,
        domainsByAxis: valueAxes.domainsByAxis,
        scaleKindsByAxis: valueAxes.scaleKindsByAxis,
      }),
    [innerHeight, lines, valueAxes],
  );

  const yScale = getPrimaryYScale(
    yScales,
    scaleLinear<number>().range([innerHeight, 0]).domain([0, 100]),
  );

  // #352: `xAccessor` coerces any `xDataKey` value via `new Date(...)`; a
  // non-Date-coercible value (e.g. a categorical string) produces an Invalid
  // Date whose `.getTime()` is `NaN`, and `Intl.DateTimeFormat.prototype.format`
  // throws `RangeError: Invalid time value` on it — the identical crash the
  // LineChart/AreaChart shell (time-series-chart-shell.tsx) was guarded
  // against; ScatterChart had an un-synced copy of this memo that still threw.
  // Render a text fallback (the raw value) for the affected point(s) instead.
  //
  // #302: in `"linear"` mode `xAccessor` returns a SYNTHETIC positional
  // instant (see `x-scale-mode.ts`) — formatting it as a date would print a
  // meaningless calendar day (the numeric-x-renders-as-a-date bug). The
  // encoder's own `labelOf` returns the caller's real x value instead, and
  // that value is always "valid" by construction (never the Invalid Date
  // fallback path below).
  const { shortDateFmt } = useChartFormatters();
  const dateLabelInfo = useMemo(() => {
    if (linearEncoder) {
      return { hasInvalid: false, labels: data.map((d) => linearEncoder.labelOf(d)) };
    }
    let hasInvalid = false;
    const labels = data.map((d) => {
      const date = xAccessor(d);
      if (isInvalidDate(date)) {
        hasInvalid = true;
        return fallbackXLabel(d[xDataKey], locale);
      }
      return shortDateFmt.format(date);
    });
    return { hasInvalid, labels };
  }, [data, xAccessor, xDataKey, linearEncoder, shortDateFmt, locale]);

  const dateLabels = dateLabelInfo.labels;

  // Dev-only, once-per-mount diagnostic — mirrors the identical LineChart/AreaChart
  // guard (#352): surfacing WHY the axis/positions look wrong beats a silent
  // fallback. ScatterChart does not yet support a categorical/ordinal x-scale.
  const warnedInvalidXRef = useRef(false);
  useEffect(() => {
    if (
      dateLabelInfo.hasInvalid &&
      !warnedInvalidXRef.current &&
      process.env.NODE_ENV !== "production"
    ) {
      warnedInvalidXRef.current = true;
      console.warn(
        `[ScatterChart] xDataKey "${xDataKey}" contains a value that could not be parsed as a Date. ` +
          "ScatterChart expects Date (or Date-coercible string/number) x values; the chart is rendering a " +
          "text fallback instead of crashing, but x positions will be degenerate.",
      );
    }
  }, [dateLabelInfo.hasInvalid, xDataKey]);

  // revealSignature replays enter.
  const { isLoaded, revealEpoch } = useChartEnterReveal({ animationDuration, revealSignature });
  useChartPhaseReport(isLoaded ? "ready" : "revealing", onPhaseChange);

  const canInteract = isLoaded;

  // Drill-down: the points register themselves (`scatter-targets.ts`); a click looks up
  // the same targets the keyboard layer draws its buttons from.
  const datapointsEnabled = useChartDatapointsEnabled();
  // A button per point costs more than it gives on a dense cloud, so none above the cap.
  const overCap = useMemo(() => {
    if (!datapointsEnabled) return false;
    let count = 0;
    for (const { dataKey } of lines) {
      for (const row of data) {
        const value = row[dataKey];
        if (typeof value === "number" || typeof value === "string") count += 1;
      }
    }
    return count > maxInteractiveDatapoints;
  }, [data, datapointsEnabled, lines, maxInteractiveDatapoints]);
  useEffect(() => {
    if (!overCap) return;
    warnChartOnce(
      "scatter-max-interactive-datapoints",
      `[ScatterChart] more than ${maxInteractiveDatapoints} points: they take clicks but no keyboard ` +
        "focus. Raise `maxInteractiveDatapoints`, or give the data a table (ChartFrame's flip-to-table).",
    );
  }, [maxInteractiveDatapoints, overCap]);
  const activateDatapoint = useActivateDatapoint();
  const seriesValueText = useSeriesValueText(children, lines);
  const scatterTargetsRef = useRef<ScatterTargets>(new Map());
  const handlePlotClick = useCallback(
    (
      { pointerX, pointerY }: { pointerX: number; pointerY: number },
      event: React.MouseEvent<SVGGElement>,
    ) => {
      const target = scatterTargetAt(
        scatterTargetsRef.current,
        pointerX + margin.left,
        pointerY + margin.top,
      );
      if (target) activateDatapoint?.(target, event, "pointer", true);
    },
    [activateDatapoint, margin.left, margin.top],
  );

  const { tooltipData, setTooltipData, interactionHandlers, interactionStyle } =
    useChartInteraction({
      xScale,
      yScale: yScale as ChartContextValue["yScale"],
      yScales: yScales as ChartContextValue["yScales"],
      data,
      lines,
      margin,
      xAccessor,
      bisectDate,
      canInteract,
      onPlotClick: activateDatapoint ? handlePlotClick : undefined,
    });

  // The grid's round ticks belong to the grid's linear domain: a log axis, or one the caller
  // pinned, makes its own.
  const ownYTicks =
    valueAxes.scaleKindsByAxis[DEFAULT_Y_AXIS_ID] === "log" ||
    valueAxisConfigs[DEFAULT_Y_AXIS_ID]?.domain !== undefined;
  const panelScope = useMemo(
    () => (facet && ownYTicks ? { ...facet, yTicks: undefined } : facet),
    [facet, ownYTicks],
  );
  const scopedChildren = useFacetScopedChildren(children, { baseline: false, scope: panelScope });
  useFitAxisLabels(axisLabelRoom, {
    children,
    defaultTicks: panelScope?.yTicks,
    height,
    innerHeight,
    measure,
    quantitativeX: resolvedXScaleType === "linear",
    width,
    yScale,
    yScales,
  });

  if (width < 10 || height < 10) {
    return null;
  }

  const defsChildren: ReactElement[] = [];
  const preOverlayChildren: ReactElement[] = [];
  const postOverlayChildren: ReactElement[] = [];
  // RM-111: a `ChartAnnotations` child paints ranges under the points, the rest over them.
  const annotationBackChildren: ReactElement[] = [];
  const annotationFrontChildren: ReactElement[] = [];
  const yAxisTooltipHint = findYAxisTooltipHint(children);

  Children.forEach(scopedChildren, (rawChild, index) => {
    if (!isValidElement(rawChild)) {
      return;
    }
    const annotationLayers = splitChartAnnotationsChild(rawChild, index);
    if (annotationLayers) {
      annotationBackChildren.push(annotationLayers[0]);
      annotationFrontChildren.push(annotationLayers[1]);
      return;
    }
    // RM-109: threads `<YAxis unit|valueFormat>` into a bare `<ChartTooltip>`
    // that did not already set its own — see time-series-chart-shell.tsx.
    const child = withYAxisTooltipHint(rawChild, yAxisTooltipHint);

    if (isGradientDefComponent(child)) {
      defsChildren.push(child);
    } else if (isPatternDefComponent(child)) {
      preOverlayChildren.push(child);
    } else if (isPostOverlayComponent(child)) {
      postOverlayChildren.push(child);
    } else {
      preOverlayChildren.push(child);
    }
  });

  const contextValue: ChartContextValue = {
    ...DEFAULT_CHART_LIFECYCLE,
    data,
    renderData: data,
    xScale: xScale as ChartContextValue["xScale"],
    yScale: yScale as ChartContextValue["yScale"],
    yScales: yScales as ChartContextValue["yScales"],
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
    xAccessor,
    xScaleType: resolvedXScaleType,
    // A numeric x (linear or log) projects raw values through the same encoder the points use,
    // so an annotation or a highlighted grid column lands where its value is, not at 1970.
    xValueToPosition: linearEncoder?.xValueToPosition,
    xPositionToValue: linearEncoder?.xPositionToValue,
    dateLabels,
  };

  return (
    <NumericXRulerContext.Provider value={numericXRuler}>
      <UnpaintedLabelsProvider store={unpaintedStore}>
        <ChartProvider value={contextValue}>
          <svg aria-hidden="true" className="overflow-visible" height={height} width={width}>
            {defsChildren.length > 0 && <defs>{defsChildren}</defs>}

            <rect fill="transparent" height={height} width={width} x={0} y={0} />

            <g
              {...interactionHandlers}
              style={interactionStyle}
              transform={`translate(${margin.left},${margin.top})`}
            >
              <rect fill="transparent" height={innerHeight} width={innerWidth} x={0} y={0} />

              {annotationBackChildren}
              <ScatterTargetsContext value={scatterTargetsRef}>
                {preOverlayChildren}
              </ScatterTargetsContext>
              {annotationFrontChildren}
              {postOverlayChildren}
              {/* RM-142: renders null unless selection gestures are enabled. */}
              <ChartSelectionGestureLayer margin={margin} xDataKey={xDataKey} />
            </g>
          </svg>
          {/* The keyboard targets: real buttons, outside the aria-hidden svg. */}
          {datapointsEnabled && !overCap ? (
            <ChartDatapointLayer valueText={seriesValueText} />
          ) : null}
          {/* RM-143/144: the gesture controls' host — the svg sits at the plot root's
              origin, so an `absolute inset-0` sibling shares its coordinates. Null when off. */}
          <ChartSelectionGestureHost />
          {/* Point labels a Scatter dropped, restated for AT (RM-110). */}
          <UnpaintedLabels store={unpaintedStore} />
        </ChartProvider>
      </UnpaintedLabelsProvider>
    </NumericXRulerContext.Provider>
  );
}
