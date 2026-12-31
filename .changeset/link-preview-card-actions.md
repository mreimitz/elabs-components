---
"@elabs-ai/components-ui": minor
---

`LinkPreviewCard` (and its alias `LinkPreview`) takes an `actions` slot for buttons such as Preview
and Open. The actions sit in their own row above the stretched link, so they can be clicked and
reached by keyboard, and the row is kept while `loading`. The card now shows its focus ring only
while the title link has keyboard focus. A click on the thumbnail now opens the link.
