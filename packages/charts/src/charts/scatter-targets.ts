/**
 * scatter-targets — where each point of a `ScatterChart` can be activated.
 *
 * A point is drawn in one of several ways (animated markers, a static grid, a jittered
 * band), so the targets are built from the point list all of them share. `Scatter`
 * registers them for the keyboard layer and hands the same list to the shell, which
 * looks a pointer click up in it: both inputs reach exactly the same points.
 */
import { createContext, type RefObject, use, useEffect, useMemo } from "react";
import { useChartStable } from "./chart-context";
import {
  type ChartDatapointTarget,
  padDatapointRect,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "./chart-datapoint-layer";
import { chartRowCategory } from "./chart-hover-link";
import { resolveScatterSizeRadius } from "./scatter-encodings";

/** The targets of every `Scatter` in the chart, by `dataKey`. */
export type ScatterTargets = Map<string, readonly ChartDatapointTarget[]>;

/** Provided by `ScatterChart` only: a `Scatter` inside another chart registers nothing. */
export const ScatterTargetsContext = createContext<RefObject<ScatterTargets> | null>(null);

const EMPTY_TARGETS: ChartDatapointTarget[] = [];

export interface UseScatterTargetsOptions {
  dataKey: string;
  seriesIndex: number;
  seriesLabel: string;
  points: readonly {
    index: number;
    d: Record<string, unknown>;
    cx: number;
    cy: number;
    value: number | string;
  }[];
  radius: number;
  sizeKey?: string;
  sizeDomainMax: number;
  sizeRange: readonly [number, number];
}

/** Publishes one series' points. A no-op unless the chart takes datapoint activation. */
export function useScatterTargets({
  dataKey,
  seriesIndex,
  seriesLabel,
  points,
  radius,
  sizeKey,
  sizeDomainMax,
  sizeRange,
}: UseScatterTargetsOptions): void {
  const collected = use(ScatterTargetsContext);
  const enabled = useChartDatapointsEnabled() && collected !== null;
  const { data, dateLabels, margin, xAccessor, xScaleType } = useChartStable();
  const { left, top } = margin;
  const [minRadius, maxRadius] = sizeRange;

  const targets = useMemo(() => {
    if (!enabled) return EMPTY_TARGETS;
    const chart = { data, dateLabels, xAccessor, xScaleType };
    return (
      points
        .filter((point) => Number.isFinite(point.cx) && Number.isFinite(point.cy))
        // The arrow keys follow the plot, left to right: scatter rows are seldom in x order.
        .sort((a, b) => a.cx - b.cx || a.cy - b.cy)
        .map((point, order): ChartDatapointTarget => {
          const r = sizeKey
            ? resolveScatterSizeRadius(point.d[sizeKey], sizeDomainMax, [minRadius, maxRadius])
            : radius;
          return {
            id: `${dataKey}:${point.index}`,
            index: point.index,
            order,
            seriesIndex,
            seriesKey: dataKey,
            seriesLabel,
            datum: point.d,
            value: typeof point.value === "number" ? point.value : undefined,
            // `yType="category"`: the row a point sits in is its y fact, and it is no number.
            text: typeof point.value === "string" ? point.value : undefined,
            category: chartRowCategory(chart, point.index),
            rect: padDatapointRect({
              x: left + point.cx - r,
              y: top + point.cy - r,
              width: r * 2,
              height: r * 2,
            }),
          };
        })
    );
  }, [
    data,
    dataKey,
    dateLabels,
    enabled,
    left,
    maxRadius,
    minRadius,
    points,
    radius,
    seriesIndex,
    seriesLabel,
    sizeDomainMax,
    sizeKey,
    top,
    xAccessor,
    xScaleType,
  ]);

  useRegisterDatapointTargets(`scatter:${dataKey}`, targets);

  useEffect(() => {
    const map = collected?.current;
    if (!map) return;
    map.set(dataKey, targets);
    return () => {
      map.delete(dataKey);
    };
  }, [collected, dataKey, targets]);
}

/**
 * The point a click at `(x, y)` means, in the chart container's coordinates: the nearest
 * one whose target box holds the pointer. `undefined` on empty plot, because the nearest
 * point of a scatter can be far from where the user clicked.
 */
export function scatterTargetAt(
  targets: ScatterTargets,
  x: number,
  y: number,
): ChartDatapointTarget | undefined {
  let best: ChartDatapointTarget | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const series of targets.values()) {
    for (const target of series) {
      const dx = Math.abs(x - (target.rect.x + target.rect.width / 2));
      const dy = Math.abs(y - (target.rect.y + target.rect.height / 2));
      if (dx > target.rect.width / 2 || dy > target.rect.height / 2) continue;
      const distance = Math.hypot(dx, dy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = target;
      }
    }
  }
  return best;
}
