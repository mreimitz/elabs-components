/**
 * Object-centric — RM-066. Per-type edges joining the same two activities are drawn side
 * by side: each one's endpoints shift across the flow axis by its slot, so the strokes and
 * their label pills separate instead of stacking. The spread is capped so every endpoint
 * stays on the card's own face.
 *
 * The edge component and the ELK layout both read this: ELK has to attach a route exactly
 * where the edge will start, or the route counts as stale.
 */
const PARALLEL_EDGE_GAP = 40;
const PARALLEL_EDGE_MAX_SPREAD = 120;

/** How far edge `index` of `count` parallel edges sits from the handle dot, in px. */
export function parallelShift(index: number | undefined, count: number | undefined): number {
  if (index === undefined || count === undefined || count < 2) return 0;
  const gap = Math.min(PARALLEL_EDGE_GAP, PARALLEL_EDGE_MAX_SPREAD / (count - 1));
  return (index - (count - 1) / 2) * gap;
}
