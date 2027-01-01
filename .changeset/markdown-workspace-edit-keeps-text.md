---
"@elabs-ai/components-editor": patch
---

`MarkdownWorkspace`: an edit in the WYSIWYG mode no longer deletes or repeats other text. This happened in files with Windows line endings and in files without blank lines between a heading, a paragraph and a list. Blocks you did not touch keep their original bytes, an edited block is written with the file's own line endings, and link definitions stay in the file.
