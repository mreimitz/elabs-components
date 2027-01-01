"use client";

/**
 * composed-chart-context.tsx — the `SeriesBar` layout a `ComposedChart`
 * publishes, beside the cartesian commons rather than inside them.
 *
 * The time-series shell still hands `ChartProvider` one value; the provider
 * routes these fields here ({@link useComposedChartSlice}). Outside a
 * `ComposedChart` every field is unset.
 *
 * Internal: not exported from the package entry point.
 */

import { createContext, useContext, useMemo } from "react";

export interface ComposedChartContextValue {
  /** `SeriesBar` dataKeys in tree order, for grouped columns at each x */
  composedBarDataKeys?: string[];
  /** Target bar width in px (the React chart library `barSize` style). */
  composedBarSize?: number;
  /** Max bar width in px (the React chart library `maxBarSize`). */
  composedMaxBarSize?: number;
  /** Gap between grouped `SeriesBar` columns in px. */
  composedBarGap?: number;
  /** When true, `SeriesBar` segments stack in child order at each x. */
  composedStacked?: boolean;
  /** Where each stacked `SeriesBar` part starts, its end nearest zero (data index → dataKey → value). */
  composedStackOffsets?: Map<number, Map<string, number>>;
  /**
   * While a window narrows x: each visible row's index in the full data, which the
   * stack is keyed by. Unset: the rows are the data.
   */
  composedRowIndexes?: readonly number[];
  /** Vertical gap in px between stacked `SeriesBar` segments. Default: 0 */
  composedStackGap?: number;
}

const NO_COMPOSED_CHART: ComposedChartContextValue = {
  composedBarDataKeys: undefined,
  composedBarSize: undefined,
  composedMaxBarSize: undefined,
  composedBarGap: undefined,
  composedStacked: undefined,
  composedStackOffsets: undefined,
  composedRowIndexes: undefined,
  composedStackGap: undefined,
};

export const ComposedChartContext = createContext<ComposedChartContextValue>(NO_COMPOSED_CHART);

/** The composed slice of a chart value, memoised on its own field identities. */
export function useComposedChartSlice(value: ComposedChartContextValue): ComposedChartContextValue {
  const {
    composedBarDataKeys,
    composedBarSize,
    composedMaxBarSize,
    composedBarGap,
    composedStacked,
    composedStackOffsets,
    composedRowIndexes,
    composedStackGap,
  } = value;
  return useMemo(
    () => ({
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
}

/** The nearest `ComposedChart`'s `SeriesBar` layout; every field unset outside one. */
export function useComposedChartContext(): ComposedChartContextValue {
  return useContext(ComposedChartContext);
}
