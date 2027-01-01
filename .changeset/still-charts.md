---
"@elabs-ai/components-charts": minor
---

`StaticChartPreviewProvider` is now a full still mode: every chart inside draws its final state in the first render, with no animation, so `react-dom/server` output contains the finished SVG and axis labels. New `width` prop sets the drawing width for output that never hydrates.
