---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
"@elabs-ai/components-ui": minor
---

A block of a stored page can name a table of the host application instead of holding its rows. `AutoChart` in the `site-safe` profile takes a `binding` (`table`, `view`, `columns`, `sort`, `limit`) beside `spec`, in place of `spec.data`. Having both is a `binding-conflict`.

- `resolveBindings(tree, catalog, resolver, { context })` returns a copy of the tree with the rows inline. The host implements the resolver; no component fetches. What it returns is checked and stays plain text. Equal bindings are asked for once. A block that fails keeps its `binding`, with an error that has its path.
- `A2uiSurface` draws a block without its rows as loading while `isStreaming` is set, and as unavailable after that (new message key `ai.a2ui.dataUnavailable`).
- A host type of `defineSiteProfile` takes a binding with `binding: { rows, columns, fields }`. Named formats such as `currency:EUR` become the structured column format.
- The validator's `context` takes `tables`, and reports `unknown-table` and `unknown-view`.
- `diffA2uiProfiles` judges bindings too: a block that gains one while its inline data stays valid is a minor change, and one that loses it is a breaking one.
