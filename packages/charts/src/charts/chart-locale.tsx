"use client";

/**
 * chart-locale.tsx — the locale a chart prints in (#676).
 *
 * A chart part reads `useChartLocale()`, never `useLocale()`, for anything it FORMATS. The
 * answer is the nearest `ChartConfigProvider` `locale` (which is also how
 * `ChartSpec.locale` travels), else the ui `LocaleProvider`'s.
 *
 * Only numbers and dates follow it. The words (`t`) stay with the app's `LocaleProvider`:
 * a locale tag names no message catalogue, and guessing one would drop the app's own
 * messages. Same reason a nested `LocaleProvider` is not used here (it also adds a `<div>`).
 */
import { createContext, type ReactNode, useContext, useEffect, useMemo } from "react";
import { type LocaleContextValue, useLocale } from "@elabs-ai/components-ui";

import { warnChartOnce } from "./chart-breakpoint";
import {
  ChartConfigValueProvider,
  resolveChartLocale,
  useChartConfig,
} from "./chart-config-context";
import { dateOnlyX, mixedDatesMessage } from "./chart-x-value-utils";
import { getDateFormat, getNumberFormat } from "./intl-cache";
import { type ChartDateOptions, sharedDateOptions } from "./chart-locale-tag";

/** The locale set for the charts here (`ChartConfigProvider locale`), always one `Intl` takes. */
export function useOwnChartLocale(): string | undefined {
  return useChartConfig().locale;
}

/** `mixedKey`: the x field, when only SOME of its values are dates without a time. */
const DateOnlyContext = createContext<{ mixedKey?: string } | null>(null);

/** Internal: this chart's x values are dates without a time, so no `timeZone` applies (#694). */
export function useIsDateOnlyChart(): boolean {
  return useContext(DateOnlyContext) !== null;
}

/** Internal: one development warning when mixed x values make this chart ignore a `timeZone`. */
export function useMixedDatesWarning(timeZone: string | undefined): void {
  const mixedKey = useContext(DateOnlyContext)?.mixedKey;
  useEffect(() => {
    if (!timeZone || mixedKey === undefined) return;
    warnChartOnce(`timeZone:${mixedKey}`, `[charts] ${mixedDatesMessage(mixedKey)}.`);
  }, [timeZone, mixedKey]);
}

/**
 * Internal: tells the chart inside whether its RAW x values are dates without a time. Such a
 * day is the same everywhere, so `timeZone` is ignored for it. One such value is enough.
 */
export function ChartDateScope({
  data,
  xDataKey,
  children,
}: {
  data: unknown;
  xDataKey: string;
  children: ReactNode;
}) {
  // A container inside `AutoChart` sees its rows already parsed, so the outer answer stands.
  const outer = useContext(DateOnlyContext);
  const own = useMemo(() => {
    const kind = dateOnlyX(data, xDataKey);
    return kind === "none" ? null : { mixedKey: kind === "some" ? xDataKey : undefined };
  }, [data, xDataKey]);
  return (
    <DateOnlyContext.Provider value={outer ?? own}>
      <ConfiguredZoneWarning />
      {children}
    </DateOnlyContext.Provider>
  );
}

/** Reports a zone from `ChartConfigProvider` or a spec; `XAxis` reports its own. No DOM. */
function ConfiguredZoneWarning() {
  useMixedDatesWarning(useChartConfig().dateOptions?.timeZone);
  return null;
}

export interface ChartLocaleValue extends LocaleContextValue {
  /** The chart's time zone, calendar and clock: pass it to every `getDateFormat` call. */
  dateOptions?: ChartDateOptions;
}

/** Internal: the options for a chart whose dates name no time (#694). */
export function withoutTimeZone(
  options: ChartDateOptions | undefined,
): ChartDateOptions | undefined {
  if (!options?.timeZone) return options;
  const { timeZone: _timeZone, ...rest } = options;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** `useLocale()` for chart parts: `locale`, `formatNumber` and `formatDate` follow the chart. */
export function useChartLocale(): ChartLocaleValue {
  const outer = useLocale();
  const { locale: own, dateOptions: configured } = useChartConfig();
  const isDateOnly = useIsDateOnlyChart();
  const dateOptions = useMemo(
    () => (isDateOnly ? withoutTimeZone(configured) : configured),
    [isDateOnly, configured],
  );
  return useMemo<ChartLocaleValue>(() => {
    if ((own === undefined || own === outer.locale) && !dateOptions) return outer;
    const locale = own ?? outer.locale;
    return {
      ...outer,
      locale,
      dateOptions,
      formatNumber: (n, opts) => getNumberFormat(locale, opts).format(n),
      formatDate: (d, opts) => getDateFormat(locale, opts, dateOptions).format(d),
    };
  }, [own, outer, dateOptions]);
}

/**
 * Internal: scopes a spec's `locale` and `dateFormat` to a subtree and leaves every other
 * chart setting alone. No DOM.
 */
export function ChartLocaleScope({
  locale,
  dateFormat,
  children,
}: {
  locale?: string;
  dateFormat?: unknown;
  children: ReactNode;
}) {
  const config = useChartConfig();
  // Keyed by its JSON: a host building its spec inline hands over a new object every render.
  const dateKey =
    typeof dateFormat === "object" && dateFormat ? JSON.stringify(dateFormat) : undefined;
  const value = useMemo(() => {
    const dateOptions = dateKey === undefined ? undefined : sharedDateOptions(JSON.parse(dateKey));
    if (locale === undefined && !dateOptions) return config;
    return {
      ...config,
      locale: resolveChartLocale(locale, config.locale),
      dateOptions: dateOptions ? { ...config.dateOptions, ...dateOptions } : config.dateOptions,
    };
  }, [config, locale, dateKey]);
  return <ChartConfigValueProvider value={value}>{children}</ChartConfigValueProvider>;
}
