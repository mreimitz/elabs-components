# @elabs-ai/components-editor

## 6.5.0

### Patch Changes

- 40d4bc2: `MarkdownEditor` no longer drops a `:::` directive that holds raw HTML when it loads a document. The HTML is shown as its source, as it is outside a directive, and kept when saving. The same goes for a footnote that holds raw HTML and for an empty paragraph inside a directive. A directive whose content the editor cannot build keeps its source text and shows the "unknown block" alert.

  A directive that nobody edited keeps its text, but Windows line endings in it become `\n`, like in the rest of the saved document.

- 4d503a5: `MarkdownEditor` and the visual mode of `MarkdownWorkspace` no longer lose text the editor has no control for. The words after the language of a code fence (` ```js title="x" `), an inline `<br>` and link definitions that nothing uses are saved as they were written. A `<br>` is now shown as a line break, and such a definition as its source text.

  Frontmatter is no longer shown in the visual editor as a rule and a heading, and typing at the start of the file cannot break it. `MarkdownEditor` used to rewrite it on every save; it is now kept as it was.

- 6bbb3e5: Editor and process are now built one file per module, so an app's bundler keeps only what it imports: `CodeEditor` no longer brings Milkdown, and `MarkdownPreview` no longer brings Monaco. The entry points and the exports map are unchanged, so there is nothing to migrate.

  The markdown preview loads Shiki and KaTeX on first use. Code blocks show unhighlighted text until the highlighter arrives. Math shows its TeX source as plain text until KaTeX arrives; on a server-rendered page that means one layout shift at hydration. If either one cannot be downloaded, the plain text stays and the next code block or formula to mount tries again. The KaTeX stylesheet is still yours to import (`katex/dist/katex.min.css`).

  The editor package now declares its stylesheets as side effects, so webpack and Next.js production builds keep them.

- a2e57ef: Saving an iteration template right after typing no longer loses the last words.

  In `IterationTemplateDialog` and `IterationBuilderDialog`, the WYSIWYG editor reports an edit up to
  200 ms late. Save now asks it for the newest text first.

- 6b53219: `MarkdownWorkspace` and `MarkdownEditor`: switching to another file (a new `value` and `onChange`) right after typing no longer saves the first file's text over the second. The edit goes to the `onChange` that came with the first file. `MarkdownEditor` used to drop it.
- b64ba96: `MarkdownWorkspace`: an edit made in the first moments of the WYSIWYG mode, or right before leaving it, now reaches `onChange`; the latter also holds for unmounting `MarkdownEditor`. A new `value` set from outside while the WYSIWYG mode is open is now loaded into the editor; before, it stayed off screen and the next edit replaced it with the old document. Text typed right before such a value arrives is sent to `onChange` first. A host that only trims or reformats what `onChange` gave it does not move the caret.
- 72b1cab: `MarkdownWorkspace`: an edit in the WYSIWYG mode no longer deletes or repeats other text. This happened in files with Windows line endings and in files without blank lines between a heading, a paragraph and a list. Blocks you did not touch keep their original bytes, an edited block is written with the file's own line endings, and a byte order mark stays. Text the editor cannot show (link definitions, or a directive it fails to load) stays in the file; when the block around it is edited or removed, it moves right behind that block.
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

## 6.4.0

### Patch Changes

- @elabs-ai/components-tokens@6.4.0
  - @elabs-ai/components-ui@6.4.0

## 6.3.0

### Patch Changes

- 3939ea5: The source editor's slash menu stays inside the window: it opens above the caret line when there is no room below, limits its height and scrolls when neither side fits, and no longer runs past the right edge.
- 7150b0c: Keyboard and touch users can now see and hit the remove and queue action buttons. Small close,
  menu, marker and inline text targets have a 24 px hit area, and completed, upcoming and internal
  text is no longer alpha-dimmed. Past transcription words now use full text ink. The queue item action button is now 24px (was 20px), so a row holding it can be slightly taller, and transcription words and stack-trace file links show the focus ring.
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

## 6.2.0

### Minor Changes

- ec937c0: `MarkdownEditor` and `MarkdownWorkspace` take `directiveViews`: your own React views for markdown directives in the WYSIWYG editor, by name. A view gets the directive's `attributes`, `label` and editable `children`, and changes it with `updateAttributes`. Names without a view keep the built-in view or the "unknown block" alert.

  The WYSIWYG editor now writes a `:::` or `::` directive that nobody edited back exactly as it was, including quoting and attribute order, and no longer drops the `[label]` of a leaf directive.

- 878bd7d: Markdown headings can carry an explicit id: `## Costs {#budget}`. The id stays the same when the heading is renamed, so links to it keep working. The outline, `MarkdownPreview`, its table of contents and `scrollToHeading` all use it, and the `{#budget}` text is not shown. The WYSIWYG editor keeps the id while the heading text or level is edited. Headings without an id keep their slug.

  To show a heading that literally ends in `{#word}`, escape it (`\{#word}`) or put it in a code span. The WYSIWYG editor does not keep that escape: after a save there, `\{#word}` is an id.

- 3165ea6: `MarkdownWorkspace` takes `extensions`, `resolveWikilink` and `resolveTransclusion` and passes them to the preview in split mode, so custom directives, wikilinks and embeds render there as they do in `MarkdownPreview`.
- 4a36dcc: Add the opt-in `@elabs-ai/components-editor/monaco-environment-url` import, which starts Monaco's web workers in Next.js and webpack apps (`./monaco-environment` stays the Vite one). An app that already sets `MonacoEnvironment.getWorker` or `getWorkerUrl` keeps its own.

### Patch Changes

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

## 6.1.0

### Patch Changes

- @elabs-ai/components-tokens@6.1.0
  - @elabs-ai/components-ui@6.1.0

## 6.0.0

### Patch Changes

- 01835d4: Cancel the diff editor's owned view model before releasing its text models, preventing pending diff work from failing during rapid preview closure.
- 52a8452: `CodeEditor` now hides Monaco's `iPadShowKeyboard` touch-keyboard proxy `<textarea>` from the accessibility tree (`aria-hidden` + `tabindex="-1"`) instead of leaving it exposed with no accessible name, fixing a critical axe `label` violation on every touch-device visitor.

  The Monaco theme bridge's inactive line-number color now clears 4.5:1 AA contrast against the editor background in every theme (previously ~2.5:1 in light, ~3.4:1 in dark at a flat 60%-alpha `muted-foreground`), so leaving line numbers on no longer fails text contrast.

  The dimmed final-line-number color (`editorLineNumber.dimmedForeground`, used whenever a file ends in a newline under Monaco's `renderFinalNewline: "dimmed"` default) now reuses that same AA-clamped color instead of Monaco's unset-key fallback, which re-dimmed it by another 40% alpha and dropped it back under 4.5:1.

- fb6a14e: The Pages templates now stand on real components instead of hand-rolled markup.
  - **`SiteShell`** (new, `Layout/SiteShell`): the website counterpart to `AppShell` — skip link, `SiteShellHeader` (sticky by default; `asChild` for a navbar that renders its own `<header>`), `SiteShellMain` (the skip target) and `SiteShellFooter`. The `site-frame` block is built on it, so every page template gets a pinned header.
  - **`TableOfContents`** + **`useScrollSpy`** (new, `Navigation/TableOfContents`): the “On this page” list. Follows the reader’s scroll position (last heading past the reading line; last entry once the document is scrolled to its end), one accent marker that slides between entries, smooth-scroll on click with the hash updated and focus handed to the section; `activeId` for a controlled list, `title={null}` to drop the eyebrow, `offset` to match your sticky chrome. Localized via `ui.tableOfContents.title`.
  - **`Timeline`** grows a `variant="plain"` (a chronology with no status vocabulary; `current` marks the step you are on, `aria-current="step"`), an `orientation` (`vertical` | `horizontal` | `responsive` — horizontal once the container passes `@3xl`), a `label` slot (a date, a version) that becomes a left column from `@2xl` (`--timeline-label-width`), and per-item `nodeSize` / `node` for a custom marker. The root and items now carry `data-slot="timeline"` / `timeline-item`. The `about-story-01` milestones and the `changelog-01` release rail are built on it.
  - **`Tabs`** grows a `variant="rail"` for `TabsList` / `TabsTrigger`: a vertical list of full-width triggers with an accent rail on the active one, for feature tabs and settings-style side navigation (`orientation="vertical"` on the root). Used by `marketing-features-03`.
  - **`Avatar`**: new `AvatarGroup` (overlapping stack with an overflow count), `AvatarFallback` takes a `name` and derives the initials, and `initialsOf()` is exported so consumers stop writing their own.
  - **`Carousel`**: new `CarouselDots` (localized via `ui.carousel.dots` / `ui.carousel.goToSlide`) and `useCarouselPosition()` for a custom position indicator.
  - **`TagInput`**: `normalize`, `addOnBlur`, `renderTag`, `tagVariant`, `inputMode` and `aria-describedby` pass-through, so an email list can validate and tint each address.
  - `NavUser` uses `AvatarFallback name` instead of its own initials rule.
  - **`@elabs-ai/components-marketing`**: `LogoStrip` grows `layout="marquee"` (`marqueeSeconds`, pauses on hover/focus and under reduced motion, play/pause control with `labels`) and `muted` for greyscale logos; `lucide-react` is now a dependency of the package.
  - `@elabs-ai/components-editor`: the markdown-outline TOC is now `MarkdownTableOfContents`; `TableOfContents` stays as a deprecated alias so nothing breaks.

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

## 5.5.0

### Minor Changes

- 5cb8992: `DiffEditor` takes an `ariaLabel` prop that names both sides' focusable surfaces (" (original)" / " (modified)"). Monaco re-derives each side's name from the changed options on every diff-level `updateOptions`, blanking both when `originalAriaLabel`/`modifiedAriaLabel` are missing — the component now re-sends them with every update it makes.

### Patch Changes

- Updated dependencies [d0a075d]
- Updated dependencies [d0a075d]
- Updated dependencies [144375d]
  - @elabs-ai/components-ui@5.5.0
  - @elabs-ai/components-tokens@5.5.0

## 5.4.0

### Patch Changes

- Updated dependencies [be8ddcf]
  - @elabs-ai/components-ui@5.4.0
  - @elabs-ai/components-tokens@5.4.0

## 5.3.1

### Patch Changes

- @elabs-ai/components-tokens@5.3.1
  - @elabs-ai/components-ui@5.3.1

## 5.3.0

### Patch Changes

- @elabs-ai/components-tokens@5.3.0
  - @elabs-ai/components-ui@5.3.0

## 5.2.0

### Patch Changes

- 04be140: Dashboard pack rebuild — the sheet editor now behaves like a BI authoring surface.
  - Engine: `fit` placement pushes neighbours to the nearest free cells (biased away from the drag), swaps a same-size neighbour, and grows an `extendable` sheet without shrinking its cells; new `TileLayout.static` locks a tile (never moved, never pushed, an obstacle for compaction).
  - Edit layer: the dragged tile follows the pointer 1:1 and a resize edge follows the cursor while a dashed ghost shows the snapped cell; dotted cell grid (`ui.showGrid`); corner/edge grips centred on the tile edge; size badge only during a gesture; lock badge; handles on single selections only; align toolbar flips inside the selection when there is no room above.
  - Chrome: rebuilt `DashboardToolbar` (segmented View/Edit, undo/redo, Add, Grid with Show-grid switch and live density summary, Layout menu with Tidy up / Select all / selection actions / layout target, save state, Assets and Properties toggles, Export, shortcuts; new `features.layout|panels|export`), edit-mode tile hover chrome (Duplicate · Delete · ⋮ → full context menu with icons, shortcut hints, Properties, Lock), `DashboardSelectionBar` empty state and right-aligned actions, `DashboardAssetPanel` rows with icon + description and a full-height list, `DashboardPropertiesPanel` Layout section (column/row/width/height, lock), empty-sheet state.
  - Tiles: `DashboardTileKind.description`, `capabilities.padding`, `capabilities.surface: "plain"` (heading, divider); built-ins ship icons and descriptions; metric tiles show the number on two-row tiles; untitled tiles get a muted placeholder title in edit mode.
  - `ChartFrame chrome="tile"` floats the menu over the top-end corner when a frame has no header content instead of spending a header row on it.
  - `ui/Toolbar`: `ToolbarSeparator` was rendered as a horizontal dash inside horizontal toolbars (Radix flips the separator's orientation); fixed.
  - Filter tile: hierarchies — `levels` (2–6 fields, `rows` → Country → Region → City) or a `parentChild` table (org chart, bill of materials) render as a tri-state tree (`selected | associated | excluded` per node, counts, match-highlighting search that auto-expands, Expand all / Collapse all, `expandLevel`, `leafOnly`, `selectWithChildren`, `dense`); `confirm` turns clicks into a pending session with Confirm/Cancel; under 100 px tall (`xs`) the tile collapses to a bar that opens the full list in a popover. `filter-tree.ts` (`buildLevelTree`, `buildParentChildTree`, `filterTree`, `expandedToLevel`, `descendantsOf`) is exported. `useDashboardContext` is exported from `/dashboard`.
  - `ui/Tree`: `expandOn="row" | "chevron"` — `"chevron"` makes a row click select only, so a branch value is selectable in its own right (expanding stays on the chevron and ArrowRight/ArrowLeft).
  - `editor/MarkdownEditor`: inline `word:Word` text (a `${{msr:id:Title}}` placeholder, a ratio, an emoji shortcode) no longer crashes the editor or serializes as `word\:Word` — only the block directive forms (`::leaf`, `:::container`) are parsed; `insertAtCursor` with a one-line fragment now lands inline at the caret instead of as a new block.
  - Registry: new `dashboard-tile-markdown` block — a `DashboardTileKind` rendering GFM markdown (`MarkdownView`) and editing it in a full-screen rail + `MarkdownEditor` + live-preview dialog with `${{variables.x}}`, `${{selection.Field}}`, `${{selection.count('Field')}}`, `${{=expression}}` and `${{msr:ID:Title}}`/`${{dim:ID:Title}}` placeholders resolved locally or through `host.markdown.evaluate`; `dashboard-sheet-app` registers it as its `text` tile.

- Updated dependencies [04be140]
- Updated dependencies [71aa69e]
- Updated dependencies [3ac9678]
  - @elabs-ai/components-ui@5.2.0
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

## 5.0.0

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
