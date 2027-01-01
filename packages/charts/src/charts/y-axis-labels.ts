"use client";

/**
 * y-axis-labels.ts: which tick labels a value axis paints, and whether it paints any.
 *
 * `YAxis` draws from these, and the chart containers measure the same strings to reserve
 * the axis its margin (`axis-label-room.ts`, #514). One source, so the reserved room and
 * the painted labels never disagree.
 */
import { createContext } from "react";
import type { ChartDensity } from "./chart-config-context";
import { valueAxisTicks, type TickableScale } from "./y-axis-ticks";

/** Space between an outside tick label and the plot, in px. */
export const VALUE_AXIS_LABEL_PADDING_PX = 8;

/**
 * Set by `ComposedChart` when `yAxes` is on (RM-121): a two-axis chart keeps
 * both value axes at the narrow tier (`density="sm"` otherwise drops the value
 * axis), because the chart cannot be read without its two scales. Internal.
 */
export const DualAxisContext = createContext(false);

/**
 * RM-072: the value axis is the first furniture a small tile drops — `sm` keeps only the
 * category axis, `xs` keeps none. Two kinds of chart keep it at `sm`: a dual-axis one
 * (RM-121), and one with a numeric x (RM-127, a-4), which has no category axis, so
 * dropping this one leaves the plot with no readable scale in either direction.
 */
export function valueAxisIsPainted(
  density: ChartDensity | undefined,
  { dualAxis, quantitativeX }: { dualAxis: boolean; quantitativeX: boolean },
): boolean {
  return density !== "xs" && (density !== "sm" || dualAxis || quantitativeX);
}

/** The values the axis labels: the caller's own `ticks` that have a place, else generated ones. */
export function valueAxisTickValues(
  scale: TickableScale & ((value: number) => number | undefined),
  ticks: number[] | undefined,
  tickTarget: number,
): number[] {
  return ticks && ticks.length > 0
    ? ticks.filter((value) => Number.isFinite(scale(value)))
    : valueAxisTicks(scale, tickTarget);
}

/**
 * One tick's text. A unit repeated on every tick is visual noise the reader already
 * filtered out by the second tick — Datawrapper's River charts paint it once (RM-109).
 * `unitOn` names WHICH tick carries it.
 */
export function valueAxisTickLabel(
  values: readonly number[],
  index: number,
  {
    format,
    unit,
    unitOn = "last",
  }: {
    format: (value: number) => string;
    unit?: string;
    unitOn?: "last" | "first" | "all";
  },
): string {
  const text = format(values[index] as number);
  const paintsUnit =
    unit != null &&
    (unitOn === "all" ||
      (unitOn === "first" && index === 0) ||
      (unitOn === "last" && index === values.length - 1));
  return paintsUnit ? `${text} ${unit}` : text;
}
