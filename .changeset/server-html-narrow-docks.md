---
"@elabs-ai/components-ui": patch
---

`SideDock` and `ContextRail` no longer move the page when a server-rendered page loads on a narrow screen. The server cannot know the width, so its HTML holds the wide layout: an open `SideDock` squeezed the content beside a column that hydration then took away, and `ContextRail` added its 48px strip only after hydration. CSS now hides the dock's column below 1100px and holds the strip's place below 768px. With a custom `overlayBreakpoint` the server HTML still shows the wide layout between 768px and that width. The docs of both components now say that crossing `overlayBreakpoint` mounts their children again, so unsaved input belongs in state above them.
