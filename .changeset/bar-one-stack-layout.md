---
"@elabs-ai/components-charts": patch
---

`BarChart`: a plain `stacked` chart now uses the same layout as every other stack mode. Lying (`orientation="horizontal"`) parts are as long as their value, a negative value hangs below the zero line without moving its neighbours, and each `labels` value stands in the middle of its own part (a part shorter than 24 px stays unlabelled). A stack whose series name two value axes is drawn on one scale. An ordinary standing, positive, unlabelled stack looks the same as before.
