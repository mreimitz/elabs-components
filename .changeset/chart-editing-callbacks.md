---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ui": patch
---

Charts can be edited in place, with two opt-in callbacks. `onAnnotationChange(id, position)`
lets the reader move every annotation that has the new optional `id`, by drag or with the arrow
keys, and reports the new position in data units on drop. `onPartSelect(part)` reports which
axis, series, legend entry, annotation or title was selected, without also calling
`onDatapointClick`. Without either callback the DOM is unchanged.
