"use client";

import {
  cloneElement,
  createContext,
  forwardRef,
  type ReactElement,
  type ReactNode,
  type SVGProps,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { mergeRefs } from "@elabs-ai/components-ui";
import { useSvgId } from "../svg-id";
import { CHART_HAIRLINE_WIDTH } from "../../chart-hairline";
import { HaloText } from "../../marks/halo-text";
import { Marginalia, noteLineHeight, wrapNote } from "../../marks/marginalia";
import { PeakRing } from "../../marks/peak-ring";
import { isBarGroupHeaderCategory } from "../bar-groups";
import { useChartA11yContainerProps } from "../chart-a11y";
import { useChartBreakpoint, warnChartOnce } from "../chart-breakpoint";
import ChartStableContext, { chartCssVars, type LineConfig } from "../chart-context";
import { PatternLines } from "../visx-pattern";
import { DEFAULT_Y_AXIS_ID } from "../y-axis-scales";
import {
  type AnnotationAnalyticSource,
  type AnnotationAnchor,
  type AnnotationColor,
  type AnnotationValue,
  type ChartAnnotation,
  type ChartLineAnnotation,
  type ChartRangeAnnotation,
  type ChartRowAnnotation,
  type ChartTextAnnotation,
  planAnnotations,
  withAnnotationDescription,
} from "./annotation-types";
import {
  annotationValueToDate,
  type AnnotationScales,
  bandAxis,
  isWholeDays,
  resolveAnnotationPosition,
  timeAxis,
  valueAxis,
} from "./resolve-annotation-position";
import type { LabelAnchorSide, LabelRect } from "../labels/label-layout";
import { seriesLabelInk } from "../labels/series-label-ink";
import { useTextMeasurerOf } from "../use-text-measurer";
import {
  type AnnotationBox,
  annotationLayoutBounds,
  layoutAnnotationBoxes,
} from "./annotation-layout";
import {
  useAnnotationLayoutScope,
  useAnnotationObstacles,
  useReportDemotedAnnotations,
} from "./annotation-layout-context";
import {
  ANNOTATION_HANDLE_SIZE,
  type AnnotationHandleRect,
  AnnotationHandles,
} from "./annotation-handles";
import { useAnnotationPreview } from "./chart-editing-context";
import { ReferenceRule } from "../../marks/reference-rule";
import { LINE_STYLE_DASH } from "../chart-stroke";

/** Note font size in px — one step above the `Marginalia` default: an annotation explains the chart. */
const NOTE_FONT_SIZE = 11;
/** Default note width, as a percentage of the plot width. */
const DEFAULT_NOTE_WIDTH_PERCENT = 25;
/** Numbered-marker radius at `narrow`, in px. */
const MARKER_RADIUS = 8;
/** Inset of a range / line label from its band edge, in px. */
const LABEL_INSET = 4;
/** How far a hanging label's box reaches above its hanging line, in px. */
const HANGING_ASCENT = NOTE_FONT_SIZE / 5;
/** Stripe pitch of a `pattern: "stripes"` range, in px. */
const STRIPE_PITCH = 6;
/**
 * A hatch is a FILL drawn in the furniture ink, not a hairline: at the 0.65px
 * hairline weight a 6px hatch reads as a flat tint, so it doubles the weight.
 */
const STRIPE_WIDTH = CHART_HAIRLINE_WIDTH * 2;

/**
 * A solid range is a pale band behind the series (the `AreaBand` fill), at
 * full opacity; its stripes and every reference line keep the furniture ink.
 */
const RANGE_FILL = "var(--chart-ring-background)";

/** A line style → its dash — the shared map in `chart-stroke.ts` (RM-188). */
const LINE_DASH: Readonly<Record<NonNullable<ChartLineAnnotation["style"]>, string | undefined>> =
  LINE_STYLE_DASH;

const NO_LINES: readonly LineConfig[] = [];

/** Which of the two stacking passes to paint. */
export type ChartAnnotationsLayer = "back" | "front" | "all";

export interface ChartAnnotationsProps extends Omit<SVGProps<SVGGElement>, "children"> {
  /** The annotations, in reading order (the narrow key numbers them in this order). */
  annotations: readonly ChartAnnotation[];
  /**
   * `back` paints ranges (behind the marks), `front` paints lines, rows, notes
   * and narrow markers (over the marks), `all` paints both in place. A chart
   * shell that finds this layer among its children paints it twice, `back`
   * first and `front` over the series, so a consumer never sets this.
   */
  layer?: ChartAnnotationsLayer;
  /** Value axis the `y` positions resolve against. Default: the primary axis. */
  yAxisId?: string | number;
}

/** A resolved note ink: a series stroke, a ramp token, or the muted ink. */
export function resolveAnnotationInk(
  color: AnnotationColor | undefined,
  lines: readonly LineConfig[] = [],
): string {
  if (color === undefined || color === "muted") return chartCssVars.foregroundMuted;
  if (color.startsWith("series:")) {
    const key = color.slice("series:".length);
    return lines.find((line) => line.dataKey === key)?.stroke ?? chartCssVars.foregroundMuted;
  }
  return color;
}

/**
 * The TEXT ink of an annotation: a series or ramp colour pulled toward the
 * label ink by `seriesLabelInk` (RM-110) so 11px text stays ≥ 4.5:1; the muted ink
 * as is. Connectors and marker rings use `resolveAnnotationInk` (pure stroke).
 */
export function resolveAnnotationTextInk(
  color: AnnotationColor | undefined,
  lines: readonly LineConfig[] = [],
): string {
  const ink = resolveAnnotationInk(color, lines);
  return ink === chartCssVars.foregroundMuted ? ink : seriesLabelInk(ink);
}

/** The anchor's horizontal text alignment and vertical block edge. */
function anchorParts(anchor: AnnotationAnchor): {
  textAnchor: "start" | "middle" | "end";
  edge: "top" | "middle" | "bottom";
} {
  const textAnchor = anchor.includes("w") ? "start" : anchor.includes("e") ? "end" : "middle";
  const edge = anchor.startsWith("n") ? "top" : anchor.startsWith("s") ? "bottom" : "middle";
  return { textAnchor, edge };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** The plot's annotation scales, read from the enclosing chart container. */
/**
 * The scales of a container that draws its own plot without a `ChartProvider`
 * (`DumbbellChart`). `ChartAnnotations` prefers these over the chart context.
 */
export const AnnotationScalesContext = createContext<AnnotationScales | null>(null);

function useAnnotationScales(yAxisId: string | number | undefined): AnnotationScales {
  const provided = useContext(AnnotationScalesContext);
  const stable = useContext(ChartStableContext);
  return useMemo<AnnotationScales>(() => {
    if (provided) return provided;
    if (!stable) {
      throw new Error(
        "ChartAnnotations must be a child of a cartesian chart (LineChart, AreaChart, BarChart, " +
          "ComposedChart, ScatterChart), or be passed as that container's `annotations` prop.",
      );
    }
    const {
      xScale,
      innerWidth,
      innerHeight,
      orientation,
      barScale,
      xValueToPosition,
      xPositionToValue,
      xCategories,
      xScaleType,
      containerRef,
      margin,
    } = stable;
    const host = { containerRef, margin };
    const axisId = yAxisId == null || yAxisId === "" ? DEFAULT_Y_AXIS_ID : String(yAxisId);
    const yScale = stable.yScales[axisId] ?? stable.yScale;
    if (barScale) {
      const band = bandAxis(barScale, isBarGroupHeaderCategory);
      const value = valueAxis(yScale);
      return orientation === "horizontal"
        ? { x: value, y: band, innerWidth, innerHeight, category: "y", host }
        : { x: band, y: value, innerWidth, innerHeight, category: "x", host };
    }
    const timeMode = xScaleType === undefined || xScaleType === "time";
    const project = (value: AnnotationValue) => {
      // A time shell reads ISO strings as local dates; a `band`/`linear` shell
      // projects the RAW domain value, exactly as `Grid.highlightColumnValues`.
      const raw = timeMode && typeof value === "string" ? annotationValueToDate(value) : value;
      if (raw === undefined) return undefined;
      return xValueToPosition ? xValueToPosition(raw) : annotationValueToDate(raw);
    };
    const x = timeAxis(xScale, project, {
      positionToValue: xPositionToValue,
      categories: xCategories,
      wholeDays: timeMode && isWholeDays(stable.data.map(stable.xAccessor)),
    });
    return { x, y: valueAxis(yScale), innerWidth, innerHeight, host };
  }, [provided, stable, yAxisId]);
}

export interface AnnotationLineMarkProps {
  /** `y`: a horizontal line at a value; `x`: a vertical line. */
  axis: "x" | "y";
  /** Pixel position along the other axis. */
  position: number;
  innerWidth: number;
  innerHeight: number;
  label?: string;
  stroke: string;
  strokeWidth: number;
  strokeOpacity?: number;
  strokeDasharray?: string;
  /**
   * Where an `x` line's label sits: `"inside"` (default) bottom-inside the
   * plot; `"above"` in the top margin, just over the plot — the horizontal-bar
   * host, whose bars fill the plot's full height, so an inside label would
   * always cover a bar.
   */
  labelPlacement?: "inside" | "above";
  /**
   * The label's measured width, in px. An inside label that would start left of
   * the plot then prints on the right of its line instead.
   */
  labelWidth?: number;
}

/** The top-margin row of an `x` line's label (`labelPlacement="above"`), plot-relative. */
export const LINE_LABEL_ABOVE_Y = -LABEL_INSET;
/** The row above it, for an `x` range's label on the same host — the two never share a row. */
export const RANGE_LABEL_ABOVE_Y = LINE_LABEL_ABOVE_Y - NOTE_FONT_SIZE - 2;

/** Where a line's label prints: its end-aligned x, and its baseline as `y` + `dy`. */
function lineLabelPoint({
  axis,
  position,
  innerWidth,
  innerHeight,
  labelPlacement,
  labelWidth = 0,
}: Pick<
  AnnotationLineMarkProps,
  "axis" | "position" | "innerWidth" | "innerHeight" | "labelPlacement" | "labelWidth"
>): { x: number; y: number; dy: number } {
  if (axis === "y") return { x: innerWidth, y: position, dy: -LABEL_INSET };
  const x = position - LABEL_INSET;
  if (labelPlacement === "above") return { x, y: LINE_LABEL_ABOVE_Y, dy: 0 };
  const fitsLeft = x - labelWidth >= 0;
  return {
    x: fitsLeft ? x : Math.min(position + LABEL_INSET + labelWidth, innerWidth),
    y: innerHeight,
    dy: -LABEL_INSET,
  };
}

/**
 * One reference line and its label — the `line` annotation's renderer. A `y`
 * line labels at its right end, above the line; an `x` line labels bottom-
 * inside, left of the line (the top strip belongs to the `y` labels), or right
 * of it when `labelWidth` says the left has no room — or in
 * the top margin on a horizontal-band host (`labelPlacement="above"`).
 */
export function AnnotationLineMark({
  axis,
  position,
  innerWidth,
  innerHeight,
  label,
  stroke,
  strokeWidth,
  strokeOpacity,
  strokeDasharray,
  labelPlacement = "inside",
  labelWidth,
}: AnnotationLineMarkProps) {
  const horizontal = axis === "y";
  const labelPoint = lineLabelPoint({
    axis,
    position,
    innerWidth,
    innerHeight,
    labelPlacement,
    labelWidth,
  });
  // No attributes on the group: `Grid`'s highlight rows/columns render through
  // this mark and must keep their exact DOM.
  return (
    <g>
      <ReferenceRule
        stroke={stroke}
        strokeDasharray={strokeDasharray}
        strokeOpacity={strokeOpacity}
        strokeWidth={strokeWidth}
        x1={horizontal ? 0 : position}
        x2={horizontal ? innerWidth : position}
        y1={horizontal ? position : 0}
        y2={horizontal ? position : innerHeight}
      />
      {label ? (
        <HaloText
          dy={labelPoint.dy}
          fontSize={NOTE_FONT_SIZE}
          textAnchor="end"
          x={labelPoint.x}
          y={labelPoint.y}
        >
          {label}
        </HaloText>
      ) : null}
    </g>
  );
}

/** A computed annotation's value as a `data-value` string (RM-138); `undefined` for a plain one. */
function analyticDataValue(source: AnnotationAnalyticSource | undefined): string | undefined {
  if (!source) return undefined;
  return typeof source.value === "number" ? String(source.value) : source.value.join(",");
}

function rangeSpan(
  annotation: ChartRangeAnnotation,
  scales: AnnotationScales,
): { isX: boolean; start: number; end: number } | null {
  const isX = annotation.x1 !== undefined;
  const span = isX
    ? scales.x.span(annotation.x1, annotation.x2 as AnnotationValue)
    : scales.y.span(annotation.y1 as AnnotationValue, annotation.y2 as AnnotationValue);
  if (!span) return null;
  const limit = isX ? scales.innerWidth : scales.innerHeight;
  const start = clamp(span[0], 0, limit);
  const end = clamp(span[1], 0, limit);
  if (end <= start) return null;
  return { isX, start, end };
}

/** Where a range's label prints, and whether that is the top margin (`above`). */
function rangeLabelPoint(
  span: { isX: boolean; start: number },
  scales: AnnotationScales,
): { x: number; y: number; above: boolean } {
  // A horizontal-band host's bars fill the plot's height, so an x range's
  // label moves into the top margin (its own row, above any x line's label).
  const above = span.isX && scales.category === "y";
  return {
    x: (span.isX ? span.start : 0) + LABEL_INSET,
    y: above ? RANGE_LABEL_ABOVE_Y : (span.isX ? 0 : span.start) + LABEL_INSET,
    above,
  };
}

/**
 * A range's label, painted in the `front` pass: the band itself paints under
 * the series, but its label must stay legible over a mark that covers the
 * band's corner (a full-width bar, a dense area).
 */
function renderRangeLabelOverlay(
  annotation: ChartRangeAnnotation,
  index: number,
  scales: AnnotationScales,
): ReactNode {
  const span = rangeSpan(annotation, scales);
  if (!span || !annotation.label) return null;
  const { x, y, above } = rangeLabelPoint(span, scales);
  return (
    <g
      data-analytic={annotation.analytic?.id}
      data-annotation-index={index}
      data-slot="chart-annotations-range-label"
      key={`range-label-${index}`}
    >
      <HaloText
        dominantBaseline={above ? undefined : "hanging"}
        fill={chartCssVars.foregroundMuted}
        fontSize={NOTE_FONT_SIZE}
        x={x}
        y={y}
      >
        {annotation.label}
      </HaloText>
    </g>
  );
}

function renderRange(
  annotation: ChartRangeAnnotation,
  index: number,
  scales: AnnotationScales,
  patternId: string,
  lines: readonly LineConfig[],
): ReactNode {
  const span = rangeSpan(annotation, scales);
  if (!span) return null;
  const { isX, start, end } = span;
  const tinted = annotation.color !== undefined && annotation.color !== "muted";
  const ink = tinted
    ? resolveAnnotationInk(annotation.color as AnnotationColor, lines)
    : RANGE_FILL;
  const striped = annotation.pattern === "stripes";
  // A tinted striped band needs its own hatch: the shared pattern carries the furniture ink.
  const ownPatternId = `${patternId}-${index}`;
  const fill = striped ? `url(#${tinted ? ownPatternId : patternId})` : ink;
  return (
    <g
      data-analytic={annotation.analytic?.id}
      data-annotation-index={index}
      data-slot="chart-annotations-range"
      data-value={analyticDataValue(annotation.analytic)}
      key={`range-${index}`}
    >
      {striped && tinted ? (
        <defs>
          <PatternLines
            height={STRIPE_PITCH}
            id={ownPatternId}
            orientation={["diagonal"]}
            stroke={ink}
            strokeWidth={STRIPE_WIDTH}
            width={STRIPE_PITCH}
          />
        </defs>
      ) : null}
      <rect
        fill={fill}
        fillOpacity={annotation.opacity}
        height={isX ? scales.innerHeight : end - start}
        width={isX ? end - start : scales.innerWidth}
        x={isX ? start : 0}
        y={isX ? 0 : start}
      />
    </g>
  );
}

/** Whether a pixel lies off `[0, limit]`; half a pixel of rounding still counts as on the edge. */
function isOffAxis(px: number, limit: number): boolean {
  return px < -0.5 || px > limit + 0.5;
}

/** A line's axis, pixel position and label placement; `null` when its axis cannot place it. */
function linePlacement(
  annotation: ChartLineAnnotation,
  scales: AnnotationScales,
): Required<Pick<AnnotationLineMarkProps, "axis" | "position" | "labelPlacement">> | null {
  const axis = annotation.y !== undefined ? "y" : "x";
  const position =
    axis === "y"
      ? scales.y.point(annotation.y as AnnotationValue)
      : scales.x.point(annotation.x as AnnotationValue);
  if (position === undefined) return null;
  // RM-138 `ifOverflow: "clip"`: a computed line outside the domain is not
  // drawn at all (an `"extend"` one has already grown the domain to fit).
  const limit = axis === "y" ? scales.innerHeight : scales.innerWidth;
  if (annotation.analytic && isOffAxis(position, limit)) return null;
  return {
    axis,
    position,
    labelPlacement: axis === "x" && scales.category === "y" ? "above" : "inside",
  };
}

/**
 * The placement of a line that is painted: an `x` line the plot does not reach
 * (the chart is zoomed past it) is not, so neither it nor its label lands over
 * the value axis or in the right margin. On a horizontal-band host `x` is the
 * value axis, which no zoom moves. `edgeHandleRect` reads `linePlacement`, as a
 * line being moved keeps its handle wherever it is.
 */
function paintedLinePlacement(
  annotation: ChartLineAnnotation,
  scales: AnnotationScales,
): ReturnType<typeof linePlacement> {
  const placement = linePlacement(annotation, scales);
  if (!placement) return null;
  const windowed = placement.axis === "x" && scales.category !== "y";
  return windowed && isOffAxis(placement.position, scales.innerWidth) ? null : placement;
}

function renderLine(
  annotation: ChartLineAnnotation,
  index: number,
  scales: AnnotationScales,
  measure: MeasureNote,
): ReactNode {
  const placement = paintedLinePlacement(annotation, scales);
  if (!placement) return null;
  return (
    <g
      data-analytic={annotation.analytic?.id}
      data-annotation-index={index}
      data-slot="chart-annotations-line"
      data-value={analyticDataValue(annotation.analytic)}
      key={`line-${index}`}
    >
      <AnnotationLineMark
        axis={placement.axis}
        innerHeight={scales.innerHeight}
        innerWidth={scales.innerWidth}
        label={annotation.label}
        labelPlacement={placement.labelPlacement}
        labelWidth={annotation.label ? measure(annotation.label) : undefined}
        position={placement.position}
        stroke={annotation.ink === "foreground" ? chartCssVars.foreground : chartCssVars.grid}
        strokeDasharray={LINE_DASH[annotation.style ?? "solid"]}
        strokeWidth={annotation.width ?? CHART_HAIRLINE_WIDTH}
      />
    </g>
  );
}

/**
 * Where a line or range is grabbed: a strip along the line, or along the top
 * edge of the band. Never the whole band, which would take hover, clicks and
 * the brush from every mark in front of it.
 */
function edgeHandleRect(
  annotation: ChartLineAnnotation | ChartRangeAnnotation,
  scales: AnnotationScales,
): AnnotationHandleRect | null {
  const size = ANNOTATION_HANDLE_SIZE;
  if (annotation.kind === "line") {
    const placement = linePlacement(annotation, scales);
    if (!placement) return null;
    return placement.axis === "y"
      ? {
          x: 0,
          y: placement.position - size / 2,
          width: scales.innerWidth,
          height: size,
          strip: "end",
        }
      : { x: placement.position - size / 2, y: 0, width: size, height: scales.innerHeight };
  }
  const span = rangeSpan(annotation, scales);
  if (!span) return null;
  return span.isX
    ? { x: span.start, y: 0, width: span.end - span.start, height: size }
    : { x: 0, y: span.start, width: scales.innerWidth, height: size, strip: "start" };
}

/** Row-note text width runs a little wide for its bold `**…**` subset. */
const BOLD_WIDTH_FACTOR = 1.08;

/**
 * Row notes are pinned to their row, so the solver places them before the
 * free-floating text notes.
 */
const ROW_NOTE_PRIORITY = Number.MAX_SAFE_INTEGER;

/** Where a painted text or row note sits before layout, plus its box (plot px). */
interface NoteGeometry {
  kind: "text" | "row";
  /** Text x before any move. */
  x: number;
  /** Text y before any move: a text note's first-line centre, a row note's baseline point. */
  y: number;
  /** The box the solver places; `null` for a note it cannot measure (a React node). */
  box: LabelRect | null;
  priority: number;
  anchorSide: LabelAnchorSide;
  retryAnchorSide?: LabelAnchorSide;
  /** Text notes: the wrap width handed to `Marginalia`. */
  maxWidth?: number;
  textAnchor: "start" | "middle" | "end";
  /** Row notes: laid along the y axis (a horizontal chart). */
  onY?: boolean;
}

type MeasureNote = (text: string) => number;

/** The pixels a text note's box may span horizontally. */
type NoteExtent = readonly [left: number, right: number];

/** `box` slid sideways into `extent`; a box wider than it stays where it is. */
function slideInto(box: LabelRect, [left, right]: NoteExtent): number {
  if (box.width > right - left) return 0;
  return clamp(box.x, left, right - box.width) - box.x;
}

function textNoteGeometry(
  annotation: ChartTextAnnotation,
  scales: AnnotationScales,
  measure: MeasureNote,
  extent: NoteExtent | null,
): NoteGeometry | null {
  const point = resolveAnnotationPosition(annotation, scales);
  if (!point) return null;
  const maxWidth =
    (scales.innerWidth * clamp(annotation.width ?? DEFAULT_NOTE_WIDTH_PERCENT, 1, 100)) / 100;
  const plain = typeof annotation.text === "string" ? annotation.text : null;
  const wrapped = plain === null ? null : wrapNote(plain, maxWidth, NOTE_FONT_SIZE);
  const lineCount = Math.max(1, wrapped?.length ?? 1);
  const pitch = noteLineHeight(NOTE_FONT_SIZE);
  const blockHeight = lineCount * pitch;
  const anchor = annotation.anchor ?? "nw";
  const { textAnchor, edge } = anchorParts(anchor);
  const rawTop =
    edge === "top"
      ? point.y
      : edge === "middle"
        ? point.y - blockHeight / 2
        : point.y - blockHeight;
  const top = clamp(rawTop, 0, scales.innerHeight - blockHeight);
  let x = clamp(point.x, 0, scales.innerWidth);
  let box: LabelRect | null = null;
  if (wrapped?.length) {
    const width = Math.max(...wrapped.map((line) => measure(line.text)));
    const left = textAnchor === "start" ? x : textAnchor === "end" ? x - width : x - width / 2;
    box = { x: left, y: top, width, height: blockHeight };
    const slide = extent ? slideInto(box, extent) : 0;
    x += slide;
    box.x += slide;
  }
  // A note beside its anchor (w / e and the corners) slides vertically; one
  // straight above or below it (n / s) slides horizontally.
  const beside = anchor !== "n" && anchor !== "s";
  return {
    kind: "text",
    x,
    y: top + pitch / 2,
    box,
    priority: annotation.priority ?? 0,
    anchorSide: beside ? "left" : "top",
    maxWidth: plain === null ? undefined : maxWidth,
    textAnchor,
  };
}

function rowNoteGeometry(
  annotation: ChartRowAnnotation,
  scales: AnnotationScales,
  measure: MeasureNote,
): NoteGeometry | null {
  if (!scales.category) return null;
  const onY = scales.category === "y";
  const at = scales[scales.category].point(annotation.category);
  if (at === undefined) return null;
  const x = onY ? scales.innerWidth : at;
  const y = onY ? at : LABEL_INSET;
  const height = noteLineHeight(NOTE_FONT_SIZE);
  let box: LabelRect | null = null;
  if (typeof annotation.text === "string") {
    const width = measure(annotation.text);
    box = onY
      ? { x: x - width, y: y - height / 2, width, height }
      : { x: x - width / 2, y, width, height };
  }
  // A row note slides along its row (x) first; a column's note may then
  // drop down its column (y).
  return {
    kind: "row",
    x,
    y,
    box,
    priority: ROW_NOTE_PRIORITY,
    anchorSide: "top",
    retryAnchorSide: onY ? "top" : "left",
    textAnchor: onY ? "end" : "middle",
    onY,
  };
}

/** The box of a line's or a range's own label (plot px); `null` when it prints none. */
function labelRect(
  annotation: ChartLineAnnotation | ChartRangeAnnotation,
  scales: AnnotationScales,
  measure: MeasureNote,
): LabelRect | null {
  if (!annotation.label) return null;
  const width = measure(annotation.label);
  const height = noteLineHeight(NOTE_FONT_SIZE);
  if (annotation.kind === "line") {
    const placement = paintedLinePlacement(annotation, scales);
    if (!placement) return null;
    const { innerWidth, innerHeight } = scales;
    const point = lineLabelPoint({ ...placement, innerWidth, innerHeight, labelWidth: width });
    return { x: point.x - width, y: point.y + point.dy - NOTE_FONT_SIZE, width, height };
  }
  const span = rangeSpan(annotation, scales);
  if (!span) return null;
  const { x, y, above } = rangeLabelPoint(span, scales);
  // Above the plot `y` is the baseline; inside it, the hanging line.
  return { x, y: above ? y - NOTE_FONT_SIZE : y - HANGING_ASCENT, width, height };
}

/** Where a keyed row note puts its numbered marker: the note's own spot on the row. */
function rowMarkerPoint(
  annotation: ChartRowAnnotation,
  scales: AnnotationScales,
): { x: number; y: number } | null {
  if (!scales.category) return null;
  const at = scales[scales.category].point(annotation.category);
  if (at === undefined) return null;
  return scales.category === "y"
    ? { x: scales.innerWidth - MARKER_RADIUS, y: at }
    : { x: at, y: LABEL_INSET + MARKER_RADIUS };
}

/** A numbered marker's centre before layout: its note's position, kept inside the plot. */
function markerPoint(
  annotation: ChartTextAnnotation | ChartRowAnnotation,
  scales: AnnotationScales,
): { x: number; y: number } | null {
  const point =
    annotation.kind === "row"
      ? rowMarkerPoint(annotation, scales)
      : resolveAnnotationPosition(annotation, scales);
  if (!point) return null;
  return {
    x: clamp(point.x, MARKER_RADIUS, scales.innerWidth - MARKER_RADIUS),
    y: clamp(point.y, MARKER_RADIUS, scales.innerHeight - MARKER_RADIUS),
  };
}

function renderRow(
  annotation: ChartRowAnnotation,
  index: number,
  geometry: NoteGeometry,
  ink: string,
  move: { dx: number; dy: number } | undefined,
): ReactNode {
  return (
    <HaloText
      data-annotation-index={index}
      data-slot="chart-annotations-row"
      dominantBaseline={geometry.onY ? "middle" : "hanging"}
      fill={ink}
      fontSize={NOTE_FONT_SIZE}
      key={`row-${index}`}
      textAnchor={geometry.textAnchor}
      x={geometry.x + (move?.dx ?? 0)}
      y={geometry.y + (move?.dy ?? 0)}
    >
      {renderRowText(annotation.text)}
    </HaloText>
  );
}

/** A one-line row note with its inline `**bold**` subset as bold `<tspan>`s. */
function renderRowText(text: ReactNode): ReactNode {
  if (typeof text !== "string" || !text.includes("**")) return text;
  const out: ReactNode[] = [];
  let offset = 0;
  let bold = false;
  for (const part of text.split("**")) {
    if (part) {
      out.push(
        <tspan fontWeight={bold ? "bold" : undefined} key={`${offset}:${part}`}>
          {part}
        </tspan>,
      );
    }
    offset += part.length + 2;
    bold = !bold;
  }
  return out;
}

function renderNote(
  annotation: ChartTextAnnotation,
  index: number,
  geometry: NoteGeometry,
  scales: AnnotationScales,
  lines: readonly LineConfig[],
  move: { dx: number; dy: number } | undefined,
  windowed: boolean,
): ReactNode {
  const point = resolveAnnotationPosition(annotation, scales);
  if (!point) return null;
  const end = annotation.connector
    ? resolveAnnotationPosition(annotation.connector.to, scales)
    : undefined;
  // A connector never runs out of a zoomed plot to a point it does not show.
  const target = end && windowed && isOffAxis(end.x, scales.innerWidth) ? undefined : end;
  return (
    <g
      data-annotation-index={index}
      data-annotation-x={Math.round(point.x)}
      data-annotation-y={Math.round(point.y)}
      data-slot="chart-annotations-text"
      key={`text-${index}`}
    >
      <Marginalia
        anchor={target ? [target.x, target.y] : undefined}
        arrow={annotation.connector?.arrow}
        fontSize={NOTE_FONT_SIZE}
        leaderKind={annotation.connector?.kind}
        leaderStroke={annotation.color ? resolveAnnotationInk(annotation.color, lines) : undefined}
        maxWidth={geometry.maxWidth}
        noteFill={resolveAnnotationTextInk(annotation.color, lines)}
        textAnchor={geometry.textAnchor}
        x={geometry.x + (move?.dx ?? 0)}
        y={geometry.y + (move?.dy ?? 0)}
      >
        {annotation.text}
      </Marginalia>
    </g>
  );
}

function renderMarker(
  annotation: ChartTextAnnotation | ChartRowAnnotation,
  index: number,
  number: number,
  { x: cx, y: cy }: { x: number; y: number },
  lines: readonly LineConfig[],
): ReactNode {
  return (
    <g
      data-annotation-index={index}
      data-annotation-number={number}
      data-slot="chart-annotations-marker"
      key={`marker-${index}`}
    >
      <circle cx={cx} cy={cy} fill={chartCssVars.background} r={MARKER_RADIUS} />
      <PeakRing
        cx={cx}
        cy={cy}
        r={MARKER_RADIUS}
        stroke={resolveAnnotationInk(annotation.color, lines)}
      />
      <text
        dominantBaseline="central"
        fill={resolveAnnotationTextInk(annotation.color, lines)}
        fontSize={NOTE_FONT_SIZE - 1}
        fontWeight="bold"
        textAnchor="middle"
        x={cx}
        y={cy}
      >
        {number}
      </text>
    </g>
  );
}

const formatAnchorValue = (value: AnnotationValue): string =>
  value instanceof Date ? value.toISOString() : JSON.stringify(value);

/** `annotations[1] (line "Goal")` — how a dev warning names an annotation. */
function annotationName(annotation: ChartAnnotation, index: number): string {
  const name =
    annotation.kind === "row"
      ? annotation.category
      : annotation.kind === "text"
        ? typeof annotation.text === "string"
          ? annotation.text
          : undefined
        : annotation.label;
  return `annotations[${index}] (${annotation.kind}${name ? ` "${name}"` : ""})`;
}

/**
 * Dev warnings for the anchors of `annotation` its axes cannot place. The
 * layer skips such an annotation (or its connector); this says why, naming
 * the annotation and the axis, instead of letting it vanish silently.
 */
function unresolvedAnchorWarnings(
  annotation: ChartAnnotation,
  index: number,
  scales: AnnotationScales,
): string[] {
  const warnings: string[] = [];
  const name = annotationName(annotation, index);
  const check = (field: string, axis: "x" | "y", value: AnnotationValue, connector = false) => {
    if (scales[axis].point(value) !== undefined) return;
    // A number or date looked up among the categories is almost always a value
    // given on the wrong axis (a `y` line on a horizontal bar chart).
    const hint =
      scales.category === axis && typeof value !== "string"
        ? ` The ${axis} axis is this chart's category axis; its value axis is ${axis === "x" ? "y" : "x"}.`
        : "";
    warnings.push(
      `[ChartAnnotations] ${name} ${connector ? "draws no connector" : "is not drawn"}: ` +
        `${field} ${formatAnchorValue(value)} does not resolve on the ${axis} axis.${hint}`,
    );
  };
  switch (annotation.kind) {
    case "range":
      if (annotation.x1 !== undefined) {
        check("x1", "x", annotation.x1);
        check("x2", "x", annotation.x2 as AnnotationValue);
      } else {
        check("y1", "y", annotation.y1 as AnnotationValue);
        check("y2", "y", annotation.y2 as AnnotationValue);
      }
      break;
    case "line":
      if (annotation.y !== undefined) check("y", "y", annotation.y);
      else check("x", "x", annotation.x as AnnotationValue);
      break;
    case "text":
      check("x", "x", annotation.x);
      check("y", "y", annotation.y);
      if (annotation.connector) {
        check("connector.to.x", "x", annotation.connector.to.x, true);
        check("connector.to.y", "y", annotation.connector.to.y, true);
      }
      break;
    case "row":
      if (!scales.category) {
        warnings.push(
          `[ChartAnnotations] ${name} is not drawn: a row note needs a category axis ` +
            "(a bar, dumbbell or waterfall chart), and this chart has none.",
        );
      } else if (scales[scales.category].point(annotation.category) === undefined) {
        warnings.push(
          `[ChartAnnotations] ${name} is not drawn: category ` +
            `${formatAnchorValue(annotation.category)} is not on the ${scales.category} axis.`,
        );
      }
      break;
  }
  return warnings;
}

/**
 * ChartAnnotations — the declarative annotation layer of a cartesian chart
 * (RM-111): ranges behind the marks, reference lines, row notes and text notes
 * over them, all positioned in data units through the container's own scales.
 *
 * Mount it as a child of `LineChart`, `AreaChart`, `ComposedChart` or
 * `BarChart`; the shell paints its `back` pass under the series and its
 * `front` pass over them. At `narrow` each visible `text` note becomes a
 * numbered marker at its position — pair the chart with an `AnnotationKey`
 * to list the notes under the plot, and restate them in the figure
 * description with `withAnnotationDescription` (`AutoChart` does all three
 * for `ChartSpec.annotations`).
 *
 * Painted text and row notes are placed with RM-110's `layoutLabels`: clear
 * of each other and of the labels the chart already paints (series end and
 * value labels, a waterfall's value labels), nudged when they collide. A note
 * the solver cannot place is never hidden: inside an annotated container (the
 * `annotations` prop, `AutoChart`) it becomes a numbered marker listed in the
 * key; a hand-composed layer paints it where it asked to be. Markers go
 * through the same solver, clear of every line and range label too.
 *
 * While the chart shows part of its x range (zoom, navigator, `xDomain`), a
 * vertical line, a text note or a marker whose x is outside that part is not
 * painted; it returns when the chart shows its x again. A note inside keeps its
 * text inside the plot. The key and the figure description still list them all.
 *
 * A solid range fills the pale band ink (`--chart-ring-background`); stripes
 * and reference lines paint the furniture ink (`--chart-grid`); all at full
 * opacity. Series-coloured text is mixed toward the label ink for contrast
 * (`seriesLabelInk`). The layer is `aria-hidden`, like every mark: the
 * notes reach assistive tech through the figure description.
 */
export const ChartAnnotations = forwardRef<SVGGElement, ChartAnnotationsProps>(
  function ChartAnnotations({ annotations: declared, layer = "all", yAxisId, ...props }, ref) {
    const { annotations } = useAnnotationPreview(declared);
    const scales = useAnnotationScales(yAxisId);
    const breakpoint = useChartBreakpoint();
    const stable = useContext(ChartStableContext);
    const lines = stable?.lines ?? NO_LINES;
    const patternId = `chart-annotations-stripes-${useSvgId()}`;
    const back = layer !== "front";
    const front = layer !== "back";
    const striped = back && annotations.some((a) => a.kind === "range" && a.pattern === "stripes");

    // Text is measured in the chart container's font; a container without a
    // chart context (DumbbellChart) measures inside the layer itself.
    const ownRef = useRef<SVGGElement | null>(null);
    const setRef = useMemo(() => mergeRefs(ownRef, ref), [ref]);
    const measurer = useTextMeasurerOf(stable?.containerRef ?? ownRef);
    const measureNote = useCallback<MeasureNote>(
      (text) => {
        const width =
          (measurer.measure(text.replace(/\*\*/g, "")) * NOTE_FONT_SIZE) / measurer.fontSizePx;
        return text.includes("**") ? width * BOLD_WIDTH_FACTOR : width;
      },
      [measurer],
    );
    // A time shell showing part of its x range (RM-136, `xDomain`).
    const windowed = stable?.xDomain !== undefined;
    /** Notes whose x the window leaves out. One being moved stays until it is placed. */
    const outside = useMemo(() => {
      const out = new Set<number>();
      if (!windowed) return out;
      annotations.forEach((annotation, index) => {
        if (annotation.kind !== "text" || annotation !== declared[index]) return;
        const x = scales.x.point(annotation.x);
        if (x !== undefined && isOffAxis(x, scales.innerWidth)) out.add(index);
      });
      return out;
    }, [windowed, annotations, declared, scales]);
    const marginLeft = stable?.margin.left;
    const marginRight = stable?.margin.right;
    /** A zoomed chart keeps note text in the plot; otherwise it may use the margins. */
    const noteExtent = useMemo<NoteExtent | null>(() => {
      if (windowed) return [0, scales.innerWidth];
      if (marginLeft === undefined || marginRight === undefined) return null;
      return [-marginLeft, scales.innerWidth + marginRight];
    }, [windowed, marginLeft, marginRight, scales]);
    const scoped = useAnnotationLayoutScope();
    const obstacles = useAnnotationObstacles();

    // Dev only: an annotation this pass skips because an anchor misses its
    // axis is named in a warning, never dropped silently. Not before the plot
    // is measured: an unsized chart has nothing to place yet.
    useEffect(() => {
      if (process.env.NODE_ENV === "production") return;
      if (scales.innerWidth <= 0 || scales.innerHeight <= 0) return;
      annotations.forEach((annotation, index) => {
        if (!(annotation.kind === "range" ? back : front)) return;
        for (const message of unresolvedAnchorWarnings(annotation, index, scales)) {
          warnChartOnce(message, message);
        }
      });
    }, [annotations, back, front, scales]);

    const basePlan = useMemo(
      () => planAnnotations(annotations, breakpoint),
      [annotations, breakpoint],
    );
    const geometry = useMemo(() => {
      const out = new Map<number, NoteGeometry>();
      if (!front) return out;
      for (const { annotation, index, display } of basePlan) {
        if (display !== "painted" || outside.has(index)) continue;
        const g =
          annotation.kind === "text"
            ? textNoteGeometry(annotation, scales, measureNote, noteExtent)
            : annotation.kind === "row"
              ? rowNoteGeometry(annotation, scales, measureNote)
              : null;
        if (g) out.set(index, g);
      }
      return out;
    }, [front, basePlan, scales, measureNote, noteExtent, outside]);
    const layout = useMemo(() => {
      const boxes: AnnotationBox[] = [];
      for (const [index, g] of geometry) {
        if (!g.box) continue;
        boxes.push({
          ...g.box,
          anchorSide: g.anchorSide,
          id: `${g.kind}-${index}`,
          index,
          priority: g.priority,
          retryAnchorSide: g.retryAnchorSide,
        });
      }
      return layoutAnnotationBoxes(boxes, {
        bounds: annotationLayoutBounds(boxes, scales.innerWidth, scales.innerHeight),
        obstacles,
      });
    }, [geometry, obstacles, scales]);
    // Only a key can carry a demoted note; without one it paints where it asked.
    const demoted = useMemo(
      () => (front && scoped ? [...layout.dropped].sort((a, b) => a - b) : null),
      [front, scoped, layout],
    );
    useReportDemotedAnnotations(demoted);
    const plan = useMemo(
      () => (demoted?.length ? planAnnotations(annotations, breakpoint, demoted) : basePlan),
      [annotations, breakpoint, demoted, basePlan],
    );

    // Numbered markers step off what is already printed: the chart's own
    // labels, every line and range label of this layer, the painted notes and
    // each other. One the solver cannot place stays at its note's position.
    const markers = useMemo(() => {
      const points = new Map<number, { x: number; y: number }>();
      if (!front) return points;
      const boxes: AnnotationBox[] = [];
      const printed: LabelRect[] = [...obstacles];
      for (const { annotation, index, display } of plan) {
        if (annotation.kind === "line" || annotation.kind === "range") {
          const rect = labelRect(annotation, scales, measureNote);
          if (rect) printed.push(rect);
        } else if (display === "keyed") {
          if (outside.has(index)) continue;
          const point = markerPoint(annotation, scales);
          if (!point) continue;
          points.set(index, point);
          boxes.push({
            anchorSide: "left",
            height: MARKER_RADIUS * 2,
            id: `marker-${index}`,
            index,
            width: MARKER_RADIUS * 2,
            x: point.x - MARKER_RADIUS,
            y: point.y - MARKER_RADIUS,
          });
        } else if (display === "painted") {
          const box = geometry.get(index)?.box;
          const move = layout.moves.get(index);
          if (box) {
            printed.push({ ...box, x: box.x + (move?.dx ?? 0), y: box.y + (move?.dy ?? 0) });
          }
        }
      }
      const { moves } = layoutAnnotationBoxes(boxes, {
        bounds: { x: 0, y: 0, width: scales.innerWidth, height: scales.innerHeight },
        obstacles: printed,
      });
      for (const [index, { dx, dy }] of moves) {
        const point = points.get(index);
        if (point) points.set(index, { x: point.x + dx, y: point.y + dy });
      }
      return points;
    }, [front, plan, scales, measureNote, obstacles, geometry, layout, outside]);

    // Where each annotation is grabbed: on what is painted, after layout. At
    // `narrow` a note's numbered marker is its handle.
    const handleRects = new Map<number, AnnotationHandleRect>();
    if (front) {
      for (const { annotation, index, display } of plan) {
        if (annotation.id === undefined || display === "hidden") continue;
        if (annotation.kind === "line" || annotation.kind === "range") {
          const rect = edgeHandleRect(annotation, scales);
          if (rect) handleRects.set(index, rect);
          continue;
        }
        const marker = display === "keyed" ? markers.get(index) : undefined;
        const g = geometry.get(index);
        if (marker) {
          handleRects.set(index, { ...marker, width: 0, height: 0 });
        } else if (display === "painted" && g) {
          const { dx, dy } = layout.moves.get(index) ?? { dx: 0, dy: 0 };
          const box = g.box ?? { x: g.x, y: g.y, width: 0, height: 0 };
          handleRects.set(index, { ...box, x: box.x + dx, y: box.y + dy });
        }
      }
    }

    const ranges: ReactNode[] = [];
    const overlays: ReactNode[] = [];
    const notes: Array<{ priority: number; node: ReactNode }> = [];
    for (const entry of plan) {
      const { annotation, index } = entry;
      if (annotation.kind === "range") {
        // The band paints under the series (`back`); its label paints over
        // them (`front`) so a mark covering the band's corner never hides it.
        if (back) ranges.push(renderRange(annotation, index, scales, patternId, lines));
        if (front) overlays.push(renderRangeLabelOverlay(annotation, index, scales));
        continue;
      }
      if (!front) continue;
      if (annotation.kind === "line") {
        overlays.push(renderLine(annotation, index, scales, measureNote));
        continue;
      }
      if (entry.display === "keyed" && entry.number !== undefined) {
        const point = markers.get(index);
        if (point) overlays.push(renderMarker(annotation, index, entry.number, point, lines));
        continue;
      }
      const g = geometry.get(index);
      if (entry.display !== "painted" || !g) continue;
      const move = layout.moves.get(index);
      if (annotation.kind === "row") {
        overlays.push(
          renderRow(annotation, index, g, resolveAnnotationTextInk(annotation.color, lines), move),
        );
      } else {
        notes.push({
          priority: annotation.priority ?? 0,
          node: renderNote(annotation, index, g, scales, lines, move, windowed),
        });
      }
    }
    // A stable sort: equal priorities keep reading order, a higher one paints on top.
    notes.sort((a, b) => a.priority - b.priority);

    return (
      <g
        aria-hidden="true"
        data-breakpoint={breakpoint}
        data-layer={layer}
        data-slot="chart-annotations"
        pointerEvents="none"
        ref={setRef}
        {...props}
      >
        {striped ? (
          <defs>
            <PatternLines
              height={STRIPE_PITCH}
              id={patternId}
              orientation={["diagonal"]}
              stroke={chartCssVars.grid}
              strokeWidth={STRIPE_WIDTH}
              width={STRIPE_PITCH}
            />
          </defs>
        ) : null}
        {ranges}
        {overlays}
        {notes.map((note) => note.node)}
        {front && scales.host && handleRects.size > 0 ? (
          <AnnotationHandles
            annotations={declared}
            host={scales.host}
            rects={handleRects}
            scales={scales}
          />
        ) : null}
      </g>
    );
  },
);

ChartAnnotations.displayName = "ChartAnnotations";

/**
 * A chart shell's hook into the layer: when `child` is a `ChartAnnotations`
 * element, returns its `back` and `front` passes (keyed from `key`) so the
 * shell can paint ranges under the series and everything else over them;
 * otherwise `null`.
 */
export function splitChartAnnotationsChild(
  child: ReactElement,
  key: string | number,
): [back: ReactElement, front: ReactElement] | null {
  const type = child.type as { displayName?: string };
  if (child.type !== ChartAnnotations && type.displayName !== "ChartAnnotations") return null;
  return [
    cloneElement(child as ReactElement<ChartAnnotationsProps>, {
      key: `annotations-back-${key}`,
      layer: "back",
    }),
    cloneElement(child as ReactElement<ChartAnnotationsProps>, {
      key: `annotations-front-${key}`,
      layer: "front",
    }),
  ];
}

/**
 * The figure-description seam for an annotated container: the container's own
 * description followed by every annotation, once, in reading order — painted,
 * keyed or hidden alike, since the layer and the key are both `aria-hidden`.
 * Returns the `useChartA11yContainerProps` result plus the merged description
 * to hand to `ChartA11yLabel`.
 */
export function useChartAnnotationsA11y(
  accessibleLabel: string | undefined,
  accessibleDescription: string | undefined,
  annotations: readonly ChartAnnotation[] | undefined,
): ReturnType<typeof useChartA11yContainerProps> & { description: string | undefined } {
  const description = withAnnotationDescription(accessibleDescription, annotations);
  return { ...useChartA11yContainerProps(accessibleLabel, description), description };
}
