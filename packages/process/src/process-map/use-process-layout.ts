"use client";

/**
 * useProcessLayout — the process map's cached, debounced dagre layout (RM-051).
 *
 * A process map is re-rendered constantly for reasons that do NOT move a node: switching
 * the metric from frequency to duration, selecting an activity, hovering a path. Laying
 * the graph out again for any of those is both wasteful and visually wrong — the picture
 * would twitch while the reader's eye is on it. So this hook separates two things the
 * naive version conflates:
 *
 * - **STRUCTURE** — which activities and transitions exist, and which way the graph runs.
 *   Only a change here can move a node, and only a change here runs dagre.
 * - **EVERYTHING ELSE** — metric, formatting, selection, rework badges. These rebuild the
 *   model (cheap, pure) and are re-applied onto the CACHED positions.
 *
 * The cache is keyed on `structureKey` (see `processGraphStructureKey`) plus the layout
 * direction, and it stores POSITIONS BY NODE ID rather than node objects — which is
 * exactly what lets a metric switch reuse a layout: the node objects are all new, their
 * ids are not.
 *
 * `layoutRuns` is returned so the "no second `layoutFlow` call for a metric-only change"
 * acceptance criterion is something a test can ASSERT rather than something a comment
 * claims.
 *
 * ## Debounce
 *
 * A structural change that arrives while another is still settling (dragging an
 * abstraction slider emits one graph per pointer move) is debounced by
 * {@link DEFAULT_LAYOUT_DEBOUNCE_MS}. The FIRST layout for a given hook instance is never
 * debounced — an empty canvas for 80 ms on mount is a worse trade than one extra dagre
 * run — so the debounce only ever delays a RE-layout.
 *
 * ## Motion
 *
 * Position deltas animate via a CSS transform transition on the React Flow node element
 * (see `PROCESS_MAP_NODE_MOTION_CLASS`), so nodes slide rather than re-mount, and the
 * whole thing is neutralized under `prefers-reduced-motion`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { XYPosition } from "@xyflow/react";
import {
  layoutFlow,
  layoutFlowElk,
  type FlowEdgeRoute,
  type FlowLayoutDirection,
} from "@elabs-ai/components-flow";
import type { ProcessMapEdge, ProcessMapNode } from "./map-model";
import { parallelShift } from "./parallel-shift";

/**
 * Within-rank spacing, wider than `layoutFlow`'s generic 48.
 *
 * Every transition on this canvas carries a label pill, and the pill is portalled OUTSIDE
 * the SVG — it contributes nothing to dagre's routing and nothing to React Flow's fitted
 * bounds, so a gap that reads fine for bare arrows is exactly one pill too narrow, and
 * nothing in the layout maths notices. At 48 the shipped eleven-activity fixture printed
 * three pills on top of activity cards in each direction; at 72, none.
 */
const NODE_SPACING = 72;

/**
 * Between-rank spacing, per direction — and the asymmetry is the point.
 *
 * The rank gap is the one a label pill sits IN: a transition's pill is anchored at its
 * path's midpoint, which falls between two ranks. A pill is a wide, short shape (a number,
 * sometimes a number and a duration), so the gap it needs is not a single number — it is
 * the pill's extent ALONG the rank axis, and that axis turns with the layout:
 *
 * - **Top-to-bottom** ranks stack vertically, so the gap only has to clear the pill's
 *   HEIGHT — one line of `text-meta`. `layoutFlow`'s default 72 already does.
 * - **Left-to-right** ranks run horizontally, so the same gap has to clear the pill's
 *   WIDTH, several times larger. Measured on the same fixture: at 72 and at 96 two pills
 *   still printed over activity cards; at 120 none did.
 *
 * The two reversed directions take the number for their own axis: `BT` is vertical like
 * `TB`, `RL` horizontal like `LR`. Neither is reachable from `ProcessMap`'s own
 * `direction` prop today, and both are spelled out anyway rather than defaulted, so a
 * future map that offers them inherits the reasoning instead of a silent fallback.
 *
 * Using the left-to-right number in both directions would be the tidier-looking constant
 * and the wrong call — a top-to-bottom map is height-constrained, so it would spend 22% of
 * the opening zoom (0.430 → 0.334 on the same fixture) buying clearance for an axis that
 * never needed it.
 */
const RANK_SPACING: Record<FlowLayoutDirection, number> = { TB: 72, BT: 72, LR: 120, RL: 120 };

/**
 * ELK's spacing. ELK is told how big a pill is and gives it a layer of its own, so the rank
 * gap is only the clearance on EACH side of the pill: two gaps plus the pill come to about
 * the {@link RANK_SPACING} dagre needs in total.
 */
const ELK_RANK_SPACING = 40;

/** A pill's box: `text-meta` digits plus its padding, never narrower than a short count. */
const PILL_CHARACTER_WIDTH = 7;
const PILL_PADDING = 24;
const PILL_MIN_WIDTH = 56;
const PILL_HEIGHT = 24;

/** The room to keep for the widest pill among `edges`. */
function pillSize(edges: readonly ProcessMapEdge[]): { width: number; height: number } {
  let characters = 0;
  for (const { data } of edges) {
    const text = [
      data?.label,
      data?.secondaryLabel,
      data?.diff && `✓ · ${data.diff.changeText ?? ""}`,
    ]
      .filter(Boolean)
      .join(" ");
    characters = Math.max(characters, text.length);
  }
  return {
    width: Math.max(PILL_MIN_WIDTH, characters * PILL_CHARACTER_WIDTH + PILL_PADDING),
    height: PILL_HEIGHT,
  };
}

/** How long a RE-layout waits for the structure to settle. */
export const DEFAULT_LAYOUT_DEBOUNCE_MS = 80;

/**
 * The class that animates node position deltas.
 *
 * React Flow writes `transform: translate(x, y)` onto its own node element, so the
 * transition has to live there — not on anything this package renders. The element is
 * addressed as `div[data-id]` rather than by React Flow's own `.react-flow__node` class
 * on purpose: that class contains underscores, which have to be backslash-escaped inside
 * a Tailwind arbitrary variant and would then be eaten by JavaScript string escaping the
 * moment the class string passes through `cn()`. Nodes are `div`s and edges are `g`s, so
 * the attribute form is both simpler and correctly scoped. Same reasoning as the ancestor
 * selector in `FlowNode`'s focus indicator.
 *
 * ## The `:not([data-handlepos])` is load-bearing
 *
 * React Flow renders a `<Handle>` as a `<div>` carrying BOTH `data-id` and
 * `data-handlepos`, so a bare `div[data-id]` also matched every connector dot — and a dot
 * changes sides when the layout direction flips (bottom/top becomes right/left). The dot
 * then ANIMATED to its new side, React Flow measured `handleBounds` while it was in
 * flight, and never measured again: the stored bounds said `x: 164` where the DOM had
 * settled at `172`, and every edge on the map terminated in mid-air. Measured at 69 px of
 * drift left-to-right, 24 px top-to-bottom.
 *
 * A handle is not a node position; it has no delta to animate, and it must be measurable
 * the instant it is placed. Excluding it is the fix, not a workaround.
 */
/*
 * WRITTEN OUT IN FULL, deliberately. Tailwind extracts candidates from source TEXT and
 * never evaluates JavaScript, so a class assembled by interpolating a `MOTION_TARGET`
 * constant produces no CSS at all: `new Scanner().scanFiles()` returns only `["const",
 * "export"]` for the interpolated form and all four utilities for this one. The selector
 * therefore repeats instead of being factored into a constant — the duplication is what
 * keeps the animation alive.
 */
export const PROCESS_MAP_NODE_MOTION_CLASS =
  "[&_div[data-id]:not([data-handlepos])]:transition-transform " +
  "[&_div[data-id]:not([data-handlepos])]:duration-base " +
  "[&_div[data-id]:not([data-handlepos])]:ease-standard " +
  "motion-reduce:[&_div[data-id]:not([data-handlepos])]:transition-none";

/** One cached dagre result: where every node sits, plus the structure dagre reported. */
export interface ProcessLayoutSnapshot {
  positions: Record<string, XYPosition>;
  /** Node id → the handle side edges LEAVE from, as `layoutFlow` set it per direction. */
  sourcePosition: Record<string, ProcessMapNode["sourcePosition"]>;
  /** Node id → the handle side edges ENTER on. */
  targetPosition: Record<string, ProcessMapNode["targetPosition"]>;
  /** Edge ids running against the layout direction (`layoutFlow`'s `backEdges`). */
  backEdges: string[];
  /** Edge ids whose source equals their target (`layoutFlow`'s `selfLoops`). */
  selfLoops: string[];
  /** Edge id → the route ELK computed. Absent or empty for dagre, which computes none. */
  edgeRoutes?: Readonly<Record<string, FlowEdgeRoute>>;
  /** Wall-clock cost of the `layoutFlow` call that produced this, in milliseconds. */
  durationMs: number;
}

/** Inputs to {@link useProcessLayout}. */
export interface UseProcessLayoutOptions {
  nodes: ProcessMapNode[];
  edges: ProcessMapEdge[];
  /** Structure-only cache key — see `processGraphStructureKey`. NEVER include a metric. */
  structureKey: string;
  direction: FlowLayoutDirection;
  /** @default {@link DEFAULT_LAYOUT_DEBOUNCE_MS} */
  debounceMs?: number;
  // elkjs adapter — RM-067
  /**
   * Which layout engine runs. `"elk"` calls `layoutFlowElk` (async, lazily loaded, falls
   * back to dagre when elkjs is not installed) instead of `layoutFlow`. @default "dagre"
   */
  layoutEngine?: "dagre" | "elk";
}

/** What {@link useProcessLayout} answers. */
export interface UseProcessLayoutResult {
  /** `nodes`, positioned. Identity changes whenever `nodes` does, so metrics stay live. */
  nodes: ProcessMapNode[];
  /** Edge ids `layoutFlow` reported as running backwards, for the back-edge shape. */
  backEdgeIds: ReadonlySet<string>;
  /** Edge ids `layoutFlow` withheld as self-loops. */
  selfLoopIds: ReadonlySet<string>;
  /**
   * Edge id → the route ELK computed, from the same layout as `nodes`. Empty for dagre and
   * while a new layout is pending.
   */
  edgeRoutes: Readonly<Record<string, FlowEdgeRoute>>;
  /** How many times `layoutFlow` has actually run for this hook instance. */
  layoutRuns: number;
  /** Cost of the most recent `layoutFlow` call, in milliseconds. `0` before the first. */
  lastLayoutMs: number;
  /** True between a structural change and the debounced layout that answers it. */
  pending: boolean;
}

const EMPTY_SET: ReadonlySet<string> = new Set<string>();
const NO_ROUTES: Readonly<Record<string, FlowEdgeRoute>> = {};

/** Snapshot a `layoutFlow` result into the id-keyed shape the cache stores. */
function toSnapshot(
  result: ReturnType<typeof layoutFlow<ProcessMapNode, ProcessMapEdge>>,
  durationMs: number,
  edgeRoutes?: Readonly<Record<string, FlowEdgeRoute>>,
): ProcessLayoutSnapshot {
  const positions: Record<string, XYPosition> = {};
  const sourcePosition: ProcessLayoutSnapshot["sourcePosition"] = {};
  const targetPosition: ProcessLayoutSnapshot["targetPosition"] = {};
  for (const node of result.nodes) {
    positions[node.id] = node.position;
    sourcePosition[node.id] = node.sourcePosition;
    targetPosition[node.id] = node.targetPosition;
  }
  return {
    positions,
    sourcePosition,
    targetPosition,
    backEdges: result.backEdges,
    selfLoops: result.selfLoops,
    ...(edgeRoutes ? { edgeRoutes } : {}),
    durationMs,
  };
}

/** Apply a cached snapshot to a fresh set of nodes, matching on id. */
export function applyLayoutSnapshot(
  nodes: ProcessMapNode[],
  snapshot: ProcessLayoutSnapshot,
): ProcessMapNode[] {
  return nodes.map((node) => {
    const position = snapshot.positions[node.id];
    if (!position) return node;
    return {
      ...node,
      position,
      sourcePosition: snapshot.sourcePosition[node.id],
      targetPosition: snapshot.targetPosition[node.id],
    };
  });
}

/**
 * Lay a process graph out, reusing a cached layout whenever the structure is unchanged.
 *
 * @see {@link UseProcessLayoutResult.layoutRuns} — the observable proof that a metric-only
 * change does not re-run dagre.
 */
export function useProcessLayout({
  nodes,
  edges,
  structureKey,
  direction,
  debounceMs = DEFAULT_LAYOUT_DEBOUNCE_MS,
  layoutEngine = "dagre",
}: UseProcessLayoutOptions): UseProcessLayoutResult {
  // The engine joins the key only when it is not the default, so dagre keys are unchanged.
  const cacheKey = `${structureKey}::${direction}${layoutEngine === "elk" ? "::elk" : ""}`;
  const cache = useRef(new Map<string, ProcessLayoutSnapshot>());
  const runs = useRef(0);
  // The layout the render below reads. Held in state (not a ref) because producing a new
  // one must re-render; keyed so a cache hit for a DIFFERENT key is never mistaken for a
  // hit for this one.
  const [applied, setApplied] = useState<{ key: string; snapshot: ProcessLayoutSnapshot } | null>(
    null,
  );

  const compute = useCallback(
    (key: string, currentNodes: ProcessMapNode[], currentEdges: ProcessMapEdge[]) => {
      const started = performance.now();
      const layoutOptions = {
        direction,
        // A comparison widens the pills, and dagre reserves nothing for them.
        nodeSpacing: currentEdges.some(({ data }) => data?.diff)
          ? Math.max(NODE_SPACING, pillSize(currentEdges).width)
          : NODE_SPACING,
        rankSpacing: RANK_SPACING[direction],
      };
      const settle = (
        result: ReturnType<typeof layoutFlow<ProcessMapNode, ProcessMapEdge>> & {
          edgeRoutes?: Readonly<Record<string, FlowEdgeRoute>>;
        },
      ) => {
        const snapshot = toSnapshot(result, performance.now() - started, result.edgeRoutes);
        runs.current += 1;
        cache.current.set(key, snapshot);
        setApplied({ key, snapshot });
      };
      // elkjs adapter — RM-067: async, lazily loaded; `layoutFlowElk` never rejects (it
      // falls back to dagre itself), and a result for a key no longer current still caches.
      if (layoutEngine === "elk") {
        void layoutFlowElk<ProcessMapNode, ProcessMapEdge>(currentNodes, currentEdges, {
          ...layoutOptions,
          rankSpacing: ELK_RANK_SPACING,
          edgeRouting: "orthogonal",
          edgeLabelSize: pillSize(currentEdges),
          // Object-centric — RM-066: each type's line starts from its own slot on the card.
          edgeEndOffset: ({ data }) =>
            parallelShift(
              (data as ProcessMapEdge["data"])?.parallelIndex,
              (data as ProcessMapEdge["data"])?.parallelCount,
            ),
        }).then(settle);
        return;
      }
      settle(layoutFlow<ProcessMapNode, ProcessMapEdge>(currentNodes, currentEdges, layoutOptions));
    },
    [direction, layoutEngine],
  );

  // The nodes/edges the (possibly debounced) layout should run against. Held in a ref so
  // the effect below depends on the STRUCTURE key alone — re-running it whenever a metric
  // produced new node objects is precisely the bug the cache exists to prevent.
  const latest = useRef({ nodes, edges });
  latest.current = { nodes, edges };

  const cachedForKey = cache.current.get(cacheKey);
  const hasLayout = applied?.key === cacheKey || cachedForKey !== undefined;

  useEffect(() => {
    const cached = cache.current.get(cacheKey);
    if (cached) {
      setApplied((current) =>
        current?.key === cacheKey ? current : { key: cacheKey, snapshot: cached },
      );
      return;
    }
    if (latest.current.nodes.length === 0) {
      setApplied({
        key: cacheKey,
        snapshot: {
          positions: {},
          sourcePosition: {},
          targetPosition: {},
          backEdges: [],
          selfLoops: [],
          durationMs: 0,
        },
      });
      return;
    }
    // First layout of this hook instance renders immediately; a RE-layout waits for the
    // structure to settle (an abstraction slider emits one graph per pointer move).
    if (runs.current === 0 || debounceMs <= 0) {
      compute(cacheKey, latest.current.nodes, latest.current.edges);
      return;
    }
    const timer = setTimeout(
      () => compute(cacheKey, latest.current.nodes, latest.current.edges),
      debounceMs,
    );
    return () => clearTimeout(timer);
  }, [cacheKey, compute, debounceMs]);

  const snapshot = applied?.key === cacheKey ? applied.snapshot : cachedForKey;

  const positionedNodes = useMemo(
    () => (snapshot ? applyLayoutSnapshot(nodes, snapshot) : nodes),
    [nodes, snapshot],
  );

  const backEdgeIds = useMemo(
    () => (snapshot ? new Set(snapshot.backEdges) : EMPTY_SET),
    [snapshot],
  );
  const selfLoopIds = useMemo(
    () => (snapshot ? new Set(snapshot.selfLoops) : EMPTY_SET),
    [snapshot],
  );

  return {
    nodes: positionedNodes,
    backEdgeIds,
    selfLoopIds,
    edgeRoutes: snapshot?.edgeRoutes ?? NO_ROUTES,
    layoutRuns: runs.current,
    lastLayoutMs: snapshot?.durationMs ?? 0,
    pending: !hasLayout && nodes.length > 0,
  };
}
