---
"@elabs-ai/components-charts": minor
---

A stored `ChartSpec` can express more of what the chart components already do.

- `kindKey` names the column that marks a waterfall row as `"step"`, `"total"` or `"subtotal"`, so a total called "Opening", or a total in another language, is drawn as one. Without it, totals are still guessed from the label.
