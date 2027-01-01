/**
 * chart-locale-tag.ts — is this locale tag, or this set of `Intl` date options, one the
 * runtime can format with? (#676)
 *
 * `new Intl.DateTimeFormat("de_DE")` throws, and a stored chart can hold any string. The
 * spec validator reports what these functions answer; the draw path falls back on it, so
 * one bad field never takes a chart down. Pure: no React, no caches of `Intl` instances.
 */
import { DATE_FORMAT_LADDER } from "./date-format";

/** `"ok"`, `"malformed"` (`Intl` throws on it) or `"unsupported"` (well formed, but no data). */
export type ChartLocaleStatus = "ok" | "malformed" | "unsupported";

export function chartLocaleStatus(locale: unknown): ChartLocaleStatus {
  if (typeof locale !== "string" || locale === "") return "malformed";
  try {
    // An unsupported language would silently format in the HOST's locale.
    return Intl.NumberFormat.supportedLocalesOf(locale).length > 0 ? "ok" : "unsupported";
  } catch {
    return "malformed";
  }
}

/**
 * The date options that decide WHICH day or hour a date names, not how long the text is.
 * Every date text of one chart must share them, or a tick and its tooltip name two days.
 */
export type ChartDateOptions = Pick<
  Intl.DateTimeFormatOptions,
  "timeZone" | "calendar" | "numberingSystem" | "hourCycle" | "hour12"
>;

const SHARED_DATE_KEYS = [
  "timeZone",
  "calendar",
  "numberingSystem",
  "hourCycle",
  "hour12",
] as const;

/** The {@link ChartDateOptions} in a `dateFormat`, or `undefined`: none, a preset, or unusable. */
export function sharedDateOptions(dateFormat: unknown): ChartDateOptions | undefined {
  if (typeof dateFormat !== "object" || chartDateFormatProblem(dateFormat)) return undefined;
  const given = dateFormat as Intl.DateTimeFormatOptions;
  const entries = SHARED_DATE_KEYS.flatMap((key) =>
    given[key] === undefined ? [] : [[key, given[key]]],
  );
  return entries.length > 0 ? (Object.fromEntries(entries) as ChartDateOptions) : undefined;
}

/** Every key `Intl.DateTimeFormat` reads. It ignores any other, so a typo would go unseen. */
const DATE_OPTION_KEYS: ReadonlySet<string> = new Set([
  "calendar",
  "dateStyle",
  "day",
  "dayPeriod",
  "era",
  "formatMatcher",
  "fractionalSecondDigits",
  "hour",
  "hour12",
  "hourCycle",
  "localeMatcher",
  "minute",
  "month",
  "numberingSystem",
  "second",
  "timeStyle",
  "timeZone",
  "timeZoneName",
  "weekday",
  "year",
]);

/** Why `dateFormat` cannot be used as given, or `null` when it can. */
export function chartDateFormatProblem(dateFormat: unknown): string | null {
  if (typeof dateFormat === "string") {
    return (DATE_FORMAT_LADDER as readonly string[]).includes(dateFormat)
      ? null
      : `must be one of ${DATE_FORMAT_LADDER.join(" | ")}, or an Intl.DateTimeFormat options object`;
  }
  if (typeof dateFormat !== "object" || dateFormat === null || Array.isArray(dateFormat)) {
    return "must be a preset name or an Intl.DateTimeFormat options object";
  }
  const unknownKey = Object.keys(dateFormat).find((key) => !DATE_OPTION_KEYS.has(key));
  if (unknownKey !== undefined) {
    return `has no option ${JSON.stringify(unknownKey)} (Intl.DateTimeFormat would ignore it)`;
  }
  try {
    new Intl.DateTimeFormat("en-US", dateFormat as Intl.DateTimeFormatOptions);
    return null;
  } catch (error) {
    return `is refused by Intl.DateTimeFormat: ${error instanceof Error ? error.message : "invalid options"}`;
  }
}
