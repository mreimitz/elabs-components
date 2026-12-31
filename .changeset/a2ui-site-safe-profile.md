---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

`site-safe`: a stricter A2UI profile for stored website pages. A tree may hold only the blocks, props, slots and parents the profile lists, so no `className`, `style`, colour or free link reaches the page. The first blocks are `Page` (the root), `AssetFrame` and `AutoChart`; more follow.

- `@elabs-ai/components-ai/a2ui/core` is a new entry for servers: the validator, the schema builder and `SITE_SAFE_PROFILE`, without React. `validateA2uiSurface(tree, SITE_SAFE_PROFILE.components)` checks a page.
- `@elabs-ai/components-ai/a2ui/site-safe.schema.json` is the same contract as JSON Schema (draft 2020-12).
- `SITE_SAFE_UI_BINDINGS` renders the profile's ui blocks: `createA2uiCatalog({ ...SITE_SAFE_UI_BINDINGS, ...CHARTS_A2UI_BINDINGS }, SITE_SAFE_PROFILE.components)`.
- `brand-ui a2ui catalog`, `schema` and `validate` take `--profile site-safe`.

A catalog type can now declare `slots`, `parents`, `childTypes`, `rendering`, `status`, `phase` and `guidance`, and a prop can be `text` with a `maxLength`. Broken composition is reported as `parent-violation`, `slot-violation` or `too-many-in-slot`. The general catalog declares none of these and gets no new limits on its values.

The profile also limits an element's `id`, the page title, a frame's source line, `aspectRatio` and `plotHeight`.

Also fixed:

- `validateA2uiSurface` no longer throws on a surface that nests thousands of levels or contains itself: past 256 levels it reports `too-deep` and stops there. JSON Schema cannot express this limit.
- `brand-ui a2ui` refuses a flag it does not know. A mistyped `--profile` used to answer for the general catalog.
- A value with thousands of unknown keys is refused in linear time.
