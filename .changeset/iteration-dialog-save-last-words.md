---
"@elabs-ai/components-editor": patch
---

Saving an iteration template right after typing no longer loses the last words.

In `IterationTemplateDialog` and `IterationBuilderDialog`, the WYSIWYG editor reports an edit up to
200 ms late. Save now asks it for the newest text first.
