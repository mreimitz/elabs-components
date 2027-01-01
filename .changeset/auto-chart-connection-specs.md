---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ui": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

`AutoChart` draws four more charts from a spec. `sankey` and `network` take `nodes` and `links`,
`tree` takes flat rows with an `idKey` and a `parentKey`, and `parallel` is an ordinary flat spec
whose series are the axes. All four must be named; the type is never guessed.

`validateChartSpec` reports a link to a missing node, a duplicate id, or a loop in a sankey or a
tree, and `AutoChart` draws its fallback for one instead of failing. Each of the three has a largest size
(a sankey 200 nodes, a force network 100, a tree 1,000 rows); a larger one is reported as
`too-large` and not drawn. Their drawing code loads on demand, so an app that never uses them does
not ship it in its first load; `preloadStructuredCharts` fetches it early, for server HTML that
never hydrates or a screen you know is next.

A missing value on a parallel axis is now a gap in the line, read out as “no value”. Before, a row
missing any value was left out. Two rows with the same name each announce their own numbers. New
message keys: `charts.chart.tooLarge` and `charts.chart.noValue`.

A flat `ChartSpec` is unchanged. New types: `AnyChartSpec` (what `AutoChart` accepts),
`SankeyChartSpec`, `NetworkChartSpec`, `TreeChartSpec`. `validateChartSpec` given a `ChartSpec`
still returns one; given `unknown` it now returns an `AnyChartSpec`, which `isStructuredChartSpec`
narrows.

The `site-safe` profile is now 1.1.0: its `AutoChart` also takes a `parallel` spec. The specs made of
connections stay out of it, because they have no flat rows for a `binding`.
