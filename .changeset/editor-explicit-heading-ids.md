---
"@elabs-ai/components-editor": minor
---

Markdown headings can carry an explicit id: `## Costs {#budget}`. The id stays the same when the heading is renamed, so links to it keep working. The outline, `MarkdownPreview`, its table of contents and `scrollToHeading` all use it, and the `{#budget}` text is not shown. The WYSIWYG editor keeps the id while the heading text or level is edited. Headings without an id keep their slug.

To show a heading that literally ends in `{#word}`, escape it (`\{#word}`) or put it in a code span. The WYSIWYG editor does not keep that escape: after a save there, `\{#word}` is an id.
