---
"@elabs-ai/components-charts": patch
---

Selecting a value range, rectangle, lasso or ellipse on a chart whose series all use the right axis now reports values from that axis. It used to read the empty left axis (0 to 100), so a value range selected the wrong rows or none. Charts with a series on the left axis are unchanged.
