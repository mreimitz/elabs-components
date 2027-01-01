---
"@elabs-ai/components-charts": patch
---

A chart date without a time is that calendar day in every time zone. `"2026-07-01"`, `"2026-07"` and `"2026"` were read as midnight UTC and shown in local time, so west of UTC every label, tooltip and accessible name said the day before. They now mean the start of that day in the reader's own time zone. This covers all time axes, `AutoChart` specs, analytics, the navigator, annotations and `Gantt`. Strings with a time, numbers and `Date` objects keep their meaning.

- Data without a time of day no longer shows one: not on the axis, in the tooltip, in the names of data points, or in range and navigator bounds.
- Across a clock change, daily forecasts, a moved `Gantt` bar and the arrow keys of range and navigator handles no longer repeat or skip a day.
- **If you turn a handler's `Date` back into a day**, read it in local time (`getFullYear()`, `getMonth()`, `getDate()`). For data written as date-only strings, `toISOString().slice(0, 10)` now gives the day before in time zones east of UTC.
