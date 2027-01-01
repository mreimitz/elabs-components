---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

Every tree stored under the `site-safe` profile now carries a stamp: `"profile": "site-safe"` and `"profileVersion": "1.0.0"` beside `a2ui` and `root`. It records the rules the tree was written against.

- `validateA2uiSurface`, the published `site-safe` schema and `brand-ui a2ui validate --profile site-safe` refuse a tree without the stamp (`missing-stamp`), with another profile's name (`wrong-profile`), with a malformed version (`invalid-value`) or with a newer major version than the library knows (`unsupported-version`). An older stamp is checked against the current rules.
- `stampProfileVersion(tree, SITE_SAFE_PROFILE)` returns a stamped copy, for a host to validate and write.
- `profileVersion` is semver of the rules: a major version means that some tree which validated before no longer does.

The general surface schema (`@elabs-ai/components-ai/a2ui/schema.json`) no longer refuses unknown keys beside `root`. The validator always ignored them, so the two now agree and no tree that validated before is refused. Both stamp fields are optional there and not checked. Inside a node, unknown keys are still refused.
