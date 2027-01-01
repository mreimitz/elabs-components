---
"@elabs-ai/components-charts": patch
---

`SankeyChart` can be read in a phone-sized container. Below 768 px its side margins follow the
names, at most a quarter of the width per side, instead of a fixed 180 px. A name too long for that
is shortened, and a label that would touch another is left out; the hover box and the text for
screen readers keep every name in full. An explicit `margin` still wins, and wider charts are
unchanged.
