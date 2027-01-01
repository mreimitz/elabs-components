---
"@elabs-ai/components-process": minor
"@elabs-ai/components-ui": minor
---

`ProcessCompare` shows what changed between two runs without relying on colour, and its two maps move together.

- Superimposed, transitions are now marked as common, only in A or only in B, as activities already were. Each state has a glyph, an activity outline (solid, dashed, dotted) and a transition line (plain, hollow, beaded), plus `data-diff-state`. The words are in every accessible name and in a Comparison column of the table view.
- Activities and transitions both runs have print their change, such as "+180%", measured in the metric on the map.
- An activity's title no longer ends in its state ("Check invoice · common"). One-sided activities print "Before only" beside their number instead.
- Side by side, panning or zooming one map moves the other the same way, and "Fit view" fits both. This is on by default; `syncViewports={false}` restores two independent maps.
- A superimposed map no longer collapses to nothing in a parent without a fixed height, and the maps in a comparison drop the minimap, which covered half of them.
- In a narrow panel the two maps stack, whatever the width of the screen.
- `layoutEngine="elk"` is passed on to the maps and keeps every label clear of the activities.
- `ProcessMap` takes an optional `comparison` to draw the same marks. Without it the map is unchanged.
