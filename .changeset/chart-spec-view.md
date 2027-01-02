---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-ui": minor
---

A stored chart can now open zoomed in on a part of its data with some marks set apart, move from one such view to the next, and tell the app what the reader zoomed to.

- `ChartSpec.view` holds `{ window?, highlight? }`. The window is `{ kind: "time", from, to }` with ISO dates or `{ kind: "index", start, end }` with row numbers, so it survives JSON; a date without a time is that day in every time zone. In a chart with a `timeZone` such a date starts at midnight there. An end without a time is included in full: `to: "2024-03-05"` holds all of that day, `"2024-02"` all of February. `line`, `area`, `stream`, `bar`, `diverging-bar` and `dual-axis` charts read the window, also in every panel of a `facet`.
- A changed `view` moves the mounted chart from the old window to the new one, at once under reduced motion. The value axis keeps fitting all rows, so steps can be compared.
- `AutoChart onViewChange(view)` reports each zoom or pan of the reader when it ends. With it the view is controlled; without it `view` is a start the reader can change.
- `view.highlight` is used in place of `highlight` while it is set, on every chart type that reads `highlight`: rows, steps and panels too.
- The chart's description says which range is shown, and a view the app moves to is announced once (`charts.view.*` in the `LocaleProvider` messages).

`validateChartSpec` refuses a window it cannot read and warns about one that fits nothing. New types: `ChartSpecView`, `ChartSpecWindow`.
