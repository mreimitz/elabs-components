---
"@elabs-ai/components-charts": minor
---

Saved charts can now mark their own totals, set one step, row, cell or panel apart, add a note to a waterfall step, and show more in each small-multiple title.

- `kindKey` names the column that marks a waterfall row as `"step"`, `"total"` or `"subtotal"`, so a total called "Opening", or a total in another language, is drawn as one. Without it, totals are still guessed from the label.
- `highlight` now also sets apart a waterfall step or a dumbbell row (`categories`), heatmap rows, columns and cells (`rows`, `categories`) and whole facet panels (`panels`). The chart's description names what is set apart.
- New component props behind it: `highlightKey` on `WaterfallChart` and `DumbbellChart`, `columnHighlight` on `HeatmapChart`, `dimmed` on `PieSlice`.
- Waterfall: `stepTones` (named theme roles; a `"negative"` step is also hatched), `connectors`, `start`, `end`, `callouts` (a note above a step) and `labels.steps`. On the component, `stepFillStyle` hatches one kind of step. A screen reader now gets the callouts of every `WaterfallChart`, after the chart's description.
- Heatmap: `xOrder`, `yOrder`, and `labels.values: { placement: "all" }` prints every cell's value.
- `facet` takes `minPanelWidth`, `reverse`, `syncHover`, `showAt` (by panel key) and `panelTitle` (a panel's end value, change or hovered value beside its title), and splits a dumbbell too. A `DumbbellChart` inside `ChartMultiples` now measures on the grid's shared scale unless it sets `valueAxis.range`. The render function of `ChartMultiples` also receives the list of panels drawn at the current width. `validateChartSpec` reports a `facet` that the chart type ignores.
