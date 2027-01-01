---
"@elabs-ai/components-charts": patch
---

Charts share one theme observer per page, and each `ChartFrame` keeps one observer that survives re-renders. A 30-chart dashboard used to hold about 180 of them and rebuild the frame ones on every parent render. Theme, density and decoration switches repaint as before. `ChartFrame`'s `altText` no longer overwrites a description the chart sets on itself later.
