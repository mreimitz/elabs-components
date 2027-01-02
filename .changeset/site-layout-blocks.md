---
"@elabs-ai/components-ui": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A stored website page can have columns, cards, callouts and headings.

- The `site-safe` profile 1.1.0 has six more blocks: `Grid` (columns), `Stack`, `Card`, `Alert` (a callout), `Heading` and `Text`. Their props are flat and closed, so a stored card can never be a clickable box.
- `Heading` and the `title` of a `Card` have a `level`, which the validator counts in the outline of the page.
- A callout is a note with an icon that names its tone. It is no live region, so a screen reader does not announce it when the page loads.
- `RichText`, `Image`, `AssetFrame`, `AutoChart` and `SiteLink` may sit in the new blocks where they fit.
