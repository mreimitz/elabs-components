---
"@elabs-ai/components-editor": minor
---

`MarkdownEditor` and `MarkdownWorkspace` take `directiveViews`: your own React views for markdown directives in the WYSIWYG editor, by name. A view gets the directive's `attributes`, `label` and editable `children`, and changes it with `updateAttributes`. Names without a view keep the built-in view or the "unknown block" alert.

The WYSIWYG editor now writes a `:::` or `::` directive that nobody edited back exactly as it was, including quoting and attribute order, and no longer drops the `[label]` of a leaf directive.
