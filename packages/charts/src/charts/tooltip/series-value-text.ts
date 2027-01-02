import { Children, isValidElement, type ReactNode, useMemo } from "react";
import { useChartConfig } from "../chart-config-context";
import type { LineConfig } from "../chart-context";
import type { ChartDatapointTarget } from "../chart-datapoint-layer";
import { getChartChildComponentName } from "../chart-defs";
import { makeValueFmt } from "../chart-formatters";
import { useChartLocale } from "../chart-locale";
import type { YAxisTooltipHint } from "../time-series-chart-shell";
import type { ChartValueFormat } from "../value-format";
import { normalizeYAxisId } from "../y-axis-scales";
import { exactValueFormatSpec } from "./exact-value-format";

const VALUE_AXIS_NAMES: readonly string[] = ["YAxis", "BarValueAxis"];

/** The first value axis per axis id that sets a `unit` or a `valueFormat`. */
function axisHints(children: ReactNode): Map<string, YAxisTooltipHint> {
  const hints = new Map<string, YAxisTooltipHint>();
  Children.forEach(children, (child) => {
    if (!isValidElement(child) || !VALUE_AXIS_NAMES.includes(getChartChildComponentName(child))) {
      return;
    }
    const { unit, valueFormat, currency, yAxisId } = child.props as YAxisTooltipHint & {
      yAxisId?: string | number;
    };
    const axisId = normalizeYAxisId(yAxisId);
    if ((unit != null || valueFormat != null) && !hints.has(axisId)) {
      hints.set(axisId, { unit, valueFormat, currency });
    }
  });
  return hints;
}

function sameHint(a: YAxisTooltipHint | undefined, b: YAxisTooltipHint | undefined): boolean {
  return (
    a === b ||
    (a?.unit === b?.unit &&
      a?.currency === b?.currency &&
      // A format is a preset string or a small, flat, serializable spec.
      JSON.stringify(a?.valueFormat) === JSON.stringify(b?.valueFormat))
  );
}

/**
 * The unit and format a `BarChart`'s tooltip borrows from its value axis. One
 * tooltip prints every row alike, so axes that disagree lend nothing: either
 * one's style would misprint the other's series (as `findAxisValueFormat`).
 */
export function findBarTooltipHint(
  children: ReactNode,
  lines: readonly LineConfig[],
): YAxisTooltipHint | undefined {
  const hints = axisHints(children);
  // A plot drawn only in overlays has no series; it reads the primary axis.
  const axisIds = lines.length > 0 ? lines.map((line) => line.yAxisId) : [undefined];
  const own = axisIds.map((id) => hints.get(normalizeYAxisId(id)));
  return own.every((hint) => sameHint(hint, own[0])) ? own[0] : undefined;
}

/** The unit and format a direct `ChartTooltip` child sets itself: it wins over the axis. */
function findTooltipHint(children: ReactNode): YAxisTooltipHint | undefined {
  let hint: YAxisTooltipHint | undefined;
  Children.forEach(children, (child) => {
    if (hint || !isValidElement(child) || getChartChildComponentName(child) !== "ChartTooltip") {
      return;
    }
    const { unit, valueFormat, currency } = child.props as YAxisTooltipHint;
    if (unit != null || valueFormat != null) hint = { unit, valueFormat, currency };
  });
  return hint;
}

/** One value in full, in the chart's own style: never abbreviated, and with its unit. */
function spokenValue(
  locale: string,
  value: number,
  { unit, valueFormat, currency }: YAxisTooltipHint,
  configCurrency: string | undefined,
): string {
  const code = currency ?? configCurrency;
  const spec = exactValueFormatSpec(valueFormat ?? "number", code);
  // As many digits as a plain spoken number keeps.
  if ((spec.style ?? "number") === "number") spec.decimals ??= 6;
  const text = makeValueFmt(locale, spec, code)(value);
  return unit ? `${text} ${unit}` : text;
}

/**
 * {@link useSeriesValueText} for a family that takes ONE `valueFormat` for the whole chart
 * (pie, funnel, heatmap, treemap, distribution, waterfall). `undefined` without a format.
 */
export function useFormatValueText(
  valueFormat: ChartValueFormat | undefined,
  currency?: string,
  ownLocale?: string,
): (target: Pick<ChartDatapointTarget, "value">) => string | undefined {
  const { locale } = useChartLocale();
  const { currency: configCurrency } = useChartConfig();
  return useMemo(
    () =>
      ({ value }) =>
        valueFormat === undefined || typeof value !== "number" || !Number.isFinite(value)
          ? undefined
          : spokenValue(ownLocale ?? locale, value, { valueFormat, currency }, configCurrency),
    [valueFormat, currency, ownLocale, locale, configCurrency],
  );
}

/**
 * How a datapoint's value is SPOKEN: in the style its tooltip row prints (the
 * `ChartTooltip`'s own format, else that of the axis the series sits on).
 * `undefined` keeps the layer's plain number.
 *
 * `isShare` marks the series of a 100 % stack. Their axis counts in shares while
 * the value is the raw one, so the axis' percent style would misstate it.
 */
export function useSeriesValueText(
  children: ReactNode,
  lines: readonly LineConfig[],
  isShare?: (line: LineConfig) => boolean,
): (target: ChartDatapointTarget) => string | undefined {
  const { locale } = useChartLocale();
  const { currency: configCurrency } = useChartConfig();
  return useMemo(() => {
    const tooltip = findTooltipHint(children);
    const axes = axisHints(children);
    return ({ seriesKey, value }) => {
      const line = lines.find((candidate) => candidate.dataKey === seriesKey);
      if (!line || typeof value !== "number" || !Number.isFinite(value)) return undefined;
      const hint =
        tooltip ?? (isShare?.(line) ? undefined : axes.get(normalizeYAxisId(line.yAxisId)));
      return hint ? spokenValue(locale, value, hint, configCurrency) : undefined;
    };
  }, [children, lines, isShare, locale, configCurrency]);
}
