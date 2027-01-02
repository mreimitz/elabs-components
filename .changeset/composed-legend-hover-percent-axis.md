---
"@elabs-ai/components-charts": patch
---

`ComposedChart`: hovering a legend entry while another series is hidden highlights the series you point at, not its neighbour. A `stacked="percent"` chart with a line on the right axis and no `YAxis` draws its bars at full height; they were one or two pixels high.
