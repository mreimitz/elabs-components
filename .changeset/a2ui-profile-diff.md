---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

`brand-ui a2ui diff <from> <to>` says what a new version of the `site-safe` profile breaks in stored pages. It lists every change between two profile versions, each marked breaking or not, and the version step they need. It exits with 1 when something breaks; `--json` prints the list as data. Each side is a profile file or `site-safe`, the profile in the CLI.

- `diffA2uiProfiles(from, to)` in `@elabs-ai/components-ai/a2ui/core` is the same comparison as a function. A change that it cannot prove harmless, such as another pattern, counts as breaking and says why.
- The ai package ships each profile version as a file, starting with `schemas/profiles/site-safe.1.0.0.json`.
- A catalog type can be `status: "deprecated"` with a `replacedBy`. It stays valid and drawn; `validateA2uiSurface` adds a `deprecated-type` warning that names the replacement. Nothing in `site-safe` is deprecated today.
