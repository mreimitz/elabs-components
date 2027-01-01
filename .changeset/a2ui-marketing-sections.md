---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
"@elabs-ai/components-marketing": minor
---

A stored website page can use four marketing sections. The `site-safe` profile 1.1.0 has `Hero`, `FeatureGrid`, `StatsBand` and `CTASection`; pages stored under 1.0.x stay valid.

- `@elabs-ai/components-marketing` exports what they render as: `createA2uiCatalog({ ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS }, SITE_SAFE_PROFILE.components)`. Install it at the same version and add its `@source` line.
- **If you draw the whole profile, add these bindings when you upgrade:** `createA2uiCatalog` throws for a block without a component. Without the package, leave the four out with `defineSiteProfile` and `allow`.
- `Hero` sits on the page, the other three in a `Section`. `actions` takes up to two `SiteLink` blocks, `media` one `Image` or `AssetFrame`. An icon of a `FeatureGrid` is one of 24 names. Stored sections do not animate.
- In your own code, the four components now take a `ref`, pass `id`, `aria-*` and other attributes on to their root element, line up a link beside a button, and wrap a long word that would leave a narrow screen.
- **Looks different:** `StatsBand` has one column on a phone, where it had two.
