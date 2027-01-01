"use client";

import { useCallback, useMemo } from "react";
import {
  Position,
  getBezierPath,
  getSmoothStepPath,
  useEdges,
  useStore,
  type Edge,
  type EdgeProps,
  type ReactFlowState,
} from "@xyflow/react";
import { resolveTokenColor } from "@elabs-ai/components-tokens";
import { FlowEdgePath, type FlowEdgeRoute } from "../flow-edge-path";
import { edgeRoutePath } from "../flow-edge-path/flow-edge-route";
import { FlowEdgeTokens, type FlowEdgeToken } from "../flow-edge-tokens";
import type { FLOW_EDGE_TYPE } from "../flow-types";
import { useFlowMessage } from "../lib/flow-messages";
import { EdgeLabelPill, type EdgeLabelPillProps } from "./edge-label-pill";
import { backEdgeDetour, type BackEdgeNodeRect } from "./back-edge-geometry";
import {
  computeEdgeWeightScale,
  DEFAULT_EDGE_WIDTH_RANGE,
  type WeightedEdgeLike,
} from "./weight-scale";

/** Stable empty array for the forward branch of the node subscription below. */
const NO_NODES: ReactFlowState["nodes"] = [];

/**
 * The fields every weight-scaled edge shares — `FlowWeightedEdge` and `FlowSelfLoopEdge`
 * both extend it, so a weight, a label or a replay token means the same thing on either,
 * and a composing edge (process's `ProcessTransitionEdge`) can build one shape for both.
 */
export interface FlowWeightedEdgeBaseData extends Record<string, unknown> {
  /**
   * Frequency/volume this edge carries. Scaled into stroke width by
   * `computeEdgeWeightScale` — ONE domain across every weighted and self-loop edge that
   * shares a `scaleGroup`, so a loop weighted 8 reads as thick as a forward edge weighted 8.
   */
  weight?: number;
  /** Edges sharing a `scaleGroup` share one min-max width domain. @default all edges in the flow */
  scaleGroup?: string;
  /** Primary edge-label-pill text, e.g. a frequency or repeat count. */
  label?: string;
  /** Secondary edge-label-pill text, e.g. a duration. */
  secondaryLabel?: string;
  /**
   * Passed straight through to the rendered `EdgeLabelPill`'s `className`/`...props`
   * (see `EdgeLabelPillProps`) — the seam a composing package (e.g.
   * `@elabs-ai/components-process`'s `ProcessTransitionEdge`) uses to reach the pill's
   * own root button from outside this component, without a new semantic prop here.
   */
  labelProps?: Omit<EdgeLabelPillProps, "label" | "secondaryLabel" | "x" | "y" | "selected">;
  /**
   * Markers travelling along this edge's computed path (see `FlowEdgeTokens`). The parent
   * drives each token's `progress`; omitted or empty renders exactly the edge without them.
   */
  tokens?: readonly FlowEdgeToken[];
  /**
   * The route a layout engine computed for this edge — `layoutFlowElk`'s
   * `edgeRoutes[edge.id]`. The stroke, label pill, tokens, marker and hit area all follow
   * it. An edge whose node has since moved away draws its usual path instead.
   */
  route?: FlowEdgeRoute;
}

export interface FlowWeightedEdgeData extends FlowWeightedEdgeBaseData {
  /** A second, continuous measure (e.g. average duration). Colours the stroke — needs `valueDomain` too. */
  value?: number;
  /** `[min, max]` domain `value` is interpolated across, from `--flow-edge-weak` to `--flow-edge-strong`. */
  valueDomain?: [number, number];
  /**
   * Path geometry. Ignored when `variant` is `"back"`, which always routes smoothstep, and
   * while a `route` applies. @default "bezier"
   */
  path?: "bezier" | "smoothstep";
  /**
   * Whether this edge advances the process (`"forward"`) or runs against the
   * layout direction (`"back"` — a rework/retry edge, as reported by
   * `layoutFlow`'s `backEdges`).
   *
   * `"back"` is distinguished by SHAPE, not colour: a dashed stroke, and a
   * smoothstep route pushed clear of the forward edge between the same pair of
   * nodes so the two never overlap. It also carries a real accessible name, so
   * the direction reaches assistive technology as text rather than only as a
   * `data-variant` attribute.
   *
   * @default "forward"
   */
  variant?: "forward" | "back";
  /**
   * Overrides the accessible name given to a `"back"` edge's graphic. Defaults to the
   * `flow.weightedEdge.backName` message ("Back edge — runs against the process
   * direction"), which a `LocaleProvider` can translate.
   */
  variantLabel?: string;
}

export type BrandFlowWeightedEdge = Edge<FlowWeightedEdgeData, typeof FLOW_EDGE_TYPE.weighted>;

// Approximate hex fallbacks for `--flow-edge-weak`/`--flow-edge-strong`, used
// only when the CSS custom property can't be read (SSR, or the tokens
// stylesheet isn't loaded yet) — resolveTokenColor() reads the live theme
// value whenever a `document` is available.
const FALLBACK_WEAK = "#6085a1";
const FALLBACK_STRONG = "#496d89";

/**
 * Shape channel for `variant="back"`: a dash pattern plus a reduced stroke
 * opacity on the same `--flow-edge` token. Dashes are readable in greyscale
 * and under any theme, so the back edge never depends on hue (WCAG 1.4.1).
 */
const BACK_EDGE_DASHARRAY = "6 4";
const BACK_EDGE_OPACITY = 0.7;
/**
 * Clearance, in px, between a back edge and everything it must stay clear OF.
 *
 * Two uses. As `getSmoothStepPath`'s `offset` it is how far the path runs straight out of
 * a handle before it turns, which is what keeps it off the forward edge joining the same
 * two nodes. As the gap in {@link backEdgeDetour} it is how far past the outermost card
 * the return leg sits — see that function for why a card-relative placement, rather than
 * a nudge off the midpoint, is the only one that stays visible.
 */
const BACK_EDGE_CLEARANCE = 40;

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return [0, 0, 0];
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

function toHexByte(n: number): string {
  return Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");
}

/** Linear RGB interpolation between two hex colors — pure, no DOM. */
function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = ar + (br - ar) * t;
  const g = ag + (bg - ag) * t;
  const bl = ab + (bb - ab) * t;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(bl)}`;
}

/**
 * Resolve `data.value`/`data.valueDomain` into a stroke color interpolated
 * between the `--flow-edge-weak`/`--flow-edge-strong` tokens. Returns
 * `undefined` when either input is missing, so the caller can fall back to
 * the plain `--flow-edge` token (unweighted-looking) edge color.
 */
function resolveValueStrokeColor(
  value: number | undefined,
  domain: [number, number] | undefined,
): string | undefined {
  if (value === undefined || !domain) return undefined;
  const [lo, hi] = domain;
  const t = hi === lo ? 1 : clamp01((value - lo) / (hi - lo));
  const weak = resolveTokenColor("--flow-edge-weak", { fallback: FALLBACK_WEAK });
  const strong = resolveTokenColor("--flow-edge-strong", { fallback: FALLBACK_STRONG });
  return mixHex(weak, strong, t);
}

/**
 * Branded weighted edge: `data.weight` scales stroke width (min-maxed per
 * `data.scaleGroup` across every edge in the flow — see `computeEdgeWeightScale`,
 * exported so a sibling like a continuous `Legend` renders the same ramp);
 * `data.value` + `data.valueDomain` interpolate stroke colour between
 * `--flow-edge-weak` and `--flow-edge-strong`; `data.label`/`data.secondaryLabel`
 * render as an `EdgeLabelPill`. An edge with none of this data renders exactly
 * like `FlowEdge` (`FLOW_EDGE_DEFAULTS`' resting width and `--flow-edge` token) —
 * fully backward-compatible.
 * Register it in `edgeTypes={{ weighted: FlowWeightedEdge }}` and create edges
 * with `type: "weighted"` and `data: FlowWeightedEdgeData`.
 *
 * `weight`/`value` are VISUAL ONLY — stroke width and colour reach no screen
 * reader. This component cannot set its own accessible name: React Flow's
 * `EdgeWrapper` sources it from `edge.ariaLabel` on the edge OBJECT, one level
 * above the component it renders as a child (issue #285). Run your `edges`
 * through `withWeightedEdgeAria` (from `./edge-aria`, or set `edge.ariaLabel`
 * yourself) before handing them to `<CanvasShell>`/`<ReactFlow>` — otherwise
 * the measure this component exists to show reaches no assistive technology,
 * and the edge announces only React Flow's generic "Edge from n1 to n2".
 * `withWeightedEdgeAria` returns a new array each call — memoize it
 * (`useMemo(() => withWeightedEdgeAria(edges), [edges])`) if you call it
 * inline in render.
 *
 * `data-weight`/`data-value` are also stamped onto the rendered `<path>` (raw
 * `data.weight`/`data.value`, not the scaled stroke width) — a stable
 * selector for tests/consumers, independent of the naming seam above.
 *
 * `data.variant: "back"` marks an edge that runs against the process direction
 * (dagre's reversed edges — see `layoutFlow`'s `backEdges`). It is dashed and
 * routed clear of the forward edge between the same two nodes, and carries a
 * real accessible name (the `flow.weightedEdge.backName` message, or
 * `data.variantLabel`); the default `"forward"` renders exactly as before.
 *
 * Selected state is `FlowEdgePath`'s, shared by every built-in edge: `--ring`
 * (matching the `ring-ring` treatment `FlowNode`/`FlowGroupNode` use) and
 * `FLOW_EDGE_DEFAULTS.selectedWidthIncrease` wider than the weight-scaled width,
 * overriding the value-derived colour so a selected edge always reads clearly. No
 * stroke-dasharray animation — reduced motion is respected because there is no
 * motion to reduce.
 *
 * KEYBOARD FOCUS is a separate state, drawn by `FlowEdgePath` (#286): selection
 * needs a consumer's `onEdgesChange` to ever become true, so it can never be the
 * indicator a tab stop owes its user.
 */
export function FlowWeightedEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  selected,
  data,
}: EdgeProps<BrandFlowWeightedEdge>) {
  const msg = useFlowMessage();
  const edges = useEdges();
  const widthByEdgeId = useMemo(
    () => computeEdgeWeightScale(edges as unknown as WeightedEdgeLike[]),
    [edges],
  );

  const variant = data?.variant ?? "forward";
  const isBack = variant === "back";
  // Only a BACK edge needs the node rects (to route its return leg around the cards it
  // crosses). `useNodes()` would subscribe every edge to the whole nodes array, which the
  // store replaces on each drag frame, selection and resize — so every forward edge on
  // the canvas re-rendered on any node change anywhere. The forward branch hands back one
  // frozen constant, which `useStore`'s default `Object.is` compares equal every time.
  const nodes = useStore(
    useCallback((s: ReactFlowState) => (isBack ? s.nodes : NO_NODES), [isBack]),
  );
  const pathType = data?.path ?? "bezier";

  // Ranks advance vertically when the handles are on the top/bottom faces. Read from the
  // TARGET side: `sourcePosition` on a self-connecting or hand-placed edge can disagree,
  // and it is the incoming face that decides which way the last leg must approach from.
  const axis =
    targetPosition === Position.Top || targetPosition === Position.Bottom
      ? "vertical"
      : "horizontal";
  const rects = useMemo<BackEdgeNodeRect[]>(() => {
    if (!isBack) return [];
    const out: BackEdgeNodeRect[] = [];
    for (const node of nodes) {
      // A child node's `position` is parent-relative, so it is not comparable with the
      // absolute handle coordinates this edge is placed against. Skipping one only costs
      // a little clearance; mixing coordinate spaces would move the leg somewhere wrong.
      if (node.parentId) continue;
      const width = node.measured?.width ?? node.width;
      const height = node.measured?.height ?? node.height;
      if (!width || !height) continue;
      out.push({ x: node.position.x, y: node.position.y, width, height });
    }
    return out;
  }, [isBack, nodes]);
  const route = data?.route;
  const routed = useMemo(
    () => edgeRoutePath(route, { x: sourceX, y: sourceY }, { x: targetX, y: targetY }),
    [route, sourceX, sourceY, targetX, targetY],
  );
  const detour =
    isBack && !routed
      ? backEdgeDetour(
          rects,
          axis,
          axis === "vertical" ? [sourceY, targetY] : [sourceX, targetX],
          BACK_EDGE_CLEARANCE,
        )
      : null;

  const [edgePath, labelX, labelY] = routed
    ? [routed.path, routed.labelX, routed.labelY]
    : isBack
      ? getSmoothStepPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
          offset: BACK_EDGE_CLEARANCE,
          ...(detour === null
            ? {}
            : axis === "vertical"
              ? { centerX: detour }
              : { centerY: detour }),
        })
      : pathType === "smoothstep"
        ? getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })
        : getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });

  const scaledWidth = widthByEdgeId.get(id) ?? DEFAULT_EDGE_WIDTH_RANGE[0];
  const valueColor = useMemo(
    () => resolveValueStrokeColor(data?.value, data?.valueDomain),
    [data?.value, data?.valueDomain],
  );

  const edge = (
    <FlowEdgePath
      id={id}
      path={edgePath}
      markerEnd={markerEnd}
      data-slot="flow-weighted-edge"
      data-variant={variant}
      data-weight={data?.weight}
      data-value={data?.value}
      // No value colour → `FlowEdgePath`'s resting `--flow-edge` default.
      stroke={valueColor}
      strokeWidth={scaledWidth}
      selected={selected}
      strokeDasharray={isBack ? BACK_EDGE_DASHARRAY : undefined}
      strokeOpacity={isBack ? BACK_EDGE_OPACITY : undefined}
      style={style}
    />
  );

  return (
    <>
      {isBack ? (
        // A `data-variant` is invisible to assistive technology, so the back
        // edge's meaning is also published as a named graphic. Only the back
        // variant is wrapped — a forward edge's DOM is unchanged from before
        // this prop existed.
        <g role="img" aria-label={data?.variantLabel ?? msg("flow.weightedEdge.backName")}>
          {edge}
        </g>
      ) : (
        edge
      )}
      {data?.tokens?.length ? <FlowEdgeTokens path={edgePath} tokens={data.tokens} /> : null}
      <EdgeLabelPill
        label={data?.label}
        secondaryLabel={data?.secondaryLabel}
        x={labelX}
        y={labelY}
        selected={selected}
        {...data?.labelProps}
      />
    </>
  );
}
