---
"@elabs-ai/components-charts": patch
---

The dual-axis tooltip table heads its columns "Left scale" and "Right scale" also when the series have names, as every `dual-axis` `ChartSpec` with labels does. The `inline` tooltip value is now painted in a readable shade of its series colour instead of the raw line colour, which was too pale on a light background.
