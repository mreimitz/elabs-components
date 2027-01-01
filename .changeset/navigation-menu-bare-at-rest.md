---
"@elabs-ai/components-ui": patch
---

`NavigationMenu`: triggers and links styled with `navigationMenuTriggerStyle()` no longer paint a filled plate at rest, so they match ghost buttons on any surface. The hover, focus and open fills are unchanged. A link marked `active` now shows a bar under its label, so the current page can be told apart without colour.
