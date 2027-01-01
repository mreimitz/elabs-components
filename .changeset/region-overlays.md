---
"@elabs-ai/components-tokens": minor
"@elabs-ai/components-ui": minor
---

Overlays opened inside a region with its own theme now look like that region.

- `Dialog`, `AlertDialog`, `Sheet`, `Drawer`, `Popover`, `DropdownMenu`, `ContextMenu`, `Menubar`, `Select` and `Tooltip`: opened inside a `ThemeProvider` with an `attributeTarget`, they take that region's theme, density, decoration, motion preference, `tokenOverrides` and `LocaleProvider` direction. Before, they fell back to the theme of the page. They still render on the document body, so the region cannot cut them off. Nothing changes under an app-level `ThemeProvider`.
- New `useThemeScope()` in `@elabs-ai/components-tokens`: the region's attributes and token overrides, to spread on content you portal yourself. It returns `null` outside a themed region.
