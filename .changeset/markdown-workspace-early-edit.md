---
"@elabs-ai/components-editor": patch
---

`MarkdownWorkspace`: an edit made in the first moments of the WYSIWYG mode now reaches `onChange` at once. A new `value` set from outside while the WYSIWYG mode is open is now loaded into the editor; before, it stayed off screen and the next edit replaced it with the old document.
