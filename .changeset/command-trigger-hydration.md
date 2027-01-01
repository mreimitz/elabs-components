---
"@elabs-ai/components-ui": patch
---

`CommandTrigger` no longer causes a hydration error when the server runs on another platform than the reader: server HTML shows Ctrl K, and an Apple device switches to ⌘ K right after hydration. Its default label, the default text of `SkipLink` and the description of a narrow `ContextRail` now come from `LocaleProvider` (`ui.commandTrigger.label`, `ui.skipLink.label`, `ui.contextRail.description`).
