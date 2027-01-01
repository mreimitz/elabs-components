---
"@elabs-ai/components-tokens": minor
---

New subpath `@elabs-ai/components-tokens/drawn-colors`: a check of a finished page. `collectDrawnColors` runs in a page of your own browser, for example with Playwright's `page.evaluate`, and reads the colours it draws. `checkDrawnColors` needs no browser and reports each colour that is not from the theme and each text or icon that is too faint, with the element, the pair and the page. What cannot be read, such as the pixels of an image, is listed as not checked.

The subpath has no React in it. The library brings no browser.
