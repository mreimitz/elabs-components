/**
 * sankey-label-room.ts — how much of a sankey's width its labels may take, and
 * which labels are shortened or left out to keep them apart (#690).
 *
 * Pure: no React, no DOM.
 */
import { CHART_BREAKPOINT_THRESHOLDS } from "../chart-breakpoint";
import { ellipsize } from "../category-axis-plan";
import type { Margin } from "./sankey-context";

/** The margins of a wide sankey, and the most a narrower one ever takes. */
export const DEFAULT_SANKEY_MARGIN: Margin = { top: 40, right: 180, bottom: 40, left: 180 };

/** Gap between a node's edge and its side label (px). */
export const LABEL_SIDE_GAP = 12;
/**
 * The name label paints at 13px while the shared measurer probes the 12px
 * `text-meta` rung — scale the measured width up so the fit test never
 * under-reserves.
 */
export const NAME_WIDTH_SCALE = 13 / 12;
/** The most of the width one side's labels take below the wide tier. */
const MAX_SIDE_SHARE = 0.25;
/** Room for the value line, whose words the chart does not know: "5,800 sessions" at its size. */
const VALUE_ROOM = 84;
/** Kept free between a label and the chart's edge, or another label (px). */
export const EDGE_PAD = 2;

/** True where the default side margins follow the width instead of being fixed. */
export function isCompactSankey(width: number): boolean {
  return width < CHART_BREAKPOINT_THRESHOLDS.medium;
}

/**
 * The default margins at `width`. Wide: fixed, as ever. Below: each side as wide
 * as its longest name needs, and never more than a quarter of the width, so at
 * least half is left for the flow.
 */
export function defaultSankeyMargin(
  width: number,
  names: readonly string[],
  measure: (text: string) => number,
): Margin {
  if (!isCompactSankey(width)) return DEFAULT_SANKEY_MARGIN;
  const longest = names.reduce((most, name) => Math.max(most, measure(name)), VALUE_ROOM);
  const side = Math.min(
    DEFAULT_SANKEY_MARGIN.left,
    Math.ceil(longest + LABEL_SIDE_GAP + EDGE_PAD),
    Math.floor(width * MAX_SIDE_SHARE),
  );
  return { ...DEFAULT_SANKEY_MARGIN, left: side, right: side };
}

/**
 * The widest a name centred ABOVE a node of an inner column may be. It may cover
 * the whole gap to an outer column, whose labels point away from it, and half
 * the gap to another inner one, which has names of its own.
 */
export function roomAboveNode(
  columns: readonly { x0: number; x1: number }[],
  columnIndex: number,
): number {
  const column = columns[columnIndex];
  const before = columns[columnIndex - 1];
  const after = columns[columnIndex + 1];
  if (!column || !before || !after) return Number.POSITIVE_INFINITY;
  const left = (column.x0 - before.x1) * (columnIndex === 1 ? 1 : 0.5);
  const right = (after.x0 - column.x1) * (columnIndex === columns.length - 2 ? 1 : 0.5);
  return column.x1 - column.x0 + 2 * Math.min(left, right) - 2 * EDGE_PAD;
}

/** One label line: its text, the room it has, and where it would be drawn. */
export interface SankeyLabelLine {
  text: string;
  /** The widest it may be (px). */
  room: number;
  /** Vertical centre (px). */
  y: number;
  anchor: "start" | "middle" | "end";
  /** The x its `anchor` stands on (px). */
  x: number;
  /** The line's font size over the measured one's. */
  scale: number;
  /** Never shortened: a number must not lose digits. Left out when it does not fit. */
  fixed?: boolean;
}

/**
 * The lines to draw, in the order given: `null` for one that would touch a line
 * kept before it, so put the ones that matter most first.
 */
export function fitSankeyLabels(
  lines: readonly SankeyLabelLine[],
  measure: (text: string) => number,
  lineHeight: number,
): (string | null)[] {
  const kept: { x0: number; x1: number; y: number }[] = [];
  return lines.map((line) => {
    const fitted = ellipsize(line.text, line.room / line.scale, measure);
    // A lone ellipsis names nothing.
    if (fitted.truncated && (line.fixed || fitted.display.length < 3)) return null;
    const width = measure(fitted.display) * line.scale;
    const x0 = line.x - (line.anchor === "start" ? 0 : line.anchor === "end" ? width : width / 2);
    const box = { x0, x1: x0 + width, y: line.y };
    const touches = kept.some(
      (other) =>
        box.x0 < other.x1 + EDGE_PAD &&
        other.x0 < box.x1 + EDGE_PAD &&
        // Half a pixel of slack: a label's own two lines are exactly one line
        // height apart, give or take the rounding of their sum.
        Math.abs(box.y - other.y) < lineHeight - 0.5,
    );
    if (touches) return null;
    kept.push(box);
    return fitted.display;
  });
}
