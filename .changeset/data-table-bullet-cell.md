---
"@elabs-ai/components-data": minor
"@elabs-ai/components-ui": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A `DataTable` cell can show a value against its target:
`meta.visual: { kind: "bullet", targetKey: "quota" }`. The value is a bar, the target a taller
upright tick, and every row shares one scale. Optional `bands` shade fixed thresholds behind the
bar. With a fixed range, a value or target past the end is drawn as an arrow at the edge. The target and the band's name are read out with the value. New message keys:
`data.table.bulletTarget` and `data.table.bulletNoTarget`.
