---
"@elabs-ai/components-charts": minor
---

A stacked `AreaChart` draws on the value axis the reader sees. The axis fits the stack's totals per `yAxisId`, and bands, tooltip dots, markers, keyboard targets and reference lines share that scale; before, a stack of 160 stood at the label 100. A `YAxis domain` still wins, and a chart that set one to work around this can drop it. `offset="expand"` runs the axis from 0 to 1 and prints percent by default; `"silhouette"` and `"wiggle"` show the distance from their moving baseline. A `Line` child of a stacked `AreaChart` keeps its own value and no longer counts as a band. `ChartMultiples` gains `scales.stacked`, which fits the shared domain to each row's total.
