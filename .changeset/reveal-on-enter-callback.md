---
"@elabs-ai/components-ui": minor
---

Add `onEnter` to `RevealOnEnter`: called once, the first time the content is on screen, so an app can start a preload without its own `IntersectionObserver`. It fires under reduced motion too, and shortly after mount for content already in view.
