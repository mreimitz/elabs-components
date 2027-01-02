import { getNumberFormat } from "../intl-cache";
import {
  type ChartValueFormat,
  type ChartValueFormatSpec,
  DEFAULT_CHART_CURRENCY,
  resolveChartValueFormatSpec,
} from "../value-format";

/**
 * `format` for a place that shows ONE value in full (a tooltip row, a spoken
 * name): never abbreviated, and a currency keeps its minor unit, so an axis
 * that reads "$1.2K" gives "$1,234.56" and not "$1,234.6". An explicit
 * `decimals` wins.
 */
export function exactValueFormatSpec(
  format: ChartValueFormat,
  currency: string = DEFAULT_CHART_CURRENCY,
): ChartValueFormatSpec {
  const spec: ChartValueFormatSpec = {
    ...resolveChartValueFormatSpec(format),
    abbreviate: false,
  };
  if (spec.style === "currency" && spec.decimals === undefined) {
    spec.decimals = getNumberFormat(undefined, {
      style: "currency",
      currency: spec.currency ?? currency,
    }).resolvedOptions().maximumFractionDigits;
  }
  return spec;
}
