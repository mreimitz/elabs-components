---
"@elabs-ai/components-charts": patch
---

After a zoom, the series names at the line ends are no longer crossed by their own lines. When a line goes on past the zoomed window, its name now sits at the plot's right edge, at the height the line leaves it. A series that ends or has a gap inside the window keeps its name at its last point, and value labels still name real data points. The lines of a zoomed `LineChart`, `AreaChart` or `ComposedChart` now also stop at the plot's edges when the chart is not animated (`animationDuration={0}`, a server render).
