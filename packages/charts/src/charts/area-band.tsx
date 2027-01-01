"use client";

import { Area as VisxArea } from "@visx/shape";
import { type ReactNode, useEffect } from "react";
import { warnChartOnce } from "./chart-breakpoint";
import { useChartStable, useYScale } from "./chart-context";
import { AREA_BAND_DIM_OPACITY } from "./chart-opacity";
import { useDimmedUnlessSelected } from "./chart-selection";
import { type CurveAlias, type CurveFactory, resolveCurve } from "./curve-types";
import { SeriesHoverDim } from "./series-hover-dim";
import {
  hairlineHatchId,
  isHatchableFill,
  makeHairlineHatch,
  type SeriesFillStyle,
} from "./series-pattern";
import { useSvgId } from "./svg-id";
import { type NullsMode, useChartSeriesMode } from "./time-series-chart-shell";

export interface AreaBandProps {
  /**
   * Key in data for the band's lower edge. Ignored (and optional) when `from` is set — the
   * low edge is then one fixed value instead of a series.
   */
  lowKey?: string;
  /** Key in data for the band's upper edge. */
  highKey: string;
  /**
   * Bracket the band between `highKey` and one fixed value instead of a second series: a
   * number (a target, a threshold), or `"zero"` for the value-axis zero line. The value axis
   * grows to include it, except in a `ComposedChart` with `yAxes`, which sets its own axes.
   * `lowKey` is ignored when set.
   */
  from?: "zero" | number;
  /**
   * Fill colour. Default `var(--chart-ring-background)` — the same quiet
   * "normal range" wash `Sparkline`'s `band` prop already draws with.
   */
  fill?: string;
  /**
   * Opacity of a solid fill. Default 1 — the token itself already carries the wash. A hatched
   * side ignores it: its rules are hairlines and would fade away.
   */
  fillOpacity?: number;
  /** How `fill` is painted: `"solid"` (default) or `"hatch"`. */
  fillStyle?: SeriesFillStyle;
  /**
   * Fill colour where the high edge runs BELOW the low edge (`highKey < lowKey`, or
   * `highKey < from`). The colour changes exactly where the two drawn edges cross, also on a
   * curve. Unset: the whole band paints `fill` regardless of sign.
   */
  negativeFill?: string;
  /**
   * How `negativeFill` is painted. Default `"hatch"`, so the two sides also read apart without
   * colour; `"solid"` only when something else in the chart tells them apart.
   */
  negativeFillStyle?: SeriesFillStyle;
  /**
   * How the band treats a missing sample. Default: the chart's own `nulls`, else `"gap"` —
   * the same as the `Line` it follows.
   */
  nulls?: NullsMode;
  /** The band steps back with a `dimmed` `Line` / `Area` on the same `highKey`. */
  dimmed?: boolean;
  /**
   * Curve function. Give it the `curve` of the series it brackets, so that the fill ends on
   * the drawn line. Default `"monotone"`, like `Line` and `Area`.
   */
  curve?: CurveFactory | CurveAlias;
  /** Y-scale group id (Recharts `yAxisId`). Default: `"left"`. */
  yAxisId?: string | number;
  className?: string;
}

type Row = Record<string, unknown>;

/** Curves that never leave the range of the two samples they join. */
const BOUNDED_CURVES = new Set<CurveFactory>(
  (["linear", "monotone", "step", "step-before", "step-after"] as const).map(resolveCurve),
);
/** Of those, the ones that keep two series in order between samples that are in order. */
const ORDERED_CURVES = new Set<CurveFactory>(
  (["linear", "step", "step-before", "step-after"] as const).map(resolveCurve),
);

const isNumber = (value: unknown): value is number => typeof value === "number";

/** Which sides of the low edge the drawn high edge can reach. */
function reachedSides(
  rows: readonly Row[],
  highKey: string,
  lowOf: (row: Row) => unknown,
  isFixed: boolean,
  nulls: NullsMode,
  curve: CurveFactory,
): { above: boolean; below: boolean } {
  let above = false;
  let below = false;
  let samples = 0;
  let missing = false;
  for (const row of rows) {
    const high = row[highKey];
    const low = lowOf(row);
    if (!isNumber(high) || !isNumber(low)) {
      missing = true;
      continue;
    }
    samples += 1;
    if (high > low) above = true;
    if (high < low) below = true;
  }
  // A missing sample hides where two bridged series stand there; "zero" draws it at the top.
  const unseen = missing && (nulls === "zero" || (nulls === "connect" && !isFixed));
  if (unseen) return { above: true, below: true };
  if (samples < 2 || (!above && !below)) return { above: false, below: false };
  const known = (isFixed ? BOUNDED_CURVES : ORDERED_CURVES).has(curve);
  return known ? { above, below } : { above: true, below: true };
}

/**
 * A shaded region between two data keys at the same x — a confidence
 * interval, a forecast range, a "normal operating range" on a full axis
 * chart — or, with `from`, between one series and a target value or the zero line.
 * `Sparkline`'s `band` is the word-sized equivalent of this same idea; this
 * is the `LineChart`/`AreaChart` version, for when the range itself needs to
 * widen or narrow over time instead of staying one fixed `[lo, hi]`.
 *
 * With `negativeFill` the two sides are cut out of the drawn edges themselves, never out of
 * the samples, so the side changes where the lines cross. A stacked `AreaChart` draws its
 * bands on stack totals: do not combine it with `AreaBand`.
 *
 * Pure furniture: no stroke, no legend entry, no tooltip row, `aria-hidden`
 * on its own root like every mark in `../marks` (RM-017) — state the range
 * in the chart's `accessibleDescription` or a caption instead, never rely on
 * this shape alone to carry the fact.
 */
export function AreaBand({
  lowKey,
  highKey,
  from,
  fill = "var(--chart-ring-background)",
  fillOpacity = 1,
  fillStyle = "solid",
  negativeFill,
  negativeFillStyle = "hatch",
  nulls: nullsProp,
  dimmed: dimmedProp,
  curve = "monotone",
  yAxisId,
  className,
}: AreaBandProps) {
  const { renderData, xScale, xAccessor, innerWidth, innerHeight, lines, chartPhase } =
    useChartStable();
  const yScale = useYScale(yAxisId);
  const dimmed = useDimmedUnlessSelected(dimmedProp);
  const seriesMode = useChartSeriesMode();
  const nulls = nullsProp ?? seriesMode.nulls ?? "gap";
  const id = useSvgId();
  const resolvedCurve = resolveCurve(curve);

  const target = from === "zero" ? 0 : from;
  const isFixed = target !== undefined;
  const targetY = target === undefined ? 0 : yScale(target);
  const isOffScale = !Number.isFinite(targetY);
  useEffect(() => {
    if (!isOffScale) return;
    warnChartOnce(
      `AreaBand:${highKey}:${target}`,
      `[AreaBand] "${highKey}" cannot be shaded to ${target}: the value axis has no place for it (a log axis starts above 0), so nothing is drawn.`,
    );
  }, [isOffScale, highKey, target]);

  // The loading skeleton is not data: `Line` and `Area` paint no series then either.
  const isPainted =
    chartPhase === "revealing" || chartPhase === "ready" || chartPhase === "exitingReady";
  if (isOffScale || !isPainted) return null;

  // A target outside a pinned axis shades up to the plot's edge.
  const edgeY = Math.min(innerHeight, Math.max(0, targetY));
  const lowOf = (d: Row) => (isFixed ? target : lowKey ? d[lowKey] : undefined);
  const x = (d: Row) => xScale(xAccessor(d)) ?? 0;
  // A missing value is only ever drawn under `nulls="zero"`: at the pixel origin, where
  // `Line` puts it.
  const pixel = (value: unknown) => (isNumber(value) ? (yScale(value) ?? 0) : 0);
  const highY = (d: Row) => pixel(d[highKey]);
  const lowY = (d: Row) => (isFixed ? edgeY : pixel(lowOf(d)));

  /** The area between two edges, with the samples `Line` would draw for `keys`. */
  const area = (has: (d: Row) => boolean, y0: (d: Row) => number, y1: (d: Row) => number) => ({
    curve: resolvedCurve,
    data: nulls === "connect" ? renderData.filter(has) : renderData,
    defined: nulls === "gap" ? has : undefined,
    x,
    y0,
    y1,
  });
  const hasHigh = (d: Row) => isNumber(d[highKey]);
  const hasLow = (d: Row) => isNumber(lowOf(d));

  const hatches: ReactNode[] = [];
  const paint = (color: string, style: SeriesFillStyle, index: number) => {
    if (style !== "hatch" || !isHatchableFill(color)) return { fill: color, fillOpacity };
    const hatchId = hairlineHatchId(index, id);
    hatches.push(makeHairlineHatch(hatchId, color, { strokeWidth: 1.25 }));
    return { fill: `url(#${hatchId})` };
  };

  let shapes: ReactNode;
  if (negativeFill) {
    const reached = reachedSides(renderData, highKey, lowOf, isFixed, nulls, resolvedCurve);
    // Each side is the area from the high edge out to the plot's far edge, cut to the other
    // side of the low edge. Both areas start with the very path the series' line is drawn
    // with, so the sides meet where the drawn lines cross.
    const side = (name: "above" | "below") => {
      if (!reached[name]) return null;
      const isAbove = name === "above";
      const ink = isAbove ? paint(fill, fillStyle, 0) : paint(negativeFill, negativeFillStyle, 1);
      const clipId = `area-band-${name}-${id}`;
      const farY = () => (isAbove ? innerHeight : 0);
      const cutY = () => (isAbove ? 0 : innerHeight);
      return (
        <>
          <clipPath id={clipId}>
            {isFixed ? (
              <rect
                height={isAbove ? edgeY : innerHeight - edgeY}
                width={innerWidth}
                x={0}
                y={isAbove ? 0 : edgeY}
              />
            ) : (
              <VisxArea {...area(hasLow, cutY, lowY)} />
            )}
          </clipPath>
          <g clipPath={`url(#${clipId})`} data-slot={`area-band-${name}`}>
            <VisxArea {...area(hasHigh, isFixed ? lowY : farY, highY)} {...ink} />
          </g>
        </>
      );
    };
    const above = side("above");
    const below = side("below");
    const plotId = `area-band-plot-${id}`;
    shapes =
      above || below ? (
        <>
          <defs>
            <clipPath id={plotId}>
              <rect height={innerHeight} width={innerWidth} x={0} y={0} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${plotId})`}>
            {above}
            {below}
          </g>
        </>
      ) : null;
  } else {
    shapes = (
      <VisxArea
        {...area((d) => hasHigh(d) && hasLow(d), lowY, highY)}
        {...paint(fill, fillStyle, 0)}
      />
    );
  }

  // The shading belongs to its series: it dims with that series' line.
  const seriesIndex = lines.findIndex((line) => line.dataKey === highKey);
  return (
    <g aria-hidden="true" className={className} data-slot="area-band">
      {hatches.length > 0 ? <defs>{hatches}</defs> : null}
      {seriesIndex >= 0 ? (
        <SeriesHoverDim
          dataKey={highKey}
          dimmed={dimmed}
          dimOpacity={AREA_BAND_DIM_OPACITY}
          seriesIndex={seriesIndex}
        >
          {shapes}
        </SeriesHoverDim>
      ) : (
        shapes
      )}
    </g>
  );
}

AreaBand.displayName = "AreaBand";

export default AreaBand;
