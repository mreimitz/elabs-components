---
"@elabs-ai/components-ui": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A stored website page says what its document needs, and the validator reports what a reader would miss.

- `Page` in the `site-safe` profile 1.1.0 takes `lang`, `description`, `image` (the preview of a link) and `noindex`. The title stays the `title` beside `root`. `a2uiPageHead(page, site)` returns the values for the head of the document, with the site's own title and language for a page that has none.
- New warnings, in the library and in `brand-ui a2ui validate`: `missing-title`, `missing-lang`, `second-h1`, `skipped-heading` and `stray-landmark`, each with its path. Warnings do not make a page invalid, so pages stored under 1.0.x stay valid.
- A type in a profile lists the headings it draws in `headings`. Types you add with `defineSiteProfile` take the same field.
- In a `SiteShell` with a sticky header, a link or control that gets keyboard focus no longer ends up under the header.
