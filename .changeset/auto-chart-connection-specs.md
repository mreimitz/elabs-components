---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

`AutoChart` draws four more charts from a spec. `sankey` and `network` take `nodes` and `links`,
`tree` takes flat rows with an `idKey` and a `parentKey`, and `parallel` is an ordinary flat spec
whose series are the axes. All four must be named; the type is never guessed.

`validateChartSpec` reports a link to a missing node, a duplicate id, or a loop in a sankey or a
tree, and `AutoChart` draws its fallback for one instead of failing.

A flat `ChartSpec` is unchanged. New types: `AnyChartSpec` (what `AutoChart` accepts),
`SankeyChartSpec`, `NetworkChartSpec`, `TreeChartSpec`. `validateChartSpec` given a `ChartSpec`
still returns one; given `unknown` it now returns an `AnyChartSpec`, which `isStructuredChartSpec`
narrows.
