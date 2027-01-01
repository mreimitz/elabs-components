/**
 * Shared "is this x value actually a Date" crash-guard helpers (#352).
 *
 * `xAccessor` (in `time-series-chart-shell.tsx` and `scatter-chart-shell.tsx`)
 * coerces any `xDataKey` value via `new Date(...)`; a non-Date-coercible value
 * (e.g. a categorical string like `"Turn 1"`) produces an Invalid Date whose
 * `.getTime()` is `NaN`. Every direct date-format call site must guard against
 * it — `Intl.DateTimeFormat.prototype.format` throws `RangeError: Invalid time
 * value` on an Invalid Date, which otherwise crashes the whole chart from deep
 * inside a date-label memo. Extracted to one module so both cartesian chart
 * shells apply the identical guard instead of drifting (the ScatterChart P0
 * this fixes was an un-synced copy of the LineChart/AreaChart guard).
 */

import { getNumberFormat } from "./intl-cache";

const CATEGORY_NUMBER_OPTS: Intl.NumberFormatOptions = {
  useGrouping: false,
  maximumFractionDigits: 20,
};

/** True when `date` is an Invalid Date (`new Date(nonCoercibleValue)`). */
export function isInvalidDate(date: Date): boolean {
  return Number.isNaN(date.getTime());
}

/** The instant a row's x value stands for: a `Date`, or a string that starts `YYYY-MM-DD`. */
export function chartRowDate(value: unknown): Date | undefined {
  if (!(value instanceof Date) && !(typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)))
    return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * Label for a non-Date x value. A number is usually a name (a year, a run id), so it is never
 * grouped; only a fraction takes the locale's decimal mark (`1234,5`).
 */
export function fallbackXLabel(rawValue: unknown, locale?: string): string {
  if (typeof rawValue === "number" && Number.isFinite(rawValue) && !Number.isInteger(rawValue)) {
    return getNumberFormat(locale, CATEGORY_NUMBER_OPTS).format(rawValue);
  }
  return rawValue == null ? "" : String(rawValue);
}
