---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

A stored page can show images and running text. The `site-safe` profile 1.1.0 has two more blocks, `Image` and `RichText`. Pages stored under 1.0.0 and 1.0.1 stay valid.

- `Image` names an asset (`src: { asset }`), never an address. `alt` is required unless `decorative` is true, and `aspectRatio` always, so the box is there before the image loads. It is always an `<img>`, where a browser runs no script of an SVG.
- The file's address comes from the same `resolveLink` on `A2uiSurface`. Its new second argument is `"image"` for an image and `"link"` for a link; a function that takes only the target still works. An image without an address keeps its box, with a placeholder, and is reported to `onError` as `unresolved-image`.
- `RichText` takes `site-markdown-1`: paragraphs, emphasis, strong text, lists of one level, and links written as `[text](page:<id>)`, `(asset:<id>)`, `(https://…)` or `(mailto:<address>)`. HTML, images and any other markup are refused by the validator, and come out as plain text in a page that was never checked.
- For a host's own block types: `A2UI_IMAGE_SOURCE_SCHEMA`, `A2UI_RICH_TEXT_SCHEMA` and, on a prop, `requiredUnless`. Without React: `resolveA2uiImage` and `parseA2uiRichText`.
