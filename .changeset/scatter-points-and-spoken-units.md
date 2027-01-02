---
"@elabs-ai/components-charts": minor
---

Every scatter point can be reached with the keyboard, and more charts say their unit.

- `ScatterChart` takes `onDatapointClick`, `copyValueOnActivate`, `datapointLabel` and `maxInteractiveDatapoints`, as line, area and bar charts do. With a handler set, Tab enters the points, the arrow keys move between them and Enter activates one; a click activates the point under the pointer. Without these props nothing changes.
- The spoken name of a pie slice, funnel stage, heatmap cell, treemap tile, distribution dot or waterfall step now prints its value in the chart's `valueFormat`: "Direct: €12,000.50", where it was "Direct: 12,000.5". A funnel's own `formatValue` is used as it is. A `datapointLabel` still replaces the whole name.
- A `SankeyChart` takes its node and link counts, and the state of a pinned thread, from the `LocaleProvider`. A pinned thread is now announced as "selected", where it was "pinned".
