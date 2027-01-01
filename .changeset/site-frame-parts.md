---
"@elabs-ai/components-ui": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A website gets its frame from the library. New in `@elabs-ai/components-ui`, for use in a `SiteShell`:

- `SiteHeader` and `SiteNav`: brand, links or groups of links, and up to two actions. `current` marks the open page with `aria-current="page"`. Where the bar is too narrow, CSS moves the links into a menu. Groups and the menu are native `<details>`: every link is in static HTML, and they open without JavaScript. New message keys `ui.siteNav.label` and `ui.siteNav.openMenu`.
- `SiteFooter`: name, columns of links, and a row for legal links and a note. It has no state; its static HTML is complete.
- `Section`: a band of a page with an optional header, four grounds (`tone`), three widths and three spacings.
- In a `SiteShell`, `<main>`, a `Section` with an `id` and the elements of a stored page stop below a sticky header when a link leads to them. A `scroll-mt-*` of your own still wins.

The `site-safe` profile 1.1.0 has the same parts for stored sites: `SiteHeader`, `SiteFooter` and `Section`, and a second root type, `SiteFrame`. A site stores its frame once, and `A2uiSurface` draws it around each page with the new props `page` and `currentPage`. Pages stored under 1.0.x stay valid. Code that saves a page should now check that the root is a `Page`.
