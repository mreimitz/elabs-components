---
title: Whole websites from approved blocks
---

A stored website page can have a header and footer, sections, columns, cards, images, text and links,
and becomes plain HTML that needs no JavaScript. `AppShell` keeps its navigation on phones, and
`MarkdownWorkspace` no longer loses text in some files.

## What to do

- If your app draws every block of the `site-safe` profile, add `MARKETING_A2UI_BINDINGS` to its
  catalog, or the new marketing blocks have nothing to draw them.
- If your top bar already opens a plain navigation on phones, pass `mobileNav={null}` to `AppShell`,
  or it shows two buttons.
- Chart specs: a series `color` that is not one of the chart tokens is now reported as an error. Use
  `tone`, or remove it and the theme picks one.
- If you turn the `Date` of a chart handler back into a day, read it in local time.
