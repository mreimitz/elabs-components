---
"@elabs-ai/components-charts": minor
---

An app can check a stored chart and list its options without running a chart. The package now ships a JSON Schema of every spec `AutoChart` takes, and a description of every chart component, both as plain JSON.

- `@elabs-ai/components-charts/chart-spec.schema.json`: each field with its description, type and allowed values. Where the code states them in one place, also the default (`default`) and the chart types that read the field (`x-chart-types`).
- `@elabs-ai/components-charts/chart-definitions.json`: each chart component with its props, data roles and spec types.
- Both carry the package version, and a Node script can import them without React. The README has examples, and lists where the schema and `validateChartSpec` differ.
- `validateChartSpec` no longer refuses a treemap that comes with only `type` and `hierarchy`.
