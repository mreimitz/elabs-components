---
"@elabs-ai/components-ui": patch
---

`Timeline`, `TimelineRoot` and `TimelineItem` can be rendered straight from a React Server Component. The file had no `"use client"` line, so a server page that used them failed to build.
