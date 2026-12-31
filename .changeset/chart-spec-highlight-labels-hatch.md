---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-ui": minor
---

Three bar treatments can now be written in a `ChartSpec`:

- `highlight: { series?: string[], categories?: (string | number)[] }` sets a mark apart: it keeps its paint and the rest step back. Bars read both lists, line and area charts read `series`. A name that is not in the data highlights nothing. The chart's accessible description names the highlighted marks, in the reader's language (`charts.highlight.marks` and `charts.highlight.marksIn` in the `LocaleProvider` messages).
- `labels.values` also prints values on bars (`all`, `first`, `last`, `peaks`).
- `series[].fillStyle: "hatch"` draws a series hatched, for a forecast or a plan.

`validateChartSpec` checks all three and warns when the chart type ignores one.

On the components: `Bar highlightMode="dim"` keeps every bar's own colour around the highlighted one, and `Line` and `Area` take `dimmed`. A hatched `Bar` series now has a hollow legend swatch.
