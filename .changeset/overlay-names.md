---
"@elabs-ai/components-ui": patch
"@elabs-ai/components-ai": patch
---

Screen readers now announce a name for the pop-ups of `ColorPicker`, `DatePicker`, `DateRangePicker`, `TreeSelect`, `VirtualSelect` and `MicSelector`, and for the usage bar in `TokenUsage`'s card. Each pop-up takes the control's `aria-label` where it has one, else its placeholder.

Submenus in `ContextMenu` and `Menubar` now show. They opened inside the parent menu, which clipped them out of sight.
