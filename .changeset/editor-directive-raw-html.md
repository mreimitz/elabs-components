---
"@elabs-ai/components-editor": patch
---

`MarkdownEditor` no longer drops a `:::` directive that holds raw HTML when it loads a document. The HTML is shown as its source, as it is outside a directive, and kept when saving. The same goes for a footnote that holds raw HTML and for an empty paragraph inside a directive. A directive whose content the editor cannot build keeps its source text and shows the "unknown block" alert.

A directive that nobody edited keeps its text, but Windows line endings in it become `\n`, like in the rest of the saved document.
