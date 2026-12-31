---
"@elabs-ai/components-charts": patch
---

A value-axis title no longer prints over the axis' top tick label when the chart has a thin top margin or paints its tick labels inside the plot. The title moves up while there is room above the label; when a custom top margin leaves none, it sits just inside the plot, under the top grid line. Charts with the default margin and outside labels look the same as before.
