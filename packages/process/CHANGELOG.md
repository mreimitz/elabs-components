# @elabs-ai/components-process

## 6.5.0

### Minor Changes

- 170c407: An object-centric `ProcessMap layoutEngine="elk"` draws one ELK route per object type, each around the activities and with room for its own count. Before, its lines were curves that could run behind an activity and lose their count there. The dagre default does not change.
  - `layoutFlowElk` takes `edgeEndOffset` to attach parallel edges side by side instead of all on the handle dot.

- 7ce5d6f: `ProcessCompare` shows what changed between two runs without relying on colour, and its two maps move together.
  - Superimposed, transitions are now marked as common, only in A or only in B, as activities already were. Each state has a glyph, an activity outline (solid, dashed, dotted) and a transition line (plain, hollow, beaded), plus `data-diff-state`. The words are in every accessible name and in a Comparison column of the table view.
  - Activities and transitions both runs have print their change, such as "+180%", measured in the metric on the map.
  - An activity's title no longer ends in its state ("Check invoice · common"). One-sided activities print "Before only" beside their number instead.
  - Side by side, panning or zooming one map moves the other the same way, and "Fit view" fits both. This is on by default; `syncViewports={false}` restores two independent maps.
  - A superimposed map no longer collapses to nothing in a parent without a fixed height, and the maps in a comparison drop the minimap, which covered half of them.
  - In a narrow panel the two maps stack, whatever the width of the screen.
  - `layoutEngine="elk"` is passed on to the maps and keeps every label clear of the activities.
  - `ProcessMap` takes an optional `comparison` to draw the same marks. Without it the map is unchanged.

### Patch Changes

- 6bbb3e5: Editor and process are now built one file per module, so an app's bundler keeps only what it imports: `CodeEditor` no longer brings Milkdown, and `MarkdownPreview` no longer brings Monaco. The entry points and the exports map are unchanged, so there is nothing to migrate.

  The markdown preview loads Shiki and KaTeX on first use. Code blocks show unhighlighted text until the highlighter arrives. Math shows its TeX source as plain text until KaTeX arrives; on a server-rendered page that means one layout shift at hydration. If either one cannot be downloaded, the plain text stays and the next code block or formula to mount tries again. The KaTeX stylesheet is still yours to import (`katex/dist/katex.min.css`).

  The editor package now declares its stylesheets as side effects, so webpack and Next.js production builds keep them.

- 20a0b15: `ProcessMap` speaks the language of its `LocaleProvider` in three more places: the Role and Shape cells of `tableView`, and the accessible names of the nodes and edges on the canvas.
  - The new messages are `process.map.role*`, `process.map.shape*`, `process.map.activityName*`, `process.map.transitionName*`, `process.map.nameMetric`, `process.map.nameRework`, `process.map.nameSelected` and `process.map.nameExcluded`. Until you translate them they read in English, as before.
  - `activityRole()` and `transitionShape()` still answer in English.
  - `activityAriaLabel()`, `transitionAriaLabel()` and `buildProcessMapModel()` take an optional `t` from `useLocale()`. Without it they answer in English.
  - An activity that repeated once now reads "1 repeated execution", not "1 repeated executions".

- Updated dependencies [7ef3fe5]
- Updated dependencies [e95336b]
- Updated dependencies [8e81f1c]
- Updated dependencies [16c31c3]
- Updated dependencies [5fe386f]
- Updated dependencies [a1cf387]
- Updated dependencies [54a7776]
- Updated dependencies [3d0e6d7]
- Updated dependencies [bcb36a5]
- Updated dependencies [4a9da68]
- Updated dependencies [88de0cb]
- Updated dependencies [42db7b2]
- Updated dependencies [0282364]
- Updated dependencies [e1ef5ec]
- Updated dependencies [4c63969]
- Updated dependencies [9d284f6]
- Updated dependencies [e12e7af]
- Updated dependencies [f6d2386]
- Updated dependencies [a217d28]
- Updated dependencies [d0c6f68]
- Updated dependencies [7afa9db]
- Updated dependencies [11a39c9]
- Updated dependencies [f81c7aa]
- Updated dependencies [061bc16]
- Updated dependencies [d87c24e]
- Updated dependencies [21e9a17]
- Updated dependencies [170c407]
- Updated dependencies [279039f]
- Updated dependencies [ba4d140]
- Updated dependencies [a1cfed7]
- Updated dependencies [40de706]
- Updated dependencies [14eec2d]
- Updated dependencies [2c6d018]
- Updated dependencies [7ce5d6f]
- Updated dependencies [20a0b15]
- Updated dependencies [6f0ab67]
- Updated dependencies [9c0e3d8]
- Updated dependencies [9c0aecc]
- Updated dependencies [6072036]
- Updated dependencies [9537532]
- Updated dependencies [188702b]
- Updated dependencies [018251d]
- Updated dependencies [accf081]
- Updated dependencies [be476b9]
- Updated dependencies [f6d2386]
- Updated dependencies [755d98f]
- Updated dependencies [cc03776]
- Updated dependencies [b88829d]
- Updated dependencies [d0285e8]
- Updated dependencies [6de1a44]
- Updated dependencies [3e45849]
- Updated dependencies [a3bdbdd]
- Updated dependencies [c993759]
  - @elabs-ai/components-ui@6.5.0
  - @elabs-ai/components-charts@6.5.0
  - @elabs-ai/components-data@6.5.0
  - @elabs-ai/components-tokens@6.5.0
  - @elabs-ai/components-flow@6.5.0

## 6.4.0

### Patch Changes

- Updated dependencies [585b07f]
- Updated dependencies [1aae895]
  - @elabs-ai/components-charts@6.4.0
  - @elabs-ai/components-data@6.4.0
  - @elabs-ai/components-flow@6.4.0
  - @elabs-ai/components-tokens@6.4.0
  - @elabs-ai/components-ui@6.4.0

## 6.3.0

### Minor Changes

- 97c358f: `ProcessMap layoutEngine="elk"` draws the edges the way ELK routed them: orthogonal, around the activities, with room kept for every count. Before, ELK placed the activities but the edges were still the default curves. The dagre default does not change. An object-centric map keeps its curves.
  - `layoutFlowElk` returns `edgeRoutes`, the route of every edge by edge id. Put one in an edge's `data.route` and `FlowWeightedEdge` or `FlowSelfLoopEdge` draws the line, label, tokens and hit area along it. When a node is dragged away, its edges go back to their usual path.
  - `layoutFlowElk` takes `edgeLabelSize` to keep room for a label on every edge.
  - ELK now finds the same backward edges as dagre, whatever order the nodes come in. Before, a map could start in its middle and dash its first transition.
  - ELK attaches edges to the handle dots and keeps a wider gap between edges and nodes, so its node positions differ from before.

### Patch Changes

- 98d3ba9: `PerformanceSpectrum` repaints when a case in the middle of a row changes. Before, it repainted only when the number of cases, the first start or the last end changed.
- Updated dependencies [481210a]
- Updated dependencies [46d4da4]
- Updated dependencies [00918c5]
- Updated dependencies [a2d694b]
- Updated dependencies [2e243d4]
- Updated dependencies [65ef410]
- Updated dependencies [97c358f]
- Updated dependencies [3d98516]
- Updated dependencies [36528af]
- Updated dependencies [f871031]
- Updated dependencies [98d3ba9]
- Updated dependencies [3214045]
- Updated dependencies [9ca43dc]
- Updated dependencies [cc349cd]
- Updated dependencies [8469dcd]
- Updated dependencies [2ede10b]
  - @elabs-ai/components-ui@6.3.0
  - @elabs-ai/components-charts@6.3.0
  - @elabs-ai/components-flow@6.3.0
  - @elabs-ai/components-tokens@6.3.0
  - @elabs-ai/components-data@6.3.0

## 6.2.0

### Patch Changes

- Updated dependencies [697f925]
- Updated dependencies [f1fcf93]
- Updated dependencies [a1c7b56]
- Updated dependencies [4961fbc]
- Updated dependencies [01d9e8b]
- Updated dependencies [caac6e2]
- Updated dependencies [bcd7b35]
- Updated dependencies [de6f3ce]
- Updated dependencies [6577c5e]
- Updated dependencies [d079283]
- Updated dependencies [a8cee43]
- Updated dependencies [ec23bb4]
- Updated dependencies [90ff67b]
- Updated dependencies [1684d92]
- Updated dependencies [895ad9f]
- Updated dependencies [b02e1c5]
- Updated dependencies [9065534]
- Updated dependencies [86fa956]
- Updated dependencies [ec22f12]
- Updated dependencies [36d8f7f]
- Updated dependencies [bebde07]
- Updated dependencies [f342a51]
- Updated dependencies [c7a6ee4]
- Updated dependencies [19687da]
- Updated dependencies [d438592]
- Updated dependencies [bae4455]
  - @elabs-ai/components-charts@6.2.0
  - @elabs-ai/components-ui@6.2.0
  - @elabs-ai/components-data@6.2.0
  - @elabs-ai/components-tokens@6.2.0
  - @elabs-ai/components-flow@6.2.0

## 6.1.0

### Patch Changes

- Updated dependencies [075db21]
  - @elabs-ai/components-charts@6.1.0
  - @elabs-ai/components-data@6.1.0
  - @elabs-ai/components-flow@6.1.0
  - @elabs-ai/components-tokens@6.1.0
  - @elabs-ai/components-ui@6.1.0

## 6.0.0

### Patch Changes

- Updated dependencies [806d476]
- Updated dependencies [4ead512]
- Updated dependencies [879bca9]
- Updated dependencies [1e45137]
- Updated dependencies [382acd3]
- Updated dependencies [6885bfe]
- Updated dependencies [8cdcd91]
- Updated dependencies [523cb20]
- Updated dependencies [1f69091]
- Updated dependencies [7e18ba1]
- Updated dependencies [0e6bc36]
- Updated dependencies [a3833db]
- Updated dependencies [8930045]
- Updated dependencies [382acd3]
- Updated dependencies [71004b1]
- Updated dependencies [75f62c2]
- Updated dependencies [a9f4532]
- Updated dependencies [ad31773]
- Updated dependencies [26cef85]
- Updated dependencies [9525e41]
- Updated dependencies [117f9cf]
- Updated dependencies [e0d9da9]
- Updated dependencies [1a4e499]
- Updated dependencies [ab266a2]
- Updated dependencies [67db2cd]
- Updated dependencies [ae26cf6]
- Updated dependencies [a2ac71c]
- Updated dependencies [6f45a14]
- Updated dependencies [d72c650]
- Updated dependencies [aab37a5]
- Updated dependencies [fcb884f]
- Updated dependencies [1b29a1c]
- Updated dependencies [8f34fc8]
- Updated dependencies [4e98497]
- Updated dependencies [3ad62fe]
- Updated dependencies [9a200ab]
- Updated dependencies [6e54152]
- Updated dependencies [fd51c5a]
- Updated dependencies [edb95d8]
- Updated dependencies [dbcc5a8]
- Updated dependencies [13161b8]
- Updated dependencies [15d5023]
- Updated dependencies [4e1790b]
- Updated dependencies [c29339e]
- Updated dependencies [81e84ca]
- Updated dependencies [17dec10]
- Updated dependencies [30b1cc9]
- Updated dependencies [13e6983]
- Updated dependencies [b4b1840]
- Updated dependencies [382acd3]
- Updated dependencies [fb6a14e]
- Updated dependencies [db4422d]
- Updated dependencies [d3acf28]
- Updated dependencies [46e4426]
- Updated dependencies [d20ae5c]
- Updated dependencies [ad08d51]
- Updated dependencies [c6811dc]
- Updated dependencies [b6e4bbe]
- Updated dependencies [87a460a]
- Updated dependencies [21945f3]
- Updated dependencies [e5ef268]
- Updated dependencies [d615f80]
- Updated dependencies [65277c8]
- Updated dependencies [59c241f]
- Updated dependencies [2951367]
- Updated dependencies [7737be6]
- Updated dependencies [75bc975]
- Updated dependencies [6f74a30]
- Updated dependencies [fcb884f]
- Updated dependencies [3dcc396]
- Updated dependencies [12955fb]
- Updated dependencies [5c8f488]
- Updated dependencies [e667eb2]
- Updated dependencies [f4eee30]
  - @elabs-ai/components-charts@6.0.0
  - @elabs-ai/components-data@6.0.0
  - @elabs-ai/components-ui@6.0.0
  - @elabs-ai/components-tokens@6.0.0
  - @elabs-ai/components-flow@6.0.0

## 5.5.0

### Patch Changes

- Updated dependencies [6825d53]
- Updated dependencies [c3a1454]
- Updated dependencies [2935b04]
- Updated dependencies [52ab89f]
- Updated dependencies [74fa5b4]
- Updated dependencies [597f05b]
- Updated dependencies [92b8935]
- Updated dependencies [0f409ef]
- Updated dependencies [10d4802]
- Updated dependencies [d0a075d]
- Updated dependencies [d0a075d]
- Updated dependencies [da74254]
- Updated dependencies [144375d]
- Updated dependencies [a619db9]
  - @elabs-ai/components-charts@5.5.0
  - @elabs-ai/components-data@5.5.0
  - @elabs-ai/components-ui@5.5.0
  - @elabs-ai/components-flow@5.5.0
  - @elabs-ai/components-tokens@5.5.0

## 5.4.0

### Patch Changes

- Updated dependencies [9476064]
- Updated dependencies [40ee152]
- Updated dependencies [28f73f0]
- Updated dependencies [be8ddcf]
- Updated dependencies [28f73f0]
- Updated dependencies [81f1c61]
- Updated dependencies [be8ddcf]
- Updated dependencies [28f73f0]
- Updated dependencies [be8ddcf]
- Updated dependencies [759439f]
- Updated dependencies [8c7d180]
- Updated dependencies [cb0a0d9]
  - @elabs-ai/components-charts@5.4.0
  - @elabs-ai/components-ui@5.4.0
  - @elabs-ai/components-data@5.4.0
  - @elabs-ai/components-flow@5.4.0
  - @elabs-ai/components-tokens@5.4.0

## 5.3.1

### Patch Changes

- @elabs-ai/components-charts@5.3.1
  - @elabs-ai/components-data@5.3.1
  - @elabs-ai/components-flow@5.3.1
  - @elabs-ai/components-tokens@5.3.1
  - @elabs-ai/components-ui@5.3.1

## 5.3.0

### Patch Changes

- Updated dependencies [066fa5b]
  - @elabs-ai/components-charts@5.3.0
  - @elabs-ai/components-data@5.3.0
  - @elabs-ai/components-flow@5.3.0
  - @elabs-ai/components-tokens@5.3.0
  - @elabs-ai/components-ui@5.3.0

## 5.2.0

### Patch Changes

- Updated dependencies [04be140]
- Updated dependencies [71aa69e]
- Updated dependencies [3ac9678]
  - @elabs-ai/components-charts@5.2.0
  - @elabs-ai/components-ui@5.2.0
  - @elabs-ai/components-data@5.2.0
  - @elabs-ai/components-flow@5.2.0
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
- Updated dependencies [2be575f]
- Updated dependencies [b45250c]
  - @elabs-ai/components-ui@5.1.0
  - @elabs-ai/components-tokens@5.1.0
  - @elabs-ai/components-charts@5.1.0
  - @elabs-ai/components-data@5.1.0
  - @elabs-ai/components-flow@5.1.0

## 5.0.0

### Minor Changes

- 88f57c2: `@elabs-ai/components-process` — the process-mining surface — in full. `ProcessMap` draws a directly-follows graph (activities as nodes, transitions as edges, both painted from one metric choice, plus an accessible `tableView` table twin) and now also an object-centric mode over `discoverObjectCentricGraph`; `VariantExplorer`, `CaseTable` and `CaseTimeline` cover variant ranking and case drill-down; `DottedChart` and `PerformanceSpectrum` cover throughput and duration; `ConformanceOverlay`, `ViolationList` and `HappyPathEditor` cover token-replay conformance; `ProcessCompare` diffs two graphs and `ProcessReplay` animates a token replay over the map. `AbstractionControls`, `MetricLayerSwitch`, `ProcessKpiStrip`, `ProcessFilterBar` and the `useProcessExplorer` hook coordinate one shared state across a whole screen. `/core` ships a framework-free event-log model plus `fromXes` (IEEE 1849) and `fromOcel` (OCEL 2.0) log adapters.

### Patch Changes

- 94f1e0e: Accessibility fixes behind the blocking axe gate, across the screens the generative-surface merge brought in. `AccordionTrigger` gains `headingLevel` (2–6, default 3): Radix hardcodes its header as an `h3`, which skips a level whenever an accordion sits directly under the page heading. An outline `Button` now pins its own `text-foreground`, so it stays legible on a coloured band instead of inheriting that band's ink against its own `bg-background` plate (1.06:1 before). `ProcessKpiStrip`'s inline ribbon keeps its label/value pairs one element deep inside the list, with the trend inside the value, so the definition list is well-formed. Faint ANSI output (SGR 2) moves from 0.5 to 0.7 opacity — 4.2:1 was under AA on the terminal surface.

  Registry blocks: section headings under a page title are `h2` (office insight feed, trace waterfall, score explanation, dependency web, project cards, kanban board, product detail, run review), a `Select` inside a field carries its label as an accessible name (contact, profile, market desk), a tooltip'd toolbar toggle self-provides its tooltip provider (process explorer), the cart total rule is a border instead of a separator inside the list, and marketing copy on a coloured plate, faded wordmarks and team roles use ink rungs that reach 4.5:1.

- Updated dependencies [3951d51]
- Updated dependencies [5646c7f]
- Updated dependencies [779c040]
- Updated dependencies [f0155e5]
- Updated dependencies [2dea325]
- Updated dependencies [12419fb]
- Updated dependencies [015b988]
- Updated dependencies [7e404da]
- Updated dependencies [7804b51]
- Updated dependencies [80cf5b7]
- Updated dependencies [1163db2]
- Updated dependencies [6e6ae19]
- Updated dependencies [431e9a2]
- Updated dependencies [fc40636]
- Updated dependencies [817dd16]
- Updated dependencies [e52e84c]
- Updated dependencies [dbee30e]
- Updated dependencies [ca1a674]
- Updated dependencies [c1e6226]
- Updated dependencies [f024c7a]
- Updated dependencies [4386ae3]
- Updated dependencies [ced122c]
- Updated dependencies [88f57c2]
- Updated dependencies [51f8113]
- Updated dependencies [b5bdea7]
- Updated dependencies [819d41e]
- Updated dependencies [8a807dc]
- Updated dependencies [3429c5c]
- Updated dependencies [c068bf4]
- Updated dependencies [f838188]
- Updated dependencies [ecabd9b]
- Updated dependencies [5c6c306]
- Updated dependencies [164f0e2]
- Updated dependencies [7aeed5b]
- Updated dependencies [14374e6]
- Updated dependencies [649438d]
- Updated dependencies [6d94753]
- Updated dependencies [a24a038]
- Updated dependencies [a2aff19]
- Updated dependencies [5be893d]
- Updated dependencies [c2d1a19]
- Updated dependencies [87e58d7]
- Updated dependencies [6565b53]
- Updated dependencies [7c3815d]
- Updated dependencies [3a3b59a]
- Updated dependencies [a514030]
- Updated dependencies [4e07999]
- Updated dependencies [94f1e0e]
- Updated dependencies [18f063e]
- Updated dependencies [6271b00]
- Updated dependencies [c3a8948]
  - @elabs-ai/components-charts@5.0.0
  - @elabs-ai/components-ui@5.0.0
  - @elabs-ai/components-tokens@5.0.0
  - @elabs-ai/components-data@5.0.0
  - @elabs-ai/components-flow@5.0.0

## 4.2.0

### Patch Changes

- Updated dependencies [a3a69f7]
  - @elabs-ai/components-ui@4.2.0
  - @elabs-ai/components-data@4.2.0
  - @elabs-ai/components-charts@4.2.0
  - @elabs-ai/components-tokens@4.2.0
  - @elabs-ai/components-flow@4.2.0
