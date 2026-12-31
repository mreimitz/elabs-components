---
"@elabs-ai/components-ai": patch
---

`A2uiSurface` no longer draws nodes that validation refused when the next frame of a pending surface cannot be read, is empty, or sets `loading`. The last frame that painted now stays on screen exactly as it was pruned, also when the next frame's root does not validate yet, and is checked again if `catalog` changes. Versions 5.0.0 to 6.1.0 are affected; update if you render surfaces from a model or another untrusted source.
