---
"@elabs-ai/components-editor": patch
---

`MarkdownWorkspace`: an edit made in the first moments of the WYSIWYG mode, or right before leaving it, now reaches `onChange`; the latter also holds for unmounting `MarkdownEditor`. A new `value` set from outside while the WYSIWYG mode is open is now loaded into the editor; before, it stayed off screen and the next edit replaced it with the old document. Text typed right before such a value arrives is sent to `onChange` first. A host that only trims or reformats what `onChange` gave it does not move the caret.
