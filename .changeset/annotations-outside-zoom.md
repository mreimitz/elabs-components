---
"@elabs-ai/components-charts": patch
---

A zoomed chart no longer paints annotations of the part it does not show. A vertical reference line outside the shown range, its label, a text note and a numbered marker return when the chart shows their position again; before, they stood over the value axis or were cut off in the right margin. A line exactly on an edge stays, and the label of a line near the left edge prints to its right. Note text stays inside a zoomed plot. An annotation dragged past the edge lands on the last day inside.
