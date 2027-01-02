# Library lead: adopted plan, 2027-01-02

One plan, six parts, fifty work packages. It covers what the open roadmap does not: the three things that put the library ahead of the market (releases that can be trusted, one selection model across every data component, rows at server scale), the primitives raised to one contract, and the components and blocks that are still missing.

The plan of 2027-01-02, checked against `main` at `daa611c6` (version 6.4.0) and adopted into `roadmap/library-lead/` (RM-268 to RM-317). Paths, line numbers and counts are from that commit.

How to read this: §0 is the result of the check. §1 is the package at a glance. §2 holds every decision; none is open. §3 to §8 are the six parts, each with its evidence and its work packages; each work package is one item file in `roadmap/library-lead/`. §9 lists changes to items that already exist. §10 is the order. §11 lists what is not verified.

## 0. What the check found

The plan was written against `8001609c` and re-checked at `daa611c6`. Between the two commits the tree changed only in `packages/flow` tests, in `packages/process` (the process map's names became translatable), in the locale messages of `ui`, and in generated files.

### 0.1 Confirmed

- **Next free id.** No tracked file and no branch carries an id above RM-267. The items are RM-268 to RM-317.
- **Release stability (§3.1).** 93 check rules, none compares the public surface with the released one; the root manifest is tracked and readable at a release tag; fourteen packages share one version; the codemod command plans and does not apply; the consumer fixture covers the current version only; `main` has no required status checks.
- **Selection (§4.1).** The cited props and lines in `charts`, `data` and `maps` hold. The process lines hold after that package's change.
- **Server-scale rows (§5.1).** The cited props and lines in `data-table.tsx` hold; grouping and pivoting are local.
- **Primitives (§6.1).** The primitive files were not touched between the two commits.
- **New components (§7.1).** No folder for any of them exists under `packages/ui/src/components`, `packages/data/src` or `packages/charts/src`.
- **Blocks (§8).** The registry holds 245 blocks; none of the thirty new names exists; the eleven blocks named as nearest exist.

### 0.2 Corrected

| The plan said                                                                                                     | What holds                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The fuller selection driver the chart one was modelled on is not in the tree                                      | It is parked, not deleted: `parked/dashboard-pack/charts-dashboard/core/selection.ts`, `local-selection-driver.ts` and `url.ts`, each with tests. RM-273 moves the first two into `ui` instead of writing a new driver |
| Back and forward are added to the driver later, with the URL state                                                | The parked driver has `back`, `forward`, `canBack`, `canForward` and `lock`. They arrive with RM-273; RM-278 is the selection bar, the URL state and the reference block                                               |
| The driver keeps its simple rule and accepts a resolver for which values are still possible (L4)                  | The parked local driver works that out from rows the components register. That is lifted; a host engine replaces the driver wholesale                                                                                  |
| The manifest does not say what is deprecated                                                                      | It does for chart props only: 44 entries with `since`, `replacement`, `removeIn`, written in `packages/cli/lib/core.mjs`. RM-268 extends that field to every package and to exports                                    |
| A check rule can read the released manifest from git                                                              | A rule may not import `node:fs`; fixtures run on an in-memory context. RM-268 adds a method to the check context                                                                                                       |
| The request carries filters as a record by column id                                                              | `GridState.columnFilters` is a list of `{ id, value }`. The request uses the same shape                                                                                                                                |
| `ColumnFilterModel` covers text, number and date                                                                  | It also has set and boolean models                                                                                                                                                                                     |
| Each control wraps itself in the Field parts for label, description and error; whether `field-row` helps was open | `FieldRow` already stacks a label, one control child, a description and an error and wires them. RM-286 reuses it; only the inline layout for choice controls is new                                                   |
| Avatar cannot show initials from a name                                                                           | `AvatarFallback` takes `name` and uses the exported `initialsOf`. Sixteen blocks still compute initials themselves. RM-293 adds `name` on `Avatar` too and moves the blocks                                            |
| Whether `process` imports the chart selection types was unknown                                                   | It declares the same three states itself (`map-model.ts` L143) and imports none                                                                                                                                        |
| Whether the website's block folder is generated from the registry was unknown                                     | `apps/home/components/blocks/` holds 141 folders that differ from the registry. Block migrations cover the registry and list the website copies                                                                        |
| Where intent metadata is authored was unknown                                                                     | `packages/cli/lib/intent.mjs`                                                                                                                                                                                          |
| RM-299, RM-300 and RM-301 have no dependency on the field wiring                                                  | They take clause C2, so they depend on RM-286                                                                                                                                                                          |
| RM-275 and RM-280 may land before or after the DataTable split                                                    | RM-245's own note says it lands alone, after every other data change of its track. Both items depend on it; the row store module of RM-280 can be built first                                                          |
| RM-130 is open and shares its tarball packing                                                                     | RM-130 is finished; RM-271 reuses its packing                                                                                                                                                                          |
| The dashboard-surface track has a folder                                                                          | `roadmap/README.md` lists it; the folder is gone and the code is in `parked/dashboard-pack/`                                                                                                                           |

### 0.3 Not re-checked

- The reuse counts (§6.1.1) and the hand-made counts (§6.1.2) were not recounted.
- Nothing was compiled, rendered or measured for this adoption. §11 lists what that leaves open.

## 1. The package at a glance

| Part                           | What it delivers                                                                                                                                              | Packages                                  | Items            | Why it matters                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| A. Release stability (§3)      | A breaking change cannot merge without a codemod entry or a written waiver; codemods that apply; visual regression over blocks and themes; an upgrade fixture | `scripts/check`, `cli`, CI, docs          | RM-268 to RM-272 | Adoption by teams depends on upgrades being safe. Today the policy exists on paper and nothing checks it            |
| B. One selection model (§4)    | The chart selection contract becomes a shared headless module; grid, filters, maps and process speak it; history and URL state                                | `ui`, `charts`, `data`, `maps`, `process` | RM-273 to RM-278 | A chart, a map and a grid that filter each other with no glue code                                                  |
| C. Server-scale rows (§5)      | One typed request for range, sort, filter, group, aggregate and pivot; a controlled row store; lazy groups; a worker for large local data                     | `data`                                    | RM-279 to RM-284 | Grouping, aggregates and pivots keep working past what a browser can hold, free, and without the grid ever fetching |
| D. Primitives to contract (§6) | One contract for every primitive (size, label, pending, clear, states, tests), applied most-reused first; blocks moved off hand-made versions                 | `ui`, registry                            | RM-285 to RM-303 | Badge, Card and Button sit in about 90 blocks each; a fix there reaches every screen                                |
| E. New components (§7)         | Inline confirm, choice cards, insight headline, condition builder, plain-words filter, periods; a backlog for the rest                                        | `ui`, `data`, `charts`                    | RM-304 to RM-312 | The pieces the new blocks would otherwise build by hand                                                             |
| F. Blocks (§8)                 | Twenty-eight named blocks in four families (access and administration, data and analytics, AI and agents, application templates) and six small ones           | registry                                  | RM-313 to RM-317 | The screens business apps ask for first and the registry lacks                                                      |

What this package deliberately leaves to other tracks: the motion work (RM-233 to RM-238, RM-262 to RM-267), the dependency upgrades (RM-208a to RM-216), accessibility and language items already planned (RM-221, RM-224 to RM-226, RM-254, RM-260), and the agent-native track (RM-128 to RM-135).

Further ideas were raised and are not in this package. They are listed at the end of §11 so they are not lost.

## 2. Decisions (settled 2027-01-02, do not re-ask)

“Maintainer” means the maintainer answered the question. “Author” means the author of this plan decided under the maintainer's instruction to proceed without further questions. The maintainer had the plan adopted as written on 2027-01-02 and can still overrule one; an agent does not reopen them.

### 2.1 The package as a whole

| #   | Decision                                                                                                                  | By         | Consequence                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W1  | **One file, one adoption.** The primitives plan is merged in.                                                             | Maintainer | All fifty packages are numbered and ordered together                                                                                                    |
| W2  | **A new track, `roadmap/library-lead/`.**                                                                                 | Author     | The uplift track keeps its scope and its closure item (RM-261). Cross-track dependencies are named in each item, as the agent-native track already does |
| W3  | **Order: stability first; primitives and selection in parallel; server-scale rows next; new components and blocks last.** | Author     | Blocks are built once, on primitives that no longer need workarounds (B2)                                                                               |

### 2.2 Release stability

| #   | Decision                                                                                                                                                   | By         | Consequence                                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| R1  | **A breaking change is blocked unless it ships a codemod entry or a written waiver. A major is cut at most once a quarter.**                               | Maintainer | RM-268 is a blocking rule, not a report                                                          |
| R2  | **Breaking means:** an export, a prop, a variant value, a token or a subpath export removed; or the type of an existing prop changed. Additions never are. | Author     | The rule reads the generated manifest and `package.json` exports; it does not guess at behaviour |
| R3  | **New exports may be marked experimental and sit outside the gate.** A published stable export is never re-marked.                                         | Author     | The manifest carries a stability field agents can read                                           |
| R4  | **Visual regression becomes a gate only after ten consecutive runs on one commit produce no difference.** Scope: every registry block, light and dark.     | Author     | RM-270 starts as a spike                                                                         |
| R5  | **7.0 is the first major under the policy.**                                                                                                               | Author     | RM-205 waits for RM-268, RM-269 and RM-271                                                       |

### 2.3 One selection model

| #   | Decision                                                                                                                                                                                                                                                    | By         | Consequence                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------- |
| L1  | **The contract is a headless module in `ui`; charts re-export it.**                                                                                                                                                                                         | Maintainer | No new package, no layering change                                              |
| L2  | **Components keep the pattern charts use: states in (`selectionStates`), intent out (`onSelectionIntent`).** The driver is a convenience, never required.                                                                                                   | Author     | The host can hold selection in its own store or engine                          |
| L3  | **Row selection and value selection stay two things.** Ticking rows for a bulk action is not selecting a value of a field.                                                                                                                                  | Author     | `rowSelection` is untouched; the new grid props are separate and off by default |
| L4  | **Which values are still possible given the other selections is the driver's business, never a component's.** The shared local driver works it out from the rows components register, as the parked core does; a host engine replaces the driver wholesale. | Author     | Components stay a presentation layer (D5)                                       |
| L5  | **Process keeps its domain types; adapters bridge them.**                                                                                                                                                                                                   | Author     | No breaking change in `process`                                                 |

### 2.4 Server-scale rows

| #   | Decision                                                                                                                                           | By         | Consequence                                                                                                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------ |
| G1  | **The grid emits a typed request and the app answers through a controlled row store. An optional hook wires a data source for those who want it.** | Maintainer | The grid never fetches. The hook is the one place a promise is awaited, and it awaits the app's own function |
| G2  | **One serialisable request type** covers range, sort, filter, group, aggregate and pivot. The `manual*` flags and `onServerChange` keep working.   | Author     | No breaking change; a documented mapping to a query                                                          |
| G3  | **The in-browser worker answers the same request type.**                                                                                           | Author     | One code path in the grid for server data and large local data                                               |
| G4  | **Nothing here is a paid tier or needs a paid dependency.**                                                                                        | Author     | Consistent with the repo's safety rules                                                                      |
| G5  | **Reference responders are documentation examples, never dependencies.**                                                                           | Author     | No database or transport code in a package                                                                   |

### 2.5 Primitives

P1 to P4 were taken by the maintainer. P5 to P8 were delegated by the maintainer and are equally settled.

| #   | Decision                                                                                                                                                                                   | Consequence                                                                                                                                                                                                         | Why (P5 to P8)                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **Most-reused primitives first.**                                                                                                                                                          | Steps 1 and 2 lead. Form-control depth and missing primitives follow                                                                                                                                                |                                                                                                                                       |
| P2  | **Label, description and error become optional props on each control.** The Field parts stay for custom layouts.                                                                           | The props form is the documented default. `.claude/rules/conventions.md` (“Compound components share a context, not props”) needs a sentence that names this as the deliberate exception for value-holding controls |                                                                                                                                       |
| P3  | **Every form control gets its own size** (`sm`, `md`, `lg`) beside global density.                                                                                                         | Extends RM-246 from naming to coverage                                                                                                                                                                              |                                                                                                                                       |
| P4  | **Select family: align now, merge later.** Select, Combobox, VirtualSelect, TreeSelect and TagInput keep their names and get the same prop names and behaviour, plus a chooser for agents. | No breaking change; RM-249 proceeds; a single merged Select stays open for a later major                                                                                                                            |                                                                                                                                       |
| P5  | **Validation states: invalid now, a non-blocking warning in step 3, no success state.**                                                                                                    | RM-303 adds `warning` through the shared field wiring, so it lands on every control at once                                                                                                                         | A warning carries information in a business form: the value is allowed but unusual. A success tick on every valid field is decoration |
| P6  | **Avatar fallback is neutral by default; a tone derived from the name is opt-in.**                                                                                                         | `tone="auto"` in RM-293, from existing tokens only                                                                                                                                                                  | The default stays restrained; member lists gain recognition where the app asks for it                                                 |
| P7  | **A count inside Badge now; the corner Indicator stays in the backlog.**                                                                                                                   | RM-289 as written                                                                                                                                                                                                   | One block builds a corner mark by hand today; 95 use Badge                                                                            |
| P8  | **Step 3 is itemised now; the backlog when step 2 closes.**                                                                                                                                | RM-298 to RM-303 are items. N1 is the one exception                                                                                                                                                                 | Step 3 shares files with RM-230, RM-248, RM-249 and RM-250, so its order has to be visible before those start                         |

### 2.6 New components and blocks

| #   | Decision                                                                                                                              | By     | Consequence                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------ |
| N1  | **A missing component that a block in this package needs is itemised now.** The rest stays in the backlog (§7.3).                     | Author | RM-304 to RM-309 are items in waves 2 and 3; RM-310 to RM-312 are optional items in wave 4 |
| N2  | **Inline confirm is its own component, not a mode on Button.**                                                                        | Author | Follows the conventions: `cva` is for visual axes, never behavioural modes                 |
| N3  | **The plain-words filter is presentation only.** The host, or its model, does the parsing.                                            | Author | D5 holds                                                                                   |
| B1  | **One roadmap item per block family; each block is a slice.** Blocks are registry blocks; use-case templates are named `<name>-page`. | Author | Five items instead of thirty-four                                                          |
| B2  | **A block never hand-builds what a primitive or component in this package provides.** It waits for it.                                | Author | Blocks are in wave 4                                                                       |

Standing rules that apply throughout: today's behaviour is the default of every new prop; tokens only; the component owns no request and no promise (D5); `loading` and `isStreaming` are the only loading words; colour is never the only channel.

## 3. Part A: release stability

### 3.1 Evidence

| Finding                                                                                                                                                                               | Where                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The policy exists: deprecate in a minor, remove in the next major, never both in one release; a breaking change takes a major changeset; every major carries numbered migration steps | `docs/DEPRECATION.md` §2, §3, §5; `docs/RELEASING.md` §1                                                                                                                                                                                                                       |
| Nothing checks it. No rule compares the public surface with the released one                                                                                                          | `scripts/check/rules/` holds 93 rules; the only names matching api, export, surface, semver, changeset or deprecat are `charts-deprecated-usage`, `plugin-manifest`, `surface-elevation`, `surface-separation`                                                                 |
| The data to check it is already generated and tagged                                                                                                                                  | `brand-ui.manifest.json` at the repo root is tracked; per package it lists `components`, `hooks`, `types`, `otherExports`, `variants`, `props`, and at the top level 312 `tokens`. `git show "@elabs-ai/components-cli@6.4.0:brand-ui.manifest.json"` returns the released one |
| The manifest records deprecation for chart props only                                                                                                                                 | 44 entries, all in `@elabs-ai/components-charts`, each `{ since, replacement, removeIn }`; no other package has one and no export has one, although `docs/DEPRECATION.md` §1 lists deprecated components in `ui` and `ai`                                                      |
| All fourteen publishable packages share one version                                                                                                                                   | `.changeset/config.json`, `fixed`; a break in one package is a major for all                                                                                                                                                                                                   |
| Majors have come quickly                                                                                                                                                              | Tags: 4.0.0 on 2026-08-17, 5.0.0 on 2026-09-20, 6.0.0 on 2026-10-01; 7.0.0 is planned (RM-205, in `roadmap/chart-definitions/`)                                                                                                                                                |
| The codemod command plans and does not apply                                                                                                                                          | `packages/cli/bin/brand-ui.mjs` L21 and L1296: “read-only until VP-03”; one generated map exists, `packages/cli/lib/chart-codemod-map.generated.json`                                                                                                                          |
| No visual regression                                                                                                                                                                  | Storybook interaction and contract tests run through Vitest (`apps/docs/package.json`: `test-storybook`, `test-contract`); neither compares pixels                                                                                                                             |
| The consumer fixture tests the current version only                                                                                                                                   | `fixtures/consumer-smoke`, `pnpm consumer:check`                                                                                                                                                                                                                               |
| A red CI run does not stop a merge                                                                                                                                                    | `docs/RELEASING.md`, “Gates”: `main` carries no required status checks; the fix is a repository setting for the maintainer                                                                                                                                                     |

### 3.2 Work packages

Common to this part: gate `pnpm check` and `pnpm check:test`; no headed browser pass except RM-270.

#### RM-268 The `api-surface` rule and the written policy

- **Finding:** §3.1, rows 1 to 6.
- **Change:**
  1. `scripts/check/rules/api-surface.mjs`, following the rule contract in `scripts/check/README.md` (`id`, `scope`, one-line `doc`, `baseline: "none"`, `run(ctx)`), with fixtures. It compares the manifest generated from the working tree with the manifest of the latest release tag and the `exports` of each `package.json`, and sorts every difference into: added (always allowed), removed export, removed prop, removed variant value, removed token, removed subpath export, changed prop type.
  2. A breaking record per difference that is not an addition. One JSON file per change, in a folder the item chooses (`docs/releases/breaking/` is the proposal; check that a file beside the changeset does not disturb the changesets tool before putting it there):

     ```jsonc
     {
       "symbol": "@elabs-ai/components-ui#Button.size:default",
       "kind": "removed-variant-value",
       "replacement": "size=\"md\"",
       "codemod": "rename-prop-value", // an id in the codemod map, or null
       "waiver": null, // or one sentence: why no codemod is possible
     }
     ```

  3. The rule fails when a breaking difference has no record, when a record has neither `codemod` nor `waiver`, when there is no `major` changeset in `.changeset/`, when the removed symbol was not marked deprecated in the released manifest (the policy's “never both in one release”), or when it is removed before its `removeIn` version.
  4. The manifest generator writes the `deprecated` field it already writes for chart props (`since`, `replacement`, `removeIn`) for every package and for exports as well as props, and adds `stability: "stable" | "experimental"`, read from the `@deprecated` and `@experimental` JSDoc tags. Experimental symbols are skipped by the rule (R3).
  5. A cadence check in the release path: a `major` changeset is refused when the last major tag is less than ninety days old, unless a maintainer waiver file names the date and the reason.
  6. `docs/DEPRECATION.md` §2 and §3, `docs/RELEASING.md` and `docs/GATES.md` updated; a decision record in `docs/ADR/`.

- **Acceptance:** in fixtures, removing a prop with no record fails; the same removal with a record, a codemod id and a major changeset passes; an added prop passes; removing a symbol that was not deprecated in the released manifest fails. On `main` the rule runs green against the 6.4.0 tag, or the adopted document lists each difference it found and its record.
- **Notes:** P0, effort M to L, model `opus`. `brand-ui-component-builder` for the rule and the generator, `brand-ui-docs-writer` for the documents. The chart `deprecated` entries are written in `packages/cli/lib/core.mjs`; extend that. A rule may not import `node:fs` (fixtures run on an in-memory context, `scripts/check/README.md`), so reading the released manifest needs a new method on the check context in `scripts/check/context.mjs` with an in-memory equivalent. The rule needs tags in CI: one job in `.github/workflows/ci.yml` already checks out with `fetch-depth: 0` (L127); the job that runs `pnpm check` may not. A changed prop type is reported as breaking without judging whether it narrowed; a record with a one-line waiver (“widened”) clears it.

#### RM-269 Codemods that apply

- **Finding:** §3.1, row 7. A gate that demands a codemod entry is only as good as the codemod.
- **Change:**
  1. The apply mode the command already reserves (`--apply`), for four mechanical classes: export renamed, prop renamed, prop value renamed, import moved to another package or subpath. Dry run stays the default; apply writes only under the directory it is given and prints one line per file changed.
  2. One codemod map per major, generated from the breaking records of RM-268, beside the existing chart map in `packages/cli/lib/`.
  3. `api-surface` verifies a record's `codemod` id against the map.
  4. `docs/DEPRECATION.md` §3 no longer says “read-only by design”; it says what the apply mode changes and what it leaves as numbered manual steps.
- **Acceptance:** a fixture written against the old names type-checks after `brand-ui codemod <map> --apply` for each of the four classes; running it twice changes nothing the second time; a non-mechanical record is printed as a manual step and not touched.
- **Notes:** P0, effort L, model `opus`. Depends on RM-268. Find what “VP-03” refers to (`docs/SKILLS.md` L49) and fold its scope in or supersede it in the item.

#### RM-270 Visual regression over blocks and themes

- **Finding:** §3.1, row 8. A token or primitive change can move every one of the 245 blocks and no test sees it. Parts D and E of this package change the most-reused primitives.
- **Change:**
  1. A spike, written up in the item before anything is built: the screenshot mechanism (the browser mode the Storybook project already runs in, or the optional browser peer RM-133 introduces), where baselines live (in the repo or as a CI artifact), the run time, and the false-difference rate. No paid service.
  2. The gate: every registry block story in the light and the dark theme, one desktop width, motion reduced, fonts loaded, time and data fixed. It runs on pull requests that touch `packages/tokens`, `packages/ui` or `registry/`. One command updates baselines and the pull request shows which blocks changed.
- **Acceptance:** changing one radius token fails the gate and the report names the blocks; a change under `docs/` does not start it; ten consecutive runs on one commit report no difference (R4). Until that holds, it reports and does not block.
- **Notes:** P1, effort L, model `opus`. One headed pass to confirm the captured pages match what a person sees. Coordinate with RM-215 (Storybook, Vitest and Vite majors): land on the versions that item leaves, not before it if it is in flight.

#### RM-271 Upgrade fixture: code written for the previous line still builds

- **Finding:** §3.1, row 9. `docs/DEPRECATION.md` §5 asks that “the old path still works and is still tested”; nothing tests it from the consumer's side.
- **Change:** `fixtures/upgrade/from-6/`: a small app that uses each package through the 6.4 surface, including every name deprecated in 6.x. A CI step installs the packed tarballs of the working tree and type-checks and renders it twice: as written (deprecated names must still work within the major) and after `brand-ui codemod --apply` (must build with no deprecated name left). When a major is cut the fixture is copied to `from-7/` and the older one is retired per the support statement.
- **Acceptance:** removing a deprecated alias inside the 6.x line fails the first run; a codemod that misses a rename fails the second.
- **Notes:** P1, effort M, model `sonnet`. Depends on RM-269. Reuse the tarball packing of the `create` matrix (RM-130, finished).

#### RM-272 The next major under the policy, and a public stability statement

- **Finding:** §3.1, rows 5 and 6; R5.
- **Change:**
  1. Amend RM-205: it depends on RM-268, RM-269 and RM-271; each removal carries a breaking record; it is not cut inside ninety days of the previous major without a waiver.
  2. A short stability page for consumers and agents, generated where it can be: what stable and experimental mean, how long a deprecated name lives, how to upgrade in one command, which versions get fixes. Linked from `docs/CONSUMING.md` and the website, and summarised in the agent context file.
  3. The repository setting that makes the CI jobs required on `main` is listed as a maintainer action with the command `docs/RELEASING.md` already gives.
- **Acceptance:** the page's numbers (deprecated symbols, experimental symbols) come from the manifest and fail `pnpm gen:check` when stale.
- **Notes:** P1, effort S to M, `brand-ui-docs-writer`, model `sonnet`.

## 4. Part B: one selection model

### 4.1 Evidence

Four packages show data a user can select in, and each speaks its own vocabulary. A fifth place holds the most complete version and is not built.

| Package   | What exists                                                                                                                                                                                                                                                                                                                                                        | Where                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `charts`  | Three states per value: `SelectionState = "selected" \| "associated" \| "excluded"`. Props in and out: `selectionStates`, `onSelectionIntent`, plus `selectionGestures`, `selectionConfirm`, `selectionField`, `selectionHitRule`, `selectionToolbar`. An intent carries `field`, `values`, `mode` (`add`, `toggle`, `replace`), `gesture`, `datapoints`, `source` | `packages/charts/src/charts/chart-selection.ts` L75; `packages/charts/src/charts/selection/types.ts`; ADR 0040                             |
| `charts`  | A small driver: `createLocalSelectionDriver()` with `select(field, values, { toggle, replace })`, `clear(field?)`, `getSnapshot()` returning `{ fields, states(field, value), count(field?) }`, `subscribe`; and `useSelectionDriver(driver, { field })` returning `{ snapshot, selectionStates, apply }`                                                          | `packages/charts/src/charts/selection/local-selection-driver.ts`                                                                           |
| `data`    | Row ids and column filters, no value states: `rowSelection`, `onRowSelectionChange`, `cellSelection`, `columnFilters`, `onColumnFiltersChange`, `onChartRange`. `FacetFilter` takes `selected: string[]` and `onSelectedChange`                                                                                                                                    | `packages/data/src/data-table/data-table.tsx` L366, L435, L823, L851; `packages/data/src/facet-filter/facet-filter.tsx` L26                |
| `maps`    | Ids only: `selectedId`, `hoveredId`, `onSelect`                                                                                                                                                                                                                                                                                                                    | `packages/maps/src/map-geojson/map-geojson.tsx` L135 to L141; `packages/maps/src/map-plan/map-plan-overlay.tsx` L50 to L52                 |
| `process` | Its own declaration of the same three states (`ProcessSelectionState`), keyed by domain: `ProcessSelectionStates { activities, transitions, variants }`, and `onFilterIntent` with a per-component intent type. It imports no selection type from `charts`                                                                                                         | `packages/process/src/process-map/map-model.ts` L143, L173; `variant-explorer.tsx` L147; `dotted-chart.tsx` L130                           |
| `parked/` | The fuller driver the chart one was modelled on, withdrawn from the build and kept in git: `SelectionDriver` with `select`, `clear`, `lock`, `back`, `forward`, `canBack`, `canForward`, an optional `ready` and `register`; a local driver that works out which values are still possible from the rows components register; URL state                            | `parked/dashboard-pack/charts-dashboard/core/selection.ts` (136 lines), `local-selection-driver.ts` (235), `url.ts` (175), each with tests |

Consequences today: linking a chart to a grid or a map means hand-written glue per pair; the complete driver sits in `parked/`, which no package can import; `charts`, `data` and `maps` are on the same layer and may not import each other, so the contract cannot stay in `charts`.

### 4.2 The contract (draft v0)

A headless module at `packages/ui/src/lib/selection/`, exported from the `ui` root. It is the parked core's selection seam moved into a package, reconciled with the chart types: values may be dates, and an intent carries the `mode` charts already publish. It imports React only for the hook; no DOM, no styling, no Radix.

```ts
export type SelectionState = "selected" | "associated" | "excluded";
export type SelectionValue = string | number | Date;
export type SelectionMode = "add" | "toggle" | "replace";

/** What a component emits. Charts extend it with `gesture` and `datapoints`. */
export interface SelectionIntent {
  field: string;
  values: SelectionValue[];
  mode: SelectionMode;
  source: "pointer" | "keyboard";
}

/** What a component reads. `row` is the record the value came from, when there is one. */
export type SelectionStatesResolver = (
  field: string,
  value: unknown,
  row?: unknown,
) => SelectionState;

export interface SelectionFieldState {
  values: SelectionValue[];
  /** A locked field ignores `select` and `clear` until unlocked. */
  locked?: boolean;
}

export interface SelectionSnapshot {
  readonly fields: Readonly<Record<string, Readonly<SelectionFieldState>>>;
  states(field: string, value: unknown): SelectionState;
  count(field?: string): number;
}

export interface SelectionDriver {
  getSnapshot(): SelectionSnapshot;
  subscribe(listener: () => void): () => void;
  select(
    field: string,
    values: readonly SelectionValue[],
    opts?: { toggle?: boolean; replace?: boolean },
  ): void;
  clear(field?: string): void;
  lock(field: string, locked: boolean): void;
  back(): void;
  forward(): void;
  canBack(): boolean;
  canForward(): boolean;
  /** Resolves when a driver with async setup is ready. */
  ready?: Promise<void>;
  /** Local driver only: declare a component's rows so possible values can be worked out. */
  register?(
    id: string,
    rows: readonly Record<string, unknown>[],
    fields: readonly string[],
  ): () => void;
}

export function createLocalSelectionDriver(): SelectionDriver;
export function useSelection(driver: SelectionDriver): {
  snapshot: SelectionSnapshot;
  states: SelectionStatesResolver;
  apply: (intent: SelectionIntent) => void;
};
```

Rules of the contract:

1. **States in, intent out.** A component never holds the selection. It paints what `selectionStates` says and reports what the user asked for (L2).
2. **Modifiers mean the same everywhere.** Plain press replaces, Shift adds, Ctrl or Cmd toggles: the rule `types.ts` already documents for charts.
3. **Excluded is shown, and never by colour alone.** A dimmed mark, row or region also changes pattern, outline or text, and the count of what matches is announced once per change from one status region.
4. **Off by default.** With neither prop set, a component's output is identical to today's.

### 4.3 Work packages

Common to this part: agent `brand-ui-component-builder`; gate the touched package's `typecheck lint test`, `pnpm check --rule data-slot,variant-coverage`, `pnpm gen && pnpm gen:check`; one headed browser pass at the end of each item from RM-275 on.

#### RM-273 Selection: decision record and the shared headless module in `ui`

- **Finding:** §4.1.
- **Change:**
  1. A decision record in `docs/ADR/` (the next free number; 0043 was the last at this commit): the contract of §4.2, L1 to L5, and what stays the host's job (which values are possible, persistence, any engine).
  2. `packages/ui/src/lib/selection/` with `types.ts`, `driver.ts`, `use-selection.ts`, `index.ts`. Move, do not rewrite: start from `parked/dashboard-pack/charts-dashboard/core/selection.ts` and `local-selection-driver.ts` and bring their tests (`selection.test.ts`, `local-selection-driver.test.ts`) along; then port the cases of `packages/charts/src/charts/selection/local-selection-driver.test.ts` that the parked tests do not cover. The parked files stay where they are.
  3. Exports from the `ui` root. A `./selection` subpath only if the item can show what the conventions require for one: a lighter dependency tree and a real consumer of the leaf alone (code that reads a selection from a URL on the server is the candidate). Route that through `brand-ui-reviewer`.
- **Acceptance:** the module has no import from `react-dom`, Radix or a stylesheet; the moved and ported tests pass with their meaning unchanged; back after three selections restores the second; a locked field ignores `select` and `clear`; the manifest lists the new exports.
- **Notes:** P0, effort M, model `opus`. `brand-ui-docs-writer` for the record. `ui` gains its first headless data model here; `packages/ui/src/lib/` already holds models of this kind (`agent-event-model.ts`, `operating-mode.ts`).

#### RM-274 Selection: charts use and re-export the shared module

- **Finding:** `SelectionState`, `ChartSelectionValue`, `ChartSelectionMode`, `LocalSelectionDriver`, `createLocalSelectionDriver` and `useSelectionDriver` are declared in `charts` (`packages/charts/src/charts/chart-selection.ts` L75, `selection/types.ts`, `selection/local-selection-driver.ts`).
- **Change:** each becomes an alias or re-export of the `ui` symbol; `ChartSelectionIntent` extends `SelectionIntent`. The old names stay, marked deprecated where the name changed, per `docs/DEPRECATION.md`. No behaviour changes.
- **Acceptance:** `api-surface` (RM-268) reports additions only; every existing selection test and the linked-charts story pass untouched.
- **Notes:** P0, effort S to M, model `sonnet`. Depends on RM-273.

#### RM-275 Selection: the grid and the filters speak it

- **Finding:** §4.1, row 3. The grid knows which rows are ticked and which filters are set; it cannot show that a value is selected elsewhere, and a press on a cell value selects nothing.
- **Change:**
  1. `DataTable` and `DataGrid`:

     ```ts
     /** Columns whose cell values select on press. Unset: no value selection, output as today. */
     selectionFields?: readonly string[];
     selectionStates?: SelectionStatesResolver;
     onSelectionIntent?: (intent: SelectionIntent) => void;
     /** What happens to rows holding an excluded value. Default "dim". */
     excludedRows?: "dim" | "hide";
     ```

     A press on a cell in a selection column emits an intent with the modifier rule; Space does the same from the keyboard. Row ticking is unchanged (L3).

  2. `FacetFilter`: `FacetOption` gains `state?: SelectionState`; associated and excluded options are told apart by more than colour and excluded ones sort last. A hook `useFacetSelection(driver, field)` returns `selected`, `onSelectedChange` and the option states.
  3. `FilterBar`: a hook that turns a snapshot into chips, one per field, each with a clear action.
  4. One story with a bar chart, a grid and a facet on one driver.

- **Acceptance:** pressing a bar dims the rows that do not match and marks the facet options; pressing a cell value repaints the chart; both work from the keyboard; the number of matching rows is announced once per change; with no selection prop the grid's markup is unchanged (snapshot).
- **Notes:** P1, effort L, model `opus`. Depends on RM-273. `data-table.tsx` is 5,570 lines and RM-245 splits it into feature hooks. RM-245's own note says it lands alone, after every other data change of its track; this item comes after it and is written as a feature hook in the shape it defines.

#### RM-276 Selection: maps speak it

- **Finding:** §4.1, row 4.
- **Change:** on `MapGeoJSON` and the plan overlay: `selectionField?: string` (the feature property that holds the value), `selectionStates`, `onSelectionIntent`. `selectedId`, `hoveredId` and `onSelect` keep working and win when both are set. Excluded features dim and change outline or pattern. Markers and clusters follow only if the item's check finds a consumer.
- **Acceptance:** a region pressed on the map selects in a chart on the same driver and the reverse; the keyboard path RM-225 adds reaches the same intent.
- **Notes:** P2, effort M, model `sonnet`. Depends on RM-273. After RM-225 (same files); check against RM-214 if the map engine major is in flight.

#### RM-277 Selection: process adapters

- **Finding:** §4.1, row 5. The process components select activities, transitions and variants, which are fields with values.
- **Change:** two pure functions in `packages/process/src/core/`: one maps a field selection snapshot to `ProcessSelectionStates`, one maps the filter intents that are field and value selections (activity, variant, resource) to `SelectionIntent`. Intents with no field equivalent (a time window on the dotted chart, a performance band) stay process-only and the item lists them. No prop changes (L5).
- **Acceptance:** a process map and a bar chart share one driver in a story; every existing process test passes untouched.
- **Notes:** P2, effort M, model `opus`. Depends on RM-273. Read `map-model.ts` and `use-process-explorer.ts` L103 first; the process types carry decisions of their own (`RM-052-tristate-decision.md`).

#### RM-278 Selection bar, URL state and a reference block

- **Finding:** an analysis a user cannot step back in or send as a link is a toy. The driver of RM-273 can step back, forward and lock; nothing shows those controls, and no package can write a selection to a URL (`parked/dashboard-pack/charts-dashboard/core/url.ts` does it for the parked pack).
- **Change:**
  1. A hook that turns a driver into what a selection bar needs: chips per field with clear and lock, and back and forward with their enabled state, rendered with the `FilterBar` parts.
  2. `serializeSelection(snapshot): string` and `parseSelection(text)`: URL-safe, dates as ISO, stable order, a version prefix. Pure functions; the app owns the router. Start from the selection part of the parked `url.ts` and its tests.
  3. A registry block `linked-analysis-01`: a chart, a map, a grid and facets on one driver, with back, forward, clear and a shareable state.
  4. Guidance: one section in the `brand-ui` skill and the manifest's intent data on when to use row selection, value selection or a filter.
- **Acceptance:** a round trip through `serializeSelection` and `parseSelection` restores the same snapshot for strings, numbers and dates, locks included; back and forward are reachable from the keyboard and disabled at the ends; the block loads a selection from its URL.
- **Notes:** P1, effort M to L, model `opus`. Depends on RM-275; RM-276 for the map in the block. If the dashboard-surface track resumes, it consumes this driver and does not define another.

## 5. Part C: server-scale rows

### 5.1 Evidence

| Finding                                                                                                                                                                                                                                                | Where                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server mode today is three flags and one event: `manualSorting`, `manualFiltering`, `manualPagination`, `rowCount`, `pageCount`, `onServerChange(args)`; `args` is `{ pagination, sorting, columnFilters, globalFilter }`. The component never fetches | `packages/data/src/data-table/data-table.tsx` L482 to L509; `DataTableServerArgs` L301                                                                                                                                                                                                                            |
| An infinite list is one callback with no range                                                                                                                                                                                                         | `onLoadMore`, L836                                                                                                                                                                                                                                                                                                |
| Grouping is local: the client groups the rows it holds                                                                                                                                                                                                 | `grouping`, `onGroupingChange`, `expanded`, `onExpandedChange`, `getSubRows`, L796 to L806; `grid/grouping-bar.tsx`                                                                                                                                                                                               |
| Pivoting is local                                                                                                                                                                                                                                      | `packages/data/src/data-table/pivot.ts`                                                                                                                                                                                                                                                                           |
| The pieces a request would be built from exist and are serialisable                                                                                                                                                                                    | `GridState` with a JSON schema, where `columnFilters` is a list of `{ id, value }` and each value is a filter model (`grid-state.ts` L56, L182); `ColumnFilterModel` covers text, number and date conditions with an and/or join inside a column, plus set and boolean models (`grid/filter-model.ts` L83 to L91) |
| Still open in the grid gap analysis of 2026-09-25 (in `docs/review/`): a server-side row model with server grouping, and worker-backed row models                                                                                                      | That document marks server grouping as a paid feature of the grid it compares with                                                                                                                                                                                                                                |
| A worker pattern exists in the repo                                                                                                                                                                                                                    | `packages/process/src/core/worker/create-process-worker.ts`: falls back to the main thread when a worker cannot start                                                                                                                                                                                             |
| A bench fixture exists                                                                                                                                                                                                                                 | `fixtures/grid-bench/`                                                                                                                                                                                                                                                                                            |

What is missing, in one sentence: the grid cannot ask for “rows 2,000 to 2,100 of the group Germany, sorted by revenue, with the sum of revenue per group”, so past what a browser can hold, grouping, aggregates and pivots stop working.

### 5.2 The contract (draft v0)

Types in `packages/data/src/data-table/grid/request-model.ts`. All of it is plain data and has a JSON schema beside `GRID_STATE_JSON_SCHEMA`.

```ts
export type GridGroupKey = string | number | boolean | null;

export interface GridAggregation {
  columnId: string;
  fn: "sum" | "avg" | "min" | "max" | "count" | "countDistinct" | (string & {});
}

export interface GridRequest {
  /** Echo this when answering. A new key replaces an older one for the same range. */
  key: string;
  /** Half-open row range inside the level addressed by `groupKeys`. */
  range: { start: number; end: number };
  sorting: SortingState;
  /** One entry per filtered column: the shape `GridState.columnFilters` already has. */
  filters: Array<{ id: string; value: ColumnFilterModel }>;
  globalFilter: string;
  /** Columns grouped by, outermost first. Empty: flat rows. */
  groupBy: string[];
  /** The expanded group whose children are wanted. Empty: the top level. */
  groupKeys: GridGroupKey[];
  aggregations: GridAggregation[];
  pivot?: { columns: string[]; values: GridAggregation[] };
}

export interface GridResponse<TData> {
  key: string;
  rows: TData[];
  /** Rows at this level, once known. Omit while unknown; the grid keeps asking. */
  rowCount?: number;
  /** For a pivot: the columns the values fan out into. */
  pivotColumns?: Array<{ id: string; header: string; path: GridGroupKey[] }>;
}

export interface GridRowStore<TData> {
  getSnapshot(): GridRowStoreSnapshot<TData>;
  subscribe(listener: () => void): () => void;
  resolve(response: GridResponse<TData>): void;
  reject(key: string, error: unknown): void;
  /** Drop cached blocks: everything, or one group path. */
  invalidate(groupKeys?: GridGroupKey[]): void;
}

export function createGridRowStore<TData>(options?: {
  blockSize?: number;
  maxBlocks?: number;
}): GridRowStore<TData>;
```

New grid props, all optional, all off by default:

```ts
rowStore?: GridRowStore<TData>;
onRequest?: (request: GridRequest) => void;
/** Fires when a request is no longer needed, so the app can abort it. */
onRequestCancel?: (key: string) => void;
```

Rules of the contract:

1. **The grid asks, the app answers.** The grid emits `onRequest` and renders what the store holds. It imports no transport and awaits nothing (G1, D5).
2. **A missing block is a skeleton, not an empty state.** Unresolved rows render through `Skeleton` at the final row height; one status region per grid; a rejected block shows a row-level error with a retry that re-emits the request.
3. **One request type for every responder.** A server, a worker over local rows and a test double answer the same `GridRequest` (G3).
4. **The old flags keep working.** `manualSorting`, `manualFiltering`, `manualPagination` and `onServerChange` are unchanged; a grid with `rowStore` ignores them and says so in a development warning (G2).

### 5.3 Work packages

Common to this part: agent `brand-ui-component-builder`; gate `pnpm --filter @elabs-ai/components-data typecheck lint test`, `pnpm gen && pnpm gen:check`; one headed browser pass at the end of each item from RM-280 on.

#### RM-279 Server rows: decision record and the request model

- **Finding:** §5.1.
- **Change:** a decision record in `docs/ADR/` with §5.2, G1 to G5, and one paragraph that records the hook of RM-284 as the single place a promise is awaited and why that does not breach D5. `request-model.ts` with the types, a JSON schema, a function that derives `DataTableServerArgs` from a `GridRequest`, and a documented mapping from a request to a query (filter to a where clause, `groupBy` and `groupKeys` to group by and a where on the parent keys, `range` to limit and offset or a cursor).
- **Acceptance:** the schema validates the examples in the record; the mapping is tested as pure functions on request objects, with no database.
- **Notes:** P0, effort M, model `opus`. `brand-ui-docs-writer` for the record.

#### RM-280 Server rows: the row store and `onRequest` on the grid

- **Finding:** §5.1, rows 1 and 2.
- **Change:** `createGridRowStore` (pure: a block cache with a size limit that evicts the least recently used block). The grid, when `rowStore` is set: computes the blocks the viewport needs, emits `onRequest` for the missing ones, holds back requests while the user scrolls fast, emits `onRequestCancel` for blocks that left the viewport before they were answered, and invalidates on a change of sort, filter or grouping. `aria-rowcount` and `aria-rowindex` follow the server's count.
- **Acceptance:** against a test double that answers after 200 ms, a grid over one million rows keeps at most `maxBlocks` blocks in memory while scrolling end to end; a sort change requests only the visible blocks; no layout shift when a block arrives; a rejected block can be retried from the keyboard.
- **Notes:** P0, effort L, model `opus`. Depends on RM-279. The grid integration waits for RM-245 and is a feature hook in the shape that item defines. The store itself (`row-store.ts`) does not wait and can be built and tested first. RM-242 touches the same row rendering.

#### RM-281 Server rows: groups and aggregates from the responder

- **Finding:** §5.1, row 3.
- **Change:** with `rowStore` and a non-empty `groupBy`, the top level lists groups; expanding one emits a request with its `groupKeys`; group rows show the responder's aggregates and child count; collapsing keeps the block until it is evicted. The grouping bar drives `groupBy`. Sorting applies inside each level.
- **Acceptance:** three levels of grouping over a test double; an aggregate shown on a group row equals the value in the response, never a client-side sum of loaded rows; expanding a group with 50,000 children loads one block.
- **Notes:** P1, effort L, model `opus`. Depends on RM-280.

#### RM-282 Server rows: pivot by request

- **Finding:** §5.1, row 4.
- **Change:** `pivot` on the request and `pivotColumns` on the response; the grid builds its columns from the response and keeps user column state (width, order, pin) by column id across answers. The local `pivotData` path is unchanged and becomes one of two modes.
- **Acceptance:** a pivot whose column set changes with a filter keeps the widths of the columns that remain.
- **Notes:** P2, effort M to L, model `opus`. Depends on RM-281. The pivot-builder block (RM-314) works in either mode.

#### RM-283 Server rows: a worker answers for large local data

- **Finding:** §5.1, row 7. Sorting or grouping a few hundred thousand rows on the main thread freezes input.
- **Change:** `createLocalGridResponder(rows, { worker?: boolean })`: takes a `GridRequest`, returns a `GridResponse`, and runs sort, filter, group and aggregate in a worker when one can start, on the main thread otherwise, following the process package's pattern. Documented with a threshold from the bench, not a guess.
- **Acceptance:** the same request gives the same response with and without the worker; `fixtures/grid-bench` gains the scenario and the item quotes its numbers for 100,000 and 1,000,000 rows; with the worker blocked the grid still works.
- **Notes:** P2, effort L, model `opus`. Depends on RM-280. No new dependency.

#### RM-284 Server rows: the helper hook, reference responders, documentation

- **Finding:** G1. The request and store are correct and take more wiring than one prop.
- **Change:**
  1. `useGridDataSource({ getRows })`, where `getRows(request, { signal })` is the app's own function returning a promise of a `GridResponse`. The hook returns `{ rowStore, onRequest, onRequestCancel }` and aborts through the signal.
  2. Three reference responders as documentation examples, not exports (G5): a query over HTTP for a relational database, the same for a columnar analytics database, and a cursor-based REST endpoint.
  3. A registry block `grid-server-rows-01` on a test double.
  4. A chooser in the docs and the manifest's intent data: local rows, the `manual*` flags, or the request model.
- **Acceptance:** the hook cancels the previous call when the sort changes; the block runs with no network.
- **Notes:** P1, effort M, model `sonnet`. Depends on RM-281.

## 6. Part D: primitives to contract

The primitives in `packages/ui`, raised in the order that lifts the most existing work first. Step 0 sits in waves 0 and 1 of §10, step 1 in wave 1, step 2 in wave 2, step 3 in wave 3.

### 6.1 Evidence

#### 6.1.1 Reuse is concentrated

Counted from import statements across the 245 registry blocks and the ten other packages:

| Primitive     | Blocks using it | Files in other packages | Depth today        |
| ------------- | --------------- | ----------------------- | ------------------ |
| Button        | 87              | 62                      | Thin               |
| Badge         | 95              | 16                      | Thin               |
| Card          | 94              | 15                      | Deep               |
| Skeleton      | 25              | 30                      | Thin               |
| StatePanel    | 15              | 30                      | Deep               |
| Input         | 20              | 13                      | Thin               |
| StatusBadge   | 18              | 12                      | Deep               |
| SectionHeader | 29              | 1                       | Adequate, no tests |
| Avatar        | 25              | 4                       | Thin               |
| ToggleGroup   | 22              | 5                       | Thin, no tests     |
| Typography    | 12              | 14                      | Good               |
| Select        | 13              | 11                      | Adequate           |
| Collapsible   | 2               | 20                      | Adequate, no tests |
| Tabs          | 13              | 5                       | Good               |
| Tooltip       | 2               | 12                      | Thin, no tests     |

By contrast DatePicker, DateRangePicker, Slider, Combobox and Pagination are imported by no block.

#### 6.1.2 What blocks build by hand because a primitive cannot do it

Text-pattern matches over `registry/blocks/**/*.tsx`. They show scale; read each block before changing it.

| Hand-made                                          | Blocks | Which                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A pending or submitting state kept beside a Button | 21     | app-shell, decision-record-01, forgot-password-01, grid-orders-detail-01, grid-parts, invite-members-01, login-01, marketing-book-demo-01, marketing-contact-01, marketing-features-02, marketing-hero-02, marketing-hero-03, marketing-parts, marketing-waitlist-01, order-history-01, order-receipt-01, register-01, reset-password-01, sidebar-02, terminal-session-mid-turn, two-factor-01 |
| A Spinner placed inside a Button                   | 6      | forgot-password-01, login-01, marketing-hero-03, register-01, reset-password-01, two-factor-01                                                                                                                                                                                                                                                                                                 |
| Initials worked out from a name                    | 16     | agent-ops-parts, customer-360-page, customer-story-01, incident-command-page, invite-members-01, kanban-board-01, marketing-hero-03, marketing-team-01, project-cards-01, project-hub-page, revenue-ops-page, settings-members-01, settings-profile-01, sidebar-04, sidebar-05, stat-list-01                                                                                                   |
| “Show more” or line clamping                       | 9      | agent-designer-01, blog-list-01, customer-story-01, podcast-player-01, resources-01, sidebar-04, sidebar-05, support-desk-page, video-gallery-01                                                                                                                                                                                                                                               |
| Page arithmetic                                    | 5      | blog-list-01, data-table, grid-orders-detail-01, incident-explorer-01, revenue-ops-page                                                                                                                                                                                                                                                                                                        |
| Character count on a field                         | 2      | product-reviews-01, two-factor-01                                                                                                                                                                                                                                                                                                                                                              |

#### 6.1.3 Thin primitives

A thin primitive is a styled pass-through with none of the features the large libraries treat as standard (the two largest styled React component libraries were read on 2027-01-02 as the reference).

| Primitive   | File                                           | Lines | Tests | What is missing                                                                                       |
| ----------- | ---------------------------------------------- | ----- | ----- | ----------------------------------------------------------------------------------------------------- |
| Button      | `packages/ui/src/components/button/button.tsx` | 78    | 5     | Pending state (RM-263), full width                                                                    |
| Badge       | `.../badge/badge.tsx`                          | 112   | 5     | Size, dot, count                                                                                      |
| Skeleton    | `.../skeleton/skeleton.tsx`                    | 15    | 0     | Shapes, text lines, a mode that wraps real content                                                    |
| Input       | `.../input/input.tsx`                          | 29    | 3     | Size, clear, count, pending; label and error only through Field                                       |
| Textarea    | `.../textarea/textarea.tsx`                    | 23    | 0     | Autosize, count                                                                                       |
| Avatar      | `.../avatar/avatar.tsx`                        | 125   | 6     | Size prop, status. Initials exist (`AvatarFallback name`, `initialsOf`) and 16 blocks do not use them |
| ToggleGroup | `.../toggle-group/toggle-group.tsx`            | 58    | 0     | Tests; sliding indicator is RM-236                                                                    |
| Tooltip     | `.../tooltip/tooltip.tsx`                      | 30    | 0     | Arrow, shortcut slot                                                                                  |
| Spinner     | `.../spinner/spinner.tsx`                      | 27    | 2     | Sizes                                                                                                 |
| Checkbox    | `.../checkbox/checkbox.tsx`                    | 35    | 3     | Label, size, group, card form                                                                         |
| RadioGroup  | `.../radio-group/radio-group.tsx`              | 32    | 1     | Label, size, card form                                                                                |
| Switch      | `.../switch/switch.tsx`                        | 31    | 1     | Label, size, on/off text                                                                              |
| Slider      | `.../slider/slider.tsx`                        | 131   | 11    | Marks, value readout, label                                                                           |
| DatePicker  | `.../date-picker/date-picker.tsx`              | 46    | 4     | Minimum, maximum, disabled dates, clear, format                                                       |
| Pagination  | `.../pagination/pagination.tsx`                | 94    | 6     | All page logic; display parts only                                                                    |

#### 6.1.4 Primitives with no test

ButtonGroup, ToggleGroup, Textarea, InputOTP, Label, Skeleton, Drawer, HoverCard, Tooltip, ContextMenu, Menubar, Collapsible, Kbd, Separator, ScrollArea, SectionHeader. RM-247 already covers four of them (drawer, input-otp, context-menu, menubar), plus `form`.

#### 6.1.5 Gaps that repeat

| Gap                                                               | Where                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No size on form controls                                          | Input, Textarea, Checkbox, RadioGroup, Switch, Slider have one size. Select has `sm / default`, Button and Toggle `sm / default / lg`, Meter `xs / sm / md`. The utilities `h-control-sm`, `h-control`, `h-control-lg` already exist (`packages/tokens/src/themes.css`, “CONTROL UTILITIES”) |
| Label, description and error live outside the control             | Only through `FieldRoot`, `FieldLabel`, `FieldControl`, `FieldDescription`, `FieldError` (`packages/ui/src/components/field/field.tsx`), or by wrapping the control in `FieldRow` (`packages/ui/src/components/field-row/field-row.tsx`: `label`, `description`, `error`, one control child) |
| No pending state                                                  | Button (RM-263, planned), Input, Select, Combobox                                                                                                                                                                                                                                            |
| No clear affordance                                               | Input, Select, Combobox, DatePicker                                                                                                                                                                                                                                                          |
| Choosing from a list is five components with different prop names | Select, Combobox, VirtualSelect, TreeSelect, TagInput                                                                                                                                                                                                                                        |
| Guidance is uneven                                                | Intent metadata exists for 61 ui components in the manifest                                                                                                                                                                                                                                  |

### 6.2 The primitive contract (draft v0)

One list every primitive is measured against. A clause applies only where the “applies to” column says so.

| #   | Clause                                                                                                                                                                                                                                  | Applies to                                                                                            | How it is checked                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| C1  | **Size.** `size?: "sm" \| "md" \| "lg"`, default `md`, mapped to `h-control-sm`, `h-control`, `h-control-lg` with matching text and padding. Density still scales all three. `default` stays as a deprecated alias until the next major | Every control a user operates                                                                         | Manifest shows the prop with the three values; one story per size                                                                 |
| C2  | **Labelled by construction.** Optional `label`, `description`, `error` (all `ReactNode`). When any is set the control renders itself inside `FieldRow`; when none is set the output is byte-identical to today                          | Every control that holds a value                                                                      | Test: the control has the accessible name and the description and error are referenced; snapshot of the no-props output unchanged |
| C3  | **Pending.** `loading?: boolean` shows the library's spinner in the control and sets `aria-busy`. The app sets it                                                                                                                       | Controls that trigger or wait for work: Input, Select, Combobox, VirtualSelect; Button through RM-263 | Story and test                                                                                                                    |
| C4  | **Clear.** `clearable?: boolean` and `onClear?`. A real button with a localised name, hidden when empty, disabled or read-only                                                                                                          | Text-like controls that hold a value: Input, Select, Combobox, DatePicker, DateRangePicker            | Test: keyboard reaches it; clearing fires one change                                                                              |
| C5  | **States.** Disabled, read-only, invalid and pending are each visible and never by colour alone. A non-blocking warning message joins in step 3; there is no success state (P5)                                                         | Every control                                                                                         | Story per state (`variant-coverage`)                                                                                              |
| C6  | **Form behaviour.** Controlled and uncontrolled per the conventions; `name` and `id` forwarded; submits in a native form                                                                                                                | Every control that holds a value                                                                      | Test with a native form                                                                                                           |
| C7  | **Handlers compose.** A consumer's handler never replaces an internal one                                                                                                                                                               | Every primitive                                                                                       | RM-218                                                                                                                            |
| C8  | **Test floor.** At least one interaction test (keyboard and pointer) and one exact accessible-name assertion                                                                                                                            | Every primitive                                                                                       | File exists and contains an interaction                                                                                           |
| C9  | **Guidance.** Purpose, use when, avoid when and relationships in the generated manifest                                                                                                                                                 | Every primitive                                                                                       | Manifest field present                                                                                                            |
| C10 | **No hard-coded English.** Visible and spoken strings come from the locale provider                                                                                                                                                     | Every primitive                                                                                       | RM-254                                                                                                                            |
| C11 | **Motion by role.** No animation without a motion role                                                                                                                                                                                  | Every primitive                                                                                       | RM-262                                                                                                                            |

Enforcement: one check rule, `primitive-contract`, in `scripts/check/rules/`, following the rule contract in `scripts/check/README.md` (`id`, `scope: "components"`, one-line `doc`, `baseline`, `run(ctx)`). It reads a small data file that lists each primitive and the clauses that apply to it, and verifies what can be verified statically (C1, C2, C3, C4 from the manifest's props; C8 from the test file; C9 from the manifest). The baseline ratchets per primitive so the rule can land before every primitive conforms.

### 6.3 Work packages, steps 0 to 3

Common to every package below unless it says otherwise: agent `brand-ui-component-builder`; gate `pnpm --filter @elabs-ai/components-ui typecheck lint test`, `pnpm check --rule variant-coverage,data-slot`, and `pnpm gen && pnpm gen:check` when props change; one headed browser pass at the end.

**Step 0: foundations**

#### RM-285 The primitive contract: decision record, data file, check rule

- **Finding:** §6.1.5. The same five gaps recur across about twenty primitives; nothing stops them recurring.
- **Change:**
  1. A decision record with the §6.2 table and P1 to P8.
  2. `scripts/check/rules/primitive-contract.data.mjs` (or JSON): every primitive in §6.1.3 and §7.3 with the clauses that apply.
  3. `scripts/check/rules/primitive-contract.mjs` with fixtures, baseline mode `keys` or `per-file`.
  4. One sentence in `.claude/rules/conventions.md` under Component API recording P2 as the exception for value-holding controls, and the generated conventions refreshed (`pnpm check --docs`).
- **Acceptance:** `pnpm check --rule primitive-contract` runs green on `main` with a baseline that lists today's gaps; removing `size` from a conforming primitive in a fixture fails it.
- **Gate:** `pnpm check`, `pnpm check:test`.
- **Notes:** `docs-writer` for the record, `component-builder` for the rule. Priority P0, effort M. Touches only `scripts/check/`, `docs/ADR/`, `.claude/rules/`. Intent metadata (C9) is authored in `packages/cli/lib/intent.mjs`.

#### RM-286 Shared field wiring and the size rungs

- **Finding:** `field.tsx` exports `FieldRoot` (`invalid`, `required`), `FieldLabel`, `FieldControl` (a Slot that injects `id`, `aria-describedby`, `aria-invalid`), `FieldDescription`, `FieldError`. Each control would otherwise re-implement the wrapping for C2. `FieldRow` (`packages/ui/src/components/field-row/field-row.tsx`) already stacks a label, one control child, a description and an error and wires them; the helper reuses it.
- **Change:**
  1. One internal helper in `packages/ui/src/components/field/`, used by every control for C2:

     ```tsx
     export interface FieldProps {
       label?: ReactNode;
       description?: ReactNode;
       error?: ReactNode;
       // `warning?: ReactNode` is added here by RM-303.
       required?: boolean;
       /** Class for the wrapper that appears only when label, description or error is set. */
       fieldClassName?: string;
     }
     /** Renders `control` alone when no field prop is set, otherwise inside `FieldRow`. */
     export function withField(props: FieldProps, control: ReactElement): ReactElement;
     ```

  2. An inline layout for Checkbox, RadioGroup items and Switch (label beside the control). `FieldRow` stacks (`space-y-2`), so this is new: a second layout on `FieldRow`, or a sibling part.
  3. Confirm the three height rungs carry matching text and horizontal padding; add the missing utilities to the token source, not to `themes.css` by hand.

- **Acceptance:** with no field prop the rendered markup of `Input` is unchanged (snapshot). With `label` the input's accessible name is the label (exact-string assertion) and `error` is announced once.
- **Notes:** P0, effort S–M. Depends on RM-285. No public component changes here except the helper's types.

**Step 1: defaults that reach every block untouched**

#### RM-287 Skeleton: shapes, text lines, and a mode that wraps content

- **Finding:** `skeleton.tsx` is one `animate-pulse bg-muted` box (L11), `aria-hidden`, no tests, used by 25 blocks and 30 package files. Callers hand-size boxes to imitate text and avatars. RM-237 adds the sweep and the crossfade.
- **Change:**
  1. `shape?: "box" | "text" | "circle"`; `lines?: number` for text (last line shorter).
  2. Wrapper mode: `<Skeleton loading={isLoading}>{children}</Skeleton>` reserves the children's box, hides them from assistive technology while loading, and hands over with RM-237's crossfade. Without `loading` it behaves as today.
  3. Tests (C8).
- **Acceptance:** no layout shift between skeleton and content (asserted on the box); one `role="status"` per region stays the caller's job, unchanged; reduced motion shows a still placeholder.
- **Notes:** P1, effort S–M. Depends on RM-237. ui must not import the ai package's `Shimmer`; keep it CSS-only as RM-237's notes say.

#### RM-288 Test floor for the untested primitives

- **Finding:** §6.1.4. RM-247 lists form, drawer, input-otp, context-menu and menubar. Twelve more primitives have no test, three of them among the most reused (Skeleton, ToggleGroup, SectionHeader).
- **Change:** extend RM-247 (preferred) or add a sibling item for: ButtonGroup, ToggleGroup, Textarea, Label, HoverCard, Tooltip, Collapsible, Kbd, Separator, ScrollArea, SectionHeader. Skeleton is covered by RM-287.
- **Acceptance:** each has one interaction test and one exact accessible-name assertion; no class-string locks.
- **Notes:** P1, effort M, model `sonnet`. Independent slices.

#### RM-289 Badge: size, dot and count

- **Finding:** `badge.tsx` has seven colour variants and an `appearance` prop; no size, no dot, no count. 95 blocks and 16 package files use it. RM-230 makes tint the default for status variants.
- **Change:**
  1. `size?: "sm" | "md"`.
  2. `dot?: boolean` (a leading status dot, decorative because the text carries the meaning).
  3. `count?: number` with `max?: number` (renders “99+”), `tabular-nums`, and a spoken label from the locale provider.
- **Acceptance:** stories for each; a count above `max` reads as its real value to a screen reader.
- **Notes:** P1, effort S. Coordinate with RM-230 (same file). A count pinned to the corner of another element is a different primitive (§7.3, Indicator) and is out of scope here (P7).

#### RM-290 Tooltip: arrow and shortcut slot

- **Finding:** `tooltip.tsx` exports the Radix parts with a styled content; no arrow, no place for a keyboard shortcut; no tests; used in 12 package files. RM-234 changes its motion and origin.
- **Change:** `arrow?: boolean` on `TooltipContent`; a `shortcut?: string | string[]` prop that renders `Kbd` after the text, following the conventions' rule on `Kbd` and accessible names.
- **Acceptance:** with a shortcut the tooltip's text for assistive technology is the label alone unless stated otherwise in the test; arrow follows the side and flips with it.
- **Notes:** P2, effort S. After RM-234 (same file).

#### RM-291 Spinner sizes

- **Finding:** `spinner.tsx` is one 16px icon sized by `className`.
- **Change:** `size?: "sm" | "md" | "lg"`; default unchanged.
- **Notes:** P2, effort S. Can ride with RM-289.

RM-236 (sliding indicator for Tabs, ToggleGroup and SegmentedField) already belongs to this step and needs no new item.

**Step 2: capabilities the blocks are faking**

Each package here has two halves: the capability, then moving the listed blocks onto it. The second half is part of the item.

#### RM-292 Button: full width, and the blocks use the action state

- **Finding:** RM-263 adds the pending, done and failed state and moves `ConfirmDialog`, `SchemaForm` and the copy controls onto it. The 21 blocks in §6.1.2 that keep their own pending state, six of them with a Spinner inside the Button, are not in its scope. Button also has no full-width option; callers add `w-full`.
- **Change:**
  1. `fullWidth?: boolean` on Button.
  2. Move the 21 blocks onto RM-263's state prop; remove their private spinners.
- **Acceptance:** none of the 21 blocks imports Spinner for a button; each still submits once under a double press.
- **Notes:** P1, effort M, model `sonnet` for the migration. Depends on RM-263. `apps/home/components/blocks/` holds 141 block folders that differ from the registry; move the registry blocks in this item and list the website copies that need the same change.

#### RM-293 Avatar: size, initials from a name, status

- **Finding:** `avatar.tsx` exports `Avatar`, `AvatarImage`, `AvatarFallback`, `AvatarGroup` (`max`, `total`). No size prop. `AvatarFallback` already takes `name` and shows `initialsOf(name)` (`packages/ui/src/lib/initials.ts`, exported from the `ui` root); 16 blocks compute initials themselves all the same.
- **Change:**
  1. `size?: "sm" | "md" | "lg"` on `Avatar`; `AvatarGroup` passes it down.
  2. `name?: string` on `Avatar` as well: it reaches the fallback, which already derives initials, and is the default text alternative of the image. Check `initialsOf` against one-word names, more than two words and non-Latin scripts and extend its tests.
  3. `tone?: "neutral" | "auto"`, default `neutral` (today's look). `auto` picks a stable tone from the name out of an existing token set; no new colours, and the initials meet text contrast on every tone in every theme (P6).
  4. `status?: "online" | "away" | "busy" | "offline"` rendered as a corner mark with a shape per state and a spoken label (colour is not the only channel).
  5. Move the 16 blocks onto `name`.
- **Acceptance:** none of the 16 blocks contains its own initials function; a test covers the derivation cases.
- **Notes:** P1, effort M. The blocks keep the neutral fallback when they are moved; none opts into `auto` in this item.

#### RM-294 Expandable text (new primitive)

- **Finding:** 9 blocks clamp text or build “show more” by hand; no primitive exists. The conventions require `min-w-0` with truncation, which hand-made versions miss.
- **Change:** after the dedupe step, a small component in ui:

  ```tsx
  export interface ExpandableTextProps extends HTMLAttributes<HTMLDivElement> {
    lines?: number; // default 3
    expanded?: boolean;
    defaultExpanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
  }
  ```

  The toggle appears only when the text is actually clipped, is a real button with `aria-expanded`, and takes its words from the locale provider. Then move the 9 blocks.

- **Acceptance:** short text shows no toggle; resizing the container adds or removes it; works inside a flex child.
- **Notes:** P2, effort S–M. RM-252 holds “editable text” and “overflow list”; this is neither.

#### RM-295 Pagination with page logic

- **Finding:** `pagination.tsx` exports display parts only (`Pagination`, `PaginationContent`, `PaginationItem`, `PaginationLink`, `PaginationPrevious`, `PaginationNext`, `PaginationEllipsis`). No block imports it; 5 blocks do their own arithmetic.
- **Change:**
  1. A hook and a ready component on top of the existing parts:

     ```tsx
     export interface UsePaginationOptions {
       page?: number;
       defaultPage?: number;
       onPageChange?: (page: number) => void;
       pageCount?: number; // or total + pageSize
       total?: number;
       pageSize?: number;
       siblings?: number; // default 1
       boundaries?: number; // default 1
     }
     ```

  2. Optional page-size `Select` and a localised range text (“1–20 of 300”).
  3. Move the blocks that page by hand; leave `data-table` alone if it uses the DataTable's own paging.

- **Acceptance:** the existing parts still render as today when used directly; keyboard reaches every page control; `aria-current` on the active page.
- **Notes:** P2, effort M.

#### RM-296 Input and Textarea to the contract

- **Finding:** `input.tsx` is 29 lines: a styled `<input>` with `h-control`. `textarea.tsx` is 23 lines with no tests. 20 blocks and 13 package files use Input.
- **Change:** C1 (`size`), C2 (through RM-286), C3 (`loading`), C4 (`clearable`, `onClear`); for Textarea `autosize?: boolean | { minRows?: number; maxRows?: number }`; for both `showCount?: boolean` beside `maxLength`. Move the two blocks with a hand-made count.
- **Acceptance:** with no new prop the markup is unchanged; the count is announced politely, not on every keystroke.
- **Notes:** P1, effort M. Depends on RM-286. `InputGroup` keeps owning prefix and suffix; do not duplicate them on Input. Check `clearable`, `loading` and `autosize` against the conventions' rule on behavioural props: they are capability flags with today's behaviour as default, not modes.

#### RM-297 Select to the contract, and one vocabulary for the select family

- **Finding:** `SelectTrigger` takes `size?: "sm" | "default"`. Select, Combobox, VirtualSelect, TreeSelect and TagInput name the same things differently (`emptyText`, `searchPlaceholder`, `multiple`, `allowCustomValue`).
- **Change:**
  1. Select: C1 to C4.
  2. A table of canonical prop names for the family (`value`, `defaultValue`, `onValueChange`, `placeholder`, `disabled`, `loading`, `clearable`, `emptyText`, `size`, `label`, `description`, `error`, `name`, `id`) applied to all five, old names kept as deprecated aliases.
  3. A chooser in the docs and in each component's guidance metadata: which of the five to use when.
- **Acceptance:** the manifest shows the same names on all five; every old name still type-checks.
- **Notes:** P1, effort M–L, model `opus`. Coordinate with RM-249, which extends Combobox, and RM-246.

**Step 3: form controls to market depth**

These apply the contract to the remaining controls. Little in the registry uses them today; every app built with the library does.

#### RM-298 Checkbox, RadioGroup and Switch to the contract

- **Finding:** `checkbox.tsx` (35 lines), `radio-group.tsx` (32) and `switch.tsx` (31) are Radix pass-throughs with one size and no label. Checkbox already draws the indeterminate mark. RM-230 changes their shadow.
- **Change:**
  1. C1 on all three.
  2. C2 with the inline layout from RM-286: label beside the control, description under the label, the label associated with the control (not a clickable wrapper `div`).
  3. `CheckboxGroup`: `value: string[]`, `defaultValue`, `onValueChange`, a group label, `role="group"`; `RadioGroup` takes the same group label. Use the `Fieldset` from RM-250 for the legend if it has landed.
  4. Switch: optional visible state text (`checkedLabel`, `uncheckedLabel`), localised defaults off.
- **Acceptance:** pressing the label toggles the control; the group announces its name; indeterminate still works; three sizes in every theme.
- **Notes:** P1, effort M. Depends on RM-286. After RM-230 (same files). Card forms are RM-305.

#### RM-299 DatePicker and DateRangePicker to market depth

- **Finding:** `date-picker.tsx` is 46 lines with four props (`value`, `onValueChange`, `placeholder`, `className`) and renders `<Calendar mode="single" selected={date} onSelect={setDate} autoFocus />` (L45), so no limit or disabled date can be passed. It keeps its own state when `value` is absent but has no `defaultValue`. `DateRangePicker` has `value`, `defaultValue`, `onValueChange`, `presets`, `numberOfMonths`, `placeholder`, `className`. `Calendar` passes react-day-picker through. No block uses either. RM-248 adds a time field and a date-time picker on the same Calendar.
- **Change:**
  1. DatePicker: `defaultValue`, `min`, `max`, `disabledDates` (the calendar's matcher type), `format` (options or a function; locale from the provider), `presets`, `clearable` (C4), `name` with a hidden ISO value (C6), C1, C2, and a `calendarProps` escape hatch.
  2. DateRangePicker: `min`, `max`, `disabledDates`, `clearable`, `name`, C1, C2.
  3. Week start follows the locale, with an override.
- **Acceptance:** a date outside the limits cannot be chosen by pointer or keyboard; clearing fires one change; a native form submits the ISO date; both work at 380 px.
- **Notes:** P1, effort M–L, model `opus`. Depends on RM-286. Keep the existing value type. Coordinate with RM-248: agree the shared props before either starts. Typed period entry and a compare-to range are RM-309; month, quarter, year and week pickers and a typed date field stay in the backlog (§7.3).

#### RM-300 Slider: marks and a value readout

- **Finding:** `slider.tsx` (131 lines) wraps the Radix slider; its only own prop is `thumbProps`. Range, vertical, inverted and the commit event come from the primitive. `SliderNumber` pairs a slider with a number field.
- **Change:** `marks?: Array<{ value: number; label?: ReactNode }>`; `showValue?: "hover" | "always"` with `formatValue?`; C1, C2.
- **Acceptance:** marks sit on their values at every size and in right-to-left; the readout text equals the thumb's `aria-valuetext`.
- **Notes:** P2, effort S–M. Depends on RM-286.

#### RM-301 NumberInput: prefix, suffix and steps

- **Finding:** `number-input.tsx` (356 lines) has `min`, `max`, `step`, `clamp`, `precision`, `formatOptions`. RM-217 fixed three bugs in it. RM-250 compares it with the Number Field of the second primitive foundation (ADR 0043).
- **Change:** `prefix?` and `suffix?` (outside the formatted value), `largeStep?` (Shift with arrow, Page Up and Page Down), press-and-hold on the steppers, C1, C2.
- **Acceptance:** typed, pasted and stepped values round-trip through the formatter; hold-to-repeat stops on pointer leave and on blur.
- **Notes:** P2, effort M. Depends on RM-286. After RM-250's comparison decides the base.

#### RM-302 Alert close and action; Progress indeterminate

- **Finding:** `alert.tsx` has five tone variants and no close button or action slot. `progress.tsx` has `marker`, `markerLabel` and a tone variant, and no indeterminate state.
- **Change:** Alert: `onClose?` renders a localised close button; `action?: ReactNode` aligned to the end. Progress: an indeterminate state (`value={null}`), moving by a motion role, still under reduced motion, with no `aria-valuenow`.
- **Acceptance:** closing moves focus to a sensible place; the indeterminate bar is named and announced as busy.
- **Notes:** P2, effort S.

#### RM-303 A non-blocking warning on controls

- **Finding:** only the invalid state is styled (`aria-[invalid=true]` classes on Input). P5 adds a warning and rules out a success state.
- **Change:** `warning?: ReactNode` in the shared field wiring from RM-286: shown in the message slot with the warning icon and text tone, `role="status"`, never sets `aria-invalid`; `error` wins when both are set.
- **Acceptance:** warning and error are told apart in greyscale; the warning is announced once; a form with only warnings submits.
- **Notes:** P2, effort S. After RM-296, RM-297 and RM-298, so every control picks it up from one place.

## 7. Part E: new components

### 7.1 Evidence

None of these exists in the packages at this commit (checked by folder name under `packages/ui/src/components`, `packages/data/src` and `packages/charts/src`; the dedupe step confirms each before it is built).

| Missing                                                     | Closest today                                                                                                                                                   | Who needs it                                                         |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| A confirm step without a dialog                             | `ConfirmDialog` (`packages/ui/src/components/confirm-dialog`)                                                                                                   | Row-level revoke and delete in every administration block of §8      |
| Choice cards                                                | `RadioGroup`, `Checkbox` (plain controls)                                                                                                                       | Plan pickers, permission modes, onboarding choices                   |
| A headline that restates the finding as the reader selects  | `ChartCard` takes a static `title`, `description` and `source` (`packages/charts/src/chart-card/chart-card.tsx` L91, L103); the selection toolbar shows a count | Every chart used to answer a question                                |
| A rule made of conditions across fields, with and/or groups | `FilterBar` is flat; `ColumnFilterModel` joins conditions inside one column only                                                                                | Alert rules, segments, advanced filters, the request model of Part C |
| A filter typed in plain words                               | `SearchInput`, `FilterBar`                                                                                                                                      | Search-style filtering, shown as structured filters                  |
| A typed period and a compare-to range                       | `DateRangePicker` with `presets`                                                                                                                                | Every dashboard                                                      |

### 7.2 Work packages

Common to this part: agent `brand-ui-component-builder`; the dedupe step first; gate the touched package's `typecheck lint test`, `pnpm check --rule variant-coverage,data-slot`, `pnpm gen && pnpm gen:check`; one headed browser pass at the end. Every new component meets the primitive contract of §6.2 where its clauses apply.

#### RM-304 Inline confirm

- **Finding:** §7.1, row 1. The conventions require that a destructive action confirms or offers undo; a dialog per table row is heavy.
- **Change:** two components in `ui` (N2):

  ```tsx
  export interface ConfirmButtonProps extends ButtonProps {
    onConfirm: () => void;
    /** Shown after the first press. Default from the locale provider. */
    confirmLabel?: ReactNode;
    /** Milliseconds before it returns to rest. Default 4000. */
    timeout?: number;
  }
  ```

  The first press arms the button (label and tone change, the change is announced), the second confirms; Escape, blur or the timeout disarm it. `ConfirmPopover` anchors a short question with confirm and cancel to its trigger for cases that need a sentence of explanation. After confirming, the pending state is RM-263's.

- **Acceptance:** a double press inside 300 ms does not confirm; the armed state is told apart without colour; focus stays on the button throughout.
- **Notes:** P1, effort S to M, model `sonnet`. After RM-263 (same state). A press-and-hold variant stays in the backlog.

#### RM-305 Choice cards

- **Finding:** §7.1, row 2.
- **Change:** `RadioCard` (an item of `RadioGroup`) and `CheckboxCard` (an item of the `CheckboxGroup` from RM-298): the whole card is the label; title, description, an optional leading and trailing slot; the selected card shows a mark as well as a border.
- **Acceptance:** arrow keys move between radio cards as between radio items; a disabled card says why when a reason is given.
- **Notes:** P2, effort S to M, model `sonnet`. Depends on RM-298.

#### RM-306 Insight headline

- **Finding:** §7.1, row 3. The chart-story blocks compute a headline once; nothing rewrites it when the reader selects or hovers.
- **Change:**
  1. A pure function beside the selection module: given rows, a field, a measure and a states resolver, it returns the count, total, share, average and leading value of what is selected.
  2. `ChartInsight` in `charts`: renders a sentence from that summary through a caller-supplied function, with a default per chart family taken from the existing `describe*` helpers; announced politely and not on every pointer move. It sits in `ChartCard` as the title or in a new `headline` slot.
- **Acceptance:** selecting two bars changes the sentence to their share of the total; clearing restores the resting headline; the sentence and the accessible description never disagree.
- **Notes:** P1, effort M, model `opus`. Depends on RM-274. The sentence is composed from the locale provider's templates, not concatenated English.

#### RM-307 Condition builder

- **Finding:** §7.1, row 4.
- **Change:** `ConditionBuilder` in `data`, with a serialisable value:

  ```ts
  export type ConditionNode =
    | { kind: "condition"; field: string; model: ColumnFilterModel }
    | { kind: "group"; join: "and" | "or"; children: ConditionNode[] };
  ```

  Props: `fields` (id, label, filter kind, options), `value`, `defaultValue`, `onValueChange`, `maxDepth` (default 2). It reuses the operator lists and value editors of `grid/filter-model.ts` and the column filter UI, and adds `compileCondition(node)` beside `compileFilter` for local rows. `GridRequest` gains an optional `condition` for responders that accept the tree.

- **Acceptance:** a rule with a nested group round-trips through JSON; every row and group is reachable and removable from the keyboard; the rule reads aloud as a sentence.
- **Notes:** P1, effort L, model `opus`. Depends on RM-279 for the request field; independent otherwise.

#### RM-308 Plain-words filter

- **Finding:** §7.1, row 5.
- **Change:** an input in `data` beside `FilterBar`. The host passes the text's interpretation back as data: for each phrase, its span, the filter it became, and alternatives with counts when a word is ambiguous. The component marks the phrases, offers the alternatives, and shows a pending state while the host is parsing (`loading`). It parses nothing itself (N3).
- **Acceptance:** with a fixed interpretation in a story, choosing an alternative fires one change; an unparsed phrase is marked and explained, not dropped.
- **Notes:** P2, effort M, model `opus`. After RM-307 (shared filter editors).

#### RM-309 Typed periods and a compare-to range

- **Finding:** §7.1, row 6.
- **Change:** on `DateRangePicker`: typed entry of a period through a pure, locale-aware parser with a fixed grammar (relative periods, quarters, months, years, explicit ranges); and an optional second range, `compare`, with the presets previous period and previous year and a custom range.
- **Acceptance:** typed and picked ranges give the same value; the comparison range follows the main range when a preset is chosen; both are announced.
- **Notes:** P2, effort M to L, model `opus`. Depends on RM-299.

#### RM-310 Controls inside a sentence, and number scrubbing (optional)

- **Change:** `InlineSelect` and `InlineNumber`, explicit components that sit in running text (“alert when revenue falls below 10 % for 3 days”); a `scrub` option on `NumberInput` so dragging its label changes the value.
- **Notes:** P3, effort M. After RM-297 and RM-301.

#### RM-311 Small utilities (optional)

- **Change:** a shortcut recorder (pairs with RM-252's hotkey hook and `KeyboardShortcuts`); a countdown hook and component; an image compare slider; a signature pad.
- **Notes:** P3, effort M, model `sonnet`. Independent slices; may ride with RM-257.

#### RM-312 Chart additions (optional)

- **Change:** a `baseline` point on `LineChart` so values read as change from it; a ridge kind on `DistributionChart`; a packed layout on its strip kind so every record shows without overlap; a horizon chart.
- **Notes:** P3, effort M to L, model `opus`. Beside RM-256.

### 7.3 Backlog

Recorded, not itemised (P8): a busy overlay over a region; a count or dot pinned to a corner (Indicator); month, quarter, year and week pickers; a typed date field; circular progress in `ui`; press-and-hold confirm. A signature transition on an existing component is a motion role on that component and belongs to the motion items, never a second component.

## 8. Part F: blocks

### 8.1 Evidence

The registry holds 245 blocks. None of the names below exists in `registry/blocks/`; the nearest existing blocks are named so the dedupe step starts there.

### 8.2 Work packages

Common to this part: registry blocks authored in `registry/registry.items.json` through `/new-registry-item`, `registry.json` regenerated by `pnpm gen`; sample data only, no model call and no fetch (D5); each block uses the primitives and components of this package and builds none of them by hand (B2); gate `pnpm check`, the registry build, and one headed browser pass per family in both themes. Each block is a slice; a family may be split across agents.

#### RM-313 Blocks: access and administration

| Block                  | What it is                                                                        | Nearest today                               |
| ---------------------- | --------------------------------------------------------------------------------- | ------------------------------------------- |
| `share-access-01`      | A dialog with a people picker, a role per person, link access and copy link       | `invite-members-01`                         |
| `roles-permissions-01` | A roles by permissions table; a locked cell says why                              | `settings-notifications-01`                 |
| `api-keys-01`          | A key table, a create dialog that shows the secret once, revoke with confirmation |                                             |
| `settings-security-01` | Active sessions, password change, two-factor state                                | `two-factor-01`, `security-operations-page` |
| `webhooks-01`          | Endpoints, a delivery log, a payload view, a test tab                             |                                             |
| `domain-verify-01`     | Records to copy, a check button, a status per record                              |                                             |

- **Notes:** P1, effort L, model `sonnet`. Depends on RM-304, RM-292, RM-293, RM-297.

#### RM-314 Blocks: data and analytics

| Block                     | What it is                                                                               | Nearest today                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `import-wizard-01`        | Upload, map columns, preview with validation, confirm                                    |                                                                      |
| `pivot-builder-01`        | Field wells for rows, columns and values over the grid's pivot                           | `pivotData`, `DataGrid`                                              |
| `metric-explorer-01`      | Pick a measure and a dimension; a chart and the table behind it                          | `AutoChart`                                                          |
| `kpi-explainer-01`        | A number, its change, and the ranked drivers of the change with their amounts            | `kpi-movers-01`, `kpi-composition-01`: confirm it is not a duplicate |
| `chart-story-target-01`   | A distribution with a target the reader moves; the headline restates the share beyond it |                                                                      |
| `uptime-status-01`        | A 90-day strip per service, current state, incident timeline                             | `kpi-status-threshold-01`                                            |
| `facet-range-01`          | A numeric range filter with the distribution behind it                                   | `FacetFilter`                                                        |
| `chart-story-bar-race-01` | Ranked bars over time with play controls                                                 | Check rank-change motion against RM-267 first                        |

- **Notes:** P1, effort L, model `opus`. Depends on RM-306, RM-275; RM-282 is optional for the pivot builder.

#### RM-315 Blocks: AI and agents

| Block                    | What it is                                                                                                 | Nearest today              |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------- |
| `eval-suite-01`          | Test cases by models with pass rate and the diff of a failing case                                         |                            |
| `document-extraction-01` | A source document with highlights beside the extracted fields and their confidence; uncertain fields first |                            |
| `mcp-servers-01`         | A server list, tools per server, connection state, a configuration form                                    |                            |
| `task-to-merge-01`       | A coding task from request to merge on one screen: plan, diff, tests, merge                                | `agent-trace-waterfall-01` |
| `voice-mode-01`          | A live level meter, a rolling transcript, a microphone picker                                              |                            |
| `prompt-studio-01`       | A prompt editor, a variables form, side-by-side runs, version history                                      |                            |
| `ai-rewrite-01`          | Select text, say how it should read, accept or reject the tracked change in place                          |                            |
| `agent-budget-01`        | A budget per agent, approvals above a limit, a receipt per purchase with the agent's reason                |                            |
| `model-compare-01`       | One prompt, two or more models, tokens and latency per answer                                              | `compare-page`             |
| `grid-ai-enrich-01`      | A grid column filled by an agent cell by cell, with pending and failed states                              | `grid-live-blotter-01`     |

- **Notes:** P2, effort L, model `sonnet`. Depends on RM-292, RM-296, RM-304. Conversation parts come from the `ai` package; these blocks render states, they run nothing.

#### RM-316 Blocks: application templates

| Block                    | What it is                                                                                     | Nearest today                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `docs-site-page`         | A left tree, an article, a table of contents, search                                           | Check whether `apps/home` holds one that can be lifted |
| `invoice-editor-page`    | Editable line items with totals beside a printable preview                                     | `order-receipt-01`                                     |
| `notification-center-01` | The full list with filters, read state and bulk actions                                        | `settings-notifications-01`                            |
| `live-list-01`           | A shared checklist: who added what, and a pill that holds incoming changes while someone reads |                                                        |

- **Notes:** P2, effort M to L, model `sonnet`. Depends on RM-293, RM-295.

#### RM-317 Blocks: small ones that ride along

- **Change:** a split button, an expanding search, a share sheet, an upgrade prompt, a seat manager, a referral card. Each is added with the family item whose files it touches, or here if none does.
- **Notes:** P3, effort M, model `sonnet`.

## 9. Changes to existing items

| Item             | Track                      | Change                                                                                                                                                                       |
| ---------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RM-205           | chart-definitions          | Depends on RM-268, RM-269 and RM-271; each removal carries a breaking record; not cut inside ninety days of the previous major without a waiver (RM-272)                     |
| RM-130           | agent-native (finished)    | RM-271 reuses its tarball packing                                                                                                                                            |
| RM-133           | agent-native               | The RM-270 spike considers its optional browser peer before adding another mechanism                                                                                         |
| RM-134           | agent-native               | Its everyday screens and the families of §8 are separate lists; no name appears in both                                                                                      |
| RM-215           | library-uplift             | RM-270 lands on the tool versions this item leaves                                                                                                                           |
| RM-245           | library-uplift             | Value selection (RM-275) and the grid side of the request model (RM-280 to RM-282) land after this item, as feature hooks in the shape it defines                            |
| RM-242           | library-uplift             | Shares row rendering with RM-280                                                                                                                                             |
| RM-225           | library-uplift             | RM-276 uses its keyboard path; same files, RM-276 merges after                                                                                                               |
| RM-214           | library-uplift             | RM-276 is checked against the map engine major if both are in flight                                                                                                         |
| RM-224           | library-uplift             | The insight headline (RM-306) and the chart's accessible description must agree                                                                                              |
| RM-237           | library-uplift             | Shapes and the wrapper mode come in RM-287 and build on its crossfade                                                                                                        |
| RM-246           | library-uplift             | The size vocabulary is `sm / md / lg` (P3); coverage is required by contract clause C1; `default` stays a deprecated alias                                                   |
| RM-247           | library-uplift             | Add the eleven primitives from RM-288, or point to it                                                                                                                        |
| RM-249           | library-uplift             | Combobox props follow the canonical select-family names from RM-297                                                                                                          |
| RM-250           | library-uplift             | The password field and masked input meet the contract (C1, C2, C4) from the start. Its Number Field comparison gates RM-301; its `Fieldset` serves the group label in RM-298 |
| RM-252           | library-uplift             | Expandable text is RM-294, separate from editable text and the overflow list; the shortcut recorder (RM-311) uses its hotkey hook                                            |
| RM-256           | library-uplift             | RM-312 sits beside it                                                                                                                                                        |
| RM-257           | library-uplift             | RM-311 may ride with it                                                                                                                                                      |
| RM-263           | library-uplift             | Points to RM-292 for the block migration and to RM-304 for inline confirm; the prop name stays inside the `loading` vocabulary                                               |
| RM-267           | library-uplift             | The bar-race block (RM-314) checks rank-change motion against it                                                                                                             |
| RM-230           | library-uplift             | Shares `badge.tsx`, `tooltip.tsx` and the choice controls with RM-289, RM-290 and RM-298; merge order in the notes                                                           |
| RM-234           | library-uplift             | Shares `tooltip.tsx` with RM-290                                                                                                                                             |
| RM-248           | library-uplift             | Agree the shared date props with RM-299 before either starts                                                                                                                 |
| RM-069 to RM-088 | dashboard-surface (parked) | If the pack is revived, it imports the selection module of RM-273 from `ui` and drops its own copy                                                                           |

## 10. Order

```
wave 0   RM-268 api-surface rule · RM-273 selection module · RM-279 request model · RM-285 primitive contract · RM-288 tests
         (all five start at once)

wave 1   RM-269 codemods apply (after RM-268) · RM-270 visual regression spike
         RM-274 charts re-export (after RM-273)
         RM-280 row store and onRequest (after RM-279; the grid side after RM-245)
         RM-286 field wiring (after RM-285) · RM-287 Skeleton (after RM-237) · RM-289 Badge (with RM-230)
         RM-290 Tooltip (after RM-234) · RM-291 Spinner

wave 2   RM-271 upgrade fixture (after RM-269)
         RM-275 grid and filters (after RM-273 and RM-245) · RM-276 maps (after RM-273, RM-225)
         RM-281 groups and aggregates (after RM-280)
         RM-292 Button (after RM-263) · RM-293 Avatar · RM-294 expandable text · RM-295 Pagination
         RM-296 Input and Textarea (after RM-286) · RM-297 Select and the select family (after RM-286, with RM-249)
         RM-304 inline confirm (after RM-263) · RM-306 insight headline (after RM-274) · RM-307 condition builder (after RM-279)

wave 3   RM-272 next major under the policy (after RM-268, RM-269, RM-271; then RM-205)
         RM-277 process adapters · RM-278 selection bar, URL state, reference block (after RM-275, RM-276)
         RM-282 pivot (after RM-281) · RM-283 worker (after RM-280) · RM-284 hook and references (after RM-281)
         RM-298 choice controls (after RM-286, RM-230) · RM-299 dates (after RM-286, with RM-248) · RM-300 Slider (after RM-286)
         RM-301 NumberInput (after RM-286, RM-250) · RM-302 Alert and Progress · RM-303 warning (after RM-296, RM-297, RM-298)
         RM-305 choice cards (after RM-298) · RM-308 plain-words filter (after RM-307) · RM-309 periods (after RM-299)

wave 4   RM-313 access and administration (after RM-304, RM-292, RM-293, RM-297)
         RM-314 data and analytics (after RM-306, RM-275) · RM-315 AI and agents (after RM-292, RM-296, RM-304)
         RM-316 application templates (after RM-293, RM-295) · RM-317 small blocks
         RM-310 · RM-311 · RM-312 (optional)
```

Critical paths:

- To a major that can be trusted: RM-268 → RM-269 → RM-271 → RM-272 → RM-205.
- To linked analysis: RM-273 → RM-275 → RM-278.
- To server-scale rows: RM-279 → RM-280 → RM-281 → RM-284.
- To the first new blocks: RM-285 → RM-286 → RM-297 → RM-313.

Two chains wait on the uplift track: the grid's value selection (RM-275) and server-scale rows from RM-280 on need RM-245, the DataTable split, which itself follows RM-242.

Files that several items touch, one merge at a time: `packages/data/src/data-table/data-table.tsx` (RM-275, RM-280, RM-281, RM-282, RM-242, RM-245); `badge.tsx` and `tooltip.tsx` (RM-289, RM-290, RM-230, RM-234); the date pickers (RM-299, RM-309, RM-248); `registry/registry.items.json` (every slice of §8, RM-292, RM-293, RM-294, RM-295, RM-278, RM-284).

## 11. Not verified

**Release stability**

- Whether `main` already differs from the 6.4.0 surface in a breaking way was not checked; RM-268's first run answers it.
- The released manifest carries a deprecation field for chart props only. For every other package, removals in the first major under the rule need their earlier deprecation shown by hand in the breaking record.
- How the generator produces the chart `deprecated` entries (from JSDoc or from the chart definitions) was not traced; RM-268 step 4 starts there.
- Whether extra JSON files under `.changeset/` disturb the changesets tool; hence the proposed folder under `docs/releases/`.
- What “VP-03” covers; it is referenced in `docs/SKILLS.md` and `docs/DEPRECATION.md` and was not found as an item.
- The “tripwire” `docs/DEPRECATION.md` §2 mentions for the 6.0 Version PR was not found under `scripts/` or `.github/`; find it before writing the cadence check.
- No screenshot tool was tried. Run time and false-difference rate for 245 blocks in two themes are unknown.

**Selection**

- `roadmap/README.md` still lists the dashboard-surface track (RM-069 to RM-088) with a folder that is not at this commit; its code is in `parked/dashboard-pack/`.
- How much of the parked local driver moves unchanged was not tried; its row registration was written for dashboard tiles.
- How excluded rows should look in the grid's card layout and in pinned rows was not designed.
- The API in §4.2 is a proposal. It has not been compiled.

**Server-scale rows**

- How the existing virtualisation computes its window, and so how blocks map to it, was not read.
- No measurement was run. The bench fixture was listed, not executed.
- The API in §5.2 is a proposal. It has not been compiled.

**Primitives**

- Reuse counts come from import statements. A primitive reached only through another component is not counted.
- The hand-made counts in §6.1.2 are text-pattern matches. Each block needs a read before it is changed; some matches will be false.
- Depth verdicts are a judgement from the source and the manifest. Nothing was rendered.
- How far the 141 block folders under `apps/home/components/blocks/` have drifted from `registry/blocks/` was not measured; one compared pair differs.
- The API sketches in §6.3 are proposals. None has been compiled.
- Market depth was read for fourteen primitives in one of the two reference libraries and five in the other; some pages were stored copies from October to December 2026.

**New components and blocks**

- “Does not exist” was checked by folder and block name, not by behaviour. A component with another name may already cover part of an item; the dedupe step decides.
- The nearest existing blocks were matched by name. None was opened for this part.
- No block was designed. Each row in §8 is a brief, not a layout.

**Raised and left out of this package**

- Published agent success rates per release (RM-131 holds the benchmark).
- Accessibility evidence as a generated artifact per component: keyboard map, names, contrast per theme.
- A testing kit for consumers: `./test` exports exist for `charts`, `flow` and `process`, not for `ui`, `data` or `ai`.
- Print and PDF export, a second spec family with a round trip, and a generated design kit.
