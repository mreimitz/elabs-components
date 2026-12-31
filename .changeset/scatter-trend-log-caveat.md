---
"@elabs-ai/components-charts": patch
---

`Scatter`: the `trend` prop now documents that `"log"` is an approximation on an `xScale="linear"` chart, and points to `analytics={[{ kind: "trend", model: "log" }]}`, which fits the raw x values.
