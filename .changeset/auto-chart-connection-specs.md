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
`too-large` and not drawn. A `color` or `tone` on a sankey or network node or link is refused, since
the theme colours them.

Their drawing code loads on demand; `preloadStructuredCharts` fetches it early, for server HTML that
never hydrates or a screen you know is next. What that saves depends on your bundler. With Vite, an
app that never uses them does not ship their code in its first load. With esbuild and `splitting` it
does: the first load of `AutoChart` grows from 303.7 to 351.3 KB gzip, and that of `SankeyChart`
imported on its own from 27.0 to 64.7 KB, because esbuild keeps every module the package entry
reaches.

A missing value on a parallel axis is now a gap in the line, read out as “no value”. Before, a row
missing any value was left out. Two rows with the same name each announce their own numbers. New
message keys: `charts.chart.tooLarge` and `charts.chart.noValue`.

A flat `ChartSpec` is unchanged. New types: `AnyChartSpec` (what `AutoChart` accepts),
`SankeyChartSpec`, `NetworkChartSpec`, `TreeChartSpec`. `validateChartSpec` given a `ChartSpec`
still returns one; given `unknown` it now returns an `AnyChartSpec`, which `isStructuredChartSpec`
narrows.

The `site-safe` profile is now 1.1.0: its `AutoChart` also takes a `parallel` spec. The specs made of
connections stay out of it, because they have no flat rows for a `binding`.
