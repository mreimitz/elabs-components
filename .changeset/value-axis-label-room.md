---
"@elabs-ai/components-charts": patch
---

Wide labels on a chart's value axis, such as `+200 %` or `700 km`, no longer run past the edge of the chart. The margin on that side grows to fit them, up to 112 px and a third of the chart's width. This covers line, area, composed, bar, scatter and candlestick charts, left and right axes, and the navigator strip and zoom controls under them. A chart whose labels already fit does not move, and a `left` or `right` you set in `margin` is always kept. The panels of a `ChartMultiples` share one width, so their plots stay aligned. Separate charts stacked above each other can now start at different places when only one has wide labels; give them the same `margin` to line them up.
