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

/** True when `date` is an Invalid Date (`new Date(nonCoercibleValue)`). */
export function isInvalidDate(date: Date): boolean {
  return Number.isNaN(date.getTime());
}

/** Fallback label for a non-Date x value: the raw value, stringified. */
export function fallbackXLabel(rawValue: unknown): string {
  return rawValue == null ? "" : String(rawValue);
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
