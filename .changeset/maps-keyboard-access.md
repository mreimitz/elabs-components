---
"@elabs-ai/components-maps": patch
---

Clusters, routes and markers on a map now work from the keyboard.

- `MapClusterLayer`: every cluster in view, and with `onPointClick` every unclustered point, is a button. **New tab stops appear without any change in your code.** Name them with `clusterLabel` and `pointLabel` (English by default).
- `MapRoute`: a route with `onClick` or `onMouseEnter` is a button; focus and blur call `onMouseEnter` and `onMouseLeave`. Name it with `label`.
- `MapMarker`: **DOM change** — with `onClick`, the marker element is a `<button>` instead of a `<div>`. It is named by the new `aria-label` prop, else by the text inside it. Give an icon-only marker an `aria-label`, and do not put links or buttons inside a clickable marker. A CSS selector on `div.maplibregl-marker` no longer matches it.
- `MapControls`: corners and the marker popup's close button use logical sides, so `"bottom-right"` is on the left in a right-to-left document.
