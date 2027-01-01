---
"@elabs-ai/components-editor": patch
"@elabs-ai/components-process": patch
---

Editor and process are now built one file per module, so an app's bundler keeps only what it imports: `CodeEditor` no longer brings Milkdown, and `MarkdownPreview` no longer brings Monaco. The markdown preview loads Shiki and KaTeX on first use. Until KaTeX arrives, and in server-rendered HTML, math shows its TeX source as plain text.
