---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-ui": minor
---

A line or area chart can shade the distance between a series and a target.

- In a `ChartSpec`: `fillBetween: [{ series, to, above?, below?, label? }]`, where `to` is a value or `{ series }`. It paints one tone where the series is above and another where it is below (gain and loss by default), and one side is always hatched, so the two also read apart without colour. The value axis grows to include the target, a `label` is drawn on a dashed line at a fixed target, and the chart's accessible description names the target in the reader's language (`charts.fillBetween.*` in the `LocaleProvider` messages). A stacked area ignores the field. `validateChartSpec` reports a malformed entry, an unknown series, a series filled to itself, a target the axis cannot show, a series that a moving average replaces, and a chart type that ignores the field.
- `AreaBand from` also takes a number. New props: `fillStyle`, `negativeFillStyle`, `nulls` and `dimmed`.
- `ChartMultiples scales.include` adds values the panels' value axis has to hold.

`AreaBand` changes where it was wrong before:

- With `negativeFill`, the colour now changes exactly where the two drawn edges cross, also on a curve. Before, the stretch around a crossing stayed empty.
- The `negativeFill` side is hatched by default. Set `negativeFillStyle="solid"` for the flat fill it had.
- `from="zero"` now always has the zero line on the value axis. Before, a series that was negative throughout could leave it off the plot.
- A missing value leaves a gap, like the line beside it, instead of a spike to the top of the plot.
- A band on a series that is drawn as a line dims with that line, and goes when the reader hides the series in the legend.
