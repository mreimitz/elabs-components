---
"@elabs-ai/components-charts": patch
---

`LineChart`, `AreaChart` and `ComposedChart` (and the `AutoChart` specs drawn with them) move their value axis when `data` changes on a mounted chart. The axis used to keep its first range, so larger values were drawn off the plot. The move is tweened, or immediate under reduced motion and with `yDomainTween={false}`, and the entrance does not replay. Panning a visible window still holds the axis still unless `tweenYDomainOnXDomainChange` is set.
