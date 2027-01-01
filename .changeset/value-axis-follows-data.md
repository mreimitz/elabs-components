---
"@elabs-ai/components-charts": patch
---

When a line or area chart gets new data, its value axis now moves to fit it, so large new values are no longer drawn outside the chart. `LineChart`, `AreaChart` and `ComposedChart` (and the `AutoChart` specs drawn with them) all do this on a mounted chart. The move is tweened, or immediate under reduced motion and with `yDomainTween={false}`, and the entrance does not replay. Panning a visible window still holds the axis still unless `tweenYDomainOnXDomainChange` is set.
