---
"@elabs-ai/components-charts": patch
---

A narrow (or `density="sm"`) chart now paints at most four x-axis ticks. The cap used to be a target the tick generator could exceed, so some date axes painted five. An axis title placed inside the plot now takes its size from the same type role as the tick labels and the outside title, so it follows the density setting.
