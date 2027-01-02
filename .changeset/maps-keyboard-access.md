---
"@elabs-ai/components-maps": minor
---

Clusters, routes and markers on a map now work from the keyboard.

- `MapClusterLayer`: every cluster in view, and with `onPointClick` every unclustered point, is a button. **New tab stops appear without any change in your code.** Name them with `clusterLabel` and `pointLabel` (English by default).
- `MapRoute`: a route with `onClick` or `onMouseEnter` is a button; focus and blur call `onMouseEnter` and `onMouseLeave`. Name it with `label`.
- `MapMarker`: **DOM change** — with `onClick`, the marker element is a `<button>` instead of a `<div>`. It is named by the new `aria-label` prop, else by the text inside it. Give an icon-only marker an `aria-label`, and do not put links or buttons inside a clickable marker. A CSS selector on `div.maplibregl-marker` no longer matches it. A clickable marker without a popup or tooltip is a **new tab stop**. Keep `onClick` defined for the marker's whole life and guard inside the handler: switching it between a function and `undefined` rebuilds the marker, which drops focus and closes an open popup.
- `MapControls`: corners and the marker popup's close button use logical sides, so `"bottom-right"` is on the left in a right-to-left document. MapLibre's attribution stays at the physical bottom right, so in a right-to-left document with attribution shown, `"bottom-left"` sits over it; use `"bottom-right"` there.
