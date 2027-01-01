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
import { type ReactNode, useMemo } from "react";
import { type LocaleContextValue, useLocale } from "@elabs-ai/components-ui";

import {
  ChartConfigValueProvider,
  resolveChartLocale,
  useChartConfig,
} from "./chart-config-context";
import { getDateFormat, getNumberFormat } from "./intl-cache";
import { type ChartDateOptions, sharedDateOptions } from "./chart-locale-tag";

/** The locale set for the charts here (`ChartConfigProvider locale`), always one `Intl` takes. */
export function useOwnChartLocale(): string | undefined {
  return useChartConfig().locale;
}

export interface ChartLocaleValue extends LocaleContextValue {
  /** The chart's time zone, calendar and clock: pass it to every `getDateFormat` call. */
  dateOptions?: ChartDateOptions;
}

/** `useLocale()` for chart parts: `locale`, `formatNumber` and `formatDate` follow the chart. */
export function useChartLocale(): ChartLocaleValue {
  const outer = useLocale();
  const { locale: own, dateOptions } = useChartConfig();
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
