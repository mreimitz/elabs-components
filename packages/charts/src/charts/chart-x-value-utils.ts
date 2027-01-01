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

import type { ChartDateOptions } from "./chart-locale-tag";
import { getDateFormat, getNumberFormat } from "./intl-cache";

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
  const date = parseDateValue(value);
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

/** Whether a `YYYY-MM-DD` exists: `Date` rolls `2024-02-31` over to March 2. */
export function isCalendarDay(day: string): boolean {
  const date = new Date(day);
  return !isInvalidDate(date) && date.toISOString().startsWith(day);
}

/** A whole string that is an ISO day, with or without a time. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}\S*)?$/;

/**
 * Names for the items of a chart without a date axis (the lines of a parallel plot), in row
 * order. A name that is a date prints as that day in the chart's locale and
 * zone, with the time as well when two moments fall on one day; anything else prints as
 * {@link fallbackXLabel} does.
 */
export function itemLabels(
  values: readonly unknown[],
  locale?: string,
  dateOptions?: ChartDateOptions,
): string[] {
  const dates = values.map((value) =>
    typeof value === "string" && !(ISO_DATE.test(value) && isCalendarDay(value.slice(0, 10)))
      ? undefined
      : chartRowDate(value),
  );
  if (!dates.some(Boolean)) return values.map((value) => fallbackXLabel(value, locale));
  const print = (options: Intl.DateTimeFormatOptions) => {
    const format = getDateFormat(locale, options, dateOptions);
    return dates.map((date) => date && format.format(date));
  };
  const day = { year: "numeric", month: "short", day: "numeric" } as const;
  let labels = print(day);
  const moments = new Map<string, number>();
  const sharesDay = labels.some((label, i) => {
    if (label === undefined) return false;
    const time = Number(dates[i]);
    const seen = moments.get(label);
    moments.set(label, time);
    return seen !== undefined && seen !== time;
  });
  if (sharesDay) labels = print({ ...day, hour: "numeric", minute: "2-digit" });
  return values.map((value, i) => labels[i] ?? fallbackXLabel(value, locale));
}

/** `2026`, `2026-07` or `2026-07-01`: a date string that names no time. */
const DATE_ONLY = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/**
 * The ONE way this package reads a raw date value (#694). A string without a time means
 * that calendar day in EVERY time zone, so it becomes LOCAL midnight (the first of the
 * month or year when the day is left out): axes, tooltips and names all format in local
 * time, and `new Date("2026-07-01")` is midnight UTC, which is June 30 west of it.
 * Everything else — a string with a time, a number, a `Date` — keeps its meaning, and an
 * unreadable value is an Invalid Date, both exactly as with `new Date(value)`.
 *
 * `heatmap/calendar-layout.ts` has its own reader: its grid is UTC from end to end.
 */
export function parseDateValue(value: unknown): Date {
  if (value instanceof Date) return value;
  const date = new Date(value as string | number);
  if (!isDateOnly(value)) return date;
  const local = new Date(0);
  local.setFullYear(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  local.setHours(0, 0, 0, 0);
  return local;
}

/** Whether `value` is a date text that names a day, a month or a year and no time. */
export function isDateOnly(value: unknown): value is string {
  return typeof value === "string" && DATE_ONLY.test(value);
}

/**
 * How many rows have a raw x value that is a date without a time. Such a day is the same
 * everywhere, so from the first one on the chart ignores a `timeZone`: local midnight printed
 * in another zone is the day before.
 */
export function dateOnlyX(data: unknown, xDataKey: string): "none" | "some" | "all" {
  if (!Array.isArray(data)) return "none";
  let bare = 0;
  let timed = 0;
  for (const row of data as unknown[]) {
    const value = (row as Record<string, unknown> | null | undefined)?.[xDataKey];
    if (value === null || value === undefined) continue;
    if (typeof value === "string" && DATE_ONLY.test(value)) bare += 1;
    else if (!isInvalidDate(parseDateValue(value))) timed += 1;
  }
  if (bare === 0) return "none";
  return timed === 0 ? "all" : "some";
}

/** The sentence for a requested `timeZone` that mixed x values make the chart ignore. */
export function mixedDatesMessage(xDataKey: string): string {
  return (
    `"${xDataKey}" mixes dates with a time and dates without one, so timeZone is ignored for ` +
    "the whole chart: give every row a time, or none"
  );
}

/**
 * Whether a date says more than its day: `false` at the first moment of a local day (01:00
 * where the clocks skip midnight) and for an Invalid Date. Data in which no value has a time
 * of day is date-only, and no text may show a time for it.
 */
export function hasTimeOfDay(date: Date | number): boolean {
  const time = Number(date);
  return Number.isFinite(time) && new Date(time).setHours(0, 0, 0, 0) !== time;
}

const MS_PER_DAY = 86_400_000;

/**
 * `time + delta`, in ms, except that whole days added to the start of a local day end at the
 * start of a local day. A day is 23 or 25 hours long when the clocks change, so plain
 * addition would repeat or skip a date there.
 */
export function shiftTime(time: number, delta: number): number {
  if (delta % MS_PER_DAY !== 0 || hasTimeOfDay(time)) return time + delta;
  const date = new Date(time);
  date.setDate(date.getDate() + delta / MS_PER_DAY);
  return date.setHours(0, 0, 0, 0);
}

/** A time in ms as its local `YYYY-MM-DD`. */
export function toLocalIsoDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
