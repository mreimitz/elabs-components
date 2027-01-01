---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

`validateA2uiSurface` can report references to things that do not exist. A third, optional argument takes the site's pages and assets as plain data: `validateA2uiSurface(tree, catalog, { context })`. A missing target is reported with its path as `unknown-page`, `unknown-anchor` or `unknown-asset`. Calls with two arguments work as before.

- A catalog prop says what it names with `refersTo: "page" | "anchor" | "asset"`. No shipped block has such a prop yet; link and image blocks follow.
- The result has a new optional field, `references`: `"checked"`, or `"not-run"` when a profile is checked without a context.
- Under a profile, two elements with the same `id` are a `duplicate-id` error.
- `brand-ui a2ui validate <file> --profile site-safe --context <file>` reads the context from a JSON file.
