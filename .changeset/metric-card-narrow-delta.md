---
"@elabs-ai/components-ui": patch
---

`MetricCard`: in a tile too narrow for both, the delta moves below the value in one piece. Before, it broke in the middle or lost its last character at the card's edge. Comparison chips that do not fit side by side now wrap to the next line instead of covering each other's figures.
