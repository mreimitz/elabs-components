---
"@elabs-ai/components-charts": patch
---

`WaterfallChart`: a running total that drops below zero is no longer drawn over the step names. The value axis now counts the lower end of every bar, standing or lying, and `zoomToDifferences` handles a bridge that runs wholly below zero, with a zero line only when the zoomed axis holds zero.
