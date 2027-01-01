---
"@elabs-ai/components-charts": minor
---

Stacked area charts now line up with the numbers on their value axis. The axis fits the stack's totals per `yAxisId`, and bands, tooltip dots, markers, keyboard targets and reference lines share that scale; before, a stack of 160 stood at the label 100. A `YAxis domain` still wins, and a chart that set one to work around this can drop it. `offset="expand"` runs the axis from 0 to 1 and prints percent by default; `"silhouette"` and `"wiggle"` show the distance from their moving baseline. A `Line` child of a stacked `AreaChart` keeps its own value and no longer counts as a band. Inside `ChartMultiples`, the panel scale fits what the stacks cover, for every `offset`, with nothing to set. The navigator's shadow leaves a `Line` child out of the stack's totals.
