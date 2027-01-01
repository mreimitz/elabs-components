---
"@elabs-ai/components-charts": patch
---

`ComposedChart`: bars that are wider than their slot no longer cover the value-axis labels. This happened with an explicit `barSize` on many points, and with several grouped series over dense data. The first and last bar group now end at the plot edge. A chart whose bars fit their slots draws exactly as before. A bar group wider than half the plot still runs past the edges, so that the data points always keep at least half the plot width.
