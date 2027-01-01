---
"@elabs-ai/components-editor": patch
---

`MarkdownWorkspace` and `MarkdownEditor`: switching to another file (a new `value` and `onChange`) right after typing no longer saves the first file's text over the second. The edit goes to the `onChange` that came with the first file. `MarkdownEditor` used to drop it.
