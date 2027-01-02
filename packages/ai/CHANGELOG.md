# @elabs-ai/components-ai

## 6.5.0

### Minor Changes

- 2dba33a: A stored website page can show the path to it and a menu of its parts: the `site-safe` profile 1.1.0 has the blocks `Breadcrumb` and `TableOfContents`, and `SITE_SAFE_UI_BINDINGS` their components.
  - `Breadcrumb` takes the pages above this one as link targets, and the name of this page in `current`.
  - `TableOfContents` takes the `id`s of elements on the same page. The validator reports one that is not there as `unknown-anchor`.
  - Both are plain links and work without JavaScript. Nothing follows the scroll position on a stored page.

- 7cc5fc9: A stored page can show images and running text. The `site-safe` profile 1.1.0 has two more blocks, `Image` and `RichText`. Pages stored under 1.0.0 and 1.0.1 stay valid.
  - `Image` names an asset (`src: { asset }`), never an address. `alt` is required unless `decorative` is true, and `aspectRatio` always, so the box is there before the image loads. It is always an `<img>`, where a browser runs no script of an SVG.
  - The file's address comes from the same `resolveLink` on `A2uiSurface`. Its new second argument is `"image"` for an image and `"link"` for a link; a function that takes only the target still works. An image without an address keeps its box, with a placeholder, and is reported to `onError` as `unresolved-image`.
  - `RichText` takes `site-markdown-1`: paragraphs, emphasis, strong text, lists of one level, and links written as `[text](page:<id>)`, `(asset:<id>)`, `(https://…)` or `(mailto:<address>)`. HTML, images and any other markup are refused by the validator, and come out as plain text in a page that was never checked.
  - For a host's own block types: `A2UI_IMAGE_SOURCE_SCHEMA`, `A2UI_RICH_TEXT_SCHEMA` and, on a prop, `requiredUnless`. Without React: `resolveA2uiImage` and `parseA2uiRichText`.

- f038326: A stored website page can use four marketing sections. The `site-safe` profile 1.1.0 has `Hero`, `FeatureGrid`, `StatsBand` and `CTASection`; pages stored under 1.0.x stay valid.
  - `@elabs-ai/components-marketing` exports what they render as: `createA2uiCatalog({ ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS }, SITE_SAFE_PROFILE.components)`. Install it at the same version and add its `@source` line.
  - **If you draw the whole profile, add these bindings when you upgrade:** `createA2uiCatalog` throws for a block without a component. Without the package, leave the four out with `defineSiteProfile` and `allow`.
  - `Hero` sits on the page, the other three in a `Section`. `actions` takes up to two `SiteLink` blocks, `media` one `Image` or `AssetFrame`. An icon of a `FeatureGrid` is one of 24 names. Stored sections do not animate.
  - In your own code, the four components now take a `ref`, pass `id`, `aria-*` and other attributes on to their root element, line up a link beside a button, and wrap a long word that would leave a narrow screen.
  - **Looks different:** `StatsBand` has one column on a phone, where it had two.

- 7ef3fe5: A stored page can link. The `site-safe` profile, now version 1.1.0, has a new block, `SiteLink`, drawn as a text link or as a button. Pages stored under 1.0.0 stay valid. Its `to` is exactly one of `{ page, anchor? }`, `{ asset }`, `{ external }` and `{ mailto }`. There is no raw `href`.
  - `A2uiSurface` takes `resolveLink(to)`, which returns the `href` of a page or an asset. The library renders an `<a href>`, also in static HTML, and never navigates.
  - A target without an address is drawn as plain text and reported to `onError` as `unresolved-link`, with its path. The validator's `context` reports a missing page, anchor or asset before that.
  - `external` is an `https://` address with a public host name. Any other scheme, `//host`, credentials, a port and an IP address are refused. `mailto` is one plain address. Both are checked again when the link is drawn, and so is what `resolveLink` returns.
  - An outside link opens in a new tab and says so to a screen reader (new message key `ai.siteLink.external`).
  - `A2UI_LINK_TARGET_SCHEMA` is the schema of `to` for a host's own block types, and `resolveA2uiLink` turns a target into an `href` without React.
  - On a stored page `A2uiSurface` writes an element's `id` to the document as `site-<id>` (`a2uiElementId`), so an anchor has a place to land and a stored id cannot take one of the host's. Screens of the general catalog are unchanged.

- e95336b: A stored website page can have questions with answers, customer quotes and a table of plans. `@elabs-ai/components-marketing` has the components `Faq`, `Testimonial` and `PricingTable`, and the `site-safe` profile 1.1.0 the blocks of the same names. Their bindings are in `MARKETING_A2UI_BINDINGS`.
  - `Faq` is native `<details>`: it opens without JavaScript. The answers are rich text on a stored page.
  - `Testimonial` is a card, or with `size="lg"` one large quote on its own.
  - `PricingTable` is a table in a wide place and one card for each plan in a narrow one. On a stored page its rows are inline or come from a table of the host with a `binding`.
  - Rich text inside a list or an object of a block, also one of your own types, now reaches its component already drawn. A prop that is rich text itself stays a string.
  - The blocks `marketing-faq-01`, `marketing-testimonials-01`, `marketing-testimonials-02` and `marketing-pricing-02` are built on them and now need `@elabs-ai/components-marketing`.

- bad2fa3: The approved website blocks are now one list that an assistant can read. `brand-ui.manifest.json` has a `sites` section, and `@elabs-ai/components-ai/a2ui/sites.json` is the same section as a small file for a server. For each block of the `site-safe` profile it gives the status, phase, slots, parents, guidance and the place of its schema in `@elabs-ai/components-ai/a2ui/site-safe.schema.json`.
  - A block's `guidance` can now have `rules` (how to compose it) and an `example`. Every approved block has both. They are words: no page becomes valid or invalid by them.
  - `defineSiteProfile` keeps `rules` and `example` of a host's own types. Those types are not in the file; a host merges them itself.
  - `brand-ui a2ui catalog <Type> --profile site-safe` prints them.
  - The `site-safe` profile is now version 1.0.1. Only its guidance changed, so pages stamped 1.0.0 stay valid and need no new stamp.

- 8e81f1c: A stored website page becomes HTML that needs no JavaScript. New subpath `@elabs-ai/components-ai/a2ui/static` with one function, `renderSurfaceToHtml(page, options)`, for Node. It checks the page and its frame, draws them with `A2uiSurface`, and returns the document, the body, the head, a stylesheet with the organization's tokens, and every problem with its path. The same input gives the same bytes. It reads no file and fetches nothing: resolve the bindings and compile the stylesheet first.

  New in `@elabs-ai/components-charts`: `CHARTS_A2UI_STATIC_BINDINGS`, for a catalog whose pages are written once. `AutoChart` is then complete without a browser, on a phone as on a desktop.

  New error codes `unresolved-binding` and `not-static`, both only from `renderSurfaceToHtml`.

- 29f87cb: Check a stored website page from the command line: `brand-ui audit --site <file>`.
  - It is `brand-ui a2ui validate <file> --profile site-safe` under another name. It runs the validator of the library, so the codes, paths and messages are the same, and it exits 1 on any error and never on a warning.
  - Both take `--host-types <file>`: a JSON file with the options your app passes to `defineSiteProfile`, so a page with your own blocks can be checked too.
  - Errors from `validateA2uiSurface` now say what to use instead. An unknown block lists the blocks that fit in its place, and `className`, `style` or a colour names the prop that chooses the look, such as `tone`. Codes and paths have not changed; do not compare messages.
  - `brand-ui a2ui validate` refuses a second file. It used to check the first one and ignore the rest.

- a1cf387: `AutoChart` draws four more charts from a spec. `sankey` and `network` take `nodes` and `links`,
  `tree` takes flat rows with an `idKey` and a `parentKey`, and `parallel` is an ordinary flat spec
  whose series are the axes. All four must be named; the type is never guessed.

  `validateChartSpec` reports a link to a missing node, a duplicate id, or a loop in a sankey or a
  tree, and `AutoChart` draws its fallback for one instead of failing. Each of the three has a largest size
  (a sankey 200 nodes, a force network 100, a tree 1,000 rows); a larger one is reported as
  `too-large` and not drawn. A `color` or `tone` on a sankey or network node or link is refused, since
  the theme colours them.

  Their drawing code loads on demand; `preloadStructuredCharts` fetches it early, for server HTML that
  never hydrates or a screen you know is next. What that saves depends on your bundler. With Vite, an
  app that never uses them does not ship their code in its first load. With esbuild and `splitting` it
  does: the first load of `AutoChart` grows from 303.7 to 351.3 KB gzip, and that of `SankeyChart`
  imported on its own from 27.0 to 64.7 KB, because esbuild keeps every module the package entry
  reaches.

  A missing value on a parallel axis is now a gap in the line, read out as “no value”. Before, a row
  missing any value was left out. Two rows with the same name each announce their own numbers. New
  message keys: `charts.chart.tooLarge` and `charts.chart.noValue`.

  A flat `ChartSpec` is unchanged. New types: `AnyChartSpec` (what `AutoChart` accepts),
  `SankeyChartSpec`, `NetworkChartSpec`, `TreeChartSpec`. `validateChartSpec` given a `ChartSpec`
  still returns one; given `unknown` it now returns an `AnyChartSpec`, which `isStructuredChartSpec`
  narrows.

  The `site-safe` profile is now 1.1.0: its `AutoChart` also takes a `parallel` spec. The specs made of
  connections stay out of it, because they have no flat rows for a `binding`.

- 88de0cb: Charts can be edited in place, with two opt-in callbacks. `onAnnotationChange(id, position)`
  lets the reader move every annotation that has the new optional `id`, by drag or with the arrow
  keys, and reports the new position in data units on drop. `onPartSelect(part)` reports which
  axis, series, legend entry, annotation or title was selected, without also calling
  `onDatapointClick`; in small multiples it also names the `panel`. Without either callback, and in a still chart (`StaticChartPreviewProvider`), the DOM is unchanged.

  The `site-safe` profile, now 1.1.0, has one more optional field: a stored chart annotation may carry an `id`. Every tree stamped
  with an earlier 1.x version stays valid.

- 42db7b2: A line or area chart can shade the distance between a series and a target.
  - In a `ChartSpec`: `fillBetween: [{ series, to, above?, below?, label? }]`, where `to` is a value or `{ series }`. It paints one tone where the series is above and another where it is below (gain and loss by default), and one side is always hatched, so the two also read apart without colour. The value axis grows to include the target, a `label` is drawn on a dashed line at a fixed target, and the chart's accessible description names the target in the reader's language (`charts.fillBetween.*` in the `LocaleProvider` messages). A stacked area ignores the field. `validateChartSpec` reports a malformed entry, an unknown series, a series filled to itself, a target the axis cannot show, a series that a moving average replaces, and a chart type that ignores the field.
  - `AreaBand from` also takes a number. New props: `fillStyle`, `negativeFillStyle`, `nulls` and `dimmed`.
  - `ChartMultiples scales.include` adds values the panels' value axis has to hold.

  `AreaBand` changes where it was wrong before:
  - With `negativeFill`, the colour now changes exactly where the two drawn edges cross, also on a curve. Before, the stretch around a crossing stayed empty.
  - The `negativeFill` side is hatched by default. Set `negativeFillStyle="solid"` for the flat fill it had.
  - `from="zero"` now always has the zero line on the value axis. Before, a series that was negative throughout could leave it off the plot.
  - A missing value leaves a gap, like the line beside it, instead of a spike to the top of the plot.
  - A band on a series that is drawn as a line dims with that line, and goes when the reader hides the series in the legend.

- 0282364: Map charts can show regions your app provides, such as districts or sales areas.

  Register the boundaries once by name: `<ChartConfigProvider value={{ geo: { "at-districts": { load: () => import("./at.json"), key: "iso" } } }}>`, then `geo: "at-districts"` in the spec. `match.feature` is now optional and defaults to the set's `key`. The map is framed on the regions that have data, so a set of any size fills the plot.
  - `AutoChart` reports data rows that match no region through the new `onUnmatchedRows`, and with a console warning in development. `validateChartSpec` warns about them for an inline map.
  - Several rows for one region: the last is drawn, the others are reported through the new `onDuplicateRows`, the console and `validateChartSpec`.
  - `validateChartSpec(spec, { geoNames })` refuses an unknown map name and lists the known ones.
  - The bundled US map is now called `"us-states-schematic"`: squares near each state, not borders. `"us-states"` keeps working as an alias, and an app can register real boundaries under it.
  - In a bundled or registered set, a region without a row is drawn as "no data", even when the boundary file has a number under the series name. An inline map is drawn as given; with a `match`, `validateChartSpec` warns about such regions.
  - New guide: the bundled maps, their keys, and how to prepare your own file.

- e1ef5ec: Three bar treatments can now be written in a `ChartSpec`:
  - `highlight: { series?: string[], categories?: (string | number)[] }` sets a mark apart: it keeps its paint and the rest step back. Bars read both lists, line and area charts read `series`. A name that is not in the data highlights nothing. The chart's accessible description names the highlighted marks, in the reader's language (`charts.highlight.marks` and `charts.highlight.marksIn` in the `LocaleProvider` messages).
  - `labels.values` also prints values on bars (`all`, `first`, `last`, `peaks`).
  - `series[].fillStyle: "hatch"` draws a series hatched, for a forecast or a plan.

  `validateChartSpec` checks all three and warns when the chart type ignores one.

  On the components: `Bar highlightMode="dim"` keeps every bar's own colour around the highlighted one, and `Line` and `Area` take `dimmed`. A hatched `Bar` series now has a hollow legend swatch.

- 4c63969: Each chart can print its numbers and dates in its own language format, so a German and an American chart can share a page.

  `ChartSpec.locale` (a BCP 47 tag such as `"de-AT"`) reaches the axis ticks, value labels, tooltip, legend values, accessible names and descriptions, and the table of an enclosing `ChartFrame`. Sankey, network and tree specs take it too. `ChartConfigProvider` takes the same `locale` for every chart inside it. Built-in words still come from `LocaleProvider`.

  `ChartSpec.dateFormat` and `XAxis dateFormat` also accept an `Intl.DateTimeFormat` options object, for example `{ day: "2-digit", month: "2-digit" }`. The time zone, calendar, numbering system and hour cycle in `ChartSpec.dateFormat` reach every date text of the chart, so the axis, the tooltip, the accessible names and the table of an enclosing `ChartFrame` name the same day. `ChartConfigProvider dateOptions` sets them for hand-composed charts. A time zone is ignored when any x value is a date without a time: `"2026-07-01"` is that day everywhere.

  `validateChartSpec` reports a locale or a date option that `Intl` refuses. `AutoChart` then keeps the locale of the surrounding `ChartConfigProvider`, else the app's, or the automatic labels instead of failing.

  Also without a `locale` of its own, a chart now follows the app's in three more places:
  - Screen readers hear grouped numbers for choropleth regions, unit charts and the threads of a `SankeyChart`: `1,234.5` in English, where it was `1234.5`.
  - An x value with a fraction uses the decimal mark of the app's locale, `2,5` in German. Whole numbers such as years stay ungrouped.
  - A line of a parallel-coordinates chart that is named by a date reads as that day, `Oct 1, 2024`, where it was the raw `2024-10-01`.

  If only some x values are dates without a time, a requested time zone is ignored for the whole chart. `validateChartSpec` now warns about that, and so does the console in development.

  The A2UI `site-safe` profile is version 1.1.0, because its charts accept the new `locale`, date options and region-set fields. Pages stamped with an earlier 1.x version stay valid.

- e12e7af: A series in a `ChartSpec` can name its colour as a theme role: `series: [{ key: "won", tone: "positive" }]`. The roles are `series-1` to `series-12`, `positive`, `negative` and `neutral` (`ChartTone`, with `CHART_TONES`, `isChartTone` and `resolveChartTone`). A `negative` series is also hatched (bars), dashed (line, area, the outline of a radar) or drawn as diamonds (scatter), and its legend swatch matches, so a gain and a loss read apart without colour. `validateChartSpec` warns when a spec takes that cue away.

  There are no free colours. `validateChartSpec` now reports a series `color` that AutoChart does not paint, as an error that names the field, for example `series[0].color`. Before, it was dropped silently. `var(--chart-1)` to `var(--chart-12)` keep working; the A2UI catalog now accepts only that token there, not `var(--primary)`, which was never painted.

  On the components: `Scatter` now draws the `shape` it was given, `RadarData` takes `outline: "dashed"`, and the legend of a line or area chart shows a dashed swatch for a series that is dashed from its first point.

  The legend, tooltip and description of a `scatter` spec now use the series `label`; they printed the `key`.

  **Migrating:** replace the colour with a `tone`, or remove it and the theme picks one. An app that needs a brand colour defines a theme.

- f6d2386: A stored chart can now open zoomed in on a part of its data with some marks set apart, move from one such view to the next, and tell the app what the reader zoomed to.
  - `ChartSpec.view` holds `{ window?, highlight? }`. The window is `{ kind: "time", from, to }` with ISO dates or `{ kind: "index", start, end }` with row numbers, so it survives JSON; a date without a time is that day in every time zone. In a chart with a `timeZone` such a date starts at midnight there. An end without a time is included in full: `to: "2024-03-05"` holds all of that day, `"2024-02"` all of February. `line`, `area`, `stream`, `bar`, `diverging-bar` and `dual-axis` charts read the window, also in every panel of a `facet`.
  - A changed `view` moves the mounted chart from the old window to the new one, at once under reduced motion. The value axis keeps fitting all rows, so steps can be compared.
  - `AutoChart onViewChange(view)` reports each zoom or pan of the reader when it ends. With it the view is controlled; without it `view` is a start the reader can change.
  - `view.highlight` is used in place of `highlight` while it is set, on every chart type that reads `highlight`: rows, steps and panels too.
  - The chart's description says which range is shown, and a view the app moves to is announced once (`charts.view.*` in the `LocaleProvider` messages).

  `validateChartSpec` refuses a window it cannot read and warns about one that fits nothing. New types: `ChartSpecView`, `ChartSpecWindow`.

- 061bc16: A `DataTable` cell can show a value against its target:
  `meta.visual: { kind: "bullet", targetKey: "quota" }`. The value is a bar, the target a taller
  upright tick, and every row shares one scale. Optional `bands` shade fixed thresholds behind the
  bar. With a fixed range, a value or target past the end is drawn as an arrow at the edge. The target and the band's name are read out with the value. New message keys:
  `data.table.bulletTarget` and `data.table.bulletNoTarget`.
- 2c6d018: A stored website page says what its document needs, and the validator reports what a reader would miss.
  - `Page` in the `site-safe` profile 1.1.0 takes `lang`, `description`, `image` (the preview of a link) and `noindex`. The title stays the `title` beside `root`. `a2uiPageHead(page, site)` returns the values for the head of the document, with the site's own title and language for a page that has none.
  - New warnings, in the library and in `brand-ui a2ui validate`: `missing-title`, `missing-lang`, `second-h1`, `skipped-heading` and `stray-landmark`, each with its path. Warnings do not make a page invalid, so pages stored under 1.0.x stay valid.
  - A type in a profile lists the headings it draws in `headings`. Types you add with `defineSiteProfile` take the same field.
  - In a `SiteShell` with a sticky header, a link or control that gets keyboard focus no longer ends up under the header.

- 733f18e: New `Question` card (`QuestionPrompt`, `QuestionOptions`, `QuestionOption`, `QuestionOther`,
  `QuestionSubmit`) for a multiple-choice question the agent asks mid-run. `Conversation` gains
  `defaultScrollTop` to restore a saved thread, and the message being read now stays put when older
  history is prepended.
- 188702b: A website gets its frame from the library. New in `@elabs-ai/components-ui`, for use in a `SiteShell`:
  - `SiteHeader` and `SiteNav`: brand, links or groups of links, and up to two actions. `current` marks the open page with `aria-current="page"`. Where the bar is too narrow, CSS moves the links into a menu. Groups and the menu are native `<details>`: every link is in static HTML, and they open without JavaScript. New message keys `ui.siteNav.label` and `ui.siteNav.openMenu`.
  - `SiteFooter`: name, columns of links, and a row for legal links and a note. It has no state; its static HTML is complete.
  - `Section`: a band of a page with an optional header, four grounds (`tone`), three widths and three spacings.
  - In a `SiteShell`, `<main>`, a `Section` with an `id` and the elements of a stored page stop below a sticky header when a link leads to them. A `scroll-mt-*` of your own still wins.

  The `site-safe` profile 1.1.0 has the same parts for stored sites: `SiteHeader`, `SiteFooter` and `Section`, and a second root type, `SiteFrame`. A site stores its frame once, and `A2uiSurface` draws it around each page with the new props `page` and `currentPage`. Pages stored under 1.0.x stay valid. Code that saves a page should now check that the root is a `Page`.

- 018251d: A stored website page can have columns, cards, callouts and headings.
  - The `site-safe` profile 1.1.0 has six more blocks: `Grid` (columns), `Stack`, `Card`, `Alert` (a callout), `Heading` and `Text`. Their props are flat and closed, so a stored card can never be a clickable box.
  - `Heading` and the `title` of a `Card` have a `level`, which the validator counts in the outline of the page.
  - A callout is a note with an icon that names its tone. It is no live region, so a screen reader does not announce it when the page loads.
  - `RichText`, `Image`, `AssetFrame`, `AutoChart` and `SiteLink` may sit in the new blocks where they fit.

- accf081: The blocks of a stored website page collapse from the width of the page or section around them, not from the width of the window. A phone preview in a narrow box of a desktop editor now shows what a phone shows, and so does the static HTML, without JavaScript.
  - `Section` and the `Page` of a stored site are `@container`s. `Grid`, `Hero`, `FeatureGrid` and `StatsBand` of a stored page follow them. The same components in an app, and the `Grid` of an agent's surface, still follow the window.
  - A `Hero` with a picture starts and ends where the content of a `Section` of the default width does.
  - A `SiteLink` with one very long word breaks it instead of leaving the page, and a text link has the size of the running text.
  - A `Hero` breaks a very long word too, in its title and in its eyebrow.
  - A chart shortens a series name in its key that is wider than the chart, instead of drawing it past the edge. The chart's text summary still has the whole name. The title of an `AutoChart` breaks a very long word.
  - A level 1 `Heading` is one step smaller on a phone.
  - In a `SiteShell`, what the keyboard reaches stays clear of a sticky header whose navigation wraps onto more rows.

### Patch Changes

- 7b3f8ac: The A2UI validator now says so when it is handed a message from Google's public A2UI: brand-ui's
  own format is not wire-compatible with it. Such a document was rejected before and still is.
- 279039f: A saved scatter chart or heatmap can now be split into small multiples, one panel per group, where the same value looks the same in every panel.
  - `facet` in a `ChartSpec` now applies to `scatter` and `heatmap`. `validateChartSpec` accepts it there and still reports it for a type that cannot do it.
  - Scatter panels share the x and y range, and one colour, size and shape scale, under one legend. A log axis is shared too. `ScatterChart` inside your own `ChartMultiples` does the same.
  - Heatmap panels share one colour ramp and one key, and every row and column stands in the same place, also when a panel has no data for it. `HeatmapChart` inside your own `ChartMultiples` shares the ramp and the order; pass `legend={false}` there to avoid a key per panel.
  - New: `facet.scales.x: "independent"` (and `scales.x` on `ChartMultiples`) gives each panel its own x range and labels. On a heatmap, `scales.y: "independent"` gives each panel its own ramp and key.
  - New: `dimmed` on `Scatter`, which draws a series as quiet context, as on `Line` and `Area`.
  - A heatmap with its peak ring turned off now names its largest value in its description, where it used to say "no values".

- c2b7a00: `MessageTable` shows a `date` cell without a time, such as `"2026-07-01"`, as that day in every time zone. West of UTC it used to show the day before.
- 14eec2d: Screen readers now announce a name for the pop-ups of `ColorPicker`, `DatePicker`, `DateRangePicker`, `TreeSelect`, `VirtualSelect` and `MicSelector`, and for the usage bar in `TokenUsage`'s card. Each pop-up takes the control's `aria-label` where it has one, else its placeholder.

  Submenus in `ContextMenu` and `Menubar` now show. They opened inside the parent menu, which clipped them out of sight.

- d0285e8: `@elabs-ai/components-ui` depends on the single `radix-ui` package instead of 28 separate `@radix-ui/react-*` packages, and the Radix primitives move to their current releases. Component props do not change, but toggle groups announce differently: `ToggleGroup type="single"` now has `role="radiogroup"` and `type="multiple"` has `role="toolbar"` (both were `group`), and `ToolbarToggleGroup` follows the same rule. Update any test or selector that looks for `role="group"`. If your own code imports an `@radix-ui/react-*` package that you never listed in your `package.json`, add it (or import from `radix-ui`).

  If you copied our `react-scroll-area` or `react-select` patch for a strict Content Security Policy, replace it: the versions are now `1.4.7` and `2.5.3`.

- a3bdbdd: Charts now depend on the stable visx 4.0 line instead of the `4.0.1-alpha.0` prerelease, and on `motion` 12.26.2 or later.

  The AI and tokens packages only changed their development dependencies; their peer ranges are the same as before.

- Updated dependencies [7ef3fe5]
- Updated dependencies [e95336b]
- Updated dependencies [5fe386f]
- Updated dependencies [a1cf387]
- Updated dependencies [88de0cb]
- Updated dependencies [42db7b2]
- Updated dependencies [e1ef5ec]
- Updated dependencies [f6d2386]
- Updated dependencies [061bc16]
- Updated dependencies [d87c24e]
- Updated dependencies [40de706]
- Updated dependencies [14eec2d]
- Updated dependencies [2c6d018]
- Updated dependencies [7ce5d6f]
- Updated dependencies [20a0b15]
- Updated dependencies [6f0ab67]
- Updated dependencies [9537532]
- Updated dependencies [188702b]
- Updated dependencies [018251d]
- Updated dependencies [accf081]
- Updated dependencies [755d98f]
- Updated dependencies [cc03776]
- Updated dependencies [d0285e8]
- Updated dependencies [a3bdbdd]
  - @elabs-ai/components-ui@6.5.0
  - @elabs-ai/components-tokens@6.5.0
  - @elabs-ai/components-icons@6.5.0

## 6.4.0

### Patch Changes

- @elabs-ai/components-icons@6.4.0
  - @elabs-ai/components-tokens@6.4.0
  - @elabs-ai/components-ui@6.4.0

## 6.3.0

### Minor Changes

- 481210a: A block of a stored page can name a table of the host application instead of holding its rows. `AutoChart` in the `site-safe` profile takes a `binding` (`table`, `view`, `columns`, `sort`, `limit`) beside `spec`, in place of `spec.data`. Having both is a `binding-conflict`.
  - `resolveBindings(tree, catalog, resolver, { context })` returns a copy of the tree with the rows inline. The host implements the resolver; no component fetches. What it returns is checked and stays plain text. Equal bindings are asked for once. A block that fails keeps its `binding`, with an error that has its path.
  - `A2uiSurface` draws a block without its rows as loading while `isStreaming` is set, and as unavailable after that (new message key `ai.a2ui.dataUnavailable`).
  - A host type of `defineSiteProfile` takes a binding with `binding: { rows, columns, fields }`. Named formats such as `currency:EUR` become the structured column format.
  - The validator's `context` takes `tables`, and reports `unknown-table` and `unknown-view`.
  - `diffA2uiProfiles` judges bindings too: a block that gains one while its inline data stays valid is a minor change, and one that loses it is a breaking one.

- 662759a: A host application can add its own block types to the `site-safe` profile, under its own prefix. `defineSiteProfile(SITE_SAFE_PROFILE, { hostNamespace: "atlas:", hostTypes, allow })` returns a new profile for the validator, the schema builder and `stampProfileVersion`.
  - A host type such as `atlas:AtlasChart` obeys the rules of a shipped block: closed props, a limit on every text, no `className`, `style` or colour, and declared parents, rendering and guidance. Anything else throws, with the type and prop named. So does a change to a shipped type.
  - `allow` narrows the profile to a list of types, for example for one organization. The root type always stays.
  - `buildA2uiProfileSchema(profile, { id })` takes an id, title and description for a profile of your own.

  Also fixed: the JSON Schema of a catalog in which a type declares `parents` now refuses that type under any other parent, as `validateA2uiSurface` does. The published schemas do not change.

- a520e01: `brand-ui a2ui diff <from> <to>` says what a new version of the `site-safe` profile breaks in stored pages. It lists every change between two profile versions, each marked breaking or not, and the version step they need. It exits with 1 when something breaks; `--json` prints the list as data. Each side is a profile file or `site-safe`, the profile in the CLI.
  - `diffA2uiProfiles(from, to)` in `@elabs-ai/components-ai/a2ui/core` is the same comparison as a function. A change that it cannot prove harmless, such as another pattern, counts as breaking and says why.
  - The ai package ships each profile version as a file, starting with `schemas/profiles/site-safe.1.0.0.json`.
  - A catalog type can be `status: "deprecated"` with a `replacedBy`. It stays valid and drawn; `validateA2uiSurface` adds a `deprecated-type` warning that names the replacement. Nothing in `site-safe` is deprecated today.

- ab104ac: Every tree stored under the `site-safe` profile now carries a stamp: `"profile": "site-safe"` and `"profileVersion": "1.0.0"` beside `a2ui` and `root`. It records the rules the tree was written against.
  - `validateA2uiSurface`, the published `site-safe` schema and `brand-ui a2ui validate --profile site-safe` refuse a tree without the stamp (`missing-stamp`), with another profile's name (`wrong-profile`), with a malformed version (`invalid-value`) or with a newer major version than the library knows (`unsupported-version`). An older stamp is checked against the current rules.
  - `stampProfileVersion(tree, SITE_SAFE_PROFILE)` returns a stamped copy, for a host to validate and write.
  - `profileVersion` is semver of the rules: a major version means that some tree which validated before no longer does.

  The general surface schema (`@elabs-ai/components-ai/a2ui/schema.json`) no longer refuses unknown keys beside `root`. The validator always ignored them, so the two now agree and no tree that validated before is refused. Both stamp fields are optional there and not checked. Inside a node, unknown keys are still refused.

- 4886547: `site-safe`: a stricter A2UI profile for stored website pages. A tree may hold only the blocks, props, slots and parents the profile lists, so no `className`, `style`, colour or free link reaches the page. The first blocks are `Page` (the root), `AssetFrame` and `AutoChart`; more follow.
  - `@elabs-ai/components-ai/a2ui/core` is a new entry for servers: the validator, the schema builder and `SITE_SAFE_PROFILE`, without React. `validateA2uiSurface(tree, SITE_SAFE_PROFILE.components)` checks a page.
  - `@elabs-ai/components-ai/a2ui/site-safe.schema.json` is the same contract as JSON Schema (draft 2020-12).
  - `SITE_SAFE_UI_BINDINGS` renders the profile's ui blocks: `createA2uiCatalog({ ...SITE_SAFE_UI_BINDINGS, ...CHARTS_A2UI_BINDINGS }, SITE_SAFE_PROFILE.components)`.
  - `brand-ui a2ui catalog`, `schema` and `validate` take `--profile site-safe`.

  A catalog type can now declare `slots`, `parents`, `childTypes`, `rendering`, `status`, `phase` and `guidance`, and a prop can be `text` with a `maxLength`. Broken composition is reported as `parent-violation`, `slot-violation` or `too-many-in-slot`. The general catalog declares none of these and gets no new limits on its values.

  The profile also limits an element's `id`, the page title, a frame's source line, `aspectRatio` and `plotHeight`.

  Also fixed:
  - `validateA2uiSurface` no longer throws on a surface that nests thousands of levels or contains itself: past 256 levels it reports `too-deep` and stops there. JSON Schema cannot express this limit.
  - `brand-ui a2ui` refuses a flag it does not know. A mistyped `--profile` used to answer for the general catalog.
  - A value with thousands of unknown keys is refused in linear time.

- 0248924: `validateA2uiSurface` can report references to things that do not exist. A third, optional argument takes the site's pages and assets as plain data: `validateA2uiSurface(tree, catalog, { context })`. A missing target is reported with its path as `unknown-page`, `unknown-anchor` or `unknown-asset`. Calls with two arguments work as before.
  - A catalog prop says what it names with `refersTo: "page" | "anchor" | "asset"`. No shipped block has such a prop yet; link and image blocks follow.
  - The result has a new optional field, `references`: `"checked"`, or `"not-run"` when a profile is checked without a context.
  - Under a profile, two elements with the same `id` are a `duplicate-id` error.
  - `brand-ui a2ui validate <file> --profile site-safe --context <file>` reads the context from a JSON file.

### Patch Changes

- 7b6590f: `FileTree` is now an operable tree: one tab stop, arrow keys, Home/End, typeahead, Enter/Space to select, `aria-expanded`/`aria-selected` on its rows and a visible focus ring. Folder rows are named by the folder alone, and their inner buttons are no longer separate tab stops.
- cc349cd: `ThemeProvider` no longer crashes where browser storage is blocked, `SidebarMenuSkeleton` renders the same width on server and client, and `PromptInput` now calls `onError` once per reason, also when only part of a batch is rejected, without leaking blob URLs under StrictMode. One batch can therefore produce several `onError` calls, and a call no longer means the whole batch was dropped; the two messages now read “Files of an unsupported type were not added.” and “Files over the maximum size were not added.”
- 7150b0c: Keyboard and touch users can now see and hit the remove and queue action buttons. Small close,
  menu, marker and inline text targets have a 24 px hit area, and completed, upcoming and internal
  text is no longer alpha-dimmed. Past transcription words now use full text ink. The queue item action button is now 24px (was 20px), so a row holding it can be slightly taller, and transcription words and stack-trace file links show the focus ring.
- 98d3ba9: `SandboxHeader`: a long title is shortened with an ellipsis and the status badge stays whole. Before, the badge was cut at the card's edge.
- Updated dependencies [481210a]
- Updated dependencies [46d4da4]
- Updated dependencies [2e243d4]
- Updated dependencies [36528af]
- Updated dependencies [98d3ba9]
- Updated dependencies [3214045]
- Updated dependencies [9ca43dc]
- Updated dependencies [cc349cd]
- Updated dependencies [8469dcd]
- Updated dependencies [2ede10b]
  - @elabs-ai/components-ui@6.3.0
  - @elabs-ai/components-tokens@6.3.0
  - @elabs-ai/components-icons@6.3.0

## 6.2.0

### Minor Changes

- 697f925: A stored chart can no longer carry its own paint. `AutoChart.spec` in the A2UI catalog is now a closed schema generated from the `ChartSpec` type, so `validateA2uiSurface`, `brand-ui a2ui validate` and the published JSON Schema refuse, with the exact path:
  - a key `ChartSpec` does not have, at any depth;
  - a colour value (`#ff0000`, `red`, `rgb(…)`) in `series[].color`, `colorBy.colors`, `annotations[].color` or `shapes[].style.color`;
  - an object or array inside a data cell.

  **Migrating a stored spec:** remove unknown keys and colour values. No shipped example, story or block needed a change.

  Deprecated: those colour fields still accept a theme token such as `var(--chart-2)`, now with a `deprecated-prop` warning. They leave the catalog in 7.0.0. Drop the field and the theme picks the colour. `annotations[].color` keeps its named roles (`muted`, `series:<key>`). The React `AutoChart` component is unchanged.

  Also in the A2UI catalog:
  - An entry in `catalog.source.json` can set `"propsMode": "listed"`, so only the props it names exist. Without it nothing changes.
  - `A2uiPropSchema` can describe nested shapes: `items`, `minItems`, `maxItems`, `pattern`, `additionalProperties` and the `"null"` type.
  - The validator reports every unknown key instead of the first, and names such as `constructor` no longer pass as a prop or type.

- f1fcf93: Deprecated in the A2UI catalog: `Slider.thumbProps` and `Gauge`'s `activeFill`, `inactiveFill`, `activeFillOpacity`, `inactiveFillOpacity` and `useGradient`. A stored surface that names one still validates and renders, now with a `deprecated-prop` warning; all six leave the catalog in 7.0.0. Drop them: a surface takes its colours from the theme. The React components keep these props.

### Patch Changes

- 44e977b: `A2uiSurface` no longer draws nodes that validation refused when the next frame of a pending surface cannot be read, is empty, or sets `loading`. The last frame that painted now stays on screen exactly as it was pruned, also when the next frame's root does not validate yet, and is checked again if `catalog` changes. Versions 5.0.0 to 6.1.0 are affected; update if you render surfaces from a model or another untrusted source.
- Updated dependencies [4961fbc]
- Updated dependencies [d079283]
- Updated dependencies [b02e1c5]
- Updated dependencies [86fa956]
- Updated dependencies [ec22f12]
- Updated dependencies [bebde07]
- Updated dependencies [19687da]
- Updated dependencies [d438592]
  - @elabs-ai/components-ui@6.2.0
  - @elabs-ai/components-tokens@6.2.0
  - @elabs-ai/components-icons@6.2.0

## 6.1.0

### Patch Changes

- @elabs-ai/components-icons@6.1.0
  - @elabs-ai/components-tokens@6.1.0
  - @elabs-ai/components-ui@6.1.0

## 6.0.0

### Minor Changes

- 806d476: The A2UI catalog (`brand-ui a2ui catalog`, `<A2uiSurface>`) now describes every chart prop from the same source as the rest of the docs, instead of falling back to `any` for anything shaped `Responsive<T>` or an unresolvable enum alias. `AutoChart`'s `plotHeight` (and every other responsive chart prop the catalog covers) now carries a real schema — a number, `{ aspect }`, or the per-breakpoint `{ base, medium?, narrow? }` object — built from the same ADR 0042 definitions snapshot the docs read, not a hand-authored map. Props whose only enum values lived behind an alias (`BulletChart.palette`, `BulletChart.status`) now list them; a prop with a real default (`Sparkline.variant`, `Gauge.totalNotches`, `MetricGrid.columns`, …) carries it too.

  Every `Responsive<T>` prop in the published schema (`@elabs-ai/components-ai/a2ui/schema.json`) is now a JSON Schema `anyOf` of closed alternatives — the plain value shape, or `{ base, medium?, narrow? }` with `properties`/`required`/`additionalProperties: false` — so an agent-emitted value that matches none of them (a bare string, an unrelated object) is rejected and a value that matches one is accepted, even when another alternative in the set is also an object.

  `A2uiValidation` gains an optional `warnings?: A2uiError[]` field. `errors` keeps its original meaning exactly — blocking issues only, `errors.length === 0` ⇔ `ok: true` — so nothing that only ever checked `.ok`/`.errors` changes behavior. `validateA2uiSurface` itself always sets `warnings` (empty array when there are none); the field is typed optional only so code that constructs an `A2uiValidation` itself (a typed test double, a wrapper) doesn't break on the new key — read it directly off a real validation result, or with `?? []` elsewhere. A host asserting a full validation result with `toEqual({ ok, spec, errors })` will now see the extra `warnings` key too. A deprecated prop name (`AutoChart.height`, `Sparkline.label`, …) still validates and still renders; it now reports through `warnings` instead of being silently dropped from feedback. `brand-ui a2ui validate` prints warnings in their own section and still exits 0 for a surface that only has them.

  `catalog.source.json`'s `AutoChart` prose now documents `geo`, `match` and `scale` — the fields a `type: "choropleth"` spec actually needs — alongside the chart-type list it was already in.

### Patch Changes

- 961ee48: `Tool`'s `ToolInput` and `ToolOutput` now render their internal `CodeBlock` with `wrap` on by default, so a long tool parameter or result soft-wraps instead of scrolling horizontally inside a container a keyboard couldn't reach — fixing an axe `scrollable-region-focusable` violation for any long payload.
- 8930045: - charts: `SeriesBar` takes `yAxisId` and `name`, so a `ComposedChart` column can sit on the right axis and show its display name in the legend and tooltip; `AutoChart` `type: "dual-axis"` now draws a right-axis column instead of the unsupported fallback (#610).
  - charts: hovering a `ComposedChart` legend item now dims the other series' columns (#610).
  - ai: the A2UI catalog documents `ChartSpec.legend`'s object form (`position`, `layout`, `interactive`, `values`, `title`) and that a dual-axis column may sit on either axis (#610).
- dbcc5a8: Agent-native data grids and export: `AutoGrid` renders a DataGrid (or table) from one serialisable `DataGridSpec` (rows, optional column specs inferred with `inferColumnSpecs`, a saved view, grouping, totals) and joins the A2UI catalog as its `@elabs-ai/components-data` half (`DATA_A2UI_BINDINGS`, `DATA_A2UI_CATALOG_SCHEMA`; the published surface schema now includes it). Saved views become versioned `GridState` documents (`serializeGridState`, `parseGridState` with migration and validation, `GRID_STATE_JSON_SCHEMA`). Real `.xlsx` export with no dependency (`toXlsx`, `tableToXlsx`; "Export to Excel" in the grid context menu, loaded on demand).
- Updated dependencies [879bca9]
- Updated dependencies [8cdcd91]
- Updated dependencies [26cef85]
- Updated dependencies [67db2cd]
- Updated dependencies [8f34fc8]
- Updated dependencies [3ad62fe]
- Updated dependencies [9a200ab]
- Updated dependencies [6e54152]
- Updated dependencies [fd51c5a]
- Updated dependencies [dbcc5a8]
- Updated dependencies [13161b8]
- Updated dependencies [4e1790b]
- Updated dependencies [382acd3]
- Updated dependencies [fb6a14e]
- Updated dependencies [d20ae5c]
- Updated dependencies [c6811dc]
- Updated dependencies [59c241f]
- Updated dependencies [7737be6]
- Updated dependencies [75bc975]
- Updated dependencies [6f74a30]
- Updated dependencies [fcb884f]
- Updated dependencies [3dcc396]
- Updated dependencies [12955fb]
- Updated dependencies [5c8f488]
- Updated dependencies [e667eb2]
  - @elabs-ai/components-ui@6.0.0
  - @elabs-ai/components-tokens@6.0.0
  - @elabs-ai/components-icons@6.0.0

## 5.5.0

### Minor Changes

- fefff12: Changed: `AudioPlayer*` are now thin presets over ui's `MediaPlayer*` parts — real buttons and sliders with keyboard shortcuts (Space/k, arrows, m), themed through tokens. Each preset now emits the shared `data-slot="media-player*"` of the ui part it wraps; the `audio-player*` selectors are gone — re-target any CSS or test that used them. The `--media-*` custom properties are no longer honoured.

  Deprecated: the old custom-element pass-through props. `noHotkeys` and `keyboardControl` map to the new `keyboardShortcuts` prop; `seekOffset` on the seek buttons maps to `offset`. Every other one (`autohide*`, `breakpoints*`, `defaultDuration`, `defaultStreamType`, `defaultSubtitles`, `gesturesDisabled`, `keysUsed`, `liveEdgeOffset`, `noAuto*`, `noDefaultStore`, `no*Pref`, `resolvedLang`, `userInteractive`, and `mediaController`/`mediaCurrentTime`/`noTooltip`/`preventClick` on the forward seek button) is accepted and ignored, and is removed in the next major. `AudioPlayerPartProps` is deprecated too.

  Removed: the optional peer `media-chrome`. A leftover install is inert — nothing imports it.

  Why a minor: the peer was optional, so no consumer was required to have it; no exported symbol is removed; existing prop values still typecheck; and the custom-element tag names and `--media-*` properties were never documented API. The `data-slot` rename is the one visible break, taken now so every player in the system shares one selector family; the bump is settled by the combined release this ships in.

- fefff12: Changed: Gallery, Attachments, AssetPreview, Queue and ModelProviderLogo now render through the ui `Image` / `Video` primitives (a token-styled error fallback instead of a broken-image glyph).

  Deprecated: `Image` → `GeneratedImage` and `ImageProps` → `GeneratedImageProps`. The old names remain as aliases until the next major.

### Patch Changes

- 6825d53: Legends: a faceted `AutoChart`'s shared legend now drives every panel — hovering an item dims the other series (pie: slices) in each panel, and `legend: { interactive: "toggle" }` hides a series from all of them. Radar and funnel charts (and `AutoChart` specs of those types) now use the same container legend as every other chart, via a new `legend` prop on `RadarChart` and `legend` + `seriesLabel` on `FunnelChart`. `ChartSpec` gains an optional `valueKeys` (dumbbell `variant: "dots"`), so an `AutoChart` dots dumbbell draws those keys and gets the shared legend.
- 6708993: `CodeBlock` no longer bundles Shiki's syntax-highlighting engine into your entry chunk. It now loads Shiki lazily on first use — code still renders immediately via a plain fallback, then highlights once the engine loads, with no layout shift.
- Updated dependencies [d0a075d]
- Updated dependencies [d0a075d]
- Updated dependencies [144375d]
  - @elabs-ai/components-ui@5.5.0
  - @elabs-ai/components-icons@5.5.0
  - @elabs-ai/components-tokens@5.5.0

## 5.4.0

### Patch Changes

- 4e7657d: Fix StatusBadge clipping in ToolHeader narrow containers by adding shrink-0 class and adjusting title to use min-w-0 and truncate for proper flex layout.
- be8ddcf: RM-138 / RM-139: `analytics[]` on the chart containers (ADR 0040 §1). `LineChart`, `AreaChart`, `BarChart`, `ComposedChart`, `DumbbellChart`, `WaterfallChart`, `CandlestickChart`, `ScatterChart` (both axes) and `DistributionChart` accept `analytics`:
  - **Computed lines and bands** — `{ kind: "line", value: "mean" | "median" | "min" | "max" | "sum" | number | { percentile } | { stddev } | (rows, key) => number }` and `{ kind: "band", from, to }` / `{ kind: "band", spread: { percentiles } | { stddev } | { ci } }`, resolved with the RM-137 maths and drawn through the annotation layer (a dashed `--chart-foreground` line; a band under the series). `of` names a series or `"all"` (pooled); `axis` the drawn axis; `when(rows)` is a show-condition; `ifOverflow: "extend"` widens the value domain, `"clip"` (default) keeps it. Labels: `"computation"` ("Average 73.8", localised), `"value"`, `"none"` or your own text; the axis' own `valueFormat`/`unit` formats the value.
  - **Derived series** — `trend` (linear, log, exp, pow, `{ poly }`, `{ loess }`, optional `ci` band, `extent`), `window` (mean, median, sum, min, max, ewm; `replace: true` stands in for its measure in the series token), `forecast` (additive Holt-Winters, `horizon`, `season`, `interval`; the time-series x domain grows to show the horizon) and `errorBars` (from fields or `{ percent }`; whiskers, or `band: true` on lines). Model paths are dashed in `--chart-foreground-muted`, each with its own dash rhythm; bands wash under the marks. Each derived series joins the container legend (dashed marker, "Trend (r² 0.82)", toggleable), adds a muted tooltip row, and adds one sentence to the figure description (appended after the auto summary, never replacing it).
  - `ReferenceLine value` and `DistributionReferenceLine value` (plus a new `to` for a band) accept an `AnalyticValue`; `ChartSpec.analytics` carries the serialisable form and `AutoChart` renders it; the A2UI catalog describes the kinds and the value union.
  - `<Scatter trend>` is now a deprecated alias of a `trend` analytic: it keeps its painted output and gains the legend entry; a dev warning names the replacement.
  - New exports: `resolveAnalytics`, `widenDomainForAnalytics`, `derivedSeries`, `deriveAllSeries`, `describeAnalytics`, the label helpers, `AnalyticSeriesLayer`, `ErrorBars`, `useChartAnalytics`, `resolveDistributionReferenceLines`. `LegendItem.marker: "dashed"` and `TooltipRow.muted` / `dashed` support the new entries. `@elabs-ai/components-ui` registers the `charts.analytics.*` messages.

  With `analytics` unset every container renders exactly as before.

- Updated dependencies [be8ddcf]
  - @elabs-ai/components-ui@5.4.0
  - @elabs-ai/components-icons@5.4.0
  - @elabs-ai/components-tokens@5.4.0

## 5.3.1

### Patch Changes

- fb6bab3: Component descriptions are written for the people reading them.

  Every catalogue page now leads with a sentence about what the component is for.
  Where no purpose was authored, the site used to fall back to whatever JSDoc sat
  at the top of a story file, which surfaced maintainer shorthand — roadmap
  codes, seeded-random notes, import bans — as if it were product copy; 196 more
  pages had no lead at all. Candidate leads are now filtered (roadmap/ADR/issue
  refs, fixtures, story ids, repo paths, breadcrumbs, dates) and the fallback
  chain is purpose, then registry description, then docs description, then the
  component's own JSDoc.

  Published surfaces that carry these descriptions move with it: the A2UI
  catalogue and its JSON schema gain a summary per component, and the CLI's
  component metadata picks up the authored purposes. No API, export or component
  shape changes.

- @elabs-ai/components-icons@5.3.1
  - @elabs-ai/components-tokens@5.3.1
  - @elabs-ai/components-ui@5.3.1

## 5.3.0

### Patch Changes

- @elabs-ai/components-icons@5.3.0
  - @elabs-ai/components-tokens@5.3.0
  - @elabs-ai/components-ui@5.3.0

## 5.2.0

### Patch Changes

- Updated dependencies [04be140]
- Updated dependencies [71aa69e]
- Updated dependencies [3ac9678]
  - @elabs-ai/components-ui@5.2.0
  - @elabs-ai/components-icons@5.2.0
  - @elabs-ai/components-tokens@5.2.0

## 5.1.0

### Patch Changes

- a9613ea: First-user journey, wave 1 (from the 2026-09-21 new-user test).
  - **ui** — `cn()` keeps the chart type roles (`text-chart-source`, `text-chart-value`) beside a text colour; a `ChartCard`/`ChartFrame` source row renders at its footer size again. `SidebarInset` carries `min-w-0`, so a wide table or chart scrolls inside its card instead of pushing the page wider than the viewport.
  - **charts** — `ChartCard` and `ChartFrame` carry `min-w-0` as grid items (same overflow at phone width).
  - **cli** — `docs <Name>` resolves a re-exported name to its owner package (`MetricCard` → ui, `Text` → ui), accepts `<pkg>/<Name>`, prints "also exported from", and in a consumer project points at the installed `.d.ts` instead of a monorepo path. The props extractor follows barrel re-exports, merges declaration-merged interfaces and reads `forwardRef<El, Props>` generics — 200 more components record an API (HeatmapChart, ChartAnnotations, ChartTooltip, ToggleGroup, Toaster, Text, Heading …), and `LineChart` lists `annotations`. `create --title` names the sidebar brand slot; the generated CLAUDE.md points at the downloadable theme families instead of "two shipped themes". `map` classifies per (name, source library): a same-name export from another domain is a `gap` with a "name coincidence" note, shell/layout/chart-library elements have curated aliases, and the migration plan decides the theme in phase 1 and names the shell parts in phase 4.
  - **all packages** — internal peer dependencies are published as `^<version>` instead of an exact pin.

- Updated dependencies [2be575f]
- Updated dependencies [a9613ea]
- Updated dependencies [2be575f]
- Updated dependencies [b45250c]
  - @elabs-ai/components-ui@5.1.0
  - @elabs-ai/components-tokens@5.1.0
  - @elabs-ai/components-icons@5.1.0

## 5.0.0

### Major Changes

- c1e6226: **BREAKING.** Two exports deprecated in the 4.x line are gone, on the schedule `docs/DEPRECATION.md` sets: deprecate in a minor, remove in the next major.
  1. **`YAxis`'s `formatLargeNumbers` prop is removed.** Use `valueFormat`, which knows about millions as well as thousands — the old boolean rendered 1 500 000 as `1500k`. `formatLargeNumbers={false}` becomes `valueFormat="number"` (every digit). `formatLargeNumbers` or `formatLargeNumbers={true}` is simply deleted: compact formatting is the default, so `1.5M` is what you already get.
  2. **`@elabs-ai/components-ai`'s `Toolbar` and `ToolbarProps` are removed.** They were aliases of `NodeToolbar` / `NodeToolbarProps`, renamed because `Toolbar` is the WAI-ARIA toolbar in `@elabs-ai/components-ui` and two different components under one name in one import line is a trap. Rename the import; nothing else changes.

  Both are type-level or prop-level, so TypeScript points at every call site. Nothing in this release is deprecated AND removed: `height` on `ChartFrame`, `AutoChart` and `WaterfallChart`, and the numeric `scale` on `ChoroplethChart`, are deprecated here and stay working until the next major.

  The **shadcn registry** also moves: it is served by the website at `https://elabs-ai.com/r/<item>.json` (and identically on `https://elabs-components.vercel.app`). The `gh-pages` copy under `/r/<version>/` and `/r/latest/` is gone — it was never reachable, so no working URL changes, but a `components.json` that registered the old base needs the new one.

### Minor Changes

- 3951d51: A2UI — the generative-UI path — ships. `@elabs-ai/components-ai` gains `<A2uiSurface>`: an agent describes a screen as JSON (`{ "a2ui": "1", "root": node }` of catalog types), the surface validates it against the catalog and renders it with the real components; `on.<event>` bindings reach the host's `onAction`, streaming prefixes build up node by node, and a settled invalid surface reports every problem with its path. The shipped catalog (`uiCatalog`, 62 ui types + `Stack`/`Grid`) is generated from the manifest; apps extend it with `createA2uiCatalog`/`defineA2uiType`. `@elabs-ai/components-charts` exports its half (`CHARTS_A2UI_BINDINGS`, `CHARTS_A2UI_CATALOG_SCHEMA`: `AutoChart`, `ChartCard`, `MetricGrid`, `Sparkline`, `BulletChart`, `Gauge`). The CLI adds `brand-ui a2ui catalog | schema | validate | example`, the MCP server the `a2ui` tool, and the JSON Schema is published as `@elabs-ai/components-ai/a2ui/schema.json`. `CardHeader` now lays a `CardAction` out top-right (it rendered below the description before).
- 4e07999: `ChatShell`: the transcript now runs the full height and scrolls behind a floating, padded composer, fading out around it. The composer is centred at `--chat-composer-column` (default `--container-3xl`) and the transcript at `--chat-column` (default `--container-4xl`); `ConversationContent` reads both, and `ConversationScrollButton` sits above the composer. This applies to both variants — `variant` now only decides the frame (`card` border vs `bare`). The root carries `data-slot="chat-shell"`. `ProducedAssetTree` renders its empty note without an empty `role="tree"`.

  `Composer`: new `mentions` prop — an @-mention roster (`MentionInput`) on the composer's own field, controlled or uncontrolled, reset after an accepted submit. It is exclusive with `slashCommands` at the type level (`ComposerProps` is now `ComposerBaseProps & ComposerFieldProps`).

- 3a3b59a: Created apps download less and install cleanly. `ui`, `icons`, `ai`, `data`, `flow`, `maps`, `charts`, `marketing`, `viewer` and `terminal` now build one output file per source module (entry points, `exports` and type declarations are unchanged), so an app's bundler keeps only the components it imports: the `dashboard` template's first JavaScript download drops from 609 KB to 147 KB gzip. `@elabs-ai/components-charts` moves `@visx/brush` to 4.0.1-alpha.0 like the rest of visx, which ends the `ERESOLVE` peer warnings npm printed for React 19 apps. `brand-ui create` writes the app's CI workflow for the package manager that ran it: `npm ci` for an app created with `npx`, otherwise `pnpm/action-setup` pinned to the pnpm major that created it (the old workflow failed for npm apps, and for pnpm apps without a `packageManager` field). The app's CLAUDE.md lists that package manager's commands and says to commit the lockfile, and `create --install` under pnpm now installs with pnpm (it picked npm).

### Patch Changes

- 779c040: Theme seams for brand fidelity. Every addition is opt-in: each new token defaults to today's rendering, so existing themes look the same.

  `@elabs-ai/components-tokens` adds 30 contract tokens, which every `[data-theme]` block now has to define:
  - Sidebar active bar: `--sidebar-indicator`, `--sidebar-indicator-width` (`0` = no bar), `--sidebar-indicator-radius`, `--sidebar-indicator-inset`.
  - App shell: `--shell-secondary-width`.
  - Buttons: `--button-outline-border`, `--secondary-border`, `--secondary-text`.
  - Table header: `--table-header-background`, `--table-header-foreground`, `--table-header-size`, `--table-header-transform`, `--table-header-tracking`.
  - Surfaces: `--card-shadow`, `--card-border`, `--card-title-leading`, `--popover-shadow`, `--dialog-shadow`.
  - Badges: `--badge-radius`, `--badge-appearance` (`auto` | `tint` | `solid` | `outline` | `neutral`).
  - Tabs: `--tabs-variant` (`segmented` | `underline`), `--tabs-indicator-width`, `--tabs-active-weight`.
  - Focus: `--focus-ring-width`, `--focus-ring-offset` (a negative value pulls the ring inside the edge), `--input-focus-border`.
  - Icons: `--icon-fill` (`outline` | `solid`).
  - Selection: `--selection`, `--selection-foreground`, `--selection-muted`.

  It also adds a `heading-xs` type role (`text-heading-xs`, caption size at 600), the utilities these tokens drive (`bg-sidebar-indicator`, `bg-table-header-background`, `text-table-header`, `shadow-card`, `shadow-popover`, `shadow-dialog`, `rounded-badge`, `font-tabs-active`, `border-input-focus`, `bg-selection`, …), and the `badge-*` and `tabs-underline` custom variants. Keyword tokens are read with container style queries. A browser without style queries renders the default.

  `@elabs-ai/components-ui`:
  - `AppShell` gains `brandPlacement` (`"sidebar"` | `"topbar"`), `topBar={{ start, center, end }}`, `navigation` (`"sidebar"` | `"topbar"`) and `secondaryPanel`. `TopNav` gains `center`, which keeps its slot truly centred.
  - `Badge` and `StatusBadge` gain `appearance` (`"tint"` | `"solid"` | `"outline"` | `"neutral"`); the prop is named `appearance`, not `tone`, because `StatusBadge` already has a `tone`. Leave it unset and `--badge-appearance` decides. A custom-tone `StatusBadge` never goes solid.
  - `TabsList` without a `variant` follows `--tabs-variant`, and it no longer renders `data-variant="segmented"` when the prop is unset.
  - Sidebar, buttons, cards, menus, dialogs, form fields, tables and trees now read the tokens above.
  - `cn()` now recognises the `eyebrow`, `kpi-sm`, `display-lg` and `heading-xs` type roles, the new token utilities, and the `leading-(--x)` / `tracking-(--x)` shorthand. Before this, `cn("text-eyebrow", "text-muted-foreground")` silently dropped the role.

  `@elabs-ai/components-icons`: `Icon` gains `variant` (`"outline"` | `"solid"`), and `createIcon(node, name, { solid })` takes an optional filled glyph. Leave `variant` unset and `--icon-fill` picks the glyph. An icon without a solid glyph always draws its outline.

  `@elabs-ai/components-data`: `DataTable` headers read the `--table-header-*` tokens, and selected rows read `--selection`.

  `@elabs-ai/components-ai`, `-charts`, `-editor`, `-marketing`: hand-rolled uppercase labels now use the `eyebrow` role. Their letter spacing moves to the role's `0.06em`.

- 5f1c63d: `Persona` no longer freezes the browser tab in a React development build. Once the Rive artwork loaded, an internal component received the Rive instance as a prop, and React 19.2's development-only performance logging walked that object on every re-render until the tab ran out of memory (about 4.6 GB, then the page crashed). The view-model hooks now run inside `Persona`'s Rive layer, so the instance never passes through props. Artwork, state inputs and the light/dark ink of the dynamic-colour variants behave as before. Production builds do not run that logging.
- a514030: App shell headers now share one height in every theme. `SideDock`'s header is a fixed `h-header` band (its `description` moves to the top of the body), and `ChatShell`'s header and `ContextPanelHeader` use `h-header` too, so they line up with the top bar even when a theme retunes `--header-size`. `ContextRail` no longer draws an edge line or a leading bar on the active switcher icon, and its count badge is no longer clipped. `NavUser` is now the standard sidebar footer: the user row opens an account menu with Settings (`settingsHref` or `onSettings`) and Sign out (`onSignOut`), plus any extra items passed as `children`; its previous placeholder items (Upgrade to Pro, Account, Billing, Notifications) are gone. A collapsed `Sidebar` no longer clips `lg` menu buttons: the icon-rail padding now lives per size, so the footer avatar sits whole in its 32px square.
- Updated dependencies [3951d51]
- Updated dependencies [5646c7f]
- Updated dependencies [779c040]
- Updated dependencies [f0155e5]
- Updated dependencies [015b988]
- Updated dependencies [431e9a2]
- Updated dependencies [fc40636]
- Updated dependencies [817dd16]
- Updated dependencies [e52e84c]
- Updated dependencies [dbee30e]
- Updated dependencies [f024c7a]
- Updated dependencies [4386ae3]
- Updated dependencies [8a807dc]
- Updated dependencies [a2aff19]
- Updated dependencies [87e58d7]
- Updated dependencies [3a3b59a]
- Updated dependencies [a514030]
- Updated dependencies [4e07999]
- Updated dependencies [94f1e0e]
- Updated dependencies [18f063e]
- Updated dependencies [6271b00]
  - @elabs-ai/components-ui@5.0.0
  - @elabs-ai/components-tokens@5.0.0
  - @elabs-ai/components-icons@5.0.0

## 4.2.0

### Minor Changes

- a3a69f7: Security, streaming-performance, form-control and consistency fixes from the 2026-09-15 review.

  **Security:** `SchemaDisplayPath` no longer injects model or tool paths as HTML. `JSXPreview` blocks `script`, `style`, `iframe`, `form`, `object`, `embed`, `link`, `meta`, `base` and unknown elements. `WebPreviewBody` leaves `allow-same-origin` out of the iframe sandbox unless you set `allowSameOrigin`.

  **Check your app when upgrading:**
  - **Monaco export moved.** Import `monaco` from `@elabs-ai/components-editor/monaco` instead of the root import. Monaco now loads only when an editor mounts.
  - **`NumberInput` changed.** It renders a locale-aware text spinbutton, and its `ref` (and `BoundedNumber`'s) now points at the `<input>` instead of the wrapper.
  - **Pickers fill their column.** `Combobox`, `DatePicker`, `DateRangePicker`, `VirtualSelect` and `TreeSelect` triggers default to full width. Pass a width class to narrow one.
  - **Some styles changed.**
    - Disabled `Button` and `Input` fade to 50% opacity.
    - Dropdown and context menus are at least `12rem` wide.
    - Sheet, AlertDialog and Drawer titles match `DialogTitle`.

  **Added:**
  - `FileUpload`:
    - `onFilesRejected` reports files rejected by `accept`, size, count or `multiple`. These rules now also apply to dropped files.
    - A `describeFileRejection` helper.
  - `Conversation`: `isStreaming`.
  - `MessageTable`, `MessageForm` and `MessageFormProvider`: `isStreaming`. The old `streaming` prop still works but is deprecated.
  - `ResizableHandle`: `hitAreaMargins`.
  - The `--scrim` theme token (`bg-scrim`), used for the Gantt progress fill. `THEME_TOKEN_NAMES` now has 209 names, so add `--scrim` to any custom theme that is checked against it.
  - About 250 locale keys replace hard-coded English across ui, data, ai, charts, maps, flow, terminal and editor.

  **Fixed, ai:**
  - `CodeBlock` no longer shows stale code or grows its cache without limit.
  - `DiffView` tokenizes the old and new sides separately.
  - `PromptInput` restores your text when a submit fails and ignores double submits.
  - `SpeechInput` releases the microphone on unmount.
  - `Tool` survives output it can't serialize.
  - `AssetPreview` parses quoted CSV fields.
  - The math and CJK plugins load lazily.

  **Fixed, ui:**
  - `Tree` no longer jumps while you scroll.
  - `Combobox` and the date pickers handle controlled and uncontrolled values correctly.
  - `FileUpload` custom drop zones work from the keyboard.
  - `SchemaForm` re-renders only the field you edit.
  - Sheet and AlertDialog scroll tall content.
  - `useIsMobile` returns the right value on first render.
  - `Carousel` no longer leaks a listener and no longer blocks arrow keys inside inputs.

  **Fixed, other packages:**
  - data: `SearchInput` forwards refs.
  - charts: charts skip recalculating when their data hasn't changed, and `LiveLineChart` pauses while off-screen.
  - maps: `MapMarker` is safe to render on the server.
  - editor: `CodeEditor` follows `path` and `options` changes and keeps undo history. `MermaidDiagram` renders one diagram at a time.

### Patch Changes

- Updated dependencies [a3a69f7]
  - @elabs-ai/components-ui@4.2.0
  - @elabs-ai/components-tokens@4.2.0
  - @elabs-ai/components-icons@4.2.0
