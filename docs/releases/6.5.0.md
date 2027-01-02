---
title: Whole websites from approved blocks
---

A stored website page can have a header and footer, sections, columns, cards, images, text and links,
and becomes plain HTML that needs no JavaScript. Charts can be edited in place, and maps and scatter
charts work from the keyboard. `AppShell` keeps its navigation on phones, and `MarkdownWorkspace` no
longer loses text in some files.

## What to do

- If your app draws every block of the `site-safe` profile, add `MARKETING_A2UI_BINDINGS` to its
  catalog, or the new marketing blocks have nothing to draw them.
- If your top bar already opens a plain navigation on phones, pass `mobileNav={null}` to `AppShell`,
  or it shows two buttons.
- Chart specs: a series `color` that is not one of the chart tokens is now reported as an error. Use
  `tone`, or remove it and the theme picks one.
- If you turn the `Date` of a chart handler back into a day, read it in local time.
- `ToggleGroup` is now announced as a radio group or a toolbar. Update tests that look for the role
  `group`.
- If your code imports an `@radix-ui/react-*` package, list it in your own `package.json`.
- A clickable `MapMarker` is now a button. Give one that shows only an icon an `aria-label`, and put
  no links or buttons inside it.
- Check `className` overrides that relied on two classes both staying: `cn()` now removes more of the
  earlier ones.
