---
"@elabs-ai/components-charts": patch
"@elabs-ai/components-data": patch
"@elabs-ai/components-ui": patch
---

Currency values in charts and `MetricCard`: a whole amount no longer shows a trailing `.0`, so a tooltip reads `$1,102,900` instead of `$1,102,900.0`. Amounts with a fraction keep it, and `optionalDecimals: false` still prints a fixed number of decimals. The same holds for a `DataTable` currency column that sets no `decimals`; a column with `decimals: 2` still shows `$12.00`.
