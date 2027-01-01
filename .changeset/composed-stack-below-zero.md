---
"@elabs-ai/components-charts": patch
---

`ComposedChart` draws bars below zero where their values are. In a stack, positive parts go up from zero and negative parts go down, as in `BarChart`, and the value axis holds the whole stack and the lines beside it. Before, a negative part was not painted and the parts after it stood too low. Grouped bars below zero now start at the zero line instead of the bottom of the plot. Tooltip dots sit on the outer end of each stacked part. All-positive stacks keep their bars exactly as they were.
