---
"@elabs-ai/components-charts": patch
---

Linked selection works on every `AutoChart` type when `spec.fields.category` names another column than the label, such as a code. `selectionStates` now receives that column's value on waterfall, pie, unit, heatmap and treemap charts too, where it received the visible label. On a treemap it is the field of that name on the hierarchy node.

- **Changes what you receive:** with `fields.category` set, the `category` that `onDatapointClick` reports is that value as well, on every type, so a click can be passed straight back as the selection. The label is still in the datum.
- Without `fields.category` both keep reporting what they did.
- `HeatmapChart` passes the data row to `selectionStates` as its third argument, as the other charts do.
