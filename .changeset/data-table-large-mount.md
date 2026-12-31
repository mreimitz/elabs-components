---
"@elabs-ai/components-data": patch
---

`DataTable`: large client-side tables mount faster and use less memory. Rows create their filter and grouping lookups only when something filters or groups, and a selection column's select-all checkbox no longer builds per-row state for every row.
