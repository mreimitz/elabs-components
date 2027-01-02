---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A stored website page can show the path to it and a menu of its parts: the `site-safe` profile 1.1.0 has the blocks `Breadcrumb` and `TableOfContents`, and `SITE_SAFE_UI_BINDINGS` their components.

- `Breadcrumb` takes the pages above this one as link targets, and the name of this page in `current`.
- `TableOfContents` takes the `id`s of elements on the same page. The validator reports one that is not there as `unknown-anchor`.
- Both are plain links and work without JavaScript. Nothing follows the scroll position on a stored page.
