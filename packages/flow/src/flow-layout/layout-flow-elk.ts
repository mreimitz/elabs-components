import { Position, type Edge, type Node, type XYPosition } from "@xyflow/react";
import type { FlowEdgeRoute } from "../flow-edge-path";
import { flowNodeSize, type NodeSize } from "../flow-geometry";
import type { FlowElkBackbone } from "./backbone";
import {
  HANDLE_BY_DIRECTION,
  layoutFlow,
  type FlowLayoutDirection,
  type FlowLayoutResult,
} from "./flow-layout";

/**
 * elkjs layout adapter — RM-067.
 *
 * dagre has no self-loop layout, no edge routing and weak compound nodes. ELK (Eclipse
 * Layout Kernel, EPL-2.0) has all three, and it is large — so it is an OPTIONAL peer of this
 * package, reached ONLY through `import()` inside {@link layoutFlowElk}'s body. A consumer
 * that never calls it never downloads it, and a consumer that calls it without installing
 * elkjs gets `layoutFlow`'s dagre answer plus a development-only console warning, never a
 * crash.
 *
 * The default engine runs inline on the calling thread (elkjs's own in-thread worker
 * stand-in). The package deliberately ships NO worker entry: a `new Worker(new URL(…,
 * import.meta.url))` pointing at a file the tsup build does not emit breaks some consumer
 * bundlers at build time. A host that wants the layout off the main thread supplies
 * `loadEngine` with its own worker, e.g.
 *
 * ```ts
 * loadEngine: async () => {
 *   const { default: ELK } = await import("elkjs/lib/elk-api.js");
 *   return new ELK({ workerUrl: new URL("elkjs/lib/elk-worker.min.js", import.meta.url).href });
 * }
 * ```
 *
 * No remote origin is involved either way.
 */

/** Options for {@link layoutFlowElk}. */
export interface FlowLayoutElkOptions {
  /** Layout direction. @default "TB" */
  direction?: FlowLayoutDirection;
  /** How ELK routes edges. @default "splines" */
  edgeRouting?: "orthogonal" | "splines";
  /** Route back-edges as ELK feedback edges (around the graph, not through it). @default true */
  feedbackEdges?: boolean;
  /** Gap between nodes in the same layer. @default 48 */
  nodeSpacing?: number;
  /** Gap between layers. @default 72 */
  rankSpacing?: number;
  /**
   * Compound nodes. Each `id` names a node already in `nodes` (typically a `FlowGroupNode`);
   * its `children` are laid out inside it and come back with `parentId` set, positioned
   * relative to the group, and the group comes back sized to fit them.
   */
  groups?: { id: string; children: string[] }[];
  /**
   * Keep this much room for a label on every edge, so that no label lands on a node or on
   * another label. The layers move apart to make the room. Omit for edges without labels.
   */
  edgeLabelSize?: { width: number; height: number };
  /**
   * How far from the middle of its nodes' sides an edge attaches, in px along the side, at
   * both ends. Give parallel edges different offsets to draw them side by side; the edge you
   * render has to start from the same place. @default every edge on the handle dot
   */
  edgeEndOffset?: (edge: Edge) => number;
  /** A pinned straight path — see `pinBackbone`. */
  backbone?: FlowElkBackbone;
  /**
   * Supply the engine yourself: a host with its own worker URL, or a test. Rejecting (for
   * example because elkjs is not installed) falls back to dagre exactly like the default
   * loader does.
   */
  loadEngine?: () => Promise<FlowElkEngine>;
}

/** A graph in ELK's JSON format — the minimal shape this adapter reads and writes. */
export interface FlowElkGraph {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  layoutOptions?: Record<string, string>;
  children?: FlowElkGraph[];
  ports?: {
    id: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    layoutOptions?: Record<string, string>;
  }[];
  edges?: {
    id: string;
    sources: string[];
    targets: string[];
    layoutOptions?: Record<string, string>;
    labels?: {
      text?: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      layoutOptions?: Record<string, string>;
    }[];
    /** Filled in by ELK: the route it computed. */
    sections?: { startPoint: XYPosition; endPoint: XYPosition; bendPoints?: XYPosition[] }[];
  }[];
}

/** A running ELK engine. `new ELK()` from elkjs satisfies it. */
export interface FlowElkEngine {
  layout(graph: FlowElkGraph): Promise<FlowElkGraph>;
}

/** What {@link layoutFlowElk} answers — `layoutFlow`'s result plus which engine produced it. */
export interface FlowLayoutElkResult<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
> extends FlowLayoutResult<NodeType, EdgeType> {
  /** `"elk"`, or `"dagre"` when elkjs could not be loaded or failed and dagre answered. */
  engine: "elk" | "dagre";
  /**
   * The route ELK computed for each edge, by edge id. To draw an edge along it, put it in
   * the edge's `data.route`; `FlowWeightedEdge` and `FlowSelfLoopEdge` follow it. Empty when
   * dagre answered, and when a `backbone` moved nodes after ELK had routed around them.
   */
  edgeRoutes: Record<string, FlowEdgeRoute>;
}

const ELK_DIRECTION: Record<FlowLayoutDirection, string> = {
  TB: "DOWN",
  BT: "UP",
  LR: "RIGHT",
  RL: "LEFT",
};

/** Room above a group's children for its header, matching `groupNodes`' own offset. */
const GROUP_PADDING = "[top=60,left=16,bottom=16,right=16]";

/**
 * Straightness priority for backbone edges, against the default `0` of every other edge —
 * enough for network-simplex placement to favour them in every tie it breaks.
 */
const BACKBONE_STRAIGHTNESS = "100";

/** Gap ELK keeps between an edge and a node, and between two parallel edges. */
const EDGE_NODE_GAP = "20";
const EDGE_EDGE_GAP = "16";

/** The two points of a node where a brand edge attaches, as ELK ports. */
const ELK_PORT_SIDE: Record<Position, string> = {
  [Position.Top]: "NORTH",
  [Position.Bottom]: "SOUTH",
  [Position.Left]: "WEST",
  [Position.Right]: "EAST",
};

const portId = (nodeId: string, end: "source" | "target", offset = 0) =>
  `${nodeId}::flow-${end}${offset === 0 ? "" : `@${offset}`}`;

/**
 * A node's handle dots as fixed ports: the middle of the side edges leave from, and of the
 * side they enter on. Without them ELK spreads the edge ends along the border, and a route
 * would start on bare border instead of on the dot. Each of `offsets` adds a pair of ports
 * beside the dots, for edges drawn side by side.
 */
function handlePorts(
  id: string,
  { width, height }: NodeSize,
  direction: FlowLayoutDirection,
  offsets: Iterable<number> = [],
) {
  const handles = HANDLE_BY_DIRECTION[direction];
  return [...new Set([0, ...offsets])].flatMap((offset) =>
    (["source", "target"] as const).map((end) => {
      const side = handles[end];
      const along = (length: number) => Math.min(length, Math.max(0, length / 2 + offset));
      return {
        id: portId(id, end, offset),
        x: side === Position.Left ? 0 : side === Position.Right ? width : along(width),
        y: side === Position.Top ? 0 : side === Position.Bottom ? height : along(height),
        width: 0,
        height: 0,
        layoutOptions: { "elk.port.side": ELK_PORT_SIDE[side] },
      };
    }),
  );
}

/** CommonJS interop: elkjs ships CJS, which bundlers and Node wrap in `default` differently. */
function interopDefault<T>(mod: unknown): T {
  let value = mod as { default?: unknown };
  while (value && typeof value === "object" && "default" in value && value.default) {
    value = value.default as { default?: unknown };
  }
  return value as T;
}

type ElkConstructor = new (args: { workerFactory: (url?: string) => unknown }) => FlowElkEngine;

type FakeWorkerConstructor = new (url?: string) => unknown;

/** The default engine: elkjs run inline on the calling thread (see the module docblock). */
async function loadDefaultEngine(): Promise<FlowElkEngine> {
  const ELK = interopDefault<ElkConstructor>(await import("elkjs/lib/elk-api.js"));
  // `elk-worker.min.js` exports `{ default: FakeWorker, Worker: FakeWorker }` outside a worker.
  // @ts-expect-error -- elkjs ships no declaration for the minified worker; the shape is narrowed below.
  const mod = (await import("elkjs/lib/elk-worker.min.js")) as {
    Worker?: FakeWorkerConstructor;
    default?: FakeWorkerConstructor | { Worker?: FakeWorkerConstructor };
  };
  const FakeWorker =
    mod.Worker ?? (typeof mod.default === "function" ? mod.default : mod.default?.Worker);
  if (FakeWorker === undefined) throw new Error("elkjs inline worker not found");
  return new ELK({ workerFactory: (url) => new FakeWorker(url) });
}

function warnFallback(error: unknown): void {
  if (typeof process !== "undefined" && process.env.NODE_ENV === "production") return;
  console.warn(
    "[@elabs-ai/components-flow] layoutFlowElk could not run elkjs (is the optional peer " +
      "`elkjs` installed?) — falling back to the dagre layout.",
    error,
  );
}

/** Build ELK's hierarchical graph, nesting grouped nodes under their group. */
function toElkGraph(nodes: Node[], edges: Edge[], options: FlowLayoutElkOptions): FlowElkGraph {
  const {
    direction = "TB",
    edgeRouting = "splines",
    feedbackEdges = true,
    nodeSpacing = 48,
    rankSpacing = 72,
    groups = [],
    backbone,
    edgeLabelSize,
    edgeEndOffset,
  } = options;

  const ids = new Set(nodes.map((n) => n.id));
  const straight = new Set(backbone?.edgeIds ?? []);
  const parentOf = new Map<string, string>();
  const groupIds = new Set<string>();
  for (const group of groups) {
    if (!ids.has(group.id)) continue;
    groupIds.add(group.id);
    for (const child of group.children) {
      if (ids.has(child) && child !== group.id) parentOf.set(child, group.id);
    }
  }

  const offsetOf = (edge: Edge) => edgeEndOffset?.(edge) || 0;
  const offsetsByNode = new Map<string, Set<number>>();
  for (const edge of edges) {
    for (const id of [edge.source, edge.target]) {
      if (!offsetsByNode.has(id)) offsetsByNode.set(id, new Set());
      offsetsByNode.get(id)!.add(offsetOf(edge));
    }
  }

  const elkNodes = new Map<string, FlowElkGraph>();
  for (const node of nodes) {
    const isGroup = groupIds.has(node.id);
    elkNodes.set(node.id, {
      id: node.id,
      // A group is sized by ELK from its children; a leaf keeps its measured size.
      // A group has no size yet, so it has no fixed ports either.
      ...(isGroup
        ? { layoutOptions: { "elk.padding": GROUP_PADDING } }
        : {
            ...flowNodeSize(node),
            ports: handlePorts(node.id, flowNodeSize(node), direction, offsetsByNode.get(node.id)),
            layoutOptions: { "elk.portConstraints": "FIXED_POS" },
          }),
    });
  }

  const root: FlowElkGraph = {
    id: "__flow_elk_root__",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": ELK_DIRECTION[direction],
      "elk.edgeRouting": edgeRouting === "orthogonal" ? "ORTHOGONAL" : "SPLINES",
      "elk.spacing.nodeNode": String(nodeSpacing),
      "elk.layered.spacing.nodeNodeBetweenLayers": String(rankSpacing),
      "elk.spacing.edgeNode": EDGE_NODE_GAP,
      "elk.spacing.nodeSelfLoop": EDGE_NODE_GAP,
      "elk.layered.spacing.edgeNodeBetweenLayers": EDGE_NODE_GAP,
      "elk.spacing.edgeEdge": EDGE_EDGE_GAP,
      "elk.layered.spacing.edgeEdgeBetweenLayers": EDGE_EDGE_GAP,
      // Every route in absolute coordinates, also for an edge inside a group.
      "elk.json.edgeCoords": "ROOT",
      "elk.layered.feedbackEdges": String(feedbackEdges),
      // Break cycles by walking the graph from its start, as dagre does, so both engines
      // report the same back edges whatever order the nodes come in. (By input order, a log
      // that lists its busiest activity first had its opening transition drawn backwards.)
      "elk.layered.cycleBreaking.strategy": "DEPTH_FIRST",
      "elk.hierarchyHandling": groupIds.size > 0 ? "INCLUDE_CHILDREN" : "INHERIT",
      ...(backbone && backbone.nodeIds.length > 0
        ? { "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX" }
        : {}),
    },
    children: [],
    edges: edges
      .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
      .map((edge) => ({
        id: edge.id,
        sources: [
          groupIds.has(edge.source) ? edge.source : portId(edge.source, "source", offsetOf(edge)),
        ],
        targets: [
          groupIds.has(edge.target) ? edge.target : portId(edge.target, "target", offsetOf(edge)),
        ],
        ...(edgeLabelSize
          ? {
              labels: [
                // ELK drops a label without text; what the text says does not matter to it.
                {
                  text: edge.id,
                  ...edgeLabelSize,
                  layoutOptions: { "elk.edgeLabels.inline": "true" },
                },
              ],
            }
          : {}),
        ...(straight.has(edge.id)
          ? { layoutOptions: { "elk.layered.priority.straightness": BACKBONE_STRAIGHTNESS } }
          : {}),
      })),
  };

  for (const node of nodes) {
    const elkNode = elkNodes.get(node.id)!;
    const parent = resolveParent(node.id, parentOf);
    const container = parent === undefined ? root : elkNodes.get(parent)!;
    (container.children ??= []).push(elkNode);
  }
  return root;
}

/** A node's group, ignoring any parent chain that would loop back onto itself. */
function resolveParent(id: string, parentOf: Map<string, string>): string | undefined {
  const parent = parentOf.get(id);
  if (parent === undefined) return undefined;
  const seen = new Set([id]);
  let cursor: string | undefined = parent;
  while (cursor !== undefined) {
    if (seen.has(cursor)) return undefined;
    seen.add(cursor);
    cursor = parentOf.get(cursor);
  }
  return parent;
}

/** The routes ELK wrote onto the graph's edges, in this package's own shape. */
function collectRoutes(
  graph: FlowElkGraph,
  kind: NonNullable<FlowEdgeRoute["kind"]>,
): Record<string, FlowEdgeRoute> {
  const routes: Record<string, FlowEdgeRoute> = {};
  for (const edge of graph.edges ?? []) {
    const section = edge.sections?.[0];
    if (!section) continue;
    const label = edge.labels?.[0];
    routes[edge.id] = {
      points: [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(
        ({ x, y }) => ({ x, y }),
      ),
      kind,
      ...(label?.x === undefined || label.y === undefined
        ? {}
        : {
            label: {
              x: label.x + (label.width ?? 0) / 2,
              y: label.y + (label.height ?? 0) / 2,
            },
          }),
    };
  }
  return routes;
}

interface PlacedNode {
  relative: XYPosition;
  absolute: XYPosition;
  width?: number;
  height?: number;
  parentId?: string;
}

function collectPlacements(
  graph: FlowElkGraph,
  origin: XYPosition,
  parentId: string | undefined,
  out: Map<string, PlacedNode>,
): void {
  for (const child of graph.children ?? []) {
    const relative = { x: child.x ?? 0, y: child.y ?? 0 };
    const absolute = { x: origin.x + relative.x, y: origin.y + relative.y };
    out.set(child.id, {
      relative,
      absolute,
      width: child.width,
      height: child.height,
      ...(parentId === undefined ? {} : { parentId }),
    });
    if (child.children && child.children.length > 0) {
      collectPlacements(child, absolute, child.id, out);
    }
  }
}

/**
 * Put the backbone's nodes on one line by translating each of their LAYERS along the cross
 * axis. ELK's straightness priority gets close but does not guarantee a line; shifting a
 * whole layer does, and cannot overlap two nodes of that layer. Only top-level nodes are
 * moved — a node inside a group is positioned relative to it. Returns whether anything moved.
 */
function straightenBackbone(
  placements: Map<string, PlacedNode>,
  nodeIds: readonly string[],
  direction: FlowLayoutDirection,
): boolean {
  const along = direction === "LR" || direction === "RL" ? "x" : "y";
  const cross = along === "x" ? "y" : "x";
  const extent = (p: PlacedNode, axis: "x" | "y") => (axis === "x" ? p.width : p.height) ?? 0;
  const centerOf = (p: PlacedNode) => p.absolute[cross] + extent(p, cross) / 2;

  const pinned = nodeIds
    .map((id) => placements.get(id))
    .filter((p): p is PlacedNode => p !== undefined && p.parentId === undefined);
  const first = pinned[0];
  if (first === undefined) return false;
  const line = centerOf(first);

  const topLevel = [...placements.values()].filter((p) => p.parentId === undefined);
  const moved = new Set<PlacedNode>();
  for (const anchor of pinned) {
    const delta = line - centerOf(anchor);
    if (delta === 0) continue;
    const start = anchor.absolute[along];
    const end = start + extent(anchor, along);
    for (const p of topLevel) {
      if (moved.has(p)) continue;
      const pStart = p.absolute[along];
      if (pStart >= end || pStart + extent(p, along) <= start) continue;
      p.absolute = { ...p.absolute, [cross]: p.absolute[cross] + delta };
      p.relative = { ...p.relative, [cross]: p.relative[cross] + delta };
      moved.add(p);
    }
  }
  return moved.size > 0;
}

/**
 * Lay a graph out with ELK's layered algorithm — `layoutFlow`'s async sibling.
 *
 * Same result shape as `layoutFlow` (`nodes`, `edges`, `backEdges`, `selfLoops`), so a
 * caller can swap engines without a different consumption path; `engine` says which one
 * actually answered and `edgeRoutes` how ELK drew each edge. Self-loops are laid out by ELK
 * (it routes them around their node) and still reported in `selfLoops`; `backEdges` are the
 * edges whose source sits at or after their target along the layout direction.
 *
 * elkjs is imported lazily inside this function. If it is not installed, or ELK throws,
 * the result is `layoutFlow`'s dagre layout with `engine: "dagre"`.
 */
export async function layoutFlowElk<NodeType extends Node = Node, EdgeType extends Edge = Edge>(
  nodes: NodeType[],
  edges: EdgeType[],
  options: FlowLayoutElkOptions = {},
): Promise<FlowLayoutElkResult<NodeType, EdgeType>> {
  const direction = options.direction ?? "TB";

  let laidOut: FlowElkGraph;
  try {
    const engine = await (options.loadEngine ?? loadDefaultEngine)();
    laidOut = await engine.layout(toElkGraph(nodes, edges, options));
  } catch (error) {
    warnFallback(error);
    return {
      ...layoutFlow(nodes, edges, {
        direction,
        ...(options.nodeSpacing === undefined ? {} : { nodeSpacing: options.nodeSpacing }),
        ...(options.rankSpacing === undefined ? {} : { rankSpacing: options.rankSpacing }),
      }),
      engine: "dagre",
      edgeRoutes: {},
    };
  }

  const placements = new Map<string, PlacedNode>();
  collectPlacements(laidOut, { x: 0, y: 0 }, undefined, placements);
  const shifted =
    options.backbone !== undefined &&
    straightenBackbone(placements, options.backbone.nodeIds, direction);
  // ELK routed around the nodes where IT put them. Once a layer has shifted, a route can run
  // through a card even when both of its own ends stayed in place, so none of them is kept.
  const edgeRoutes = shifted
    ? {}
    : collectRoutes(laidOut, options.edgeRouting === "orthogonal" ? "orthogonal" : "splines");

  const handles = HANDLE_BY_DIRECTION[direction];
  const groupIds = new Set((options.groups ?? []).map((group) => group.id));
  const layoutedNodes = nodes.map((node) => {
    const placed = placements.get(node.id);
    if (!placed) return node;
    const next: NodeType = {
      ...node,
      sourcePosition: handles.source,
      targetPosition: handles.target,
      position: placed.relative,
    };
    if (placed.parentId !== undefined) {
      next.parentId = placed.parentId;
      next.extent = "parent";
    }
    if (groupIds.has(node.id) && placed.width !== undefined && placed.height !== undefined) {
      next.width = placed.width;
      next.height = placed.height;
    }
    return next;
  });

  const selfLoops: string[] = [];
  const backEdges: string[] = [];
  const axis = direction === "LR" || direction === "RL" ? "x" : "y";
  const sign = direction === "BT" || direction === "RL" ? -1 : 1;
  const center = (id: string): number | undefined => {
    const placed = placements.get(id);
    if (!placed) return undefined;
    const size = axis === "x" ? (placed.width ?? 0) : (placed.height ?? 0);
    return sign * (placed.absolute[axis] + size / 2);
  };
  for (const edge of edges) {
    if (edge.source === edge.target) {
      selfLoops.push(edge.id);
      continue;
    }
    const source = center(edge.source);
    const target = center(edge.target);
    if (source === undefined || target === undefined) continue;
    if (source >= target) backEdges.push(edge.id);
  }

  return { nodes: layoutedNodes, edges, backEdges, selfLoops, engine: "elk", edgeRoutes };
}
