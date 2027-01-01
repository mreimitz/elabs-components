---
"@elabs-ai/components-charts": patch
---

Charts share one theme observer per page, and each `ChartFrame` keeps one observer that survives re-renders. A dashboard of 30 framed charts used to hold 180 of them and rebuild the frame ones on every parent render. Charts drawn on a canvas and the density scatter still keep their own. Theme, density and decoration switches repaint as before, and a chart inside a `data-theme` or `DecorationProvider` subtree now also re-reads its tokens when only that subtree switches. `ChartFrame`'s `altText` no longer overwrites a description the chart sets on itself later. In that case the frame's `altText` is not announced at all; the chart's own description is.
