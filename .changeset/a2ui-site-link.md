---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
"@elabs-ai/components-ui": minor
---

A stored page can link. The `site-safe` profile, now version 1.1.0, has a new block, `SiteLink`, drawn as a text link or as a button. Pages stored under 1.0.0 stay valid. Its `to` is exactly one of `{ page, anchor? }`, `{ asset }`, `{ external }` and `{ mailto }`. There is no raw `href`.

- `A2uiSurface` takes `resolveLink(to)`, which returns the `href` of a page or an asset. The library renders an `<a href>`, also in static HTML, and never navigates.
- A target without an address is drawn as plain text and reported to `onError` as `unresolved-link`, with its path. The validator's `context` reports a missing page, anchor or asset before that.
- `external` is an `https://` address with a public host name. Any other scheme, `//host`, credentials, a port and an IP address are refused. `mailto` is one plain address. Both are checked again when the link is drawn, and so is what `resolveLink` returns.
- An outside link opens in a new tab and says so to a screen reader (new message key `ai.siteLink.external`).
- `A2UI_LINK_TARGET_SCHEMA` is the schema of `to` for a host's own block types, and `resolveA2uiLink` turns a target into an `href` without React.
- On a stored page `A2uiSurface` writes an element's `id` to the document as `site-<id>` (`a2uiElementId`), so an anchor has a place to land and a stored id cannot take one of the host's. Screens of the general catalog are unchanged.
