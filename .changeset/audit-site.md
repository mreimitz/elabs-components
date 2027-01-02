---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

Check a stored website page from the command line: `brand-ui audit --site <file>`.

- It is `brand-ui a2ui validate <file> --profile site-safe` under another name. It runs the validator of the library, so the codes, paths and messages are the same, and it exits 1 on any error and never on a warning.
- Both take `--host-types <file>`: a JSON file with the options your app passes to `defineSiteProfile`, so a page with your own blocks can be checked too.
- Errors from `validateA2uiSurface` now say what to use instead. An unknown block lists the blocks that fit in its place, and `className`, `style` or a colour names the prop that chooses the look, such as `tone`. Codes and paths have not changed; do not compare messages.
- `brand-ui a2ui validate` refuses a second file. It used to check the first one and ignore the rest.
