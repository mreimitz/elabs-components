"use client";

import type { SankeyNode as SankeyNodeType } from "d3-sankey";
import { motion } from "motion/react";
import { useCallback, useMemo } from "react";
import { useSvgId } from "../svg-id";
import { HaloText } from "../../marks/halo-text";
import { useChartPalette } from "../chart-context";
import { useChartFormatters } from "../chart-formatters";
import { transitionWithDelay } from "../motion-utils";
import { isPaletteFill, makeSeriesPattern, seriesPatternId } from "../series-pattern";
import { useHighDecorationOf } from "../use-high-decoration";
import { useTextMeasurerOf } from "../use-text-measurer";
import { type SankeyLinkDatum, type SankeyNodeDatum, useSankey } from "./sankey-context";
import {
  EDGE_PAD,
  fitSankeyLabels,
  isCompactSankey,
  LABEL_SIDE_GAP,
  NAME_WIDTH_SCALE,
  roomAboveNode,
} from "./sankey-label-room";
import { sankeyNodeColors } from "./sankey-link";
import { useChartTranslate } from "../chart-messages";

// Helper to get node index from link source/target
type NodeOrIndex = SankeyNodeType<SankeyNodeDatum, SankeyLinkDatum> | number;

function getNodeIndex(nodeOrIndex: NodeOrIndex): number | undefined {
  if (typeof nodeOrIndex === "number") {
    return nodeOrIndex;
  }
  return nodeOrIndex.index;
}

// Cache the motion-wrapped HaloText at module level — precedent
// `packages/ai/src/shimmer.tsx`'s `getMotionComponent`: `motion.create()` mints a
// new component type on every call, so calling it inside render would remount
// (and re-animate) every label on every render instead of once per module.
const MotionHaloText = motion.create(HaloText);

export interface SankeyNodeProps {
  /** Fill color for nodes. Default: uses theme colors */
  fill?: string;
  /** Corner radius for nodes. Default: 4 */
  lineCap?: number;
  /** Opacity when another node/link is hovered. Default: 0.4 */
  fadedOpacity?: number;
  /** Show node labels. Default: true */
  showLabels?: boolean;
  /** Custom node color function */
  getNodeColor?: (node: SankeyNodeType<SankeyNodeDatum, SankeyLinkDatum>, index: number) => string;
  /**
   * The value line under each node's name, from the node's flow. Default:
   * `"<n> sessions"` (the unit this chart shipped with). Pass your own to name
   * the unit the links actually count — `(v) => \`${v} invoices\``. The same
   * text is what the label-fit measurement reserves room for.
   */
  formatValue?: (value: number) => string;
}

interface AnimatedNodeProps {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  rx: number;
  index: number;
  totalNodes: number;
  isFaded: boolean;
  fadedOpacity: number;
  animationDuration: number;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  name: string;
  /** The already-formatted value line (`SankeyNodeProps.formatValue`). */
  valueText: string;
  /**
   * Where the labels sit: beside the node (`left`/`right`, the outer columns
   * and any middle column whose gutter fits the name) or centred `above` it —
   * a middle column's gutter is shared with the ribbons and the next column's
   * nodes, so a name that does not fit there would be painted over.
   */
  labelPlacement: SankeyLabelPlacement;
  /** Overall label gate — `SankeyNodeProps.showLabels` (unchanged meaning: false = no labels). */
  showLabels: boolean;
  /** Per-node label policy (#276): is there room for a NAME label at this slot's pitch? */
  nameVisible: boolean;
  /** Per-node label policy (#276): is there room for a VALUE label at this slot's pitch? */
  valueVisible: boolean;
  /** Measured label line height (px) — the vertical gap between the name and value line. */
  lineHeightPx: number;
}

export type SankeyLabelPlacement = "left" | "right" | "above";

/** Gap between a node's top and an `above` label's baseline block (px). */
const LABEL_ABOVE_GAP = 6;
/** Minimum horizontal breathing room between two neighbouring labels (px). */
const LABEL_COLLISION_PAD = 6;

/** Where a node's two label lines are drawn. */
function labelPosition(
  node: { x: number; y: number; width: number; height: number },
  placement: SankeyLabelPlacement,
  valueVisible: boolean,
  lineHeightPx: number,
) {
  const { x, y, width, height } = node;
  const isAbove = placement === "above";
  // Beside: name on the node's centre line, value one line below. Above: the
  // value hugs the node top and the name stacks one line over it (name alone
  // when the value was dropped for lack of room).
  const valueY = isAbove ? y - LABEL_ABOVE_GAP - lineHeightPx / 2 : y + height / 2 + lineHeightPx;
  return {
    labelX: isAbove
      ? x + width / 2
      : placement === "left"
        ? x - LABEL_SIDE_GAP
        : x + width + LABEL_SIDE_GAP,
    textAnchor: isAbove
      ? ("middle" as const)
      : placement === "left"
        ? ("end" as const)
        : ("start" as const),
    valueY,
    nameY: isAbove ? (valueVisible ? valueY - lineHeightPx : valueY) : y + height / 2,
  };
}

function AnimatedNode({
  x,
  y,
  width,
  height,
  fill,
  rx,
  index,
  totalNodes,
  isFaded,
  fadedOpacity,
  animationDuration,
  onMouseEnter,
  onMouseLeave,
  name,
  valueText,
  labelPlacement,
  showLabels,
  nameVisible,
  valueVisible,
  lineHeightPx,
}: AnimatedNodeProps) {
  const { enterTransition, revealEpoch } = useSankey();

  const nodeAnimDuration = animationDuration * 0.6;
  const staggerDelaySec = ((index / totalNodes) * nodeAnimDuration * 0.4) / 1000;
  const nameLabelDelaySec = staggerDelaySec + (nodeAnimDuration * 0.6 * 0.3) / 1000;
  const valueLabelDelaySec = nameLabelDelaySec + 0.06;

  const nodeEnter = transitionWithDelay(enterTransition, staggerDelaySec);
  const nameEnter = transitionWithDelay(enterTransition, nameLabelDelaySec);
  const valueEnter = transitionWithDelay(enterTransition, valueLabelDelaySec);
  const isLeftSide = labelPlacement === "left";
  const isAbove = labelPlacement === "above";
  const { labelX, textAnchor, nameY, valueY } = labelPosition(
    { x, y, width, height },
    labelPlacement,
    valueVisible,
    lineHeightPx,
  );
  const labelInitialX = isAbove ? labelX : isLeftSide ? x + 8 : x + width - 8;
  const nodeOpacity = isFaded ? fadedOpacity : 1;
  // The value label used to sit at a permanent 0.6 alpha with no halo — the
  // combination that fails contrast (#276). HaloText's stroke does the
  // separation from the thread-coloured ground now, so both labels share the
  // same faded/full opacity contract as the node itself.
  const nameOpacity = isFaded ? fadedOpacity : 1;
  const valueOpacity = isFaded ? fadedOpacity * 0.8 : 1;

  return (
    <motion.g onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave} style={{ cursor: "pointer" }}>
      <motion.rect
        animate={{ opacity: nodeOpacity, scaleY: 1 }}
        fill={fill}
        height={height}
        initial={{ opacity: 0, scaleY: 0 }}
        key={`node-${index}-${revealEpoch}`}
        rx={rx}
        ry={rx}
        style={{ originY: 0.5 }}
        transition={nodeEnter}
        width={width}
        x={x}
        y={y}
      />
      {showLabels && nameVisible && (
        <MotionHaloText
          animate={{ opacity: nameOpacity, x: labelX }}
          className="font-medium text-[13px]"
          data-slot="sankey-node-name"
          dy="0.35em"
          fill="var(--chart-label)"
          initial={{ opacity: 0, x: labelInitialX }}
          key={`name-${index}-${revealEpoch}`}
          textAnchor={textAnchor}
          transition={nameEnter}
          y={nameY}
        >
          {name}
        </MotionHaloText>
      )}
      {showLabels && valueVisible && (
        <MotionHaloText
          animate={{ opacity: valueOpacity, x: labelX }}
          className="text-[11px]"
          data-slot="sankey-node-value"
          dy="0.35em"
          fill="var(--chart-foreground-muted)"
          initial={{ opacity: 0, x: labelInitialX }}
          key={`value-${index}-${revealEpoch}`}
          textAnchor={textAnchor}
          transition={valueEnter}
          y={valueY}
        >
          {valueText}
        </MotionHaloText>
      )}
    </motion.g>
  );
}

/**
 * Nearest same-column neighbour distance for every node, keyed by index — the
 * real "slot pitch" a label has to fit in before it collides with the next
 * node's own label (#276). Grouping by `x0` finds each layout column; a
 * column of one node (or an empty graph) has no neighbour, so its pitch is
 * unbounded and its labels are never dropped on this basis.
 */
function computeNodePitches(
  nodes: SankeyNodeType<SankeyNodeDatum, SankeyLinkDatum>[],
): Map<number, number> {
  const byColumn = new Map<number, { index: number; center: number }[]>();
  nodes.forEach((node, index) => {
    const x0 = node.x0 ?? 0;
    const y0 = node.y0 ?? 0;
    const y1 = node.y1 ?? 0;
    const column = byColumn.get(x0) ?? [];
    column.push({ index, center: (y0 + y1) / 2 });
    byColumn.set(x0, column);
  });

  const pitches = new Map<number, number>();
  for (const column of byColumn.values()) {
    column.sort((a, b) => a.center - b.center);
    column.forEach((entry, i) => {
      const prev = column[i - 1];
      const next = column[i + 1];
      const prevGap = prev ? entry.center - prev.center : Number.POSITIVE_INFINITY;
      const nextGap = next ? next.center - entry.center : Number.POSITIVE_INFINITY;
      pitches.set(entry.index, Math.min(prevGap, nextGap));
    });
  }
  return pitches;
}

/**
 * Layout columns (sorted `x0`/`x1`) and, per node, the free space directly
 * ABOVE it in its own column — the room an `above` label has before it runs
 * into the node over it (or past the plot's top margin).
 */
function computeColumns(
  nodes: SankeyNodeType<SankeyNodeDatum, SankeyLinkDatum>[],
  topMargin: number,
): {
  columns: { x0: number; x1: number }[];
  clearanceAbove: Map<number, number>;
} {
  const byColumn = new Map<number, { index: number; y0: number; y1: number; x1: number }[]>();
  nodes.forEach((node, index) => {
    const x0 = node.x0 ?? 0;
    const column = byColumn.get(x0) ?? [];
    column.push({ index, y0: node.y0 ?? 0, y1: node.y1 ?? 0, x1: node.x1 ?? x0 });
    byColumn.set(x0, column);
  });
  const clearanceAbove = new Map<number, number>();
  for (const column of byColumn.values()) {
    column.sort((a, b) => a.y0 - b.y0);
    column.forEach((entry, i) => {
      const prev = column[i - 1];
      clearanceAbove.set(entry.index, prev ? entry.y0 - prev.y1 : entry.y0 + topMargin);
    });
  }
  const columns = [...byColumn.entries()]
    .map(([x0, entries]) => ({ x0, x1: Math.max(...entries.map((e) => e.x1)) }))
    .sort((a, b) => a.x0 - b.x0);
  return { columns, clearanceAbove };
}

export function SankeyNode({
  fill,
  lineCap = 4,
  fadedOpacity = 0.4,
  showLabels = true,
  getNodeColor: getNodeColorProp,
  formatValue: formatValueProp,
}: SankeyNodeProps) {
  // RM-187: the default "<n> sessions" line is a catalogue message, its
  // number formatted in the LocaleProvider locale.
  const { intFmt } = useChartFormatters();
  const t = useChartTranslate();
  const formatValue = useCallback(
    (value: number) =>
      formatValueProp
        ? formatValueProp(value)
        : t("charts.sankey.nodeValue", { value: intFmt(value) }),
    [formatValueProp, intFmt, t],
  );
  const {
    nodes,
    links,
    width,
    margin,
    hoveredNodeIndex,
    hoveredLinkIndex,
    setHoveredNodeIndex,
    setTooltipData,
    animationDuration,
    containerRef,
  } = useSankey();

  // Decoration pattern fill: active only under high decoration AND for palette fills
  const high = useHighDecorationOf(containerRef);
  const patternRawScope = useSvgId();

  // The label font as it actually resolves in this chart's inheritance context
  // (theme/density/webfont) — replaces the old hard-coded `+ 16` value-label
  // offset and drives the pitch-aware visibility policy below (#276).
  const { lineHeightPx, measure } = useTextMeasurerOf(containerRef);

  // Default colors: the container's palette through `resolvePalette` (RM-186).
  const palette = useChartPalette();
  const defaultColors = useMemo(() => sankeyNodeColors(palette), [palette]);

  // Get color for a node
  const getColor = useCallback(
    (node: SankeyNodeType<SankeyNodeDatum, SankeyLinkDatum>, index: number): string => {
      if (fill) {
        return fill;
      }
      if (getNodeColorProp) {
        return getNodeColorProp(node, index);
      }

      return defaultColors[index % defaultColors.length] ?? "var(--chart-1)";
    },
    [fill, getNodeColorProp, defaultColors],
  );

  // Check if a node is connected to the hovered element
  const isNodeConnected = useCallback(
    (nodeIndex: number) => {
      if (hoveredNodeIndex !== null) {
        if (hoveredNodeIndex === nodeIndex) {
          return true;
        }
        return links.some((link) => {
          const sIdx = getNodeIndex(link.source as NodeOrIndex);
          const tIdx = getNodeIndex(link.target as NodeOrIndex);
          return (
            (sIdx === hoveredNodeIndex && tIdx === nodeIndex) ||
            (tIdx === hoveredNodeIndex && sIdx === nodeIndex)
          );
        });
      }
      if (hoveredLinkIndex !== null) {
        const link = links[hoveredLinkIndex];
        if (!link) {
          return false;
        }
        const sIdx = getNodeIndex(link.source as NodeOrIndex);
        const tIdx = getNodeIndex(link.target as NodeOrIndex);
        return sIdx === nodeIndex || tIdx === nodeIndex;
      }
      return false;
    },
    [hoveredNodeIndex, hoveredLinkIndex, links],
  );

  const isAnyHovered = hoveredNodeIndex !== null || hoveredLinkIndex !== null;
  const innerWidth = width - margin.left - margin.right;

  const nodePitches = useMemo(() => computeNodePitches(nodes), [nodes]);
  const { columns, clearanceAbove } = useMemo(
    () => computeColumns(nodes, margin.top),
    [nodes, margin.top],
  );

  // One label plan per node, resolved together so neighbours can yield to
  // each other: placement (side or above), then which lines have room.
  const labelPlans = useMemo(() => {
    const valueText = formatValue;
    const plans = nodes.map((node, index) => {
      const nodeX = node.x0 ?? 0;
      const nodeWidth = (node.x1 ?? 0) - nodeX;
      const isLeftSide = nodeX < innerWidth / 2;

      // A node's shown value is what flows through it: its inflow, or its
      // outflow when nothing flows in (a first-column node without
      // `category: "source"` used to read "0 sessions").
      let inflow = 0;
      let outflow = 0;
      for (const l of links) {
        if (getNodeIndex(l.source as NodeOrIndex) === index) outflow += l.value;
        if (getNodeIndex(l.target as NodeOrIndex) === index) inflow += l.value;
      }
      const displayValue = node.category === "source" || inflow === 0 ? outflow : inflow;

      // Middle columns share their side gutter with ribbons and the next
      // column's nodes: a label wider than that gutter would be painted over,
      // so it moves above the node instead. Outer columns keep the margin.
      // The wider of the two lines decides (a value can outrun a short name).
      const labelWidth = Math.max(
        measure(node.name) * NAME_WIDTH_SCALE,
        measure(valueText(displayValue)),
      );
      const columnIndex = columns.findIndex((c) => c.x0 === nodeX);
      const isMiddleColumn = columnIndex > 0 && columnIndex < columns.length - 1;
      let labelPlacement: SankeyLabelPlacement = isLeftSide ? "left" : "right";
      if (isMiddleColumn) {
        const neighbour = columns[isLeftSide ? columnIndex - 1 : columnIndex + 1];
        const gutter = neighbour
          ? isLeftSide
            ? nodeX - neighbour.x1
            : neighbour.x0 - (nodeX + nodeWidth)
          : Number.POSITIVE_INFINITY;
        if (labelWidth + LABEL_SIDE_GAP * 2 > gutter) {
          labelPlacement = "above";
        }
      }

      // Pitch-aware label policy (#276): mirrors NetworkChart's
      // `labelThreshold`/`isLabelVisible` concept — a value that needs two
      // measured lines of clearance drops first, a name that needs only one
      // drops last, so a dense column degrades to name-only before going
      // fully unlabelled rather than overprinting. An `above` label measures
      // the free space over the node instead of the centre-to-centre pitch.
      const pitch =
        labelPlacement === "above"
          ? (clearanceAbove.get(index) ?? Number.POSITIVE_INFINITY) - LABEL_ABOVE_GAP
          : (nodePitches.get(index) ?? Number.POSITIVE_INFINITY);
      return {
        labelPlacement,
        nameVisible: pitch >= lineHeightPx,
        valueVisible: pitch >= lineHeightPx * 2,
        displayValue,
        centerX: nodeX + nodeWidth / 2,
        top: node.y0 ?? 0,
        nameWidth: measure(node.name) * NAME_WIDTH_SCALE,
        labelWidth,
        nameText: node.name,
        columnIndex,
      };
    });

    if (isCompactSankey(width)) {
      // Below the wide tier (#690): shorten each name to its room, then leave out
      // what would still touch another label. The widest flows are kept first.
      const byFlow = plans
        .map((_, index) => index)
        .sort((a, b) => (plans[b]?.displayValue ?? 0) - (plans[a]?.displayValue ?? 0));
      // A dropped value moves an `above` name down a line, so fit again after one.
      for (let settled = false; !settled; ) {
        settled = true;
        const drawn = (["name", "value"] as const).flatMap((part) =>
          byFlow.flatMap((index) => {
            const plan = plans[index];
            const node = nodes[index];
            const visible = part === "name" ? plan?.nameVisible : plan?.valueVisible;
            return plan && node && visible ? [{ part, plan, node }] : [];
          }),
        );
        const texts = fitSankeyLabels(
          drawn.map(({ part, plan, node }) => {
            const x = node.x0 ?? 0;
            const y = node.y0 ?? 0;
            const box = { x, y, width: (node.x1 ?? x) - x, height: (node.y1 ?? y) - y };
            const at = labelPosition(box, plan.labelPlacement, plan.valueVisible, lineHeightPx);
            const isOuter = plan.columnIndex === 0 || plan.columnIndex === columns.length - 1;
            const side = plan.labelPlacement === "left" ? margin.left : margin.right;
            return {
              text: part === "name" ? node.name : valueText(plan.displayValue),
              room:
                plan.labelPlacement === "above"
                  ? roomAboveNode(columns, plan.columnIndex)
                  : isOuter
                    ? side - LABEL_SIDE_GAP - EDGE_PAD
                    : Number.POSITIVE_INFINITY,
              x: at.labelX,
              y: part === "name" ? at.nameY : at.valueY,
              anchor: at.textAnchor,
              scale: part === "name" ? NAME_WIDTH_SCALE : 1,
              fixed: part === "value",
            };
          }),
          measure,
          lineHeightPx,
        );
        for (const [i, { part, plan }] of drawn.entries()) {
          const text = texts[i];
          if (part === "name") {
            plan.nameText = text ?? plan.nameText;
            if (text === null) plan.nameVisible = false;
          } else if (text === null) {
            plan.valueVisible = false;
          }
          if (text === null) settled = false;
        }
      }
      return plans;
    }

    // Two `above` labels in neighbouring columns can still collide with each
    // other: drop both value lines first, then the later name if still needed.
    const overlaps = (a: (typeof plans)[number], b: (typeof plans)[number], wide: boolean) => {
      const aw = wide ? a.labelWidth : a.nameWidth;
      const bw = wide ? b.labelWidth : b.nameWidth;
      const horizontal = Math.abs(a.centerX - b.centerX) < (aw + bw) / 2 + LABEL_COLLISION_PAD;
      const vertical = Math.abs(a.top - b.top) < lineHeightPx * 2 + LABEL_ABOVE_GAP;
      return horizontal && vertical;
    };
    for (let i = 0; i < plans.length; i++) {
      for (let j = i + 1; j < plans.length; j++) {
        const a = plans[i];
        const b = plans[j];
        if (!a || !b || a.labelPlacement !== "above" || b.labelPlacement !== "above") continue;
        if (a.valueVisible || b.valueVisible) {
          if (overlaps(a, b, true)) {
            a.valueVisible = false;
            b.valueVisible = false;
          }
        }
        if (a.nameVisible && b.nameVisible && overlaps(a, b, false)) {
          b.nameVisible = false;
        }
      }
    }
    return plans;
  }, [
    nodes,
    links,
    width,
    margin.left,
    margin.right,
    innerWidth,
    columns,
    clearanceAbove,
    nodePitches,
    measure,
    lineHeightPx,
    formatValue,
  ]);

  return (
    <g className="sankey-nodes">
      {/* Decoration pattern defs — one per node, injected when high decoration */}
      {high && (
        <defs>
          {nodes.map((node, index) => {
            const nodeColor = getColor(node, index);
            if (!isPaletteFill(nodeColor)) return null;
            return makeSeriesPattern(index, seriesPatternId(index, patternRawScope), nodeColor);
          })}
        </defs>
      )}
      {nodes.map((node, index) => {
        const nodeX = node.x0 ?? 0;
        const nodeY = node.y0 ?? 0;
        const nodeWidth = (node.x1 ?? 0) - nodeX;
        const nodeHeight = (node.y1 ?? 0) - nodeY;

        const isConnected = isNodeConnected(index);
        const isFaded = isAnyHovered && !isConnected;
        const { labelPlacement, nameText, nameVisible, valueVisible, displayValue } = labelPlans[
          index
        ] ?? {
          labelPlacement: "right" as const,
          nameText: node.name,
          nameVisible: false,
          valueVisible: false,
          displayValue: 0,
        };

        const handleMouseEnter = () => {
          setHoveredNodeIndex(index);
          setTooltipData({
            type: "node",
            nodeIndex: index,
            x: 0,
            y: 0,
            data: node,
          });
        };

        const handleMouseLeave = () => {
          setHoveredNodeIndex(null);
          setTooltipData(null);
        };

        // Decoration pattern fill: resolve to pattern url when high decoration + palette fill
        const nodeColor = getColor(node, index);
        const useNodePattern = high && isPaletteFill(nodeColor);
        const resolvedNodeFill = useNodePattern
          ? `url(#${seriesPatternId(index, patternRawScope)})`
          : nodeColor;

        return (
          <AnimatedNode
            animationDuration={animationDuration}
            fadedOpacity={fadedOpacity}
            fill={resolvedNodeFill}
            height={nodeHeight}
            index={index}
            isFaded={isFaded}
            labelPlacement={labelPlacement}
            // The layout's own number for the node: two nodes may share a name.
            key={`node-${node.index}`}
            lineHeightPx={lineHeightPx}
            name={nameText}
            nameVisible={nameVisible}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            rx={lineCap}
            showLabels={showLabels}
            totalNodes={nodes.length}
            valueText={formatValue(displayValue)}
            valueVisible={valueVisible}
            width={nodeWidth}
            x={nodeX}
            y={nodeY}
          />
        );
      })}
    </g>
  );
}

SankeyNode.displayName = "SankeyNode";

export default SankeyNode;
