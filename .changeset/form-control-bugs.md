---
"@elabs-ai/components-ui": minor
---

`Wizard`, `TagInput` and `NumberInput` keep what the user enters.

- `Wizard`: an inline `validate` no longer moves focus out of the field on every keystroke. The step takes focus only when the active step changes, so it no longer takes focus on page load.
- `TagInput`: pasting `a,b,c,` adds all three tags in one `onValueChange` call. With `name` set, a form now submits one entry per tag; before, it submitted the text still being typed and no tags. Text still in the draft at submit is not submitted unless `addOnBlur` is set, and an empty tag list submits no key under `name`.
- `NumberInput`: typed decimals are no longer rounded to the step, so `2.5` stays `2.5` with the default step. A field that relied on the default `step={1}` for whole numbers should set the new `precision={0}`. Without `precision`, the value is rounded to what `formatOptions` can show.
- `NumberInput`: it reads back its own percent, currency and unit text. A percent field now takes `60` or `60%` as `0.6`; before, `60` became `6,000%`.
- `NumberInput`: leaving the field calls `onValueChange` only when the value changed.
