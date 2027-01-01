---
"@elabs-ai/components-ui": patch
---

`AffordanceHint` (and `SurfaceTour`'s `hint`) now starts its delay when the hint's corner is on screen instead of when it mounts, so a hint below the fold is no longer used up unseen. Scrolling away before the delay ends starts the wait over. Without `IntersectionObserver` it still counts from mount.
