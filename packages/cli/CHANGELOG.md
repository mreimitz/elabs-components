# @elabs-ai/components-cli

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

- 0282364: Map charts can show regions your app provides, such as districts or sales areas.

  Register the boundaries once by name: `<ChartConfigProvider value={{ geo: { "at-districts": { load: () => import("./at.json"), key: "iso" } } }}>`, then `geo: "at-districts"` in the spec. `match.feature` is now optional and defaults to the set's `key`. The map is framed on the regions that have data, so a set of any size fills the plot.
  - `AutoChart` reports data rows that match no region through the new `onUnmatchedRows`, and with a console warning in development. `validateChartSpec` warns about them for an inline map.
  - Several rows for one region: the last is drawn, the others are reported through the new `onDuplicateRows`, the console and `validateChartSpec`.
  - `validateChartSpec(spec, { geoNames })` refuses an unknown map name and lists the known ones.
  - The bundled US map is now called `"us-states-schematic"`: squares near each state, not borders. `"us-states"` keeps working as an alias, and an app can register real boundaries under it.
  - In a bundled or registered set, a region without a row is drawn as "no data", even when the boundary file has a number under the series name. An inline map is drawn as given; with a `match`, `validateChartSpec` warns about such regions.
  - New guide: the bundled maps, their keys, and how to prepare your own file.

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

- 061bc16: A `DataTable` cell can show a value against its target:
  `meta.visual: { kind: "bullet", targetKey: "quota" }`. The value is a bar, the target a taller
  upright tick, and every row shares one scale. Optional `bands` shade fixed thresholds behind the
  bar. With a fixed range, a value or target past the end is drawn as an arrow at the edge. The target and the band's name are read out with the value. New message keys:
  `data.table.bulletTarget` and `data.table.bulletNoTarget`.
- 0b6f377: The MCP server (`brand-ui mcp` and the hosted one) now speaks protocol revisions `2025-11-25` and `2026-07-28` in addition to the earlier ones. A client of the new revision connects with `server/discover`, without the `initialize` handshake.
- 2c6d018: A stored website page says what its document needs, and the validator reports what a reader would miss.
  - `Page` in the `site-safe` profile 1.1.0 takes `lang`, `description`, `image` (the preview of a link) and `noindex`. The title stays the `title` beside `root`. `a2uiPageHead(page, site)` returns the values for the head of the document, with the site's own title and language for a page that has none.
  - New warnings, in the library and in `brand-ui a2ui validate`: `missing-title`, `missing-lang`, `second-h1`, `skipped-heading` and `stray-landmark`, each with its path. Warnings do not make a page invalid, so pages stored under 1.0.x stay valid.
  - A type in a profile lists the headings it draws in `headings`. Types you add with `defineSiteProfile` take the same field.
  - In a `SiteShell` with a sticky header, a link or control that gets keyboard focus no longer ends up under the header.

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

### Patch Changes

- 556b8ba: Coding agents can read the release notes as plain text. `llms.txt` links to `https://elabs-ai.com/releases.md`, and the MCP tool `info` names its own version and that address.

## 6.4.0

No changes in this release.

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

- f7d3b8a: `brand-ui search` finds the process-mining components by the words people use: "process mining", "event log", "token replay", "conformance checking", "object-centric" and "dfg" now lead with the matching view, and nine more process components carry a description.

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
- a3986f9: `brand-ui chart-for` and the `chart_for` MCP tool also list copy-own registry blocks whose data shape matches, such as `kpi-movers-01` for "monthly retention by cohort". Blocks have their own section with the install command (`blocks` in `--json`, `kind: "block"`); chart `candidates` keep their order and scores and gain `kind: "component"`.

## 6.1.0

No changes in this release.

## 6.0.0

### Minor Changes

- 806d476: The A2UI catalog (`brand-ui a2ui catalog`, `<A2uiSurface>`) now describes every chart prop from the same source as the rest of the docs, instead of falling back to `any` for anything shaped `Responsive<T>` or an unresolvable enum alias. `AutoChart`'s `plotHeight` (and every other responsive chart prop the catalog covers) now carries a real schema — a number, `{ aspect }`, or the per-breakpoint `{ base, medium?, narrow? }` object — built from the same ADR 0042 definitions snapshot the docs read, not a hand-authored map. Props whose only enum values lived behind an alias (`BulletChart.palette`, `BulletChart.status`) now list them; a prop with a real default (`Sparkline.variant`, `Gauge.totalNotches`, `MetricGrid.columns`, …) carries it too.

  Every `Responsive<T>` prop in the published schema (`@elabs-ai/components-ai/a2ui/schema.json`) is now a JSON Schema `anyOf` of closed alternatives — the plain value shape, or `{ base, medium?, narrow? }` with `properties`/`required`/`additionalProperties: false` — so an agent-emitted value that matches none of them (a bare string, an unrelated object) is rejected and a value that matches one is accepted, even when another alternative in the set is also an object.

  `A2uiValidation` gains an optional `warnings?: A2uiError[]` field. `errors` keeps its original meaning exactly — blocking issues only, `errors.length === 0` ⇔ `ok: true` — so nothing that only ever checked `.ok`/`.errors` changes behavior. `validateA2uiSurface` itself always sets `warnings` (empty array when there are none); the field is typed optional only so code that constructs an `A2uiValidation` itself (a typed test double, a wrapper) doesn't break on the new key — read it directly off a real validation result, or with `?? []` elsewhere. A host asserting a full validation result with `toEqual({ ok, spec, errors })` will now see the extra `warnings` key too. A deprecated prop name (`AutoChart.height`, `Sparkline.label`, …) still validates and still renders; it now reports through `warnings` instead of being silently dropped from feedback. `brand-ui a2ui validate` prints warnings in their own section and still exits 0 for a surface that only has them.

  `catalog.source.json`'s `AutoChart` prose now documents `geo`, `match` and `scale` — the fields a `type: "choropleth"` spec actually needs — alongside the chart-type list it was already in.

- ad0b329: `brand-ui chart-for` and the `chart_for` MCP tool now print a `binds:` line under each
  candidate — the prop each data role binds to, not just the role, e.g.
  `binds: Column → xDataKey (dimension), Row → yDataKey (dimension), Value → valueKey
(measure)` for `HeatmapChart`. The ranking itself still works the way it always has: a
  container with a `ComponentDefinition` gets its `@dataShape`/`@avoidWhen` prose from the
  committed definitions snapshot (`core.mjs`'s `collectChartDataShapes`, read at `pnpm gen`
  time — never re-parsed at CLI runtime), and only a component with no definition yet falls
  back to parsing its own docblock directly. This new `binds:` line (and the two doc-table
  cells below) read that same snapshot, so no new file ships and the ranking itself gets no
  slower.

  The `skills/brand-ui/reference/chart-selection.md` and `components.md` reference docs are
  now partly generated: the "Container → key props" / "Key props", Shape, and Avoid-when cells
  in the two chart-selection tables are read from each chart's own definition instead of
  hand-typed, so they can no longer claim a prop, a data shape or an avoid-when a container
  doesn't actually have. Six rows in the shape tables now list the container's real props
  (`RingChart`, `ChoroplethChart`, `Gauge`, `ParallelCoordinatesChart`, `NetworkChart`,
  `Gantt`).

  Separately, the chart-type count in `components.md` and the two-table split summary in
  `chart-selection.md` are now their own generated line each, counted straight from the
  registry instead of hand-typed — so a new or removed chart container can no longer leave a
  stale count behind in either file.

- cd937fe: The CLI package now ships the chart descriptions as plain JSON, in `lib/definitions.generated.json`. For every chart, chart part (axes, grid, series marks, reference line) and card-like surface in `@elabs-ai/components-charts`, the file lists every prop, the values it accepts, its default, and the data the chart binds to. It also carries the chart's own documentation: its summary, the kinds of data it suits and when to pick another chart instead. The file is keyed by package name, so other packages can add their components to the same file later. The CLI reads it as JSON and needs no TypeScript or bundler at run time.

  The package also ships `lib/chart-codemod-map.generated.json`, the list of renamed chart props in the shape `brand-ui codemod <map.json>` reads. It is empty for now; it fills in as chart props are renamed ahead of 7.0.0.

  No command's output changes yet.

- e5fee4f: `brand-ui docs` now lists the props a component inherits, not only the ones it declares itself. When a component's props extend another brand-ui type, such as a chart's selection, navigator or accessibility props, those props appear under their own "props (inherited)" heading, each with the name of the type it comes from. Before, only the base type's name was shown, so props like `LineChart`'s `window`, `zoom` and `selectionToolbar` were missing from the docs. Props inherited from React or DOM types, and from other libraries, are still named in the `extends` line only.

  Chart props now also show their default value and, when a prop is deprecated, the version it was deprecated in, what to use instead and the version that removes it. For example, `brand-ui docs WaterfallChart` marks `height` as deprecated in favour of `plotHeight`. The MCP `docs` tool shows the same, and the `brand-ui.manifest.json` shipped with the CLI carries these props and fields.

  The short `--brief` card still lists only the props a component declares itself.

- 382acd3: `brand-ui scaffold` and `brand-ui create` now put the app in one of the library's own app shells. A new `shell` field in the app-spec (`flagship` — the default — · `dashboard` · `mail` · `double-sided` · `minimal`) names one of the five Storybook `Layout/App Shell` entries; the CLI copies that registry block into `src/components/<block>/` (copy-own, as `npx shadcn add` would) and rewrites `src/App.tsx` so the archetype screen renders inside it, with the block's own dependencies added to `package.json`, the `@source` lines and the install handoff. Before, every scaffolded app shipped in the bare `SidebarProvider` + `Sidebar` + `SidebarInset` frame the archetype stories use as a stand-in — a plain rail and a one-word header — because nothing in the flow ever asked. `create` takes `--shell <id>`; `minimal` keeps the old bare frame as an explicit choice. The `brand-ui-new-app` and `brand-ui-migrate` skills now ask the app-shell question (catalog: `skills/brand-ui-new-app/reference/app-shells.md`), and the three demo shells (`sidebar-02`, `sidebar-04`, `sidebar-05`) gained a `children` slot so a real screen can replace their demo content.

### Patch Changes

- dbcc5a8: Agent-native data grids and export: `AutoGrid` renders a DataGrid (or table) from one serialisable `DataGridSpec` (rows, optional column specs inferred with `inferColumnSpecs`, a saved view, grouping, totals) and joins the A2UI catalog as its `@elabs-ai/components-data` half (`DATA_A2UI_BINDINGS`, `DATA_A2UI_CATALOG_SCHEMA`; the published surface schema now includes it). Saved views become versioned `GridState` documents (`serializeGridState`, `parseGridState` with migration and validation, `GRID_STATE_JSON_SCHEMA`). Real `.xlsx` export with no dependency (`toXlsx`, `tableToXlsx`; "Export to Excel" in the grid context menu, loaded on demand).

## 5.5.0

### Patch Changes

- 6825d53: Legends: a faceted `AutoChart`'s shared legend now drives every panel — hovering an item dims the other series (pie: slices) in each panel, and `legend: { interactive: "toggle" }` hides a series from all of them. Radar and funnel charts (and `AutoChart` specs of those types) now use the same container legend as every other chart, via a new `legend` prop on `RadarChart` and `legend` + `seriesLabel` on `FunnelChart`. `ChartSpec` gains an optional `valueKeys` (dumbbell `variant: "dots"`), so an `AutoChart` dots dumbbell draws those keys and gets the shared legend.
- 92b8935: `DensityScatterChart` — a point plot for 10⁵–10⁶ rows. Every point is always drawn (WebGL point sprites, Canvas-2D fallback); its colour is the density around it, binned in screen pixels so zooming in resolves the shape into individual dots with no mode switch; `zones` on the axes (a per-axis `min`/`max` or an `upper`/`lower` envelope along x) classify each point and feed the legend, the tooltip and the accessible summary. Selection is an intersection: an x range (drag the bottom axis, or `role="slider"` thumbs by keyboard), a y range, a range box or a lasso from the selection toolbar (`ChartSelectionToolbar`: Pointer / Range / Lasso, in `ChartFrame`'s action slot when framed) and a zone pick (a Shift/Ctrl-click on a legend entry, or the zone's in-plot tag) — each gesture also emits a `ChartSelectionIntent`. Columnar input (`{ x, y, values, categories }`) or rows; `colorBy` a zone, a continuous column (cell means on the sequential ramp) or a category. `useContainerLegend` gains an `onItemClick` pass-through and `useContainerSelection`'s host a `selectedCount` (both unchanged when unset). Registry: three chart stories — `chart-story-density-envelope-01` (a flight-test envelope), `chart-story-density-wafer-01` (a wafer map by test bin) and `chart-story-density-fills-01` (order fills against latency SLA bands) — each with selection tiles from the shared `density-parts` item.

## 5.4.0

### Patch Changes

- cb0a0d9: Chart interaction track closure (RM-146, ADR 0040): `brand-ui docs` now lists `analytics`, `scrollbar`, `maxVisibleItems`, `selectionGestures`, `onSelectionIntent` and `selectionConfirm` on every chart that takes them (restated on each container's own props interface); the manifest extractor no longer records a comment between `extends` bases as a base; `brand-ui chart-for` prints "also consider" prop hints (analytics, scrolling, selection) when the query names them; `brand-ui audit` gains the advisory `charts/gestures-need-intent` and `charts/analytic-line-unlabelled` rules; new copy-own registry block `analytics-dashboard-01`.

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

## 5.3.0

### Minor Changes

- 066fa5b: Withdraw the dashboard sheet surface while its authoring experience is reworked.

  `@elabs-ai/components-charts/dashboard`, `@elabs-ai/components-charts/dashboard/test` and
  `@elabs-ai/components-charts/dashboard/schema.json` shipped in 5.0.0, 5.1.0 and 5.2.0 and are
  **not published from this release on**. This is a deliberate, quiet withdrawal of a published
  export, not an accident: the spec-driven data model is sound, but the drag-and-drop authoring
  experience is not good enough to carry the library's name, so it is being rebuilt rather than
  patched. The decision behind it (ADR 0037) is parked, not reversed.

  Removed with it: the `brand-ui dashboard-spec` command group (`schema`, `validate`, `kinds`,
  `layout`), the five `dashboard-*` copy-own registry blocks, and the `dashboard-sheet` starter
  template. `@dnd-kit/core` and `zustand` are no longer dependencies of
  `@elabs-ai/components-charts`.

  **If you import any of the above**, pin `@elabs-ai/components-charts@5.2.0` (and
  `@elabs-ai/components-cli@5.2.0`) until the surface returns; there is no replacement API in this
  release, and no deprecation period was possible without shipping a surface the maintainer does
  not stand behind.

  **The static KPI dashboard is unaffected.** `MetricGrid`, `MetricCard`, `ChartFrame`,
  `AutoChart` and the rest of the main `@elabs-ai/components-charts` barrel are unchanged, the
  `dashboard` archetype template and playbook still ship, and `brand-ui create --template
dashboard` still scaffolds it.

## 5.2.0

No changes in this release.

## 5.1.0

### Patch Changes

- a9613ea: First-user journey, wave 1 (from the 2026-09-21 new-user test).
  - **ui** — `cn()` keeps the chart type roles (`text-chart-source`, `text-chart-value`) beside a text colour; a `ChartCard`/`ChartFrame` source row renders at its footer size again. `SidebarInset` carries `min-w-0`, so a wide table or chart scrolls inside its card instead of pushing the page wider than the viewport.
  - **charts** — `ChartCard` and `ChartFrame` carry `min-w-0` as grid items (same overflow at phone width).
  - **cli** — `docs <Name>` resolves a re-exported name to its owner package (`MetricCard` → ui, `Text` → ui), accepts `<pkg>/<Name>`, prints "also exported from", and in a consumer project points at the installed `.d.ts` instead of a monorepo path. The props extractor follows barrel re-exports, merges declaration-merged interfaces and reads `forwardRef<El, Props>` generics — 200 more components record an API (HeatmapChart, ChartAnnotations, ChartTooltip, ToggleGroup, Toaster, Text, Heading …), and `LineChart` lists `annotations`. `create --title` names the sidebar brand slot; the generated CLAUDE.md points at the downloadable theme families instead of "two shipped themes". `map` classifies per (name, source library): a same-name export from another domain is a `gap` with a "name coincidence" note, shell/layout/chart-library elements have curated aliases, and the migration plan decides the theme in phase 1 and names the shell parts in phase 4.
  - **all packages** — internal peer dependencies are published as `^<version>` instead of an exact pin.

- 2be575f: The nav rail’s brand row in the `app-shell` and `workspace-shell` registry blocks is now a header band: it takes the shared `h-header` height and a bottom rule, so it lines up with the top bar beside it in every theme and at every density. It used to be content-sized (30px inside the sidebar header’s padding) next to a 56px top bar. Every `*-page` template built on `workspace-shell` gets the fix. If you copied either block, give the brand row `h-header shrink-0 items-center border-b border-sidebar-border px-3` and set the surrounding `SidebarHeader` to `gap-0 p-0`.

## 5.0.0

### Minor Changes

- 3951d51: A2UI — the generative-UI path — ships. `@elabs-ai/components-ai` gains `<A2uiSurface>`: an agent describes a screen as JSON (`{ "a2ui": "1", "root": node }` of catalog types), the surface validates it against the catalog and renders it with the real components; `on.<event>` bindings reach the host's `onAction`, streaming prefixes build up node by node, and a settled invalid surface reports every problem with its path. The shipped catalog (`uiCatalog`, 62 ui types + `Stack`/`Grid`) is generated from the manifest; apps extend it with `createA2uiCatalog`/`defineA2uiType`. `@elabs-ai/components-charts` exports its half (`CHARTS_A2UI_BINDINGS`, `CHARTS_A2UI_CATALOG_SCHEMA`: `AutoChart`, `ChartCard`, `MetricGrid`, `Sparkline`, `BulletChart`, `Gauge`). The CLI adds `brand-ui a2ui catalog | schema | validate | example`, the MCP server the `a2ui` tool, and the JSON Schema is published as `@elabs-ai/components-ai/a2ui/schema.json`. `CardHeader` now lays a `CardAction` out top-right (it rendered below the description before).
- a90c4c9: Agent retrieval, and a scaffolded app that builds on the first try. **`search`** (CLI + MCP) is now ranked and word-aware instead of a substring filter: `"date range picker"` finds `DateRangePicker`, constants (`DASHBOARD_SPEC_SCHEMA`) are listed as constants and never ahead of components, icons no longer lead a non-icon query, one-typo queries land, names from other libraries reach the part that does the job (`toast` → `Toaster`, `command palette` → `CommandDialog`, `stepper` → `Wizard`, `multiselect` → `Combobox`/`TagInput`/…; every target is checked against the manifest), and a miss returns the nearest components plus an explicit "do not invent an import" line (`nearest`/`guidance` in `--json`). Playbook and template matching is on word starts, so `"login form"` no longer routes to `process-explorer`. **`brand-ui mcp` over stdio** now answers from the manifest packed with the CLI when it runs outside the brand-ui monorepo — `npx -y @elabs-ai/components-cli mcp` in an app used to reply "No manifest." to `search`, `docs`, `chart_for` and `info`. **`chart-for`** reads data descriptions through five shared roles (measure, time, category, geography, part-to-whole) and prints them (`read as: …`), so `"revenue by month by region"` returns time-series candidates instead of one choropleth. **`docs --brief`** / MCP `docs { detail: "brief" }` is the small first read (DataTable: 29 KB → 6 KB). **`create`** pins every `@elabs-ai/*` dependency to the CLI's own release instead of `"latest"`, prints next steps in the caller's package manager (`npx` → npm), and every shipped template now passes `audit --strict` (a fresh dashboard app failed it on a placeholder e-mail). A standalone app also gets a `pnpm-workspace.yaml` and `.npmrc`, so it installs, runs and accepts `pnpm add` under pnpm 9, 10 and 11 — pnpm 11 used to exit 1 on install and before every `pnpm dev` because esbuild's install script was not approved. `llms.txt` drops the "internal apps" blurb, reports components per source module rather than every export (ui: 126, not 390) and labels `light`/`dark` as theme modes.
- 8018fa8: Smaller first reads for coding agents.
  - `create` writes a short `brand-ui-context.md`: the routine, then one name per component for the packages the app installs (3–6 KB, was 29 KB listing every package). The app's `CLAUDE.md` and `AGENTS.md` point at `brand-ui docs <Name> --brief` for a component's parts and props, show the npm form of each command beside the pnpm one, and no longer tell the agent to run `brand-ui context`, which only works inside the brand-ui repository.
  - `search` takes `--limit <n>` and `--offset <n>` (MCP `search`: `limit`, `offset`) to page through long component and type lists. A paged answer ends with the call for the next page (MCP: `nextOffset`). Without them the output is unchanged.
  - The stdio MCP server's startup line names all seven tools, `a2ui` included.
  - The Claude Code plugin's `brand-ui` skill is a short router (under 8 KB, was 44 KB). The agent-output contract, the chart guide and the component-selection table moved to reference files the agent loads when a task needs them, and its package list counts one per component, like the README and `llms.txt`.

- e52e84c: UI gains three new components: `SpecPlayground` is a live JSON spec editor that validates, renders, shows path/code/message errors that jump to the line, displays the last valid render when the spec is incomplete, offers an examples menu, and accepts a pluggable `editor` slot (Textarea by default); all strings are configurable via `labels`. `IntegrationMatrix` is a table of agent integration routes selectable by host, with copy and link actions for each. `InstallTabs` includes a package-install tab (`pnpm add …`, which switches by app archetype), a copy-own tab (registry block via `shadcn add`), one tab per agent host, and a prompt tab; all text is configurable. CLI: `createMcpHttpHandler` and the `llms` renderer accept a `siteRoutes` option (default `false`). With `siteRoutes: true`, story links point to `https://elabs-ai.com/storybook/?path=…` and the registry endpoint is `https://elabs-ai.com/r`; with it off (default), output is unchanged.
- 51f8113: New subpath: `@elabs-ai/components-charts/dashboard` (+ `/dashboard/test`, `/dashboard/schema.json`) — the dashboard SHEET surface: a spec-driven, drag-and-drop grid of tiles with selection, edit mode, an interaction graph and bookmarks. `DashboardProvider`/`DashboardSheet`/`DashboardTile` render a `DashboardSpec`; built-in tile kinds cover `kpi`/`metric`, `chart`, `filter`, `text`, `heading`, `image`, `button`, `divider`, `container` and `variable` (`builtInTiles`); `DashboardToolbar`, `DashboardSelectionBar`, `DashboardAssetPanel` and `DashboardPropertiesPanel` are the chrome; `DashboardInteractionsEditor` configures the emitter → consumer graph (`resolveInteractions`, `fromTileId` routing); `createLocalSelectionDriver`/`SelectionDriver` is the swappable selection engine for embedding in a larger BI host (worked examples: `dashboard/examples/engine-driver`, `dashboard/examples/qlik-object-tile`); `autoLayout` and `core/schema.ts` (JSON Schema at the `/dashboard/schema.json` export) round out authoring and validating a spec outside React. `@elabs-ai/components-charts/dashboard/test` is the engine-free test double.

  Three cross-package tile kinds ship as copy-own registry blocks, not package imports (`dashboard-reuse` keeps `data`/`ai`/`process` out of the subpath itself): `dashboard-tile-table` (`DataTable`), `dashboard-tile-chat` (`ChatShell`), `dashboard-tile-process-map` (`ProcessMap`), plus `dashboard-sheet-app` — the full template (nav shell + toolbar + selection bar + panels + sheet) as an installable block.

  `@elabs-ai/components-charts` (main barrel, used outside the sheet too): `ChartFrame`'s `chrome` prop (`"tile" | "bare"`), the shared `ChartInteractions` shape (`passive`/`active`/`select`/`edit`) and `ChartDensity` tiers, `hoverCategory` on the chart hover-link, and `MetricCard`'s `size` (`sm`/`md`/`lg`) and `sparkline` props (sized for a dashboard tile, useful anywhere a `MetricCard` renders small).

  `@elabs-ai/components-ui`: `FormSpec.sections` — grouped sections in a schema-driven form, used by every dashboard tile kind's `configForm` and reusable anywhere a `SchemaForm` renders.

  `@elabs-ai/components-cli`: `brand-ui dashboard-spec schema|validate|kinds|layout` — inspect the JSON Schema, validate a spec file, list registered tile kinds, or run the auto-layout engine from the command line, without a React runtime.

- 8e66936: Three new copy-own registry items, all built from custom React Flow nodes and edges on `@elabs-ai/components-flow`, and listed in the bundled manifest (`brand-ui search`, the MCP server):
  - **`data-model-viewer-01`** — an entity-relationship view of a database. Tables are custom nodes with a row per column (key, nullability and personal-data marks), foreign keys are custom edges with crow’s-foot end marks that meet each table at the row of the column they are about. A table list by schema with search and per-schema visibility, an all-columns / keys-only / names-only switch, auto-layout, and an inspector with columns, followable relations, indexes and a readable `CREATE TABLE`. It renders a plain `DataModel` object; two samples ship (an order-to-cash schema and a star schema).
  - **`agent-designer-01`** — a canvas for designing business agents. The flow (trigger, guardrail, agent, router, human approval, action) runs on solid arrows; under each agent hangs its equipment on square ports and dashed links: a model, skills, MCP servers with a switch per tool and “ask a person every time” on the tools that write, knowledge and memory. Searchable palette (drag, or click to equip the selected agent), an inspector form per node kind, design checks that point at the node they are about, a simulated test run that pauses at approvals, undo/redo and auto-layout. Three sample designs: support resolution, invoice processing, lead qualification. It edits plain data and calls no model.
  - **`agent-studio-page`** — the use-case template around the designer, in the workspace shell: every design with how it ran this week, the designer flush in the shell, the skill library and the MCP servers with “used by” derived from the designs, and the runs, where a failed run opens `agent-trace-waterfall-01`.

  `@elabs-ai/components-flow` also gains a `Flow/Custom Nodes` story set (stories only, no new exports): eight self-contained custom nodes — sectioned card, status states, labelled ports, node toolbar, editable fields, annotation, resizable, and the `footer` slot first — each following the three conventions `FlowNode` follows.

### Patch Changes

- 14349cd: **`docs --brief`** / MCP `docs { detail: "brief" }` is never longer than the full card. On a small component or a constant, the brief card plus its footer used to be bigger than the full entry (915 of 1,411 entries in the CLI). Those entries now return the full card. `DataTable` still drops from 29 KB to 6 KB. The default output is unchanged, byte for byte. The MCP `detail` description no longer claims "about a tenth of the tokens". **`chart-for`**: when a query reads as measure × time ("revenue by month by region"), a chart whose data shape names both ("measures over continuous time") earns half a point. As a result `LineChart` and `AreaChart` lead instead of a two-point `DumbbellChart` or a calendar `HeatmapChart`. Queries with no time role, or whose best answer is a specialist ("ticket volume by weekday by hour"), keep their order.
- dc7da86: `create` no longer prints its usage when the folder has the same name as the template, theme or title (`brand-ui create dashboard --template dashboard`). It now writes the app into that folder.
- 3a3b59a: Created apps download less and install cleanly. `ui`, `icons`, `ai`, `data`, `flow`, `maps`, `charts`, `marketing`, `viewer` and `terminal` now build one output file per source module (entry points, `exports` and type declarations are unchanged), so an app's bundler keeps only the components it imports: the `dashboard` template's first JavaScript download drops from 609 KB to 147 KB gzip. `@elabs-ai/components-charts` moves `@visx/brush` to 4.0.1-alpha.0 like the rest of visx, which ends the `ERESOLVE` peer warnings npm printed for React 19 apps. `brand-ui create` writes the app's CI workflow for the package manager that ran it: `npm ci` for an app created with `npx`, otherwise `pnpm/action-setup` pinned to the pnpm major that created it (the old workflow failed for npm apps, and for pnpm apps without a `packageManager` field). The app's CLAUDE.md lists that package manager's commands and says to commit the lockfile, and `create --install` under pnpm now installs with pnpm (it picked npm).

## 4.2.0

No changes in this release.
