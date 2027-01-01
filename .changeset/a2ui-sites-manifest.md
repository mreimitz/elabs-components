---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

The approved website blocks are now one list that an assistant can read. `brand-ui.manifest.json` has a `sites` section, and `@elabs-ai/components-ai/a2ui/sites.json` is the same section as a small file for a server. For each block of the `site-safe` profile it gives the status, phase, slots, parents, guidance and the place of its schema in `@elabs-ai/components-ai/a2ui/site-safe.schema.json`.

- A block's `guidance` can now have `rules` (how to compose it) and an `example`. Every approved block has both. They are words: no page becomes valid or invalid by them.
- `defineSiteProfile` keeps `rules` and `example` of a host's own types. Those types are not in the file; a host merges them itself.
- `brand-ui a2ui catalog <Type> --profile site-safe` prints them.
- The `site-safe` profile is now version 1.0.1. Only its guidance changed, so pages stamped 1.0.0 stay valid and need no new stamp.
