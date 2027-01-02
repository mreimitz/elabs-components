"use client";

import { localPoint } from "@visx/event";
import type { scaleLinear, scaleTime } from "@visx/scale";
import { useCallback, useEffect, useRef } from "react";
import type { LineConfig, Margin, TooltipData } from "./chart-context";
import { useScheduledTooltip } from "./use-scheduled-tooltip";
import { useTouchTooltip } from "./use-touch-tooltip";
import { normalizeYAxisId } from "./y-axis-scales";
import { CHART_TOUCH_ACTION } from "./gestures/touch-action";

type ScaleTime = ReturnType<typeof scaleTime<number>>;
type ScaleLinear = ReturnType<typeof scaleLinear<number>>;

/**
 * @deprecated RM-142 removed the drag-range state this described — it reached
 * no consumer callback (only the line highlight band, mid-drag). Selection gestures are the `selection/` engine
 * (`selectionGestures` + `onSelectionIntent`, ADR 0040). The type stays
 * exported for source compatibility and is removed in 6.0.
 */
export interface ChartSelection {
  startX: number;
  endX: number;
  startIndex: number;
  endIndex: number;
  active: boolean;
}

interface UseChartInteractionParams {
  xScale: ScaleTime;
  yScale: ScaleLinear;
  yScales: Record<string, ScaleLinear>;
  data: Record<string, unknown>[];
  lines: LineConfig[];
  margin: Margin;
  xAccessor: (d: Record<string, unknown>) => Date;
  bisectDate: (data: Record<string, unknown>[], date: Date, lo: number) => number;
  canInteract: boolean;
  /**
   * The axis value a series' mark ends at, when that is not its own value: the
   * outer end of a stacked column's part, or the edge of a stacked area's band
   * (#664). Unset: the raw value.
   */
  plottedValue?: (rowIndex: number, dataKey: string, value: number) => number;
  /**
   * Fires on a click inside the plot area, with the nearest datapoint already
   * resolved by the SAME bisector lookup the tooltip uses (#349) — the drill-down
   * path must never re-derive nearest-point maths. `pointerY` is in plot-area
   * coordinates so the caller can pick the closest SERIES on a multi-line chart.
   */
  onPlotClick?: (
    resolved: { tooltip: TooltipData; pointerX: number; pointerY: number },
    event: React.MouseEvent<SVGGElement>,
  ) => void;
}

interface ChartInteractionResult {
  tooltipData: TooltipData | null;
  setTooltipData: React.Dispatch<React.SetStateAction<TooltipData | null>>;
  interactionHandlers: {
    onClick?: (event: React.MouseEvent<SVGGElement>) => void;
    onMouseMove?: (event: React.MouseEvent<SVGGElement>) => void;
    onMouseLeave?: () => void;
    onTouchStart?: (event: React.TouchEvent<SVGGElement>) => void;
    onTouchMove?: (event: React.TouchEvent<SVGGElement>) => void;
    onTouchEnd?: () => void;
  };
  interactionStyle: React.CSSProperties;
}

export function useChartInteraction({
  xScale,
  yScale,
  yScales,
  data,
  lines,
  margin,
  xAccessor,
  bisectDate,
  canInteract,
  plottedValue,
  onPlotClick,
}: UseChartInteractionParams): ChartInteractionResult {
  const { tooltipData, setTooltipData, scheduleTooltip, commitTooltipNow, clearTooltip } =
    useScheduledTooltip<TooltipData>();

  const lastHoveredXRef = useRef<number | null>(null);

  const resolveTooltipFromX = useCallback(
    (pixelX: number): TooltipData | null => {
      const x0 = xScale.invert(pixelX);
      const index = bisectDate(data, x0, 1);
      const d0 = data[index - 1];
      const d1 = data[index];

      if (!d0) {
        return null;
      }

      let d = d0;
      let finalIndex = index - 1;
      if (d1) {
        const d0Time = xAccessor(d0).getTime();
        const d1Time = xAccessor(d1).getTime();
        if (x0.getTime() - d0Time > d1Time - x0.getTime()) {
          d = d1;
          finalIndex = index;
        }
      }

      const yPositions: Record<string, number> = {};
      for (const line of lines) {
        const value = d[line.dataKey];
        if (typeof value === "number") {
          const axisScale = yScales[normalizeYAxisId(line.yAxisId)] ?? yScale;
          yPositions[line.dataKey] =
            axisScale(plottedValue?.(finalIndex, line.dataKey, value) ?? value) ?? 0;
        }
      }

      return {
        point: d,
        index: finalIndex,
        x: xScale(xAccessor(d)) ?? 0,
        yPositions,
      };
    },
    [xScale, yScale, yScales, data, lines, xAccessor, bisectDate, plottedValue],
  );

  const getChartPoint = useCallback(
    (event: React.MouseEvent<SVGGElement>): { x: number; y: number } | null => {
      const point = localPoint(event);
      return point ? { x: point.x - margin.left, y: point.y - margin.top } : null;
    },
    [margin.left, margin.top],
  );

  const handleClick = useCallback(
    (event: React.MouseEvent<SVGGElement>) => {
      if (!onPlotClick) {
        return;
      }
      const chartPoint = getChartPoint(event);
      if (!chartPoint) {
        return;
      }
      const tooltip = resolveTooltipFromX(chartPoint.x);
      if (tooltip) {
        onPlotClick({ tooltip, pointerX: chartPoint.x, pointerY: chartPoint.y }, event);
      }
    },
    [getChartPoint, onPlotClick, resolveTooltipFromX],
  );

  const handleMouseMove = useCallback(
    (event: React.MouseEvent<SVGGElement>) => {
      const chartPoint = getChartPoint(event);
      if (!chartPoint) {
        return;
      }

      lastHoveredXRef.current = chartPoint.x;
      const tooltip = resolveTooltipFromX(chartPoint.x);
      if (tooltip) {
        scheduleTooltip(tooltip);
      }
    },
    [getChartPoint, resolveTooltipFromX, scheduleTooltip],
  );

  const handleMouseLeave = useCallback(() => {
    lastHoveredXRef.current = null;
    clearTooltip();
  }, [clearTooltip]);

  const resolveTouch = useCallback(
    (point: { x: number }): TooltipData | null => {
      lastHoveredXRef.current = point.x - margin.left;
      return resolveTooltipFromX(lastHoveredXRef.current);
    },
    [margin.left, resolveTooltipFromX],
  );
  const touchHandlers = useTouchTooltip({
    resolveAt: resolveTouch,
    commitTooltipNow,
    scheduleTooltip,
    clearTooltip,
  });

  // Re-anchor tooltip/crosshair when x-scale or visible data changes (e.g. brush zoom commit).
  useEffect(() => {
    if (!canInteract || lastHoveredXRef.current === null) {
      return;
    }
    const tooltip = resolveTooltipFromX(lastHoveredXRef.current);
    if (tooltip) {
      // Bypass index-only dedupe so x re-snaps when xScale changes after brush zoom.
      setTooltipData(tooltip);
      return;
    }
    clearTooltip();
  }, [canInteract, clearTooltip, resolveTooltipFromX, setTooltipData]);

  const interactionHandlers = canInteract
    ? {
        onClick: onPlotClick ? handleClick : undefined,
        onMouseMove: handleMouseMove,
        onMouseLeave: handleMouseLeave,
        ...touchHandlers,
      }
    : {};

  const interactionStyle: React.CSSProperties = {
    cursor: canInteract ? "crosshair" : "default",
    touchAction: CHART_TOUCH_ACTION,
  };

  return {
    tooltipData,
    setTooltipData,
    interactionHandlers,
    interactionStyle,
  };
}
