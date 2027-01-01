---
"@elabs-ai/components-charts": patch
---

A chart with `annotations` or `analytics` now follows a height given by its parent. With `style={{ height: "100%" }}`, `h-full` or `size-full` it used to ignore the box, size itself from its width and draw over whatever came next; now the plot and the annotation key share that height. A percentage or fraction (`height: "50%"`, `h-1/2`) is taken of the parent, not of the wrapper around the plot. Charts sized by their aspect ratio, `plotHeight`, a px height or a filling host are unchanged. This covers Line, Area, Bar, Composed, Scatter, Candlestick, Dumbbell and Choropleth charts.
