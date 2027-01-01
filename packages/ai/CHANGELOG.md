# @elabs-ai/components-ai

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
