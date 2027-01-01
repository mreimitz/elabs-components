/**
 * area-band-targets.ts — keeps the target an `AreaBand` shades to inside the value axis (#680).
 *
 * The axis domain comes from the drawn series, so a target above or below all of them would
 * fall outside the plot. Read off the direct children, like `YAxis domain` is.
 */
import { Children, isValidElement, type ReactNode } from "react";
import type { AnalyticExtent } from "./analytics/resolve-analytics";
import type { LineConfig } from "./chart-context";
import { getChartChildComponentName } from "./chart-defs";
import { normalizeYAxisId } from "./y-axis-scales";

interface AreaBandTargetProps {
  from?: "zero" | number;
  highKey?: string;
  lowKey?: string;
  yAxisId?: string | number;
}

/** Is this child an `AreaBand` with an edge on a series in `keys` (hidden, or replaced)? */
export function isAreaBandOn(
  name: string,
  props: AreaBandTargetProps | null,
  keys: ReadonlySet<string> | undefined,
): boolean {
  if (!keys?.size || name !== "AreaBand" || !props) return false;
  return (
    (props.highKey !== undefined && keys.has(props.highKey)) ||
    (props.from === undefined && props.lowKey !== undefined && keys.has(props.lowKey))
  );
}

/** One extent per numeric `AreaBand` target, naming the series that share its value axis. */
export function collectAreaBandTargets(
  children: ReactNode,
  lines: readonly LineConfig[],
  hiddenKeys: ReadonlySet<string> | undefined,
): AnalyticExtent[] {
  const extents: AnalyticExtent[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const name = getChartChildComponentName(child);
    if (name !== "AreaBand") return;
    const props = child.props as AreaBandTargetProps;
    if (isAreaBandOn(name, props, hiddenKeys)) return;
    const target = props.from === "zero" ? 0 : props.from;
    if (typeof target !== "number" || !Number.isFinite(target)) return;
    const axisId = normalizeYAxisId(props.yAxisId);
    const keys = lines
      .filter((line) => normalizeYAxisId(line.yAxisId) === axisId)
      .map((line) => line.dataKey);
    if (keys.length > 0) extents.push({ axis: "y", keys, lo: target, hi: target });
  });
  return extents;
}

/**
 * The rows a log axis reads its extent from, plus one per target it can show. A target of zero
 * or less stays out: it has no place on a log axis and would turn the axis linear.
 */
export function withPositiveTargets(
  rows: Record<string, unknown>[],
  targets: readonly AnalyticExtent[],
): Record<string, unknown>[] {
  const extra = targets.flatMap(({ keys, lo }) =>
    lo > 0 && keys !== "all" && keys[0] !== undefined ? [{ [keys[0]]: lo }] : [],
  );
  return extra.length > 0 ? [...rows, ...extra] : rows;
}
