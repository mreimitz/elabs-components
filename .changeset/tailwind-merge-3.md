---
"@elabs-ai/components-ui": patch
---

`cn()` now runs on `tailwind-merge` 3, the release line for Tailwind CSS v4. A `className` written with the v4 variable shorthand, such as `w-(--my-width)` or `text-(length:--my-size)`, now replaces the component's own class instead of landing beside it. Important utilities in v4's trailing form (`p-0!`) now replace each other too.

Check any `className` override that relied on two classes both surviving, because version 3 resolves more pairs: a later `px-*` now removes an earlier `ps-*`/`pe-*` (likewise `mx-*` over `ms-*`/`me-*` and `border-x` over `border-s`/`border-e`), and a later `sr-only` or `truncate` removes the earlier position, size, overflow and whitespace classes it sets itself. Two pairs no longer resolve: `outline` beside `outline-none`/`outline-dashed` both stay, and a background colour beside a gradient both stay (use `bg-none` to remove a gradient).
