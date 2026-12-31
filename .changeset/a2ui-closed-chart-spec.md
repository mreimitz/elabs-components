---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-charts": minor
"@elabs-ai/components-cli": minor
---

A stored chart can no longer carry its own paint. `AutoChart.spec` in the A2UI catalog is now a closed schema generated from the `ChartSpec` type, so `validateA2uiSurface`, `brand-ui a2ui validate` and the published JSON Schema refuse, with the exact path:

- a key `ChartSpec` does not have, at any depth;
- a colour value (`#ff0000`, `red`, `rgb(…)`) in `series[].color`, `colorBy.colors`, `annotations[].color` or `shapes[].style.color`;
- an object or array inside a data cell.

**Migrating a stored spec:** remove unknown keys and colour values. No shipped example, story or block needed a change.

Deprecated: those colour fields still accept a theme token such as `var(--chart-2)`, now with a `deprecated-prop` warning. They leave the catalog in 7.0.0. Drop the field and the theme picks the colour. `annotations[].color` keeps its named roles (`muted`, `series:<key>`). The React `AutoChart` component is unchanged.

Also in the A2UI catalog:

- An entry in `catalog.source.json` can set `"propsMode": "listed"`, so only the props it names exist. Without it nothing changes.
- `A2uiPropSchema` can describe nested shapes: `items`, `minItems`, `maxItems`, `pattern`, `additionalProperties` and the `"null"` type.
- The validator reports every unknown key instead of the first, and names such as `constructor` no longer pass as a prop or type.
