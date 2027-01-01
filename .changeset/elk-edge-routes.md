---
"@elabs-ai/components-flow": minor
"@elabs-ai/components-process": minor
---

`ProcessMap layoutEngine="elk"` draws the edges the way ELK routed them: orthogonal, around the activities, with room kept for every count. Before, ELK placed the activities but the edges were still the default curves. The dagre default does not change. An object-centric map gets one route per object type, each with room for its own count.

- `layoutFlowElk` returns `edgeRoutes`, the route of every edge by edge id. Put one in an edge's `data.route` and `FlowWeightedEdge` or `FlowSelfLoopEdge` draws the line, label, tokens and hit area along it. When a node is dragged away, its edges go back to their usual path.
- `layoutFlowElk` takes `edgeLabelSize` to keep room for a label on every edge.
- `layoutFlowElk` takes `edgeEndOffset` to attach parallel edges side by side instead of all on the handle dot.
- ELK now finds the same backward edges as dagre, whatever order the nodes come in. Before, a map could start in its middle and dash its first transition.
- ELK attaches edges to the handle dots and keeps a wider gap between edges and nodes, so its node positions differ from before.
