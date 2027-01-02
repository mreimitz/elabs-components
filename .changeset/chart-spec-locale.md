---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

Each chart can print its numbers and dates in its own language format, so a German and an American chart can share a page.

`ChartSpec.locale` (a BCP 47 tag such as `"de-AT"`) reaches the axis ticks, value labels, tooltip, legend values, accessible names and descriptions, and the table of an enclosing `ChartFrame`. Sankey, network and tree specs take it too. `ChartConfigProvider` takes the same `locale` for every chart inside it. Built-in words still come from `LocaleProvider`.

`ChartSpec.dateFormat` and `XAxis dateFormat` also accept an `Intl.DateTimeFormat` options object, for example `{ day: "2-digit", month: "2-digit" }`. The time zone, calendar, numbering system and hour cycle in `ChartSpec.dateFormat` reach every date text of the chart, so the axis, the tooltip, the accessible names and the table of an enclosing `ChartFrame` name the same day. `ChartConfigProvider dateOptions` sets them for hand-composed charts. A time zone is ignored when any x value is a date without a time: `"2026-07-01"` is that day everywhere.

`validateChartSpec` reports a locale or a date option that `Intl` refuses. `AutoChart` then keeps the locale of the surrounding `ChartConfigProvider`, else the app's, or the automatic labels instead of failing.

Also without a `locale` of its own, a chart now follows the app's in three more places:

- Screen readers hear grouped numbers for choropleth regions, unit charts and the threads of a `SankeyChart`: `1,234.5` in English, where it was `1234.5`.
- An x value with a fraction uses the decimal mark of the app's locale, `2,5` in German. Whole numbers such as years stay ungrouped.
- A line of a parallel-coordinates chart that is named by a date reads as that day, `Oct 1, 2024`, where it was the raw `2024-10-01`.

If only some x values are dates without a time, a requested time zone is ignored for the whole chart. `validateChartSpec` now warns about that, and so does the console in development.

The A2UI `site-safe` profile is version 1.1.0, because its charts accept the new `locale`, date options and region-set fields. Pages stamped with an earlier 1.x version stay valid.
