---
"@elabs-ai/components-process": patch
"@elabs-ai/components-ui": patch
---

`ProcessMap` speaks the language of its `LocaleProvider` in three more places: the Role and Shape cells of `tableView`, and the accessible names of the nodes and edges on the canvas.

- The new messages are `process.map.role*`, `process.map.shape*`, `process.map.activityName*`, `process.map.transitionName*`, `process.map.nameMetric`, `process.map.nameRework`, `process.map.nameSelected` and `process.map.nameExcluded`. Until you translate them they read in English, as before.
- `activityRole()` and `transitionShape()` still answer in English. `PROCESS_ACTIVITY_ROLE_MESSAGE_KEYS` and `PROCESS_TRANSITION_SHAPE_MESSAGE_KEYS` give the message for each answer.
- `activityAriaLabel()`, `transitionAriaLabel()` and `buildProcessMapModel()` take an optional `t` from `useLocale()`. Without it they answer in English.
- An activity that repeated once now reads "1 repeated execution", not "1 repeated executions".
