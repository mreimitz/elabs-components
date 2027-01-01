---
"@elabs-ai/components-charts": patch
---

`Line`: a line chart with one series no longer gets a marker on every point at decoration 8 or higher, which hid the line. Charts with several lines keep the marker shapes that tell the lines apart without colour, now spaced out so they do not overlap when there are many points. An explicit `showMarkers`, `symbols`, `markerStyle` or marker shape always wins, including `showMarkers={false}`.
