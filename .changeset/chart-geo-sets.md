---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

Map charts can show regions your app provides, such as districts or sales areas.

Register the boundaries once by name: `<ChartConfigProvider value={{ geo: { "at-districts": { load: () => import("./at.json"), key: "iso" } } }}>`, then `geo: "at-districts"` in the spec. `match.feature` is now optional and defaults to the set's `key`. The map is framed on the regions that have data, so a set of any size fills the plot.

- `AutoChart` reports data rows that match no region through the new `onUnmatchedRows`, and with a console warning in development. `validateChartSpec` warns about them for an inline map.
- Several rows for one region: the last is drawn, the others are reported through the new `onDuplicateRows`, the console and `validateChartSpec`.
- `validateChartSpec(spec, { geoNames })` refuses an unknown map name and lists the known ones.
- The bundled US map is now called `"us-states-schematic"`: squares near each state, not borders. `"us-states"` keeps working as an alias, and an app can register real boundaries under it.
- In a bundled or registered set, a region without a row is drawn as "no data", even when the boundary file has a number under the series name. An inline map is drawn as given; with a `match`, `validateChartSpec` warns about such regions.
- New guide: the bundled maps, their keys, and how to prepare your own file.
