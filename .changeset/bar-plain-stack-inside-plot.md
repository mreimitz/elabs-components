---
"@elabs-ai/components-charts": patch
---

`BarChart`: a plain vertical `stacked` chart no longer draws its taller stacks above the plot. The value axis was sized from the largest single segment; it is now sized from the stack totals, with or without a `YAxis domain`.
