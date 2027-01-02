---
"@elabs-ai/components-charts": patch
---

The accessible description of a chart follows a legend that hides series (`legend: { interactive: "toggle" }`). A hidden series is no longer counted or named: not in the generated summary, the highlight, a shading, or the sentence about its trend, moving average, forecast or error bars. Showing the series again brings its sentences back. This holds for `AutoChart` and for a `LineChart`, `AreaChart`, `BarChart` or `ComposedChart` used directly.
