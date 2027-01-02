---
"@elabs-ai/components-editor": patch
"@elabs-ai/components-process": patch
---

Editor and process are now built one file per module, so an app's bundler keeps only what it imports: `CodeEditor` no longer brings Milkdown, and `MarkdownPreview` no longer brings Monaco. The entry points and the exports map are unchanged, so there is nothing to migrate.

The markdown preview loads Shiki and KaTeX on first use. Code blocks show unhighlighted text until the highlighter arrives. Math shows its TeX source as plain text until KaTeX arrives; on a server-rendered page that means one layout shift at hydration. If either one cannot be downloaded, the plain text stays and the next code block or formula to mount tries again. The KaTeX stylesheet is still yours to import (`katex/dist/katex.min.css`).

The editor package now declares its stylesheets as side effects, so webpack and Next.js production builds keep them.
