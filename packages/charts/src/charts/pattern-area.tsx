"use client";

import { curveMonotoneX } from "@visx/curve";
import { Area as VisxArea, AreaClosed } from "@visx/shape";
import { useChartStable } from "./chart-context";
import { type CurveAlias, type CurveFactory, resolveCurve } from "./curve-types";

export interface PatternAreaProps {
  /** Key in data to use for y values */
  dataKey: string;
  /** Fill color or pattern URL (e.g. `url(#pattern-id)`) */
  fill: string;
  /**
   * Curve between points: a named alias (same vocabulary as
   * `Line`/`Area`/`AreaBand`'s `curve`, resolved through the same `resolveCurve`) or a raw
   * d3/visx curve factory. Default: `curveMonotoneX`.
   */
  curve?: CurveFactory | CurveAlias;
  /** @deprecated Pattern fill is not clip-revealed; only the stroke `Area` animates. */
  animate?: boolean;
}

/**
 * Filled area using an SVG pattern (`url(#id)`).
 * Pair with `PatternLines` in `AreaChart` children and an `Area` with `fillOpacity={0}` for the stroke line.
 */
export function PatternArea({ dataKey, fill, curve = curveMonotoneX }: PatternAreaProps) {
  const { innerHeight, renderData, xScale, yScale, xAccessor, areaBandOf } = useChartStable();

  // In a stack the pattern fills its series' own band, under the paired `Area`'s stroke.
  if (areaBandOf && renderData[0] && areaBandOf(renderData[0], dataKey)) {
    const edgeOf = (row: Record<string, unknown>, edge: 0 | 1) =>
      Math.min(yScale(areaBandOf(row, dataKey)?.[edge] ?? 0) ?? 0, innerHeight);
    return (
      <VisxArea
        curve={resolveCurve(curve)}
        data={renderData}
        fill={fill}
        x={(d) => xScale(xAccessor(d)) ?? 0}
        y0={(d) => edgeOf(d, 0)}
        y1={(d) => edgeOf(d, 1)}
      />
    );
  }

  return (
    <AreaClosed
      curve={resolveCurve(curve)}
      data={renderData}
      fill={fill}
      x={(d) => xScale(xAccessor(d)) ?? 0}
      y={(d) => {
        const v = d[dataKey];
        return typeof v === "number" ? (yScale(v) ?? 0) : 0;
      }}
      yScale={yScale}
    />
  );
}

PatternArea.displayName = "PatternArea";

export default PatternArea;
