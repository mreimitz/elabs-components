---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
---

Three bar treatments can now be written in a `ChartSpec`:

- `highlight: { series?: string[], categories?: (string | number)[] }` sets a mark apart: it keeps its paint and the rest step back. Bars read both lists, line and area charts read `series`. A name that is not in the data highlights nothing.
- `labels.values` also prints values on bars (`all`, `first`, `last`, `peaks`).
- `series[].fillStyle: "hatch"` draws a series hatched, for a forecast or a plan.

`validateChartSpec` checks all three and warns when the chart type ignores one.

On the components: `Bar highlightMode="dim"` keeps every bar's own colour around the highlighted one, and `Line` and `Area` take `dimmed`. A hatched `Bar` series now has a hollow legend swatch.
