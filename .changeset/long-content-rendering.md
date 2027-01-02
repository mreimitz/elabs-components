---
"@elabs-ai/components-terminal": minor
"@elabs-ai/components-data": minor
"@elabs-ai/components-ui": minor
---

Long content stays fast: a growing terminal log and a large table.

**`DataTable`**: `enableRowVirtualization` also takes `"auto"`, which virtualizes once `data` has more
than 500 rows and leaves a smaller table as it is. It stays off with `enablePagination`,
`manualPagination`, `enableRowReorder`, `renderDetail` or `onLoadMore`, and in server-rendered HTML.
The default is still off. A table that leaves the prop unset and renders more than 500 rows logs one
warning in development; `false` silences it.

`DataTable` rows are memoised: a row re-renders when its data, the columns or the table state
change, not on every render of the parent. A `cell` renderer that reads something other than its
arguments, React state or context needs new `columns` to show the change, and `data` mutated in
place is not picked up.

**`Terminal`** parses only the unfinished end of a growing `output` instead of all of it on every
chunk. The new `scrollback` prop caps how many of the newest lines stay rendered, 10,000 by default;
`Infinity` keeps every line. When lines are dropped, one line above the log says how many (message
key `terminal.output.droppedLines`). The copy button still copies everything, but the browser's find
and select-all miss the dropped lines. From 100 lines on, the `<pre>` holds several `<code>` children
instead of one. An escape sequence cut in half by a chunk no longer shows its first half.
