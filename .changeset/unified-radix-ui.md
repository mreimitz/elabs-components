---
"@elabs-ai/components-ui": minor
"@elabs-ai/components-ai": patch
---

`@elabs-ai/components-ui` depends on the single `radix-ui` package instead of 28 separate `@radix-ui/react-*` packages, and the Radix primitives move to their current releases. Component props do not change, but toggle groups announce differently: `ToggleGroup type="single"` now has `role="radiogroup"` and `type="multiple"` has `role="toolbar"` (both were `group`), and `ToolbarToggleGroup` follows the same rule. Update any test or selector that looks for `role="group"`. If your own code imports an `@radix-ui/react-*` package that you never listed in your `package.json`, add it (or import from `radix-ui`).

If you copied our `react-scroll-area` or `react-select` patch for a strict Content Security Policy, replace it: the versions are now `1.4.7` and `2.5.3`.
