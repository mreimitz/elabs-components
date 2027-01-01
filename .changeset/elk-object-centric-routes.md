---
"@elabs-ai/components-flow": minor
"@elabs-ai/components-process": minor
---

An object-centric `ProcessMap layoutEngine="elk"` draws one ELK route per object type, each around the activities and with room for its own count. Before, its lines were curves that could run behind an activity and lose their count there. The dagre default does not change.

- `layoutFlowElk` takes `edgeEndOffset` to attach parallel edges side by side instead of all on the handle dot.
