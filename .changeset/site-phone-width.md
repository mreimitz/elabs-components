---
"@elabs-ai/components-ui": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-marketing": minor
"@elabs-ai/components-charts": patch
---

The blocks of a stored website page collapse from the width of the page or section around them, not from the width of the window. A phone preview in a narrow box of a desktop editor now shows what a phone shows, and so does the static HTML, without JavaScript.

- `Section` and the `Page` of a stored site are `@container`s. `Grid`, `Hero`, `FeatureGrid` and `StatsBand` of a stored page follow them. The same components in an app, and the `Grid` of an agent's surface, still follow the window.
- A `Hero` with a picture starts and ends where the content of a `Section` of the default width does.
- A `SiteLink` with one very long word breaks it instead of leaving the page, and a text link has the size of the running text.
- A `Hero` breaks a very long word too, in its title and in its eyebrow.
- A chart shortens a series name in its key that is wider than the chart, instead of drawing it past the edge. The chart's text summary still has the whole name. The title of an `AutoChart` breaks a very long word.
- A level 1 `Heading` is one step smaller on a phone.
- In a `SiteShell`, what the keyboard reaches stays clear of a sticky header whose navigation wraps onto more rows.
