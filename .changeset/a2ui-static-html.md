---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-charts": minor
---

A stored website page becomes HTML that needs no JavaScript. New subpath `@elabs-ai/components-ai/a2ui/static` with one function, `renderSurfaceToHtml(page, options)`, for Node. It checks the page and its frame, draws them with `A2uiSurface`, and returns the document, the body, the head, a stylesheet with the organization's tokens, and every problem with its path. The same input gives the same bytes. It reads no file and fetches nothing: resolve the bindings and compile the stylesheet first.

New in `@elabs-ai/components-charts`: `CHARTS_A2UI_STATIC_BINDINGS`, for a catalog whose pages are written once. `AutoChart` is then complete without a browser, on a phone as on a desktop.

New error codes `unresolved-binding` and `not-static`, both only from `renderSurfaceToHtml`.
