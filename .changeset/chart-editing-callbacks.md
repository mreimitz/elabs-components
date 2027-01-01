---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-charts": minor
"@elabs-ai/components-cli": minor
"@elabs-ai/components-ui": patch
---

Charts can be edited in place, with two opt-in callbacks. `onAnnotationChange(id, position)`
lets the reader move every annotation that has the new optional `id`, by drag or with the arrow
keys, and reports the new position in data units on drop. `onPartSelect(part)` reports which
axis, series, legend entry, annotation or title was selected, without also calling
`onDatapointClick`; in small multiples it also names the `panel`. Without either callback, and in a still chart (`StaticChartPreviewProvider`), the DOM is unchanged.

The `site-safe` profile, now 1.1.0, has one more optional field: a stored chart annotation may carry an `id`. Every tree stamped
with an earlier 1.x version stays valid.
