/**
 * intl-cache.ts — one `Intl` instance per locale + options, shared by every chart formatter.
 */

// ── Cached Intl factories (keyed by locale + serialized options) ──────────────

const dateFormatCache = new Map<string, Intl.DateTimeFormat>();
const numberFormatCache = new Map<string, Intl.NumberFormat>();

/** Cached `Intl.DateTimeFormat` for a locale (`undefined` = host default) + options. */
export function getDateFormat(
  locale: string | undefined,
  opts?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale ?? ""}|${JSON.stringify(opts ?? null)}`;
  let fmt = dateFormatCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, opts);
    dateFormatCache.set(key, fmt);
  }
  return fmt;
}

/** Cached `Intl.NumberFormat` for a locale (`undefined` = host default) + options. */
export function getNumberFormat(
  locale: string | undefined,
  opts?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = `${locale ?? ""}|${JSON.stringify(opts ?? null)}`;
  let fmt = numberFormatCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, opts);
    numberFormatCache.set(key, fmt);
  }
  return fmt;
}
