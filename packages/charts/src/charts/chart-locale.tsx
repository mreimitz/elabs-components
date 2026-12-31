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

import { warnChartOnce } from "./chart-breakpoint";
import { ChartConfigValueProvider, useChartConfig } from "./chart-config-context";
import { getDateFormat, getNumberFormat } from "./intl-cache";
import { chartLocaleStatus } from "./chart-locale-tag";

/** The locale set for the charts here (`ChartConfigProvider locale`), or `undefined`: none, or unusable. */
export function useOwnChartLocale(): string | undefined {
  const { locale: requested } = useChartConfig();
  return useMemo(() => {
    if (requested === undefined) return undefined;
    const status = chartLocaleStatus(requested);
    if (status === "ok") return requested;
    warnChartOnce(
      `locale:${String(requested)}`,
      `[charts] locale ${JSON.stringify(requested)} is ${
        status === "malformed" ? "not a BCP 47 tag" : "not supported by this runtime"
      }; the surrounding locale is used instead.`,
    );
    return undefined;
  }, [requested]);
}

/** `useLocale()` for chart parts: `locale`, `formatNumber` and `formatDate` follow the chart. */
export function useChartLocale(): LocaleContextValue {
  const outer = useLocale();
  const own = useOwnChartLocale();
  return useMemo<LocaleContextValue>(() => {
    if (own === undefined || own === outer.locale) return outer;
    return {
      ...outer,
      locale: own,
      formatNumber: (n, opts) => getNumberFormat(own, opts).format(n),
      formatDate: (d, opts) => getDateFormat(own, opts).format(d),
    };
  }, [own, outer]);
}

/** Internal: scopes `locale` to a subtree and leaves every other chart setting alone. No DOM. */
export function ChartLocaleScope({ locale, children }: { locale?: string; children: ReactNode }) {
  const config = useChartConfig();
  const value = useMemo(
    () => (locale === undefined ? config : { ...config, locale }),
    [config, locale],
  );
  return <ChartConfigValueProvider value={value}>{children}</ChartConfigValueProvider>;
}
