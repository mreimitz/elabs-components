# Motion with purpose: adopted plan — 2027-01-02

The motion plan of 2027-01-02, checked against `main` at `57b32d54` and adopted into `roadmap/library-uplift/` wave 4 (RM-233 … RM-238, RM-262 … RM-267).

How to read this: §1 is the result of the check. §2 holds the settled decisions. §3 to §5 are the specification the items refer to: roles, key moments, guardrails. §6 is the order of work. §7 lists what is left out. §8 lists what is not verified.

## 1. What the check found

### 1.1 Confirmed

- Of the ten floating and modal surfaces in ui, only `NavigationMenu` enters on `--ease-entrance`; the other nine use the global default, `--ease-standard`.
- `Dialog` has no exit scale, no duration of its own (260ms) and the command palette inherits that. `Sheet` runs at 380ms with the right curves.
- No component in `packages/*/src` uses Radix's transform-origin variable.
- `Wizard` has no step transition, the tabs indicator is an instant swap, `Button` has no pending or result state, `MetricGrid reveal` exists and defaults to off.
- No CSS reads `data-register` today.

### 1.2 Corrected

| The plan said                                                                                                                      | What holds                                                                                                                                                                                                                                                                                           | Consequence                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Changing entrances to `--ease-entrance` makes motion land, because the current curve covers 80% of the movement in the first 104ms | The entrance curve is faster at every point: it covers 80% after 71ms of 260ms, against 103ms today. At 380ms it covers 80% after 104ms, the same as today's dialog                                                                                                                                  | The curve alone will not make motion more noticeable. Origin, scale, travel and duration must carry it. RM-234 compares variants before rolling one out |
| A tab switch moves nothing                                                                                                         | `TabsContent` already fades and slides 4px on the entrance curve. Only the indicator is instant                                                                                                                                                                                                      | RM-264 changes the direction and distance of an existing motion                                                                                         |
| Reduced motion keeps a fade of up to 160ms, "already the library's rule"                                                           | The guidelines say movement goes and fades may stay, but the code collapses every token duration to 0.01ms, and the operating-system backstop does the same with `!important`                                                                                                                        | The near-zero behaviour stays. Keeping fades would be a separate accessibility decision                                                                 |
| Role tokens are covered by `theme-parity`                                                                                          | `theme-parity` exempts motion timing, which is global and not per theme                                                                                                                                                                                                                              | Roles are `:root` machinery with a per-register override, named `--motion-*`                                                                            |
| View changes use View Transitions, and click targets are live from the first frame                                                 | Tested in Chromium 148: a default View Transition blocks clicks on the whole page. Limited to the content area it frees the shell, but the content still ignores clicks. A plain CSS entrance blocks nothing. A second transition also cancels a running one, and the theme switch already uses them | View changes are a CSS entrance (RM-264)                                                                                                                |
| The highlight glides between menu items and command results                                                                        | That breaks the plan's own frequency guardrail: arrow keys and pointer moves get colour only                                                                                                                                                                                                         | The glide covers tabs, segmented controls and the active navigation marker (RM-236)                                                                     |
| KPI count-up lands in `MetricCard` with CSS only (RM-237)                                                                          | `MetricCard` is in ui; the number animation library is a dependency of charts only                                                                                                                                                                                                                   | Count-up moves to charts, on the existing number component (RM-265)                                                                                     |
| A new check rule, `motion-roles`                                                                                                   | `motion-tokens` exists and covers charts, ai and the website, not ui or data                                                                                                                                                                                                                         | Widen that rule; add no second one (RM-262)                                                                                                             |
| RM-235 to RM-237 come before or beside the roles                                                                                   | They would be written on raw values and rewritten afterwards                                                                                                                                                                                                                                         | The roles (RM-262) come first                                                                                                                           |

### 1.3 Found on the way

- **Motion settings on a page region do not work.** `--t-*` is computed once at `:root`, so `data-motion-pref="reduced"` on a region changes `--motion-factor` but not the durations inside it. Reproduced with the same declarations in Chromium; not tried in a full app. `density.css` documents the same trap and its fix, which is to redeclare the derived values on the region. Fixed in RM-233; RM-262 needs the same pattern for the register.
- **Guidance contradicts itself.** The enterprise skill tells agents to keep motion under about 200ms; the tokens run menus at 260ms and dialogs at 380ms. RM-262 aligns the text.
- **`brand-ui audit` blocks overshoot easing in the `product` register** and only advises in `brand`. Springs in `product` therefore do not overshoot.
- **The `brand` register has no user yet.** No shipped template, block or website page sets it. Build and judge `product` first.

## 2. Settled decisions (2027-01-02)

| #   | Decision                                                                                                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Productive motion everywhere, expressive motion in a few key moments (§4)                                                                                                                                                     |
| M2  | The register steers intensity: `product` is productive, `brand` is expressive. No new setting. ADR 0020, which says the register has no CSS, is amended. The system / reduced / full preference stays a separate, higher gate |
| M3  | CSS first; the Motion library only where CSS cannot do it                                                                                                                                                                     |
| M4  | All four surfaces count: shell and navigation, dashboards, tables and forms, chat                                                                                                                                             |

## 3. Motion roles

A role bundles duration, easing, distance and scale under the name of its purpose. Values are starting points for RM-234 and RM-262, not final numbers.

| Role             | Used by                                                                       | `product`                                                      | `brand`             |
| ---------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------- |
| `enter-floating` | Menus, popover, select, tooltip, hover card                                   | Grow from the trigger, scale 0.96, fade; 260ms, entrance curve | Scale 0.92          |
| `exit-floating`  | Same                                                                          | Shrink toward the trigger to 0.98, fade; 160ms, exit curve     | Same                |
| `enter-modal`    | Dialog, alert dialog, command palette; sheet and drawer keep their edge slide | Rise 16px, scale 0.97, fade; 380ms, entrance curve             | Rise 24px           |
| `exit-modal`     | Same                                                                          | Scale 0.98, fade; 260ms, exit curve                            | Same                |
| `expand`         | Accordion, collapsible, row expand, panel width, inline error                 | Height and fade; 260ms, standard curve                         | 380ms               |
| `glide`          | Tabs indicator, segmented control, active navigation marker                   | One element moves; 260ms, spring without overshoot             | Slight overshoot    |
| `press`          | Button, toggle, tab trigger, chip                                             | Scale 0.98; 160ms                                              | Scale 0.97          |
| `result`         | Button result, copy                                                           | Icon and label swap in place; 260ms                            | Adds a drawn check  |
| `emphasis`       | Changed tile, new row                                                         | One wash, fades over 600ms, never repeats                      | Same                |
| `data-update`    | KPI numbers, meters, progress                                                 | Old value to new; 380ms                                        | 600ms               |
| `view-change`    | Page content, tab panels, wizard steps                                        | Fade with an 8px shift in the direction of travel; 260ms       | 16px                |
| `stagger`        | Tile grids, card lists, first load                                            | 40ms per item, 300ms in total at most                          | 60ms, 480ms at most |

- An exit is never slower than its entrance.
- Every duration passes through the existing motion gate. Under reduced motion all of them collapse to the near-zero floor.
- Charts keep their own timing tokens (`--t-chart-*`) and their motion prop group (ADR 0042). `data-update` does not reach chart marks.

## 4. Key moments

Rare, important, and allowed to be felt in the `product` register too. Everything else is productive.

| Surface              | Key moment                                                                                                | Item   |
| -------------------- | --------------------------------------------------------------------------------------------------------- | ------ |
| Shell and navigation | View change: the shell stays still, the content enters in the direction of travel                         | RM-264 |
| Shell and navigation | Command palette opens as a modal                                                                          | RM-234 |
| Dashboards           | First load: tiles in reading order, numbers count up, charts after the tiles; 1.2s at most, once per view | RM-265 |
| Dashboards           | A filter lands: numbers roll, changed tiles get one wash, unchanged tiles do not move                     | RM-265 |
| Tables and forms     | Action result: the button shows pending, then done or failed, in place                                    | RM-263 |
| Chat                 | A message arrives and streams; settled text never re-animates                                             | RM-238 |

## 5. Guardrails

1. Every animation names a role, and so a purpose.
2. Frequency sets the ceiling. Hover, arrow keys, typing and cell edits get colour and at most `press`.
3. One expressive motion per user action.
4. Nothing waits for an animation. Everything is interruptible and clickable from the first frame.
5. Load sequences run once when a view mounts, never on refetch, sort or filter.
6. Above a set item count, per-item motion is skipped.
7. Transform and opacity only, plus height through the collapsible path and the existing panel width tween.
8. Nothing loops except live status and progress.
9. Motion is never the only signal.
10. The reduced-motion gate wins over the register.

## 6. Order of work

```
Arrive       RM-233 consistency ──► RM-262 motion roles (pilot: RM-234's surfaces)
Name                                  │
                                      ├─► RM-234 floating and modal surfaces (also after RM-229)
                                      ├─► RM-235 springs and press ─► RM-236 glide ─► RM-264 view change and direction
Connect                               ├─► RM-237 skeleton, lists, row expand ─► RM-265 dashboard
Key moments                           ├─► RM-263 button result (also after RM-220)
                                      └─► RM-238 chat (also after RM-242)
Show         RM-266 templates, blocks and skills, after the key moments
Optional     RM-267 row reorder, after RM-245
```

Proof, used by every item: a play function in a headed browser asserts that the expected animation ran (`document.getAnimations()`), and the same step under `reduced` shows none longer than 1ms. Before-and-after recordings are kept for dialog, command palette, dashboard first load, filter and chat message.

## 7. Left out

| Idea                                                | Why                                                                                                 |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| List row becomes the detail header (shared element) | Needs View Transitions or Motion layout, and both the blocking and the router question solved first |
| Chart drill-down growth                             | Belongs to the charts track                                                                         |
| Save bar                                            | There is no save bar component to animate                                                           |
| Toast                                               | The library review rated it good; RM-210 upgrades the library behind it first                       |
| Agent-designed surface fading in part by part       | Revisit after RM-238                                                                                |
| Drag and drop settle                                | Lands with the sortable, RM-251                                                                     |

## 8. Not verified

- No role value has been seen running. RM-234 exists to judge them on screen.
- Blocking behaviour of View Transitions was tested in Chromium only, on a minimal page.
- The region bug was reproduced on a minimal page, not in a consumer app.
- Browser support for `@starting-style` and `linear()` was not checked against the library's supported browsers; RM-235 and RM-237 do that first.
