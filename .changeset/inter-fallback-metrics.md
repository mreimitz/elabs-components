---
"@elabs-ai/components-tokens": patch
---

Text no longer jumps when the Inter web font finishes loading. Until it arrives, the light and dark themes show the installed Arial, Liberation Sans or Arimo, resized to take the same room as Inter. The new `Inter Fallback` font family needs no download. If your own theme names Inter in `--font-sans` or `--font-display`, add `"Inter Fallback"` straight after it to get the same result.
