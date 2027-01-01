"use client";

/**
 * ProcessTransitionEdge — one directly-follows relation on the process map (RM-051).
 *
 * ONE registered edge type that dispatches to the three shapes `@elabs-ai/components-flow`
 * already owns, and authors none of them:
 *
 * | `data`                | renders as                                     | non-colour cue |
 * | --------------------- | ---------------------------------------------- | -------------- |
 * | `isSelfLoop: true`    | `FlowSelfLoopEdge`                             | a closed arc above the node |
 * | `isBackEdge: true`    | `FlowWeightedEdge` `variant="back"`            | dashed, routed clear of the forward edge |
 * | otherwise             | `FlowWeightedEdge` `variant="forward"`         | the plain bezier |
 *
 * With `data.route` (an ELK layout) all three follow the computed route instead of their own
 * geometry; a back edge stays dashed.
 *
 * There is no `BaseEdge` here and no authored `<path>`: an edge is a `flow` primitive, and
 * a layer-3 composite that draws its own would be a second component library
 * (`pnpm process:reuse:check`).
 *
 * ## Why the metric is never carried by colour alone
 *
 * The delegate gets `weight` (stroke width, min-maxed to `[1.5, 8]` px against every other
 * edge in the flow) AND `label` (a printed pill with the value in it). `value`/`valueDomain`
 * tint the stroke as a third, redundant channel. Two edges with different values therefore
 * differ in thickness and in printed text before they differ in hue — which matters
 * because two open flow-layer defects (#321, #297) can currently collapse or invert that
 * hue, and this surface is designed not to depend on it.
 *
 * ## Hover and selection
 *
 * Hovering an activity raises the opacity contrast between its incident edges and the
 * rest; the selection tri-state dims an excluded edge. Both are opacity changes on a
 * wrapper `<g>` — never a hue swap — and both leave the delegate's own `selected` ring
 * alone.
 *
 * ## The label pill does not inherit this `<g>`'s opacity (#351)
 *
 * `EdgeLabelRenderer` portals the pill out from under this `<g>` into a sibling HTML layer,
 * so CSS `opacity` on the `<g>` never reaches it — an excluded edge used to fade to
 * {@link GHOST_OPACITY} while its own label pill stayed at full strength, the one part of
 * the ghosting rung a filter could never actually dim. Rather than matching the pill's
 * OWN opacity to the edge's (which would dim the pill's TEXT the same way #352 found
 * failing 4.5:1 on the activity node — the pill's label sits on `bg-flow-node` at the same
 * high-contrast rung as a node's title), the pill is reached explicitly, by DATA, with a
 * non-opacity treatment: `labelProps` (a generic pass-through on
 * `FlowWeightedEdgeData`/`FlowSelfLoopEdgeData`, mirroring `EdgeLabelPill`'s own new
 * `className`/`...props`) carries a dashed border and a `data-selection="excluded"`
 * attribute straight onto the pill's root button — visible, non-text, reachable by a
 * `[data-selection="excluded"]` selector same as the node and the edge, and never lower
 * than 4.5:1 because the label text itself is untouched.
 *
 * ## The label pill is also the only reachable place for the transition's name (#354)
 *
 * The same portal-out-of-the-`<g>` fact applies to `aria-label`: React Flow's `EdgeWrapper`
 * puts `edge.ariaLabel` on the outer `<g>`, but that `<g>` is never a tab stop
 * (`process-map.tsx` sets `edgesFocusable={false}` so the pill is the arrow's one stop —
 * see that file's own docblock). `labelProps` carries `data.ariaLabel` (computed once, in
 * `map-model.ts`'s `transitionAriaLabel`, and read here rather than recomputed, so the
 * canvas and the `TableView` twin cannot drift) onto the pill's `aria-label`, merged with
 * the excluded-state fields above rather than replacing them.
 */
import { useMemo, type CSSProperties } from "react";
import type { EdgeProps } from "@xyflow/react";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import {
  FlowSelfLoopEdge,
  FlowWeightedEdge,
  Position,
  computeEdgeWeightScale,
  type FlowSelfLoopEdgeData,
  type FlowWeightedEdgeData,
} from "@elabs-ai/components-flow";
import { useProcessMapEdgeKeys, useProcessMapHover } from "./process-map-context";
import { GHOST_OPACITY, type ProcessMapEdge } from "./map-model";
import {
  CONFORMANCE_STATE_ENCODING,
  type ConformanceState,
} from "../conformance-overlay/conformance-state";
import { DIFF_STATE_ENCODING, type DiffReading } from "../process-compare/diff-state";
import { useProcessReplayEdgeTokens } from "../process-replay/replay-tokens-context";

/**
 * The label pill under a conformance state (RM-062): the state's glyph as a leading
 * `::before` mark (circle / triangle / square — the same shapes as the node marker and the
 * legend) and the tone's fill rung on the pill border. The pill's own `aria-label` already
 * carries the state's word (`ProcessMap` folds it into `data.ariaLabel`), so the glyph is
 * a visible, non-colour channel only. The line style lives on the STROKE, not the pill, so
 * it never fights the excluded state's dashed pill border.
 */
const CONFORMANCE_LABEL_CLASS: Record<ConformanceState, string> = {
  both: "border-success before:text-success before:content-['●']",
  logOnly: "border-warning before:text-warning before:content-['△']",
  modelOnly: "border-destructive before:text-destructive before:content-['⬚']",
};

/**
 * The stroke under a conformance state: the tone as paint plus the state's dash pattern.
 * Omitted while the edge is selected, so React Flow's selection stroke still wins; a
 * `"both"` edge keeps its own dash (a back edge stays dashed).
 */
function conformanceStrokeStyle(
  state: ConformanceState | undefined,
  selected: boolean | undefined,
): CSSProperties | undefined {
  if (!state || selected) return undefined;
  const encoding = CONFORMANCE_STATE_ENCODING[state];
  return {
    stroke: encoding.colorVar,
    ...(encoding.strokeDasharray
      ? { strokeDasharray: encoding.strokeDasharray, strokeLinecap: "round" }
      : {}),
  };
}

/**
 * The label pill in a comparison (RM-064): the state's glyph before the number, in the shapes
 * the activity mark and the legend use, and the state's colour on the pill border.
 */
const DIFF_LABEL_CLASS: Record<DiffReading["state"], string> = {
  common: "border-success before:text-success before:content-['✓']",
  aOnly: "border-info before:text-info before:content-['◇']",
  bOnly: "border-destructive before:text-destructive before:content-['◆']",
};

/** Width of each rail of a hollow (A-only) line, and the narrowest gap between the two. */
const RAIL_WIDTH = 1.5;
const MIN_RAIL_GAP = 2;
/** How far a bead (B-only) stands out from its line, and the distance between two beads. */
const BEAD_OVERHANG = 5;
const BEAD_SPACING = 16;

/**
 * A one-sided transition's line body: the style of the edge itself, and of a second pass over
 * the same path. The body, not the dash, says which side owns the edge, so a back edge keeps
 * its dash underneath (see `diff-state.ts`).
 */
function diffLineStyles(
  data: ProcessMapEdge["data"],
  selected: boolean | undefined,
): { edge?: CSSProperties; overlay?: CSSProperties } {
  if (!data?.diff) return {};
  const { line, colorVar } = DIFF_STATE_ENCODING[data.diff.state];
  // Omitted while selected, so the selection stroke still wins.
  const paint = selected ? {} : { stroke: colorVar };
  if (line === "plain") return { edge: paint };
  // The edge's own width, from the scale the edge uses: its weight against the map's domain.
  const [lowest, highest] = data.valueDomain;
  const width =
    computeEdgeWeightScale([
      { id: "edge", data: { weight: data.weight } },
      { id: "lowest", data: { weight: lowest } },
      { id: "highest", data: { weight: highest } },
    ]).get("edge") ?? MIN_RAIL_GAP;
  if (line === "hollow") {
    const gap = Math.max(width, MIN_RAIL_GAP);
    return {
      edge: { ...paint, strokeWidth: gap + RAIL_WIDTH * 2 },
      overlay: { stroke: "var(--canvas)", strokeWidth: gap, strokeDasharray: "none" },
    };
  }
  return {
    edge: paint,
    overlay: {
      stroke: selected ? "var(--ring)" : colorVar,
      strokeWidth: width + BEAD_OVERHANG,
      // Zero-length dashes with round caps draw as dots.
      strokeDasharray: `0.01 ${BEAD_SPACING}`,
      strokeLinecap: "round",
    },
  };
}

/**
 * The `scaleGroup` every process-map edge shares, so `computeEdgeWeightScale` min-maxes
 * the whole map against ONE domain — the `Legend variant="scale"` beside it reads that
 * same domain, which is what stops the key and the picture from disagreeing.
 */
export const PROCESS_MAP_EDGE_SCALE_GROUP = "process-map";

/** Opacity of an edge that is neither hovered-incident nor selection-excluded. */
const RESTING_OPACITY = 1;
/** Opacity of an edge that is not incident to the hovered activity. */
const UNRELATED_OPACITY = 0.25;

/** The pill's own ghost treatment — a dashed frame + a reachable `data-selection`, never an
 * opacity (see this file's own docblock, and {@link GHOST_OPACITY}'s, for why). */
const EXCLUDED_LABEL_PROPS = { className: "border-dashed", "data-selection": "excluded" } as const;

/**
 * Object-centric — RM-066. Per-type edges joining the same two activities are drawn side
 * by side: each one's endpoints shift across the flow axis by its slot, so the strokes and
 * their label pills separate instead of stacking. The spread is capped so every endpoint
 * stays on the card's own face.
 */
const PARALLEL_EDGE_GAP = 40;
const PARALLEL_EDGE_MAX_SPREAD = 120;

function parallelShift(index: number | undefined, count: number | undefined): number {
  if (index === undefined || count === undefined || count < 2) return 0;
  const gap = Math.min(PARALLEL_EDGE_GAP, PARALLEL_EDGE_MAX_SPREAD / (count - 1));
  return (index - (count - 1) / 2) * gap;
}

/**
 * Branded process-map transition edge. Register it in
 * `edgeTypes={{ "process-transition": ProcessTransitionEdge }}`; build edges with
 * `buildProcessMapModel`.
 */
export function ProcessTransitionEdge(props: EdgeProps<ProcessMapEdge>) {
  const { data } = props;
  const hover = useProcessMapHover();
  const onEdgeKey = useProcessMapEdgeKeys();
  const isExcluded = data?.selectionState === "excluded";
  // The focused element (the label pill's `<button>`) and the named element (React Flow's
  // own edge `<g>`, unreachable — see this file's own docblock) are two different DOM
  // nodes; `data.ariaLabel` (`transitionAriaLabel`, computed once in `map-model.ts`) is the
  // channel that gets the same accessible name onto the one a screen-reader user actually
  // lands on (#354). Merged with, never replacing, the excluded-state fields.
  const conformance = data?.conformance;
  const diffState = data?.diff?.state;
  const selected = props.selected;
  const labelProps = useMemo(() => {
    if (!isExcluded && !data?.ariaLabel && !conformance && !diffState) return undefined;
    return {
      ...(isExcluded ? EXCLUDED_LABEL_PROPS : undefined),
      ...(data?.ariaLabel ? { "aria-label": data.ariaLabel } : undefined),
      // Additive to the excluded fields (RM-062): the dashed excluded border stays, the
      // conformance glyph and tone join it. The tone border yields to the selection ring.
      ...(conformance
        ? {
            "data-conformance": conformance,
            className: cn(
              isExcluded && EXCLUDED_LABEL_PROPS.className,
              CONFORMANCE_LABEL_CLASS[conformance],
              selected && "border-ring",
            ),
          }
        : undefined),
      ...(diffState
        ? {
            "data-diff-state": diffState,
            className: cn(
              isExcluded && EXCLUDED_LABEL_PROPS.className,
              DIFF_LABEL_CLASS[diffState],
              selected && "border-ring",
            ),
          }
        : undefined),
    };
  }, [isExcluded, data?.ariaLabel, conformance, diffState, selected]);
  const diffLine = diffLineStyles(data, selected);
  const strokeStyle = diffLine.edge ?? conformanceStrokeStyle(conformance, selected);
  const edgeStyle = strokeStyle ? { ...props.style, ...strokeStyle } : props.style;
  // RM-065: tokens from an enclosing `ProcessReplay`. `undefined` outside one, and then the
  // key is not added at all, so a map with no replay builds exactly the data it did before.
  const replayTokens = useProcessReplayEdgeTokens(props.id);
  // Object-centric — RM-066: a per-type edge takes its type's chart stroke (on the edge
  // object's `style`), never the value ramp, and sits in its own parallel slot.
  const isObjectTyped = data?.objectType !== undefined;
  const shift = parallelShift(data?.parallelIndex, data?.parallelCount);
  const acrossX = props.targetPosition === Position.Top || props.targetPosition === Position.Bottom;
  const placed = shift
    ? {
        sourceX: props.sourceX + (acrossX ? shift : 0),
        targetX: props.targetX + (acrossX ? shift : 0),
        sourceY: props.sourceY + (acrossX ? 0 : shift),
        targetY: props.targetY + (acrossX ? 0 : shift),
      }
    : undefined;

  const route = data?.route;
  const secondaryLabel = data?.diff?.changeText
    ? [data.secondaryLabel, data.diff.changeText].filter(Boolean).join(" · ")
    : data?.secondaryLabel;

  const weightedData = useMemo<FlowWeightedEdgeData>(
    () => ({
      weight: data?.weight,
      scaleGroup: PROCESS_MAP_EDGE_SCALE_GROUP,
      value: isObjectTyped ? undefined : data?.value,
      valueDomain: isObjectTyped ? undefined : data?.valueDomain,
      label: data?.label,
      secondaryLabel,
      variant: data?.isBackEdge ? "back" : "forward",
      labelProps,
      ...(replayTokens ? { tokens: replayTokens } : undefined),
      ...(route ? { route } : undefined),
    }),
    [
      isObjectTyped,
      data?.weight,
      data?.value,
      data?.valueDomain,
      data?.label,
      secondaryLabel,
      data?.isBackEdge,
      labelProps,
      replayTokens,
      route,
    ],
  );

  const selfLoopData = useMemo<FlowSelfLoopEdgeData>(
    () => ({
      weight: data?.weight,
      scaleGroup: PROCESS_MAP_EDGE_SCALE_GROUP,
      label: data?.label,
      secondaryLabel,
      labelProps,
      ...(replayTokens ? { tokens: replayTokens } : undefined),
      ...(route ? { route } : undefined),
    }),
    [data?.weight, data?.label, secondaryLabel, labelProps, replayTokens, route],
  );

  const opacity = isExcluded
    ? GHOST_OPACITY
    : hover.activityId !== null && !hover.incidentEdgeIds.has(props.id)
      ? UNRELATED_OPACITY
      : RESTING_OPACITY;

  return (
    <g
      data-slot="process-transition-edge"
      data-shape={data?.isSelfLoop ? "self-loop" : data?.isBackEdge ? "back" : "forward"}
      data-selection={data?.selectionState}
      data-incident={hover.incidentEdgeIds.has(props.id) ? "true" : undefined}
      data-conformance={conformance}
      data-dash={conformance ? CONFORMANCE_STATE_ENCODING[conformance].dash : undefined}
      data-diff-state={diffState}
      data-line={diffState ? DIFF_STATE_ENCODING[diffState].line : undefined}
      data-object-type={data?.objectType?.type}
      className="transition-opacity duration-fast ease-standard motion-reduce:transition-none"
      style={{ opacity }}
      // The label pill is portalled out of this `<g>` by `EdgeLabelRenderer`, so it has no
      // `[data-id]` ancestor the map's root handler could read — but a portal's events
      // still bubble up the REACT tree, through here, where the edge id is known. This is
      // what keeps `Enter` (select) and `f` (filter menu) working on a transition now that
      // the edge itself is not a tab stop and the pill is the only stop on the arrow.
      onKeyDown={(event) => onEdgeKey(props.id, event)}
    >
      {data?.isSelfLoop ? (
        <FlowSelfLoopEdge
          {...props}
          {...placed}
          style={edgeStyle}
          type="self-loop"
          data={selfLoopData}
        />
      ) : (
        <FlowWeightedEdge
          {...props}
          {...placed}
          style={edgeStyle}
          type="weighted"
          data={weightedData}
        />
      )}
      {diffLine.overlay ? (
        // The flow edge again, on the same geometry: no label, no name, never a target.
        <g
          aria-hidden="true"
          data-slot="process-transition-edge-body"
          className="pointer-events-none"
        >
          {data?.isSelfLoop ? (
            <FlowSelfLoopEdge
              {...props}
              {...placed}
              id={`${props.id}::body`}
              style={diffLine.overlay}
              type="self-loop"
              data={{ route }}
            />
          ) : (
            <FlowWeightedEdge
              {...props}
              {...placed}
              id={`${props.id}::body`}
              style={{ strokeOpacity: 1, ...diffLine.overlay }}
              type="weighted"
              data={{ route, variant: data?.isBackEdge ? "back" : "forward" }}
            />
          )}
        </g>
      ) : null}
    </g>
  );
}
