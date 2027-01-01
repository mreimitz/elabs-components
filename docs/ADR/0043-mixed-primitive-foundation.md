# ADR 0043 — Mixed primitive foundation: Radix for what exists, Base UI or React Aria for new hard parts

- **Status:** Accepted 2027-01-01
- **Date:** 2027-01-01
- **Deciders:** Manuel Reimitz (maintainer); drafted for RM-206 by the library-uplift track
- **Context:** [`docs/review/2027-01-01-library-review.md`](../review/2027-01-01-library-review.md)
  §1 (the decision), §2 (the gaps), §8 (dependencies) and §9 (the market)
- **Issue:** RM-206 (no GitHub issue — the track is tracked in `roadmap/library-uplift/` only).
  Blocks RM-221, RM-248, RM-249 and RM-250.
- **Related:** ADR [0008](./0008-ai-sdk-types-only-dependency.md) (the other dependency-discipline
  ADR behind D6), ADR [0010](./0010-border-strong-token.md) (its 2027-01-01 amendment records the
  form-control outline decision taken on the same day), ADR
  [0041](./0041-media-primitives-in-ui.md) §8 (`charts-reuse` keeps its `@base-ui` ban)

## Context

Interactive behaviour in `ui` comes from Radix. `packages/ui/package.json` declares 28 separate
`@radix-ui/react-*` packages, and no package declares Base UI or React Aria. No ADR records why; the
only written rules are "Lean on Radix/React Aria" in the conventions and a `@base-ui/*` import ban
that covers charts alone.

Two things changed in 2026. shadcn made Base UI its default primitive layer on 2026-07-02, with
React Aria as a third base, and says Radix is not deprecated. And the gaps the review found sit
where Radix has no primitive: editing a time segment by segment, free text with suggestions,
selecting several options from a filtered list. Base UI and React Aria already solve those
problems, including their keyboard and screen-reader behaviour.

So there are two questions: whether to move what exists, and what a new component may build on.

## Decision

### 1. Existing components stay on Radix

No component is ported for the sake of the port. RM-209 consolidates the 28 packages into the
unified `radix-ui` package; that changes import paths, not the layer.

### 2. A new component may use Base UI or React Aria where that layer solves the hard part

The hard part is behaviour we would otherwise write ourselves: focus movement, typeahead, segment
editing, selection semantics, announcements. Where a native element or Radix is enough, use that.
The choice is made per component and named in the PR.

### 3. Which gap may use which layer

| Gap                                    | Item   | Layer                         | Why                                                                                                                                  |
| -------------------------------------- | ------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Time field                             | RM-248 | **React Aria**                | Segment editing is the hard part. Base UI has no date or time parts                                                                  |
| Date-time picker                       | RM-248 | React Aria, through TimeField | Composes the existing `Calendar` with the new time field; it adds no layer of its own                                                |
| Autocomplete (free text + suggestions) | RM-249 | **Base UI**                   | Ships the primitive; nothing in `ui` covers it                                                                                       |
| Multi-select and async combobox        | RM-249 | cmdk as today, or **Base UI** | `Combobox` exists, so §4 applies: extend it in place, or move it whole with its public API unchanged                                 |
| Password field                         | RM-250 | none needed; Base UI allowed  | The existing copy-own part is promoted into `ui`. Base UI's Password Field is a preview; use it only if it replaces code we maintain |
| Number field                           | RM-250 | ours, or **Base UI**          | `NumberInput` exists, so §4 applies: RM-250 compares the two and adopts only if that removes code                                    |
| Masked, phone and currency input       | RM-250 | none                          | A native input with formatting                                                                                                       |
| Fieldset, native select                | RM-250 | none                          | Native elements                                                                                                                      |
| Sortable list, Kanban                  | RM-251 | none                          | dnd-kit, already in the monorepo, carries the keyboard drag                                                                          |

A gap that is not in the table (the small primitives of RM-252, the event calendar of RM-253, the
question card of RM-255) starts from native elements and Radix. It may use either layer if it meets
§2 and §5, and its PR says why. Any other primitive library needs an amendment to this ADR.

### 4. Existing components that do not get their hard part from Radix

`Combobox` filters through cmdk and `NumberInput` is hand-written, so "stays on Radix" does not
settle them. Each may move to Base UI on one condition: its public API stays as it is. The move is
then complete, not partial (§5, first rule).

### 5. Rules for both layers

1. **No component mixes two layers internally.** One interaction (its focus, dismissal and
   positioning) belongs to one layer. An autocomplete on Base UI therefore uses Base UI's popup, not
   our Radix-based `Popover`. Placing one finished component inside another through its public API,
   as the date-time picker does with the time field, is composition and is allowed.
2. **Free licence only**, as for every dependency. The adopting PR names the licence.
3. **Tree-shakeable.** The adopting PR shows that a bundle importing an unrelated component, such as
   `Button`, contains none of the new layer.
4. **The layer does not show.** Props, `data-slot`, `className`, refs, tokens and the focus ring
   follow the conventions as for any other component, and no type from the layer is re-exported.
5. **Charts stays free of `@base-ui/*`.** The `charts-reuse` rule is unchanged.

### 6. A full move is reviewed in 2027

Whether everything should move to one layer is looked at again during 2027, with the components
built under this ADR as the evidence. Until that review changes this ADR, §1 holds.

## Options considered

| Option                                | Verdict                                                                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Radix only                            | rejected — the time field and autocomplete would be hand-written, which the accessibility rules tell us not to do                 |
| Move everything to Base UI now        | rejected — Radix is not deprecated, so a rewrite of every overlay and control carries regression risk and closes none of the gaps |
| Move everything to React Aria now     | rejected — the same cost and risk                                                                                                 |
| Mixed, with one layer per component   | **chosen** — the gaps close on tested behaviour and shipped components do not change                                              |
| Mixed, with layers combined as needed | rejected — two focus and dismissal systems inside one interaction conflict                                                        |

## Consequences

- RM-248, RM-249 and RM-250 can start without asking again which layer to use.
- `ui` may gain up to two more primitive dependencies. Each arrives with the first component that
  needs it, never ahead of one.
- Maintainers will read more than one primitive API. State attributes and composition props differ
  between layers, so styling copied from a Radix-based component needs checking on the new one.
- Consumers see no difference in how components are imported, themed or composed.

## Watch for

- **A second layer arriving by habit.** A dialog, menu or tooltip has a Radix-based component here
  already; a new one on another layer is a duplicate, and the dedupe step should stop it.
- **Nested overlays from different layers.** Composition is allowed, but Escape, outside-click and
  focus return across the two need a keyboard test in the component that nests them.
- **Preview parts.** A primitive its own project marks as preview can change; pin it or wait.

## Maintainer confirmation

- [x] Mixed foundation: existing components stay on Radix; new components may build on Base UI or
      React Aria where that layer already solves the hard part (2027-01-01).
