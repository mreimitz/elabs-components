---
"@elabs-ai/components-charts": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
---

Choropleth charts can use region sets your app registers by name: `<ChartConfigProvider value={{ geo: { "at-districts": { load: () => import("./at.json"), key: "iso" } } }}>`, then `geo: "at-districts"` in the spec. `match.feature` is now optional and defaults to the set's `key`. The map is framed on the regions that have data, so a set of any size fills the plot.

- `AutoChart` reports data rows that match no region through the new `onUnmatchedRows`, and with a console warning in development. `validateChartSpec` warns about them for an inline map.
- `validateChartSpec(spec, { geoNames })` refuses an unknown map name and lists the known ones.
- The bundled `"us-states"` map is documented as schematic: squares near each state, not borders. It no longer colours a state from its own sample numbers when the data has a `value` series and no row for that state.
- New guide: the bundled maps, their keys, and how to prepare your own file.
