---
"@elabs-ai/components-terminal": minor
"@elabs-ai/components-ai": minor
"@elabs-ai/components-data": minor
---

Long content stays fast: a growing terminal log, a long chat thread and a large table.

**`DataTable` changes its default above 500 rows.** A table that does not set
`enableRowVirtualization` now virtualizes itself once `data` has more than 500 rows: only the rows
near the scroll position are in the DOM, inside a scroll box of `maxBodyHeight` (`32rem` by default)
with a sticky header. Up to 500 rows nothing changes. It also stays off with `enablePagination`,
`manualPagination`, `enableRowReorder`, `renderDetail` or `onLoadMore`, and in server-rendered HTML.
An explicit `true` or `false` always wins. Set `enableRowVirtualization={false}` for a table that
must print in full, be searched with the browser's own find, or grow to its full height; above 500
rendered rows that logs a warning in development. A test that counts the rows of a large table in
jsdom needs the same `false`, because a virtualized table mounts none there.

`DataTable` rows are memoised: a row re-renders when its data, the columns or the table state
change, not on every render of the parent. A `cell` renderer that reads something other than its
arguments, React state or context needs new `columns` to show the change.

**`Terminal`** parses only the unfinished end of a growing `output` instead of all of it on every
chunk. The new `scrollback` prop caps how many of the newest lines stay rendered, 10,000 by default;
the copy button still copies everything, and `Infinity` keeps every line. An escape sequence cut in
half by a chunk no longer shows its first half.

**`ConversationContent`** skips layout and paint for messages that are off screen
(`content-visibility: auto`), except the newest 20. Every message stays in the DOM, so find-in-page,
the keyboard and assistive tech reach all of them. An older message counts with an estimated height
until it is first shown, so the scrollbar thumb can shift slightly. Moving up by any means, such as
Tab or find, releases stick-to-bottom.
