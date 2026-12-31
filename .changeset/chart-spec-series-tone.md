---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A series in a `ChartSpec` can name its colour as a theme role: `series: [{ key: "won", tone: "positive" }]`. The roles are `series-1` to `series-12`, `positive`, `negative` and `neutral` (`ChartTone`, with `CHART_TONES`, `isChartTone` and `resolveChartTone`). A `negative` series is also hatched (bars) or dashed (line, area), so a gain and a loss read apart without colour.

There are no free colours. `validateChartSpec` now reports a series `color` that AutoChart does not paint, as an error that names the field, for example `series[0].color`. Before, it was dropped silently. `var(--chart-N)` keeps working; the A2UI catalog now accepts only that token there, not `var(--primary)`, which was never painted.

**Migrating:** replace the colour with a `tone`, or remove it and the theme picks one. An app that needs a brand colour defines a theme.
