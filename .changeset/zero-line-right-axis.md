---
"@elabs-ai/components-charts": patch
---

`BarChart` draws its zero line at zero when every bar uses the right axis. It used to take the height from the empty left axis, so the line sat at the bottom of the plot. Charts with a bar on the left axis are unchanged.
