"use client";

import type { Transition } from "motion/react";
import { motion } from "motion/react";
import { createContext, useContext, useMemo } from "react";
import { useChartPartSelect } from "./annotations/chart-editing-context";
import { useSvgId } from "./svg-id";
import { DEFAULT_ANIMATION_DURATION_MS } from "./animation";
import {
  type BarStackBounds,
  type BarStackExtents,
  cumulativeStackSegments,
  insetStackSegment,
  stackBounds,
} from "./bar-stacking";
import { chartCssVars, useChart, useYScale } from "./chart-context";
import { useComposedChartContext } from "./composed-chart-context";
import { useChartLegendHover } from "./legend/legend-hover";
import { transitionWithDelay } from "./motion-utils";
import { computeSeriesBarGroupWidth, computeSeriesBarWidth } from "./series-bar-layout";
import {
  HAIRLINE_HATCH_OUTLINE_WIDTH,
  hairlineHatchId,
  isHatchableFill,
  isPaletteFill,
  makeHairlineHatch,
  makeSeriesPattern,
  seriesPatternId,
  type SeriesFillStyle,
} from "./series-pattern";
import { useHighDecoration } from "./use-high-decoration";
import { useResolvedRadius } from "./use-resolved-radius";
import { isLoadingChromePhase } from "./y-domain-utils";

function computeSeriesBarLayout(input: {
  stacked: boolean;
  composedStackOffsets: Map<number, Map<string, number>> | undefined;
  rowIndex: number;
  dataKey: string;
  value: number;
  yScale: (n: number) => number | undefined;
  innerHeight: number;
  /** The zero line in px: every bar's length is measured from it. */
  baseline: number;
  xCenter: number;
  barWidth: number;
  seriesCount: number;
  gap: number;
  seriesIndex: number;
  stackGap: number;
  isLastSeries: boolean;
  radius: number;
  /** Percent stacking — RM-121: this segment's `[lo, hi]` in the scale's fraction space. */
  stackExtent?: readonly [number, number];
  /** The row's `stackBounds`: where `stackGap` cuts, and which parts are outermost. */
  rowBounds?: BarStackBounds;
}): {
  barLeft: number;
  barHeight: number;
  effectiveRadius: number;
  valueY: number;
} {
  const {
    stacked,
    composedStackOffsets,
    rowIndex,
    dataKey,
    value,
    yScale,
    innerHeight,
    baseline,
    xCenter,
    barWidth,
    seriesCount,
    gap,
    seriesIndex,
    stackGap,
    isLastSeries,
    radius,
    stackExtent,
    rowBounds,
  } = input;

  // Percent stacking — RM-121: the segment spans its `bar-stacking.ts` extent.
  if (stacked && stackExtent) {
    const [lo, hi] = stackExtent;
    const baseY = yScale(lo) ?? innerHeight;
    let barHeight = Math.max(0, baseY - (yScale(hi) ?? baseY));
    let valueY = baseY - barHeight;
    // RM-164: `stackGap` comes out of the internal boundaries only.
    if (stackGap > 0 && rowBounds) {
      const [from, to] = insetStackSegment(stackExtent, [baseY, valueY], rowBounds, stackGap);
      valueY = to;
      barHeight = Math.max(0, from - to);
    }
    return {
      barLeft: xCenter - barWidth / 2,
      barHeight,
      effectiveRadius: stackGap > 0 || isLastSeries ? radius : 0,
      valueY,
    };
  }

  if (stacked && composedStackOffsets) {
    const offset = composedStackOffsets.get(rowIndex)?.get(dataKey) ?? 0;
    const end = offset + value;
    let fromY = yScale(offset) ?? baseline;
    // The part's own length, measured from the zero line: negative px is up, positive is down.
    const length = (yScale(value) ?? baseline) - baseline;
    let toY = fromY + length;
    let barHeight = Math.abs(length);
    // RM-164: `stackGap` comes out of the internal boundaries only.
    if (stackGap > 0 && rowBounds) {
      [fromY, toY] = insetStackSegment([offset, end], [fromY, toY], rowBounds, stackGap);
      barHeight = Math.abs(fromY - toY);
    }
    // A stack that crosses zero has an outer part on each side; otherwise it is the last series.
    const isOuterPart =
      rowBounds && rowBounds.min < 0
        ? end === (value < 0 ? rowBounds.min : rowBounds.max)
        : isLastSeries;
    return {
      barLeft: xCenter - barWidth / 2,
      barHeight,
      effectiveRadius: stackGap > 0 || isOuterPart ? radius : 0,
      valueY: Math.min(fromY, toY),
    };
  }

  const groupWidth = computeSeriesBarGroupWidth({ barWidth, seriesCount, gap });
  const valueY = yScale(value) ?? baseline;
  return {
    barLeft: xCenter - groupWidth / 2 + seriesIndex * (barWidth + gap),
    barHeight: Math.abs(baseline - valueY),
    effectiveRadius: radius,
    valueY: Math.min(baseline, valueY),
  };
}

export interface SeriesBarProps {
  /** Key in data for bar height (y value) */
  dataKey: string;
  /** Display name for the legend and tooltip, like `Line`/`Area`'s `name`. Default: `dataKey`. */
  name?: string;
  /**
   * Y-scale group id — the same `yAxisId` `Line`/`Area`/`YAxis` take, so a
   * column can sit on a dual-axis chart's right axis (RM-121). Default: `"left"`.
   */
  yAxisId?: string | number;
  /** Fill color. Default: var(--chart-line-primary) */
  fill?: string;
  /** Tooltip dot color when fill is gradient/pattern. Default: fill */
  stroke?: string;
  /**
   * `"solid"` (default) or `"hatch"` — an outlined hairline hatch in the series
   * colour at any decoration level. Same contract as `Bar`'s `fillStyle`.
   */
  fillStyle?: SeriesFillStyle;
  /**
   * Corner radius for bar top corners. `"theme"` (default) follows the active
   * theme's `--radius` token (squares in high decoration, scales with
   * rounder themes); a number is an explicit px override. #165
   */
  radius?: number | "theme";
  /** Animate grow from baseline. Default: true */
  animate?: boolean;
  /** Opacity for non-hovered bars when another point is hovered (matches BarChart). Default: 0.3 */
  fadedOpacity?: number;
}

// Percent stacking — RM-121
/**
 * `ComposedChart stacked="percent"`: each row's `bar-stacking.ts` extents in
 * fraction space (0–1). Internal — provided only in percent mode.
 */
export const SeriesBarStackExtentsContext = createContext<BarStackExtents | undefined>(undefined);

export function SeriesBar({
  dataKey,
  fill = chartCssVars.linePrimary,
  fillStyle = "solid",
  radius = "theme",
  animate = true,
  fadedOpacity = 0.3,
  yAxisId,
}: SeriesBarProps) {
  // Names the bars' series only while `onPartSelect` needs to tell them apart.
  const partSelect = useChartPartSelect();
  const themeRadius = useResolvedRadius();
  const {
    data,
    xScale,
    xAccessor,
    lines,
    innerHeight,
    innerWidth,
    columnWidth,
    isLoaded,
    animationDuration,
    enterTransition,
    revealEpoch = 0,
    barScale,
    tooltipData,
    chartPhase,
  } = useChart();
  const {
    composedBarDataKeys,
    composedBarSize,
    composedMaxBarSize,
    composedBarGap,
    composedStacked,
    composedStackOffsets,
    composedRowIndexes,
    composedStackGap,
  } = useComposedChartContext();
  const stackExtents = useContext(SeriesBarStackExtentsContext);
  const yScale = useYScale(yAxisId);
  // A `ComposedChart` axis that carries bars always holds zero. Another host
  // (`LineChart`) may leave it out: the bar then stops at the plot's own edge.
  const baseline = Math.min(innerHeight, Math.max(0, yScale(0) ?? innerHeight));

  // While the chart shows loading chrome, rows are fabricated placeholder data
  // (generateChartSkeletonData) — paint bars with a neutral skeleton fill +
  // pulse instead of the real series color (mirrors Line/Area's de-emphasis).
  const isLoadingPhase = isLoadingChromePhase(chartPhase);
  const loadingPulseClassName = isLoadingPhase
    ? "animate-pulse motion-reduce:animate-none"
    : undefined;

  const barKeys = useMemo(() => {
    if (composedBarDataKeys && composedBarDataKeys.length > 0) {
      return composedBarDataKeys;
    }
    return [dataKey];
  }, [composedBarDataKeys, dataKey]);

  const seriesIndex = useMemo(() => {
    const idx = barKeys.indexOf(dataKey);
    return idx >= 0 ? idx : 0;
  }, [barKeys, dataKey]);

  // Decoration pattern fill: active only under high decoration AND for palette fills
  const high = useHighDecoration();
  const patternRawScope = useSvgId();
  const useHatch = fillStyle === "hatch" && isHatchableFill(fill);
  const usePattern = !useHatch && high && isPaletteFill(fill);
  const patternId = useHatch
    ? hairlineHatchId(seriesIndex, patternRawScope)
    : seriesPatternId(seriesIndex, patternRawScope);
  // Loading chrome overrides the series fill with a neutral skeleton token —
  // the real fill (and pattern) is restored automatically on the loading→ready
  // handoff, since `isLoadingPhase` flips false and this expression re-resolves.
  const resolvedFill = isLoadingPhase
    ? "var(--muted)"
    : usePattern || useHatch
      ? `url(#${patternId})`
      : fill;
  const outline = useHatch && !isLoadingPhase ? fill : undefined;
  const outlineWidth = outline ? HAIRLINE_HATCH_OUTLINE_WIDTH : undefined;

  const n = barKeys.length;
  const gap = composedBarGap ?? 4;
  const stackGap = composedStackGap ?? 0;

  const stacked =
    Boolean(composedStacked) &&
    composedStackOffsets != null &&
    composedBarDataKeys != null &&
    composedBarDataKeys.length > 0;

  const isLastSeries = seriesIndex === n - 1;

  const barWidth = useMemo(
    () =>
      computeSeriesBarWidth({
        innerWidth,
        dataLength: data.length,
        columnWidth,
        seriesCount: n,
        composedBarSize,
        composedMaxBarSize,
        composedBarGap: gap,
        stacked,
      }),
    [columnWidth, composedBarSize, composedMaxBarSize, data.length, gap, innerWidth, n, stacked],
  );

  // Resolve "theme" to the active --radius (px), clamped so thin bars don't lozenge. #165
  const resolvedRadius = radius === "theme" ? Math.min(barWidth / 2, themeRadius) : radius;

  const totalAnimDuration = animationDuration || DEFAULT_ANIMATION_DURATION_MS;
  const staggerSpread = totalAnimDuration * 0.4;
  const calculatedStaggerDelay = data.length > 1 ? staggerSpread / 1000 / data.length : 0;
  const { hoveredIndex: legendHoveredIndex } = useChartLegendHover();
  // #610: the legend-hover index is a position in `lines` (every series of the
  // chart, bars included) — the same index `Line`/`Area` compare against —
  // not a position among the bars alone.
  const legendSeriesIndex = lines.findIndex((line) => line.dataKey === dataKey);
  const isLegendDimmed = legendHoveredIndex !== null && legendHoveredIndex !== legendSeriesIndex;
  const hoveredIndex = tooltipData?.index ?? null;

  if (barScale) {
    console.warn(
      "SeriesBar is for time-based ComposedChart / LineChart context. Use Bar inside BarChart for categorical x.",
    );
    return null;
  }

  return (
    <g className="series-bar" data-series-key={partSelect ? dataKey : undefined}>
      {usePattern && <defs>{makeSeriesPattern(seriesIndex, patternId, fill)}</defs>}
      {useHatch && <defs>{makeHairlineHatch(patternId, fill)}</defs>}
      {data.map((d, i) => {
        const value = d[dataKey];
        if (typeof value !== "number" || !Number.isFinite(value)) {
          return null;
        }

        const xCenter = xScale(xAccessor(d)) ?? 0;
        // The stack is keyed by data row; a window shows only some of them.
        const rowIndex = composedRowIndexes?.[i] ?? i;
        const rowExtents = stackExtents?.get(rowIndex);

        const { barLeft, valueY, barHeight, effectiveRadius } = computeSeriesBarLayout({
          stacked,
          composedStackOffsets,
          rowIndex,
          dataKey,
          value,
          yScale,
          innerHeight,
          baseline,
          xCenter,
          barWidth,
          seriesCount: n,
          gap,
          seriesIndex,
          stackGap,
          isLastSeries,
          radius: resolvedRadius,
          stackExtent: rowExtents?.get(dataKey),
          rowBounds:
            stacked && (stackGap > 0 || !rowExtents)
              ? stackBounds(
                  rowExtents
                    ? rowExtents.values()
                    : cumulativeStackSegments(d, barKeys, composedStackOffsets?.get(rowIndex)),
                )
              : undefined,
        });

        const categoryLabel = String(xAccessor(d).getTime());
        const isFaded = (hoveredIndex !== null && hoveredIndex !== i) || isLegendDimmed;

        if (animate && !isLoaded) {
          return (
            <SeriesBarRect
              barHeight={barHeight}
              barWidth={barWidth}
              calculatedStaggerDelay={calculatedStaggerDelay}
              className={loadingPulseClassName}
              enterTransition={enterTransition}
              fadedOpacity={fadedOpacity}
              fill={resolvedFill}
              index={i}
              baseline={baseline}
              isFaded={isFaded}
              key={`${dataKey}-${categoryLabel}-${revealEpoch}`}
              outline={outline}
              radius={effectiveRadius}
              revealEpoch={revealEpoch}
              x={barLeft}
              y={valueY}
            />
          );
        }

        return (
          <motion.rect
            animate={{ opacity: isFaded ? fadedOpacity : 1 }}
            initial={{ opacity: isFaded ? fadedOpacity : 1 }}
            className={loadingPulseClassName}
            fill={resolvedFill}
            height={barHeight}
            key={`${dataKey}-${categoryLabel}`}
            rx={effectiveRadius}
            ry={effectiveRadius}
            stroke={outline}
            strokeWidth={outlineWidth}
            transition={{ opacity: { duration: 0.12 } }}
            width={barWidth}
            x={barLeft}
            y={valueY}
          />
        );
      })}
    </g>
  );
}

SeriesBar.displayName = "SeriesBar";

interface SeriesBarRectProps {
  x: number;
  y: number;
  barWidth: number;
  barHeight: number;
  fill: string;
  radius: number;
  index: number;
  /** The zero line in px, which the bar grows from. */
  baseline: number;
  calculatedStaggerDelay: number;
  enterTransition?: Transition;
  revealEpoch: number;
  isFaded: boolean;
  fadedOpacity: number;
  /** Loading-chrome pulse class, applied instead of a real fill while data is fabricated. */
  className?: string;
  /** Hairline edge (`fillStyle="hatch"`). Unset: no stroke attribute is written. */
  outline?: string;
}

function SeriesBarRect({
  x,
  y,
  barWidth,
  barHeight,
  fill,
  radius,
  index,
  baseline,
  calculatedStaggerDelay,
  enterTransition,
  revealEpoch,
  isFaded,
  fadedOpacity,
  className,
  outline,
}: SeriesBarRectProps) {
  const enterAnim = transitionWithDelay(enterTransition, index * calculatedStaggerDelay);

  return (
    <motion.rect
      animate={{
        height: barHeight,
        y,
        opacity: isFaded ? fadedOpacity : 1,
      }}
      className={className}
      fill={fill}
      initial={{ height: 0, y: baseline, opacity: 1 }}
      key={`series-bar-${index}-${revealEpoch}`}
      rx={radius}
      ry={radius}
      stroke={outline}
      strokeWidth={outline ? HAIRLINE_HATCH_OUTLINE_WIDTH : undefined}
      transition={enterAnim}
      width={barWidth}
      x={x}
    />
  );
}

export default SeriesBar;
