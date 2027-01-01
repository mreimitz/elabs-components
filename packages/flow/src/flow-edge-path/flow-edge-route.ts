/**
 * flow-edge-route — draw an edge along the route a layout engine computed for it.
 *
 * Pure and framework-free, like `self-loop-geometry`: `layoutFlowElk` produces a
 * {@link FlowEdgeRoute}, an edge component asks {@link edgeRoutePath} for the path to draw,
 * and `null` means "the route no longer fits — draw the edge's usual path".
 */
import type { XYPosition } from "@xyflow/react";
import { createEdgePathSampler, flattenEdgePath } from "../flow-edge-tokens/edge-path-sampler";

/** The way a layout engine routed one edge, in absolute flow coordinates. Plain data. */
export interface FlowEdgeRoute {
  /**
   * Start, bends, end. For `"orthogonal"` every entry is a corner; for `"splines"` the
   * entries between the ends are cubic control points, in ELK's order.
   */
  points: XYPosition[];
  /** How to join `points`. @default "orthogonal" */
  kind?: "orthogonal" | "splines";
  /** Where the engine kept room for the edge's label. @default the middle of the path */
  label?: XYPosition;
}

/** What to draw: the same shape React Flow's path helpers describe. */
export interface EdgeRoutePath {
  path: string;
  labelX: number;
  labelY: number;
}

/**
 * How far a live handle may sit from the end of its route before the route counts as stale.
 *
 * It absorbs what is NOT a move: React Flow anchors an edge on the outer rim of the handle
 * dot while the engine routed to the card's border, and a card's size can change by a few
 * pixels when its text does. A node that was dragged further than this takes its edges off
 * their routes.
 */
export const EDGE_ROUTE_TOLERANCE = 16;

/** Corner radius of an orthogonal route — `getSmoothStepPath`'s own default. */
const CORNER_RADIUS = 5;

const isFinitePoint = (p: XYPosition) => Number.isFinite(p.x) && Number.isFinite(p.y);

/** Is the segment `a`→`b` nearer to vertical than to horizontal? */
const isVertical = (a: XYPosition, b: XYPosition) => Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);

/**
 * Move the first point of `points` onto `end`, dragging the next corner along across the
 * first segment so that the segment stays straight. Returns `false` when the handle has
 * passed the corner: the edge would then leave its node backwards.
 */
function snapStart(points: XYPosition[], end: XYPosition): boolean {
  const first = points[0]!;
  const next = points[1]!;
  const vertical = isVertical(first, next);
  const along = vertical ? "y" : "x";
  const across = vertical ? "x" : "y";
  const before = next[along] - first[along];
  const after = next[along] - end[along];
  if (before * after < 0 || (before !== 0 && after === 0)) return false;
  points[1] = { ...next, [across]: end[across] };
  points[0] = end;
  return true;
}

/** Corners for a route without a bend whose two handles are not quite in line. */
function joinStraight(source: XYPosition, target: XYPosition, vertical: boolean): XYPosition[] {
  const off = vertical ? target.x - source.x : target.y - source.y;
  // Under a pixel nobody sees the slant, and a corner that small would look like a fault.
  if (Math.abs(off) < 1) return [source, target];
  if (vertical) {
    const midY = (source.y + target.y) / 2;
    return [source, { x: source.x, y: midY }, { x: target.x, y: midY }, target];
  }
  const midX = (source.x + target.x) / 2;
  return [source, { x: midX, y: source.y }, { x: midX, y: target.y }, target];
}

function orthogonalPath(points: XYPosition[]): string {
  let d = `M${points[0]!.x},${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const from = points[i - 1]!;
    const corner = points[i]!;
    const to = points[i + 1]!;
    const lengthIn = Math.hypot(corner.x - from.x, corner.y - from.y);
    const lengthOut = Math.hypot(to.x - corner.x, to.y - corner.y);
    const r = Math.min(CORNER_RADIUS, lengthIn / 2, lengthOut / 2);
    if (r === 0) continue;
    const inX = corner.x - ((corner.x - from.x) / lengthIn) * r;
    const inY = corner.y - ((corner.y - from.y) / lengthIn) * r;
    const outX = corner.x + ((to.x - corner.x) / lengthOut) * r;
    const outY = corner.y + ((to.y - corner.y) / lengthOut) * r;
    d += ` L${inX},${inY} Q${corner.x},${corner.y} ${outX},${outY}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L${last.x},${last.y}`;
}

/** ELK spline points: control, control, anchor, … — a short tail is a quadratic or a line. */
function splinePath(points: XYPosition[]): string {
  const at = (p: XYPosition) => `${p.x},${p.y}`;
  let d = `M${at(points[0]!)}`;
  for (let i = 1; i < points.length; i += 3) {
    const rest = points.slice(i, i + 3);
    d += ` ${rest.length === 3 ? "C" : rest.length === 2 ? "Q" : "L"}${rest.map(at).join(" ")}`;
  }
  return d;
}

/** The point of `path` nearest to `point`, so that a label never floats beside its edge. */
function nearestOnPath(path: string, point: XYPosition): XYPosition {
  let best = point;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const line of flattenEdgePath(path)) {
    for (let i = 1; i < line.length; i += 1) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      const t =
        lengthSquared === 0
          ? 0
          : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
      const candidate = { x: a.x + dx * t, y: a.y + dy * t };
      const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/**
 * The path along `route` between the two live handle points, or `null` when there is no
 * route, it is malformed, or a handle has moved away from its end of it (see
 * {@link EDGE_ROUTE_TOLERANCE}).
 *
 * The ends always land exactly on `source` and `target`. Because staleness is read from the
 * handles on every render, nothing has to be cleared when a node is dragged — and a node
 * that comes back gets its route back.
 */
export function edgeRoutePath(
  route: FlowEdgeRoute | undefined,
  source: XYPosition,
  target: XYPosition,
): EdgeRoutePath | null {
  if (!route || route.points.length < 2 || !route.points.every(isFinitePoint)) return null;
  const start = route.points[0]!;
  const end = route.points[route.points.length - 1]!;
  const near = (a: XYPosition, b: XYPosition) =>
    Math.abs(a.x - b.x) <= EDGE_ROUTE_TOLERANCE && Math.abs(a.y - b.y) <= EDGE_ROUTE_TOLERANCE;
  if (!near(source, start) || !near(target, end)) return null;

  let path: string;
  if (route.kind === "splines") {
    const points = [...route.points];
    const last = points.length - 1;
    const shift = (p: XYPosition, from: XYPosition, to: XYPosition) => ({
      x: p.x + to.x - from.x,
      y: p.y + to.y - from.y,
    });
    // The control next to an end moves with it, so the curve keeps its direction there.
    if (last >= 3) {
      points[1] = shift(points[1]!, start, source);
      points[last - 1] = shift(points[last - 1]!, end, target);
    }
    points[0] = source;
    points[last] = target;
    path = splinePath(points);
  } else {
    let points = [...route.points];
    if (points.length === 2) {
      points = joinStraight(source, target, isVertical(start, end));
    } else {
      const startOk = snapStart(points, source);
      points.reverse();
      const endOk = snapStart(points, target);
      points.reverse();
      if (!startOk || !endOk) return null;
    }
    path = orthogonalPath(points);
  }

  const label = route.label
    ? nearestOnPath(path, route.label)
    : createEdgePathSampler(path)?.pointAt(0.5);
  return label ? { path, labelX: label.x, labelY: label.y } : null;
}
