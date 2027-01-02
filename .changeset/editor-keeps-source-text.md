---
"@elabs-ai/components-editor": patch
---

`MarkdownEditor` and the visual mode of `MarkdownWorkspace` no longer lose text the editor has no control for. The words after the language of a code fence (` ```js title="x" `), an inline `<br>` and link definitions that nothing uses are saved as they were written. A `<br>` is now shown as a line break, and such a definition as its source text.

Frontmatter is no longer shown in the visual editor as a rule and a heading, and typing at the start of the file cannot break it. `MarkdownEditor` used to rewrite it on every save; it is now kept as it was.
