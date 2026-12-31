---
"@elabs-ai/components-ui": patch
---

`SurfaceTour`'s tab strip no longer paints a solid band over a decorated ground: it is transparent at rest and turns opaque only while it is stuck (marked with `data-stuck`), in a page or a scrolling container. On narrow screens its end edge now fades only while tabs are cut off there, on any ground.
