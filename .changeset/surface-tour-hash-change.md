---
"@elabs-ai/components-ui": patch
---

`SurfaceTour` with a `hashKey` now follows `#<hashKey>=<id>` after the page has loaded, so in-page links and the browser's Back and Forward buttons switch the tab. An empty hash returns to the first-shown tab; an unknown id or an unrelated hash is ignored, and a malformed one no longer throws.
