"use client";

/**
 * axis-label-room.ts: the margin a value axis needs for its own tick labels (#514).
 *
 * A cartesian chart keeps a fixed margin. Labels wider than that margin (`+200 %`,
 * `700 km`) used to run past the edge of the chart. A container now measures the labels
 * its `YAxis` children will paint and widens that side, and only that side, when one does
 * not fit. A chart whose labels fit keeps its margin to the pixel.
 *
 * - A `left` / `right` the caller set is never touched (`growable`, `resolveCartesianMargin`).
 * - The margin stops at `MAX_VALUE_AXIS_EXTENT` and at a third of the chart; a wider label
 *   spills, as it always did, and is not cut off.
 * - The panels of a `ChartMultiples` share the widest need, so their plots stay aligned.
 *
 * The room is settled WHILE the container renders, by a state update React applies before
 * it renders any child or paints. So the first paint, a resize and server HTML all show
 * the final margin, and no effect has to read the DOM.
 */
import {
  Children,
  Fragment,
  isValidElement,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { useChartConfig, useChartFacetScope } from "./chart-config-context";
import { isNamedChartChild } from "./chart-defs";
import { makeValueSetFmt } from "./chart-formatters";
import { useChartLocale } from "./chart-locale";
import type { GrowableMargin, Margin } from "./chart-margin";
import { useStaticFirstRender } from "./static-chart-preview-context";
import {
  resolveAxisTickTarget,
  resolveYAxisTickCount,
  tickTargetForHeight,
  Y_TICK_TARGET_SHORT,
  Y_TICK_TARGET_TALL,
} from "./tick-targets";
import { estimateTextWidth } from "./use-text-measurer";
import type { YAxisProps } from "./y-axis";
import {
  DualAxisContext,
  VALUE_AXIS_LABEL_PADDING_PX,
  valueAxisIsPainted,
  valueAxisTickLabel,
  valueAxisTickValues,
} from "./y-axis-labels";
import { normalizeYAxisId } from "./y-axis-scales";
import type { TickableScale } from "./y-axis-ticks";

/** The widest margin labels may claim, in px: the cap a horizontal bar's category names have. */
export const MAX_VALUE_AXIS_EXTENT = 112;
/** The largest share of the chart's width one side may claim. */
const MAX_VALUE_AXIS_SHARE = 1 / 3;
/** `text-meta` at the default density, for a server render, where no font can be read. */
const SERVER_FONT_SIZE_PX = 12;
/** The per-character estimate runs narrow for digits; short of a font, lean to the safe side. */
const SERVER_ESTIMATE_SLACK = 1.15;

/** The margin each side's labels ask for, in px, before any cap; `0` where the margin is enough. */
export interface AxisLabelRoom {
  left: number;
  right: number;
}

export const NO_AXIS_LABEL_ROOM: Readonly<AxisLabelRoom> = { left: 0, right: 0 };

const sameRoom = (a: AxisLabelRoom, b: AxisLabelRoom) => a.left === b.left && a.right === b.right;

/** The widest need on each side. */
export function widestAxisLabelRoom(rooms: Iterable<AxisLabelRoom>): AxisLabelRoom {
  let { left, right } = NO_AXIS_LABEL_ROOM;
  for (const room of rooms) {
    left = Math.max(left, room.left);
    right = Math.max(right, room.right);
  }
  return left === 0 && right === 0 ? NO_AXIS_LABEL_ROOM : { left, right };
}

/** `margin` with the sides the caller left open widened to `room`; the same object when none is. */
export function withAxisLabelRoom(
  margin: GrowableMargin,
  room: AxisLabelRoom,
  width: number,
): Margin {
  const cap = Math.min(MAX_VALUE_AXIS_EXTENT, Math.floor(width * MAX_VALUE_AXIS_SHARE));
  const sideOf = (side: "left" | "right") =>
    margin.growable?.[side] ? Math.max(margin[side], Math.min(room[side], cap)) : margin[side];
  const left = sideOf("left");
  const right = sideOf("right");
  if (left === margin.left && right === margin.right) return margin;
  return { top: margin.top, right, bottom: margin.bottom, left };
}

/** The settled need, and the inputs it was settled for. */
interface SettledRoom extends AxisLabelRoom {
  key: string;
}

export interface AxisLabelRoomState {
  /** The container's margin, widened for the labels. Lay the chart out with this. */
  margin: Margin;
  /** The margin before that. */
  base: GrowableMargin;
  settled: SettledRoom;
  setSettled: (room: SettledRoom) => void;
}

/**
 * First half, before the layout: the margin to lay the chart out with. The container hands
 * the state to {@link useFitAxisLabels} once its value scales exist.
 */
export function useAxisLabelRoom(
  base: GrowableMargin,
  width: number,
  /** Told the room in a layout effect, for siblings that follow the margin. Must be stable. */
  onChange?: (room: AxisLabelRoom) => void,
): AxisLabelRoomState {
  const [settled, setSettled] = useState<SettledRoom>({ ...NO_AXIS_LABEL_ROOM, key: "" });
  const shared = useChartFacetScope()?.axisLabelRoom ?? NO_AXIS_LABEL_ROOM;
  const left = Math.max(settled.left, shared.left);
  const right = Math.max(settled.right, shared.right);
  const margin = useMemo(
    () => withAxisLabelRoom(base, { left, right }, width),
    [base, left, right, width],
  );
  useLayoutEffect(() => onChange?.({ left, right }), [onChange, left, right]);
  return { margin, base, settled, setSettled };
}

/** The room a chart below reports, for a navigator strip or zoom controls mounted around it. */
export function useReportedAxisLabelRoom(): [AxisLabelRoom, (room: AxisLabelRoom) => void] {
  const [room, setRoom] = useState<AxisLabelRoom>(NO_AXIS_LABEL_ROOM);
  const report = useCallback(
    (next: AxisLabelRoom) => setRoom((prev) => (sameRoom(prev, next) ? prev : next)),
    [],
  );
  return [room, report];
}

type ValueScale = TickableScale & ((value: number) => number | undefined);

/**
 * The `YAxis` children with outside labels. Reads the raw props: the tick and unit helpers
 * below apply the axis's own defaults and its `numTicks` alias, so `orientation` is the one
 * alias left to read here. The axis's definition would do it all, but every chart would then
 * ship it, with or without a `YAxis` (`check-chart-treeshake.mjs`).
 */
function collectLabelledAxes(
  children: ReactNode,
  defaultTicks: number[] | undefined,
): YAxisProps[] {
  const axes: YAxisProps[] = [];
  const visit = (node: ReactNode) =>
    Children.forEach(node, (child) => {
      if (!isValidElement(child)) return;
      if (child.type === Fragment) {
        visit((child.props as { children?: ReactNode }).children);
        return;
      }
      if (!isNamedChartChild(child, "YAxis")) return;
      const raw = child.props as YAxisProps;
      const props = { ...raw, position: raw.position ?? raw.orientation };
      if (props.labelPlacement === "inside") return;
      axes.push(
        defaultTicks && props.ticks === undefined && props.yAxisId == null
          ? { ...props, ticks: defaultTicks }
          : props,
      );
    });
  visit(children);
  return axes;
}

export interface FitAxisLabelsOptions {
  /** The chart's children; `YAxis` is read among them (and inside Fragments). */
  children: ReactNode;
  /** Ticks an axis without its own paints (a `ChartMultiples` panel's shared ones). */
  defaultTicks?: number[];
  /** The value scales the axes come to rest on, by axis id. */
  yScales: Record<string, ValueScale>;
  yScale: ValueScale;
  width: number;
  height: number;
  innerHeight: number;
  /** A numeric x keeps its value axis on a small tile. */
  quantitativeX?: boolean;
  /** Width of a label in the chart's own label font (`useTextMeasurerOf`). */
  measure: (text: string) => number;
}

/**
 * Second half, once the value scales exist: measures the labels and settles the room.
 *
 * A wider margin can change the plot's height (a wrapped series key, tilted category
 * names), the height picks the tick count, and the tick count the labels. To keep that
 * from flickering, the room only grows while the chart's size and its labels stay the
 * same, so it comes to rest within a render.
 */
export function useFitAxisLabels(
  { base, settled, setSettled }: AxisLabelRoomState,
  {
    children,
    defaultTicks,
    yScales,
    yScale,
    width,
    height,
    innerHeight,
    quantitativeX = false,
    measure,
  }: FitAxisLabelsOptions,
): void {
  const { density, currency } = useChartConfig();
  const { locale } = useChartLocale();
  const dualAxis = useContext(DualAxisContext);
  const facet = useChartFacetScope();
  // The same widths on the server and in the browser's first render, so hydration matches.
  const estimated = useStaticFirstRender();
  const painted = valueAxisIsPainted(density, { dualAxis, quantitativeX });
  const freeLeft = base.growable?.left ? base.left : Number.POSITIVE_INFINITY;
  const freeRight = base.growable?.right ? base.right : Number.POSITIVE_INFINITY;

  const axes = useMemo(
    () => (painted ? collectLabelledAxes(children, defaultTicks) : []),
    [children, defaultTicks, painted],
  );

  const needs = useMemo(() => {
    const widthOf = estimated
      ? (text: string) => estimateTextWidth(text, SERVER_FONT_SIZE_PX) * SERVER_ESTIMATE_SLACK
      : measure;
    /** The room at one height-derived tick target; an axis with its own ticks ignores it. */
    const needAt = (autoTarget: number): AxisLabelRoom => {
      const need = { left: 0, right: 0 };
      for (const axis of axes) {
        const scale = yScales[normalizeYAxisId(axis.yAxisId)] ?? yScale;
        const target = resolveYAxisTickCount(
          resolveAxisTickTarget({
            numTicks: axis.numTicks,
            tickCount: axis.tickCount,
            autoTarget,
          }),
        );
        const values = valueAxisTickValues(scale, axis.ticks, target);
        const format =
          axis.formatValue ??
          makeValueSetFmt(locale, values, axis.valueFormat, axis.currency ?? currency);
        const side = axis.position === "right" ? "right" : "left";
        for (let i = 0; i < values.length; i++) {
          const text = valueAxisTickLabel(values, i, {
            format,
            unit: axis.unit,
            unitOn: axis.unitOn,
          });
          need[side] = Math.max(need[side], Math.ceil(widthOf(text) + VALUE_AXIS_LABEL_PADDING_PX));
        }
      }
      return {
        left: need.left > freeLeft ? need.left : 0,
        right: need.right > freeRight ? need.right : 0,
      };
    };
    return { short: needAt(Y_TICK_TARGET_SHORT), tall: needAt(Y_TICK_TARGET_TALL) };
  }, [axes, currency, estimated, freeLeft, freeRight, locale, measure, yScale, yScales]);

  const need = tickTargetForHeight(innerHeight) === Y_TICK_TARGET_SHORT ? needs.short : needs.tall;
  const key = [width, height, needs.short, needs.tall]
    .map((part) => (typeof part === "number" ? part : `${part.left}:${part.right}`))
    .join("|");
  const held = settled.key === key;
  const left = held ? Math.max(settled.left, need.left) : need.left;
  const right = held ? Math.max(settled.right, need.right) : need.right;
  if (left !== settled.left || right !== settled.right) {
    setSettled({ left, right, key });
  }

  // ChartMultiples: every panel of a grid keeps the widest panel's room.
  const reportToGrid = facet?.onAxisLabelRoom;
  const panelKey = facet?.panelKey;
  useLayoutEffect(() => {
    if (!reportToGrid || panelKey === undefined || (left === 0 && right === 0)) return undefined;
    reportToGrid(panelKey, { left, right });
    return () => reportToGrid(panelKey, null);
  }, [reportToGrid, panelKey, left, right]);
}
