---
"@elabs-ai/components-charts": patch
"@elabs-ai/components-ai": patch
"@elabs-ai/components-tokens": patch
---

Charts now depend on the stable visx 4.0 line instead of the `4.0.1-alpha.0` prerelease (same runtime code, fixed ES module import specifiers), and on `motion` 12.26.2 or later.

The optional `mermaid` peer of the AI package now starts at 11.15.0. The tokens package no longer lists `tw-animate-css` a second time as a development dependency.
