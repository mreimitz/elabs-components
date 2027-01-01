---
"@elabs-ai/components-ui": patch
---

`cn()` now runs on `tailwind-merge` 3, the release line for Tailwind CSS v4. A `className` written with the v4 variable shorthand, such as `w-(--my-width)` or `text-(length:--my-size)`, now replaces the component's own class instead of landing beside it. Important utilities in v4's trailing form (`p-0!`) now replace each other too.
