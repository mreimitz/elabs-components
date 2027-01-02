---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": patch
---

A saved scatter chart or heatmap can now be split into small multiples, one panel per group, where the same value looks the same in every panel.

- `facet` in a `ChartSpec` now applies to `scatter` and `heatmap`. `validateChartSpec` accepts it there and still reports it for a type that cannot do it.
- Scatter panels share the x and y range, and one colour, size and shape scale, under one legend. A log axis is shared too. `ScatterChart` inside your own `ChartMultiples` does the same.
- Heatmap panels share one colour ramp and one key, and every row and column stands in the same place, also when a panel has no data for it. `HeatmapChart` inside your own `ChartMultiples` shares the ramp and the order; pass `legend={false}` there to avoid a key per panel.
- New: `facet.scales.x: "independent"` (and `scales.x` on `ChartMultiples`) gives each panel its own x range and labels. On a heatmap, `scales.y: "independent"` gives each panel its own ramp and key.
- New: `dimmed` on `Scatter`, which draws a series as quiet context, as on `Line` and `Area`.
- A heatmap with its peak ring turned off now names its largest value in its description, where it used to say "no values".
