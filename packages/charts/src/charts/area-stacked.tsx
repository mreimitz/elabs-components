"use client";

import {
  stack as d3Stack,
  stackOffsetExpand,
  stackOffsetNone,
  stackOffsetSilhouette,
  stackOffsetWiggle,
  stackOrderNone,
} from "d3-shape";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { LineConfig } from "./chart-context";
import { groupLinesByYAxisId } from "./y-axis-scales";

/**
 * The streamgraph stack context `AreaChart` mounts around its body and every
 * `Area` reads. Lives in its own module, not in `area.tsx`: the time-series
 * shell every cartesian chart renders through asks `useAreaStacked()`, and
 * importing `area.tsx` from there would ship Area's part definition in a
 * BarChart-only bundle (`check-chart-treeshake.mjs`, ADR 0042 §11). `area.tsx`
 * re-exports the public pieces, so existing imports keep working.
 */

/**
 * Streamgraph baseline (`AreaChart offset`, RM-029) → `d3-shape`'s
 * `stackOffsetNone` (classic zero-baseline stack) / `Silhouette` (centered —
 * lieflat F16's "Stream Ribbon") / `Wiggle` (minimal-wiggle streamgraph) /
 * `Expand` (normalized to a 0–1 band per index, i.e. a 100% stacked area).
 */
export type AreaStackOffset = "none" | "silhouette" | "wiggle" | "expand";

/** One series' stacked band: `[y0, y1]` in DATA units, one pair per rendered sample. */
export interface AreaStackBand {
  values: Array<[number, number]>;
}

const STACK_OFFSET_FNS = {
  none: stackOffsetNone,
  silhouette: stackOffsetSilhouette,
  wiggle: stackOffsetWiggle,
  expand: stackOffsetExpand,
} as const satisfies Record<AreaStackOffset, unknown>;

/**
 * Compute stacked `[y0, y1]` bands (data units) for every key in `keys`, one
 * pair per `data` index — a thin, pure wrapper over `d3-shape`'s `stack()`.
 * `stackOrderNone` keeps band order == `keys` order == series/JSX order (the
 * RM-029 Acceptance "F16 three-product stream matches lieflat band order").
 *
 * Exported for direct unit testing without mounting a chart: for any offset,
 * `y1[i] - y0[i]` for a band always equals that band's own raw value at index
 * `i`, so summing every band's thickness at one index always equals the raw
 * total at that index — the RM-029 Acceptance "sum of band widths at every x
 * equals total".
 */
export function computeAreaStackBands(
  data: Record<string, unknown>[],
  keys: string[],
  offset: AreaStackOffset,
): Map<string, AreaStackBand> {
  const bands = new Map<string, AreaStackBand>();
  if (keys.length === 0 || data.length === 0) {
    return bands;
  }
  const stackGenerator = d3Stack<Record<string, unknown>, string>()
    .keys(keys)
    .value((d, key) => {
      const v = d[key];
      return typeof v === "number" && Number.isFinite(v) ? v : 0;
    })
    .order(stackOrderNone)
    .offset(STACK_OFFSET_FNS[offset]);

  for (const series of stackGenerator(data)) {
    bands.set(series.key, {
      values: series.map(([y0, y1]) => [y0, y1] as [number, number]),
    });
  }
  return bands;
}

/**
 * Where a row's series sits in the stack: its band's `[y0, y1]` in axis units,
 * or `undefined` for a series that is not stacked. Keyed by the row OBJECT, so
 * the decimated and the brushed slice of the same rows find the same band.
 */
export type AreaBandOf = (
  row: Record<string, unknown>,
  dataKey: string,
) => readonly [number, number] | undefined;

/** Stacks `lines` over any set of rows, each y-axis by itself. Results are cached per rows array. */
export type AreaStacker = (rows: Record<string, unknown>[]) => AreaBandOf;

function createAreaStacker(lines: LineConfig[], offset: AreaStackOffset): AreaStacker {
  const cache = new WeakMap<Record<string, unknown>[], AreaBandOf>();
  const stacks = [...groupLinesByYAxisId(lines).values()].map((axisLines) =>
    axisLines.filter((line) => line.stacked !== false).map((line) => line.dataKey),
  );
  return (rows) => {
    const cached = cache.get(rows);
    if (cached) return cached;
    const bands = new Map(stacks.flatMap((keys) => [...computeAreaStackBands(rows, keys, offset)]));
    const indexOf = new Map(rows.map((row, index) => [row, index]));
    const bandOf: AreaBandOf = (row, dataKey) => {
      const index = indexOf.get(row);
      return index === undefined ? undefined : bands.get(dataKey)?.values[index];
    };
    cache.set(rows, bandOf);
    return bandOf;
  };
}

/** The value a series' mark is drawn at: its band's top edge in a stack, else its own value. */
export function areaPlottedValue(
  bandOf: AreaBandOf | undefined,
  row: Record<string, unknown>,
  dataKey: string,
  value: number,
): number {
  return bandOf?.(row, dataKey)?.[1] ?? value;
}

export interface AreaStackConfig {
  offset: AreaStackOffset;
  seams: number;
  labelBands: boolean;
  /**
   * Builds the stack the shell sizes the axis from and every mark is drawn from
   * (#664). Handed over through the context, not imported by the shell, so the
   * stack math stays out of a chart that never stacks an area.
   */
  createStacker: (lines: LineConfig[]) => AreaStacker;
}

const AreaStackContext = createContext<AreaStackConfig | undefined>(undefined);

export interface AreaStackProviderProps {
  /** Streamgraph baseline. Unset (default) = no stacking — today's independent, overlapping areas. */
  offset?: AreaStackOffset;
  /** Paper gap (`--chart-background` stroke) drawn between bands, in px. Default 0. */
  seams?: number;
  /** Label each band with its series name at its widest x. Default false. */
  labelBands?: boolean;
  children: ReactNode;
}

/**
 * Wraps the chart body so every `Area` can read the streamgraph config without
 * being cloned or itself wrapped. `AreaChart` mounts this OUTSIDE
 * `TimeSeriesChartInner` (around it, not around `children`), so
 * `Children.forEach`'s series/def/axis classification in
 * `time-series-chart-shell.tsx` still walks the caller's original children
 * untouched — a `<Grid>`/`<XAxis>` sibling keeps its normal clip-exclusion.
 */
export function AreaStackProvider({
  offset,
  seams = 0,
  labelBands = false,
  children,
}: AreaStackProviderProps) {
  const value = useMemo<AreaStackConfig | undefined>(
    () =>
      offset
        ? {
            offset,
            seams,
            labelBands,
            createStacker: (lines) => createAreaStacker(lines, offset),
          }
        : undefined,
    [offset, seams, labelBands],
  );
  return <AreaStackContext.Provider value={value}>{children}</AreaStackContext.Provider>;
}

export function useAreaStackConfig(): AreaStackConfig | undefined {
  return useContext(AreaStackContext);
}

// Labels — RM-110
/**
 * True inside a stacked `AreaChart` (`offset` set). Stacked bands name
 * themselves through `labelBands`; the label engine positions end/value labels
 * from RAW values, so it leaves stacked areas alone.
 */
export function useAreaStacked(): boolean {
  return useAreaStackConfig() !== undefined;
}
