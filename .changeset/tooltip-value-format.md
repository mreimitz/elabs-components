---
"@elabs-ai/components-charts": minor
---

A chart's tooltip and its spoken datapoint names print values in the chart's own format, under the series' label.

- `AutoChart` passes `spec.valueFormat` and `spec.currency` to the tooltip of its line, area, bar, diverging, scatter, candlestick and dual-axis charts. A churn of `0.0346` with `valueFormat: "percent"` reads "Logo churn 3.5%", where it was "0.035".
- A hand-written `BarChart` tooltip takes the `unit`, `valueFormat` and `currency` of its `YAxis` or `BarValueAxis`, as line, area and scatter charts did already. Two bar axes with different formats lend neither, and a 100 % stack keeps plain numbers, because its rows hold the raw values.
- A currency in a tooltip keeps its cents: `$1,234.50`, where it was `$1,234.5`, and `$1,234.56`, where it was `$1,234.6`. Whole amounts stay `$1,234`. A `decimals` in the format still wins.
- Screen readers hear the same label and value on line, area, bar and composed charts: "Net sales, South: €1,234.50", where it was "sales, South: 1,234.5". A `datapointLabel` still replaces the whole name.

`ChartDatapoint.seriesLabel`, as `onDatapointClick` receives it from these charts, is now the series' `name` when it has one. It was always the `dataKey`. Read `seriesKey` if you need the key.
