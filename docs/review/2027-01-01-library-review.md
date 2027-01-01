# Library review and uplift plan — 2027-01-01

A whole-library review from six angles, three research passes on the surrounding market, and the plan that follows from them. The plan's items live in `roadmap/library-uplift/` (RM-206 … RM-261).

How to read this: §1 is the summary. §2–§7 are the six reviews, each with its score and findings. §8 is the dependency check, §9 the shadcn and market research. §10 lists what was not verified. Findings carry file paths and line numbers as they stood on `main` at `443742cc`; re-check a line number before relying on it.

## 1. Summary

| Area          | Score | Verdict                                                                                     | Target |
| ------------- | ----- | ------------------------------------------------------------------------------------------- | ------ |
| Coverage      | 9     | 1,189 component exports, 245 registry blocks; data grid, charts and chat ahead of the field | 9+     |
| Code quality  | 7.5   | Strict types and clean effects; real bugs in form controls that the tests miss              | 9      |
| Performance   | 7     | Deliberate packaging; two packages and the website lag; no library size budget              | 9      |
| Accessibility | 7     | Strong focus ring and live regions; faint control borders, no high-contrast mode            | 8.5    |
| Motion        | 7     | Near-total token discipline; what a user feels is stock fade and zoom                       | 9      |
| Visual design | 7     | Token system is state of the art; the rendered result is “very good 2024”                   | 9      |

Two maintainer decisions taken on 2027-01-01 shape the plan:

1. **Form-control outlines stay faint by default.** A high-contrast setting carries the strong outline (RM-221). Consequence: accessibility lands near 8.5, because the default stays under the 3:1 the standard asks for.
2. **Mixed foundation.** Existing components stay on Radix. New components may build on Base UI or React Aria where that layer already solves the hard part (RM-206 records it as an ADR).

No wholesale shadcn update is needed. The library already has nearly every component shadcn added through October 2026. It is behind on plumbing: dependency versions, the unified Radix package, the MCP protocol revision and registry discoverability.

## 2. Coverage — 9

Counts come from `brand-ui.manifest.json` (generated 2026-12-31), cross-checked against `packages/*/src`.

| Package   | Component exports | Notable contents                                                                                   |
| --------- | ----------------- | -------------------------------------------------------------------------------------------------- |
| ui        | 404               | All shadcn primitives plus Calendar, DatePicker, Combobox, Command, Tree, Wizard, FileUpload, Form |
| ai        | 434               | ChatShell, Conversation, Message, PromptInput, Tool, Reasoning, Sources, Artifact, voice set, A2UI |
| charts    | 159               | 27 chart types, AutoChart, MetricCard, ChartCard, Gantt                                            |
| data      | 19                | DataTable with pivot, range selection, inline edit, CSV and XLSX export                            |
| flow      | 35                | CanvasShell, nodes, seven edge types, inspector, ELK layout                                        |
| maps      | 23                | MapCanvas, Marker, Popup, Route, Arc, GeoJSON, ClusterLayer, floor plans                           |
| process   | 28                | ProcessMap, VariantExplorer, DottedChart, ConformanceOverlay                                       |
| terminal  | 25                | Terminal, InteractiveTerminal, agent-CLI look-alike parts                                          |
| viewer    | 14                | FileViewer with eleven adapters                                                                    |
| editor    | 7                 | CodeEditor, DiffEditor, CodeWorkspace, MarkdownEditor                                              |
| marketing | 7                 | Hero, FeatureGrid, StatsBand, CTA, LogoStrip                                                       |
| icons     | 32                | Icon, BrandLogo, AppIcon, ServiceLogo                                                              |
| tokens    | 2                 | ThemeProvider, DecorationProvider; two themes                                                      |

**Gaps, verified by searching `packages/*/src` and `registry/`:**

- Time field and date-time picker (RM-248).
- Combobox is single-select; no async, no chips; no free-text autocomplete (RM-249). It does accept custom values (`allowCustomValue`).
- Masked, phone and currency input; an importable password field (one exists only as a copy-own part in `registry/blocks/auth-parts/`); fieldset; native select (RM-250).
- A reusable sortable list; the Kanban block uses mouse-only native drag (RM-251).
- Hotkey hook, generic list row, bulk action bar, overflow list, inline editable text, infinite list (RM-252).
- Event calendar (RM-253). Translations beyond English and more than two themes (RM-254).
- A question card for agent questions (RM-255). Sunburst, chord and calendar-heatmap charts (RM-256).
- Niche: QR code, cascader, mobile bottom navigation, comment thread, masonry, image cropper, emoji picker (RM-257).

**Half-finished:** eight chat parts have no story, no test and no usage anywhere: Commit, EnvironmentVariables, MicSelector, OpenInChat, PackageInfo, StackTrace, Transcription, VoiceSelector (RM-247). About 21 ui components have no test file; the ones with real behaviour are form, drawer, input-otp, context-menu and menubar.

**Ahead of the field:** the data grid (pivot, range clipboard, undoable edits, XLSX) in a free, source-owned component; the chat surface as a superset of Vercel AI Elements plus a validated generative surface; 27 chart types with a serialisable spec; vertical packages no competitor bundles; registry, CLI, MCP server and skills for agents.

## 3. Code quality — 7.5

Sampled about 30 components properly; charts, flow, maps, editor, viewer, process and marketing by search only.

1. **Wizard steals focus** on mount and on every keystroke when `validate` is passed inline: `packages/ui/src/components/wizard/wizard.tsx` L296–302. Reproduced in a scratch test. (RM-217)
2. **Consumer handlers replace internal ones**: `onClick={internal}` followed by `{...props}`. Up to 73 sites in 50 files, 37 in ai; confirmed at `packages/ai/src/code-block.tsx` L700, `packages/ui/src/components/carousel/carousel.tsx` L253, `packages/ui/src/components/rating/rating.tsx` L174–176 and others. (RM-218)
3. **TagInput loses tags on paste** (`a,b,c,` gives `["c"]`): `packages/ui/src/components/tag-input/tag-input.tsx` L200–214. Reproduced. `name` sits on the draft input. (RM-217)
4. **NumberInput**: rounds to the step's decimals, cannot parse its own formatted output, fires a change on every blur: `packages/ui/src/components/number-input/number-input.tsx` L70–92. Reproduced. (RM-217)
5. **Impure state updaters in PromptInput**: `packages/ai/src/prompt-input.tsx` L240–251, L649–668. (RM-219)
6. **ThemeProvider storage access is unguarded**: `packages/tokens/src/theme-provider.tsx` L782 and below. Not run in a blocked-storage browser. (RM-219)
7. **Hydration mismatch**: `Math.random()` in render, `packages/ui/src/components/sidebar/sidebar.tsx` L860. (RM-219)
8. **DataTable is one 4,250-line function** with 92 props: `packages/data/src/data-table/data-table.tsx`. (RM-245)
9. **Two size vocabularies** (`sm | default | lg` and `sm | md | lg`) and **four names for status** (`variant`, `status` + `tone`, `kind`, `data-tone`). (RM-246)
10. **Copy-button logic exists six times.** (RM-220)
11. Hard-coded English in otherwise localised components. (RM-254)

Done well: `strict` with `noUncheckedIndexedAccess`; two real `any` uses in shipped source; effect cleanup in MapCanvas, CodeEditor and FileViewer; about 5,900 test cases with three snapshot files; consistent callback naming.

Test quality: about 40% of test files drive interaction. A share are class-string locks (357 of 3,068 assertions in ui). The tests for TagInput, NumberInput and Wizard miss all the bugs above.

## 4. Performance — 7

Sizes were measured on `dist/` folders built 2026-09-30 (43 commits behind; no build config changed since). JavaScript is unminified.

| Item                                        | Raw      | Gzip              |
| ------------------------------------------- | -------- | ----------------- |
| ui: closure of the main entry (323 files)   | 1,169 KB | 258 KB            |
| ui: Button alone                            | 6.7 KB   | 2.7 KB            |
| charts: closure of the main entry           | 2,650 KB | 626 KB            |
| ai: closure of the main entry               | 583 KB   | 123 KB            |
| process: main entry (one file)              | 307 KB   | 70 KB             |
| editor: main entry plus its shared chunk    | 161 KB   | 40 KB             |
| tokens stylesheet as shipped / comments out | 167 KB   | 48.7 KB / 10.3 KB |
| Website `/` first-load JavaScript           | —        | 905 KB            |

1. Website first load is 905 KB and its gate allows about 1 MB; 180 of 224 website files are client components. (RM-243)
2. No size budget for any library package; the heavy-dependency watch list covers ai, terminal and viewer only (`scripts/check/rules/eager-heavy-deps.mjs` L14). (RM-240)
3. Editor has no per-module build; CodeEditor and MarkdownEditor share a chunk. The `./markdown` entry statically imports Monaco, Shiki and KaTeX. (RM-239)
4. Process builds to a single 307 KB file. (RM-239)
5. Importing one Button depends on the consumer's tree-shaking; ui exports four entries. (RM-244)
6. ChartFrame rebuilds three MutationObservers on every parent render: `packages/charts/src/chart-frame/chart-frame.tsx` L1058, L1096, L1173. (RM-241)
7. Each chart installs its own theme observers on `<html>`; 39 call sites. (RM-241)
8. Terminal re-parses the full output on each streamed chunk: `packages/terminal/src/terminal.tsx` L227. (RM-242)
9. Conversation is not virtualised and does not skip off-screen messages. (RM-242)
10. DataTable virtualisation is off by default; no memoised row. (RM-242)
11. Published packages ship stories, tests and sourcemaps with embedded sources. (RM-240)

Done well: per-module output with correct `sideEffects` and a re-asserted client banner; heavy engines reached by dynamic import; memoised streaming markdown with an LRU highlight cache; subsetted fonts.

## 5. Accessibility — 7

Everything is from reading source; nothing was rendered and no automated accessibility run was made.

1. **Form-control boundaries are 1.2–1.8:1** (WCAG 1.4.11): `--input` on `--background` is 1.19 light, 1.77 dark. A documented trade-off (`packages/tokens/src/themes.css` L503–509). Decision: stays the default; RM-221 adds high-contrast mode.
2. **No forced-colours or `prefers-contrast` handling** anywhere. (RM-221)
3. **FileTree is not an operable tree**: `packages/ai/src/file-tree.tsx` L180, L283. (RM-222)
4. **Hover-only remove and action buttons**: `packages/ai/src/attachments.tsx` L335, L341; `packages/ai/src/queue.tsx` L112. (RM-223)
5. **Charts have no name or role unless a label is passed**: `packages/charts/src/charts/chart-a11y.tsx` L108–120. (RM-224)
6. **Map cluster and route interactions are pointer-only.** (RM-225)
7. **No navigation landmark** in Sidebar, NavMain, TopNav, ContextRail. (RM-226)
8. **Monaco Tab trap with no advertised escape.** (RM-226)
9. **Targets under 24px**: map popup close, inline attachment remove, Gantt link handle. (RM-223)
10. **Alpha-dimmed text** in six places. (RM-223)
11. **Marker click is a mouse listener on a `div`.** (RM-225)
12. **Physical-direction stragglers** in maps and the editor. (RM-260)
13. **Hard-coded heading levels** in marketing. (RM-226)
14. **About 24 hover-only chart marks**; per-chart keyboard coverage unverified. (RM-224)

Computed contrast (light / dark): foreground on background 16.6 / 15.3; muted text on background 5.6 / 7.1; primary text on primary 4.8 / 11.6; strong border on background 3.04 / 3.5; ring on background 7.4 / 12.5; border and input on background 1.19 / 1.40–1.77.

Done well: compound focus indicator with a real outline; conversation live region that goes quiet while streaming; DataTable's hidden activation button, `aria-sort`, keyboard resize and drag announcer; every computed text pair passes AA; Field and Form wiring.

## 6. Visual design — 7

Rendered from the static Storybook of 2026-09-30 for a subset (AppShell dashboard, Revenue template, ConfirmDialog dark, DataTable selection, ChatShell light, Hero, FlowNode, StatePanel, Select open, Button, Badge); the rest from code. Screenshots: `apps/diagram/.evidence/library-review/` (gitignored).

1. Dark dialogs sit on a milky grey backdrop: `packages/tokens/src/themes/dark.css` L390. Seen. (RM-228)
2. An area-chart fill bleeds out of its card in the dashboard story. Seen on the old build only. (RM-227)
3. The chart palette is three hues cycling: `packages/tokens/src/themes/light.css` L372–377. (RM-228)
4. Primary hover equals active, both 90% alpha: `light.css` L543–544. (RM-228)
5. Checkbox, radio and switch carry a heavy shadow on a faint edge. (RM-230)
6. Radius is hard-coded: 129 `rounded-md` and 111 `rounded-sm` against 9 `rounded-control`; popovers are sharper than cards. (RM-229)
7. A highlighted menu row shows three colours. (RM-228, RM-230)
8. Tables are ruled on every row. (RM-230)
9. Marketing bypasses the type roles. (RM-232)
10. The chat composer is box-in-box. (RM-230)
11. Status badges default to solid fills. (RM-230)
12. No selection colour, no scrollbar styling, no wide gamut, few font features. (RM-231)
13. The unthemed fallback is a different brand colour. (RM-228)
14. Skeleton is a plain pulse. (RM-237)
15. Card hover lift and tooltip shadow are dated. (RM-230)

Excellent: the elevation ramp; three-rung status colour with contrast tests; type roles coupled to density; a dark theme that is designed, not inverted; cross-package cohesion (marketing is the exception).

## 7. Motion — 7

Static read of the code; nothing was watched running.

Tokens: four durations (160/260/380/600ms), three cubic-bezier easings, four chart timing tokens, all multiplied by one motion factor with a non-zero floor. 210 token duration utilities, 197 token easings, zero stray easings, zero arbitrary durations. No spring tokens. Technology: CSS with `tw-animate-css` and Radix state attributes as the spine; Motion confined to charts and two ai files.

| Area                                    | Rating | Where                                               |
| --------------------------------------- | ------ | --------------------------------------------------- |
| Dialog, Popover, Menu, Select, Tooltip  | basic  | fade and zoom from the centre, not from the trigger |
| Sheet, Drawer, Accordion, Switch, Toast | good   |                                                     |
| Tabs indicator, Command palette         | none   | `packages/ui/src/components/tabs/tabs.tsx` L133–143 |
| Skeleton to content, list add / remove  | none   |                                                     |
| DataTable                               | basic  | cell flash, drag transform                          |
| Charts entrance and update              | good   |                                                     |
| Chat arrival, streaming caret           | none   | `packages/ai/src/message.tsx`                       |
| Theme switch, marketing reveals         | good   |                                                     |

1. The in-app “reduced” setting does not stop everything; the backstop is OS-only (`packages/tokens/src/themes.css` L3250–3266). (RM-233)
2. Chat expanders stack two animations on one element: `packages/ai/src/reasoning.tsx` L229. (RM-233)
3. Map controls ignore the motion preference: `packages/maps/src/map-controls/map-controls.tsx` L116–154. (RM-233)
4. 134 transitions have no duration class. (RM-233)
5. Linear easing on sidebar and panel width. (RM-233)
6. Popovers are not origin-aware. (RM-234)
7. Missing: sliding tabs indicator (RM-236), chat arrival and streaming (RM-238), list and layout motion and KPI count-up (RM-237), spring tokens and press feedback (RM-235).

## 8. Dependencies

`pnpm -r outdated` on 2027-01-01: 126 outdated, 40 a major behind.

| Dependency                       | In repo          | Latest           | Verdict                                 | Item   |
| -------------------------------- | ---------------- | ---------------- | --------------------------------------- | ------ |
| tailwind-merge                   | 2.6.1            | 3.7.3            | update now                              | RM-207 |
| @visx/\* (12)                    | 4.0.1-alpha      | 4.0.0 stable     | update now                              | RM-208 |
| @radix-ui/\* (28)                | minors back      | —                | consolidate to `radix-ui`               | RM-209 |
| sonner                           | 1.7.4            | 2.0.8            | soon                                    | RM-210 |
| react-day-picker                 | 9.14.0           | 10.0.3           | soon                                    | RM-210 |
| lucide-react                     | 0.577.0          | 1.98.0           | soon                                    | RM-210 |
| motion                           | 12.40.0          | 15.1.0           | soon                                    | RM-210 |
| zod / @hookform/resolvers        | 3.25 / 3.10      | 4.6 / 7.1        | soon                                    | RM-211 |
| react-resizable-panels           | 2.1.9            | 4.28.2           | soon                                    | RM-212 |
| shiki / streamdown plugins       | 3.23 / 1.x       | 4.8 / 2.x        | soon                                    | RM-213 |
| maplibre-gl / @xyflow/react      | 5.24 / 12.11     | 6.23 / 13.1      | soon                                    | RM-214 |
| Storybook / Vitest / Vite        | 10.4 / 3.2 / 6.4 | 11.1 / 5.1 / 8.4 | soon, together                          | RM-215 |
| TypeScript / tsup                | 5.9 / 8.5        | 7.1 / 9.0        | TypeScript 6 only; tsup is unmaintained | RM-216 |
| tailwindcss, react, next, AI SDK | current major    | —                | fine                                    | —      |

Peer ranges that warn on current versions: Monaco (`^0.55.1`), MapLibre (`^5.15.0`), React Flow (`^12.11.1`), and the optional resolvers, motion, mermaid and shiki peers.

## 9. shadcn and the market

**shadcn through 2026** (source: its changelog, fetched 2027-01-01): CLI 3 with namespaced registries and an MCP server (August 2025); Spinner, Kbd, Button Group, Input Group, Field, Item, Empty (October 2025); RTL support (January 2026); unified `radix-ui` (February 2026); CLI 4 with skills and presets (March 2026); chat components (June 2026); **Base UI becomes the default, Radix not deprecated, React Aria as a third base** (July 2026); Questionnaire (August 2026); Trace and Code Block (October 2026).

| shadcn development                                                      | Status here                              | Item           |
| ----------------------------------------------------------------------- | ---------------------------------------- | -------------- |
| Field, Input Group, Button Group, Spinner, Kbd                          | have                                     | —              |
| Empty, Toast, Typeset, chat parts, Trace                                | have an equivalent                       | —              |
| Item, Native Select                                                     | missing                                  | RM-252, RM-250 |
| Questionnaire                                                           | partial (confirmation, message form)     | RM-255         |
| Unified `radix-ui`                                                      | missing                                  | RM-209         |
| Base UI / React Aria                                                    | not used; mixed foundation decided       | RM-206         |
| Namespaced registry, directory listing                                  | missing (documentation and a submission) | RM-258         |
| MCP protocol 2026-07-28                                                 | server supports up to 2025-06-18         | RM-258         |
| Presets, styles, `create`, `apply`, `eject`, `cn` package, chat helpers | deliberately ignored                     | —              |

**Market, what moved in 2026:** Base UI 1.10 with 39 components (Drawer, OTP Field, Password Field and Listbox added); MCP Apps became the first official MCP extension (January); A2UI 0.9 (April); Mantine 9 added a scheduler; TanStack Table 9 final (August); React Aria Components 1.23; Ark UI added DateInput and a hotkeys entry; HeroUI 3 stable on React Aria.

**Table stakes among the gaps:** time field, multi-select and async combobox with autocomplete, password input, sortable list, more than two themes. **Becoming table stakes:** scheduler, hotkey hook, masked input, QR code, translations.

**New gaps from the market scan:** an MCP Apps renderer and A2UI 0.9 compatibility (RM-259, evaluation first), question card (RM-255), autocomplete (RM-249), Kanban as a component (RM-251), bulk action bar, overflow list, editable text, infinite list (RM-252), masonry (RM-257).

Two corrections to the market report: RTL support exists here (`packages/tokens/src/rtl.css`, a direction provider) but has never been checked rendered (RM-260); a `Field` component exists, so only a fieldset is missing.

## 10. Not verified

- Most findings come from reading code. No automated accessibility run, no frame-rate measurement, no fresh build sizes.
- The chart-bleed defect was seen only on the 2026-09-30 static build (RM-227 re-checks it).
- Market facts marked in the research as coming from search summaries only: Mantine 9, TanStack Table 9, HeroUI 3, MCP Apps status, A2UI 0.9. shadcn facts from July 2026 on come from its changelog alone.
- The local A2UI shape was not compared with 0.9; conversation scroll behaviour was compared with shadcn's by name only.
- No upgrade was attempted; every size and risk in §8 is an estimate.
- Competitor feature claims in §2 come from memory, not from a fresh check.

## Outcome

_To be written at closure (RM-261): each area's score before and after, with evidence._
