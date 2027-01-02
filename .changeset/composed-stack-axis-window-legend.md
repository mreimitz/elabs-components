---
"@elabs-ai/components-charts": patch
---

`ComposedChart` keeps its data inside the plot in four more cases. An axis holds the whole stack when a line sits on the other axis, and it goes below zero for a line that does; a chart that already fitted keeps its axis. In a scrolled or zoomed window every part stands on its own row's stack. A bar series toggled off in the legend leaves no gap, and the axis fits what is left, as in `BarChart`.
