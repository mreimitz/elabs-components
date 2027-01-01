---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A host application can add its own block types to the `site-safe` profile, under its own prefix. `defineSiteProfile(SITE_SAFE_PROFILE, { hostNamespace: "atlas:", hostTypes, allow })` returns a new profile for the validator, the schema builder and `stampProfileVersion`.

- A host type such as `atlas:AtlasChart` obeys the rules of a shipped block: closed props, a limit on every text, no `className`, `style` or colour, and declared parents, rendering and guidance. Anything else throws, with the type and prop named. So does a change to a shipped type.
- `allow` narrows the profile to a list of types, for example for one organization. The root type always stays.
- `buildA2uiProfileSchema(profile, { id })` takes an id, title and description for a profile of your own.

Also fixed: the JSON Schema of a catalog in which a type declares `parents` now refuses that type under any other parent, as `validateA2uiSurface` does. The published schemas do not change.
