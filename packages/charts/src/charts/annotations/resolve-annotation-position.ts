/**
 * Data units → plot pixels for annotations (RM-111).
 *
 * One annotation vocabulary has to land on five kinds of axis: a time scale
 * (`Date`, ISO string or epoch number), a continuous value scale (linear, log,
 * sqrt), a band scale (a category → its band), the synthetic positional x of
 * a `band`/`linear` time-series shell (`xValueToPosition`), and a horizontal
 * bar chart, where the value runs along x and the categories down y. Every
 * resolver returns `undefined` for a value its axis cannot place — the caller
 * skips that annotation instead of drawing it at 0.
 */

import type { AnnotationHandleHost } from "./annotation-handles";
import type { AnnotationPosition, AnnotationValue, ChartAnnotation } from "./annotation-types";
import { hasTimeOfDay, isDateOnly, parseDateValue, toLocalIsoDay } from "../chart-x-value-utils";

/** A continuous d3 scale (time, linear, log, sqrt). */
type ContinuousScale = (value: never) => number | undefined;

/** A d3 band scale. */
interface BandScale {
  (value: string): number | undefined;
  bandwidth(): number;
}

/** One axis of the plot: where a value lands, and the span an interval covers. */
export interface AnnotationAxis {
  /** Pixel position of a value (a band's centre), or `undefined`. */
  point(value: AnnotationValue): number | undefined;
  /** Pixel span `[start, end]` covering two values (bands: outer edges), or `undefined`. */
  span(from: AnnotationValue, to: AnnotationValue): [number, number] | undefined;
  /**
   * The value `deltaPx` pixels away from `value`, snapped to a readable step
   * and returned in the type `value` was declared in. Absent on an axis that
   * has no inverse (a map projection): annotations cannot be moved along it.
   */
  shift?(value: AnnotationValue, deltaPx: number): AnnotationValue | undefined;
  /** Pixels one arrow-key step from `value` covers; `direction` is where it goes on screen. */
  step?(value: AnnotationValue, direction: 1 | -1): number;
  /** The pixels a moved point may sit between. Default: the whole plot. */
  extent?: readonly [number, number];
  /** The axis positions instants, so a number on it is an epoch, not a quantity. */
  temporal?: boolean;
}

/** Both axes of a plot plus its inner size. */
export interface AnnotationScales {
  x: AnnotationAxis;
  y: AnnotationAxis;
  innerWidth: number;
  innerHeight: number;
  /** The category axis of a band chart, when there is one — `row` annotations need it. */
  category?: "x" | "y";
  /** Where to mount the grab targets, for a plot without a chart context. */
  host?: AnnotationHandleHost;
}

/**
 * Coerce a value to a `Date` for a time axis. ISO date strings are read in
 * LOCAL time (d3 time intervals are local), numbers as epoch milliseconds.
 */
export function annotationValueToDate(value: AnnotationValue): Date | undefined {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : undefined;
  if (typeof value === "number") return Number.isFinite(value) ? new Date(value) : undefined;
  const parsed = parseDateValue(value.trim());
  return Number.isFinite(parsed.getTime()) ? parsed : undefined;
}

function finite(n: number | undefined): number | undefined {
  return n !== undefined && Number.isFinite(n) ? n : undefined;
}

function ordered(a: number | undefined, b: number | undefined): [number, number] | undefined {
  if (a === undefined || b === undefined) return undefined;
  return a <= b ? [a, b] : [b, a];
}

/** A continuous axis. `toInput` turns a data value into the scale's input. */
export function continuousAxis(
  scale: ContinuousScale,
  toInput: (value: AnnotationValue) => unknown,
): AnnotationAxis {
  const point = (value: AnnotationValue) => {
    const input = toInput(value);
    return input === undefined ? undefined : finite(scale(input as never));
  };
  return { point, span: (from, to) => ordered(point(from), point(to)) };
}

function toFiniteNumber(value: AnnotationValue): number | undefined {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** The inverse of a continuous scale, when it has one. */
function inverseOf(scale: ContinuousScale): ((px: number) => unknown) | undefined {
  const invert = (scale as { invert?: (px: number) => unknown }).invert;
  return typeof invert === "function" ? invert : undefined;
}

/** The power of ten at or under what one pixel covers around `px`; 0 when flat. */
function numericGrid(invert: (px: number) => number, px: number): number {
  const perPixel = Math.abs(invert(px + 0.5) - invert(px - 0.5));
  if (!Number.isFinite(perPixel) || perPixel <= 0) return 0;
  // The epsilon keeps float noise from dropping an exact power of ten a decade.
  return 10 ** Math.floor(Math.log10(perPixel) + 1e-9);
}

/**
 * Move along a numeric axis. The MOVE is snapped, not the value, so a drag
 * never rounds a hand-placed `73.8`, and on a linear axis both edges of a range
 * move by the same amount.
 */
function numericMovement(
  point: (value: AnnotationValue) => number | undefined,
  invert: (px: number) => number,
): Pick<AnnotationAxis, "shift" | "step"> {
  return {
    shift: (value, deltaPx) => {
      const from = toFiniteNumber(value);
      const px = point(value);
      if (from === undefined || px === undefined) return undefined;
      if (deltaPx === 0) return value;
      const grid = numericGrid(invert, px + deltaPx);
      const delta = invert(px + deltaPx) - from;
      if (grid === 0 || !Number.isFinite(delta)) return undefined;
      const steps = Math.round(delta / grid);
      if (steps === 0) return value;
      const next = Number((from + steps * grid).toPrecision(12));
      return typeof value === "string" ? String(next) : next;
    },
    step: (value) => {
      const px = point(value);
      if (px === undefined) return 0;
      const perPixel = invert(px + 0.5) - invert(px - 0.5);
      const grid = numericGrid(invert, px);
      return grid === 0 ? 0 : (10 * grid) / perPixel;
    },
  };
}

/** A numeric value axis (linear, log, sqrt). Numeric strings are accepted. */
export function valueAxis(scale: ContinuousScale): AnnotationAxis {
  const axis = continuousAxis(scale, toFiniteNumber);
  const invert = inverseOf(scale);
  return invert
    ? { ...axis, ...numericMovement(axis.point, (px) => Number(invert.call(scale, px))) }
    : axis;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Whether every instant is a midnight, all local or all UTC: a chart of whole days. */
export function isWholeDays(dates: readonly Date[]): boolean {
  if (dates.length === 0) return false;
  return !dates.some(hasTimeOfDay) || dates.every((d) => d.getTime() % DAY === 0);
}

/** An ISO string with a time and no zone, which is local time. */
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/;

/** Whether `value` was declared as a day without a time: it then moves by days, and stays one. */
const isDay = (value: AnnotationValue) => typeof value === "string" && isDateOnly(value.trim());

/** Write an instant the way `declared` was written (see `AnnotationPosition`). */
function formatLike(declared: AnnotationValue, date: Date): AnnotationValue {
  if (declared instanceof Date) return date;
  if (typeof declared === "number") return date.getTime();
  const day = toLocalIsoDay(date.getTime());
  if (isDay(declared)) return day;
  if (!LOCAL_DATE_TIME.test(declared.trim()) || date.getMilliseconds() !== 0)
    return date.toISOString();
  const pad = (n: number) => String(n).padStart(2, "0");
  const seconds = date.getSeconds();
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}${seconds ? `:${pad(seconds)}` : ""}`;
}

/**
 * Move along a time axis: by whole local days on a chart of whole days, and for
 * a value declared without a time (safe across a daylight-saving change), else by the largest of day, hour, minute
 * and second a pixel can tell apart.
 */
function timeMovement(
  point: (value: AnnotationValue) => number | undefined,
  invert: (px: number) => number,
  wholeDays: boolean,
): Pick<AnnotationAxis, "shift" | "step"> {
  const perPixelAt = (px: number) => invert(px + 0.5) - invert(px - 0.5);
  const unitAt = (px: number, value: AnnotationValue) => {
    if (wholeDays || isDay(value)) return DAY;
    const perPixel = Math.abs(perPixelAt(px));
    return [DAY, HOUR, MINUTE, SECOND].find((unit) => unit <= perPixel) ?? 1;
  };
  return {
    shift: (value, deltaPx) => {
      const from = annotationValueToDate(value);
      const px = point(value);
      if (!from || px === undefined) return undefined;
      if (deltaPx === 0) return value;
      const unit = unitAt(px, value);
      const steps = Math.round((invert(px + deltaPx) - invert(px)) / unit);
      if (!Number.isFinite(steps)) return undefined;
      if (steps === 0) return value;
      const next = new Date(from);
      if (unit === DAY) {
        next.setDate(next.getDate() + steps);
        // A day can start at 01:00, where the clocks skip midnight.
        if (!hasTimeOfDay(from)) next.setHours(0, 0, 0, 0);
      } else next.setTime(next.getTime() + steps * unit);
      return formatLike(value, next);
    },
    step: (value) => {
      const px = point(value);
      if (px === undefined) return 0;
      const perPixel = perPixelAt(px);
      if (!Number.isFinite(perPixel) || perPixel === 0) return 0;
      // A step nobody can see is no feedback: at least one pixel.
      const unit = unitAt(px, value);
      const steps = [1, 7, 30, 365].find((n) => n * unit >= Math.abs(perPixel)) ?? 365;
      return (steps * unit) / perPixel;
    },
  };
}

/**
 * A time axis; `project` maps the coerced value onto the scale's domain.
 * `movement` overrides how a value moves, for a shell whose time scale only
 * carries synthetic positions (`xScale="linear"` / `"band"`).
 */
export function timeAxis(
  scale: ContinuousScale,
  project: (value: AnnotationValue) => unknown = annotationValueToDate,
  options: {
    wholeDays?: boolean;
    /** Synthetic position → raw x number (a `linear` shell). */
    positionToValue?: (position: Date) => number;
    /** The categories in drawn order (a `band` shell). */
    categories?: readonly unknown[];
  } = {},
): AnnotationAxis {
  const axis = continuousAxis(scale, project);
  const invert = inverseOf(scale);
  if (!invert) return axis;
  const instant = (px: number) => Number(invert.call(scale, px));
  const { positionToValue, categories, wholeDays = false } = options;
  if (categories) {
    const centre = (i: number) => axis.point(categories[i] as AnnotationValue);
    return { ...axis, ...categoryMovement(categories, centre) };
  }
  if (positionToValue) {
    return {
      ...axis,
      ...numericMovement(axis.point, (px) => positionToValue(new Date(instant(px)))),
    };
  }
  return { ...axis, ...timeMovement(axis.point, instant, wholeDays), temporal: true };
}

const categoryName = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

/** Move from category to category, to the centre nearest where the note was dropped. */
function categoryMovement(
  categories: readonly unknown[],
  centreOf: (index: number) => number | undefined,
): Pick<AnnotationAxis, "shift" | "step" | "extent"> {
  const placed = categories.flatMap((category, i) => {
    const centre = centreOf(i);
    return centre === undefined ? [] : [{ category, centre }];
  });
  if (placed.length === 0) return {};
  const centres = placed.map((p) => p.centre);
  const centreFor = (value: AnnotationValue) =>
    placed.find((p) => categoryName(p.category) === categoryName(value))?.centre;
  return {
    extent: [Math.min(...centres), Math.max(...centres)],
    shift: (value, deltaPx) => {
      const from = centreFor(value);
      if (from === undefined) return undefined;
      const target = from + deltaPx;
      const nearest = placed.reduce((best, p) =>
        Math.abs(p.centre - target) < Math.abs(best.centre - target) ? p : best,
      );
      return nearest.centre === from ? value : (nearest.category as AnnotationValue);
    },
    // Rows need not be evenly spaced (group headers), so a step is the distance
    // to the next centre in that direction.
    step: (value, direction) => {
      const from = centreFor(value) ?? 0;
      const ahead = centres.map((c) => (c - from) * direction).filter((d) => d > 0);
      return ahead.length > 0 ? Math.min(...ahead) : 0;
    },
  };
}

/**
 * A band (category) axis: a point is the band centre, a span runs edge to edge.
 * `isReserved` names bands that hold no category (a group header row), which a
 * move skips.
 */
export function bandAxis(
  scale: BandScale,
  isReserved: (category: string) => boolean = () => false,
): AnnotationAxis {
  const start = (value: AnnotationValue) =>
    finite(scale(value instanceof Date ? value.toISOString() : String(value)));
  const point = (value: AnnotationValue) => {
    const s = start(value);
    return s === undefined ? undefined : s + scale.bandwidth() / 2;
  };
  const domain = (scale as { domain?: () => readonly string[] }).domain?.() ?? [];
  const categories = domain.filter((category) => !isReserved(category));
  return {
    ...categoryMovement(categories, (i) => point(categories[i] ?? "")),
    point,
    span: (from, to) => {
      const a = start(from);
      const b = start(to);
      if (a === undefined || b === undefined) return undefined;
      return [Math.min(a, b), Math.max(a, b) + scale.bandwidth()];
    },
  };
}

/** Pixel position of a data point, or `undefined` when either axis cannot place it. */
export function resolveAnnotationPosition(
  point: { x: AnnotationValue; y: AnnotationValue },
  scales: Pick<AnnotationScales, "x" | "y">,
): { x: number; y: number } | undefined {
  const x = scales.x.point(point.x);
  const y = scales.y.point(point.y);
  return x === undefined || y === undefined ? undefined : { x, y };
}

/** One category's row (or column) along the category axis, in plot px. */
export interface RowBand {
  offset: number;
  size: number;
}

/**
 * A category axis of rows (or columns) in DRAWN order — `DumbbellChart`'s
 * layout. `bands[i]` is where category `i` is actually drawn, so group headers
 * between rows are accounted for. A category resolves to its row's centre
 * wherever the row sorts, so a `row` note follows its category through a
 * re-sort or a `groupBy`.
 */
export function rowBandAxis(
  categories: readonly string[],
  bands: readonly RowBand[],
): AnnotationAxis {
  const bandOf = (value: AnnotationValue): RowBand | undefined =>
    bands[categories.indexOf(value instanceof Date ? value.toISOString() : String(value))];
  return {
    ...categoryMovement(categories, (i) => {
      const band = bands[i];
      return band && band.offset + band.size / 2;
    }),
    point: (value) => {
      const band = bandOf(value);
      return band && band.offset + band.size / 2;
    },
    span: (from, to) => {
      const a = bandOf(from);
      const b = bandOf(to);
      if (!a || !b) return undefined;
      return [Math.min(a.offset, b.offset), Math.max(a.offset + a.size, b.offset + b.size)];
    },
  };
}

/**
 * The scales of a category × value plot that draws its own rows (no
 * `ChartProvider`): `categoryAxis` names the axis the categories run along,
 * `categoryBands` where each category is drawn on it.
 */
export function categoryValueScales({
  categories,
  categoryAxis,
  categoryBands,
  valueScale,
  innerWidth,
  innerHeight,
  host,
}: {
  categories: readonly string[];
  categoryAxis: "x" | "y";
  categoryBands: readonly RowBand[];
  valueScale: ContinuousScale;
  innerWidth: number;
  innerHeight: number;
  host?: AnnotationHandleHost;
}): AnnotationScales {
  const value = valueAxis(valueScale);
  return categoryAxis === "y"
    ? {
        x: value,
        y: rowBandAxis(categories, categoryBands),
        innerWidth,
        innerHeight,
        category: "y",
        host,
      }
    : {
        x: rowBandAxis(categories, categoryBands),
        y: value,
        innerWidth,
        innerHeight,
        category: "x",
        host,
      };
}

/** Which plot directions an annotation can be moved in; `null` when neither. */
export function annotationMovement(
  annotation: ChartAnnotation,
  scales: AnnotationScales,
): { x: boolean; y: boolean } | null {
  const along = (axis: "x" | "y", ...values: AnnotationValue[]) =>
    scales[axis].shift !== undefined && values.every((v) => scales[axis].point(v) !== undefined);
  let x = false;
  let y = false;
  switch (annotation.kind) {
    case "text":
      // A note needs both coordinates to be drawn at all.
      if (!resolveAnnotationPosition(annotation, scales)) return null;
      x = along("x", annotation.x);
      y = along("y", annotation.y);
      break;
    case "range":
      if (annotation.x1 !== undefined) x = along("x", annotation.x1, annotation.x2);
      else y = along("y", annotation.y1 as AnnotationValue, annotation.y2 as AnnotationValue);
      break;
    case "line":
      if (annotation.y !== undefined) y = along("y", annotation.y);
      else x = along("x", annotation.x as AnnotationValue);
      break;
    case "row":
      if (scales.category === "x") x = along("x", annotation.category);
      if (scales.category === "y") y = along("y", annotation.category);
      break;
  }
  return x || y ? { x, y } : null;
}

/** An annotation's current position, in its declared shape. */
export function annotationPosition(annotation: ChartAnnotation): AnnotationPosition {
  switch (annotation.kind) {
    case "text":
      return { x: annotation.x, y: annotation.y };
    case "range":
      return annotation.x1 !== undefined
        ? { x1: annotation.x1, x2: annotation.x2 }
        : { y1: annotation.y1 as AnnotationValue, y2: annotation.y2 as AnnotationValue };
    case "line":
      return annotation.y !== undefined
        ? { y: annotation.y }
        : { x: annotation.x as AnnotationValue };
    default:
      return { category: annotation.category };
  }
}

/**
 * The position `annotation` takes after a move of `dx`, `dy` plot pixels: the
 * one function a drag and an arrow key both go through. The move stops where
 * the annotation would leave the plot. `null` when it cannot be placed.
 */
export function moveAnnotation(
  annotation: ChartAnnotation,
  scales: AnnotationScales,
  dx: number,
  dy: number,
): AnnotationPosition | null {
  const along = (axisName: "x" | "y", delta: number, values: AnnotationValue[]) => {
    const axis = scales[axisName];
    if (!axis.shift) return values;
    const points = values.map((value) => axis.point(value));
    if (points.some((p) => p === undefined)) return null;
    const [lo, hi] =
      axis.extent ?? ([0, axisName === "x" ? scales.innerWidth : scales.innerHeight] as const);
    // An annotation that already overhangs an edge may come back in, never go further out.
    const min = Math.min(lo - Math.min(...(points as number[])), 0);
    const max = Math.max(hi - Math.max(...(points as number[])), 0);
    const bounded = Math.min(Math.max(delta, min), max);
    const next = values.map((value) => axis.shift?.(value, bounded));
    // Snapping to a whole day can carry a single point over the edge of a zoomed plot, where it
    // is not painted: it takes the last day inside.
    const [value, from] = [values[0], points[0]];
    const landed = next[0] === undefined ? undefined : axis.point(next[0]);
    if (values.length === 1 && value !== undefined && from !== undefined && landed !== undefined) {
      const over = landed < Math.min(lo, from) - 0.5 || landed > Math.max(hi, from) + 0.5;
      const direction = bounded < 0 ? -1 : 1;
      const back = over ? (axis.step?.(value, direction) ?? 0) : 0;
      if (back !== 0) next[0] = axis.shift(value, bounded - direction * Math.abs(back));
    }
    return next.some((v) => v === undefined) ? null : (next as AnnotationValue[]);
  };
  const position = annotationPosition(annotation);
  if ("category" in position) {
    if (!scales.category) return null;
    const next = along(scales.category, scales.category === "x" ? dx : dy, [position.category]);
    return next && { category: categoryName(next[0]) };
  }
  if ("x1" in position) {
    const next = along("x", dx, [position.x1, position.x2]);
    return next && { x1: next[0] as AnnotationValue, x2: next[1] as AnnotationValue };
  }
  if ("y1" in position) {
    const next = along("y", dy, [position.y1, position.y2]);
    return next && { y1: next[0] as AnnotationValue, y2: next[1] as AnnotationValue };
  }
  const x = position.x === undefined ? undefined : along("x", dx, [position.x]);
  const y = position.y === undefined ? undefined : along("y", dy, [position.y]);
  if (x === null || y === null) return null;
  if (x && y) return { x: x[0] as AnnotationValue, y: y[0] as AnnotationValue };
  return x ? { x: x[0] as AnnotationValue } : { y: (y as AnnotationValue[])[0] as AnnotationValue };
}

/** Pixels one arrow-key step moves `annotation` along an axis, unsigned. */
export function annotationKeyStep(
  annotation: ChartAnnotation,
  scales: AnnotationScales,
  axisName: "x" | "y",
  direction: 1 | -1,
): number {
  const position = annotationPosition(annotation);
  const value =
    "category" in position
      ? position.category
      : "x1" in position
        ? position.x1
        : "y1" in position
          ? position.y1
          : position[axisName];
  return value === undefined ? 0 : Math.abs(scales[axisName].step?.(value, direction) ?? 0);
}

/** Whether two positions of one annotation are the same place. */
export function sameAnnotationPosition(a: AnnotationPosition, b: AnnotationPosition): boolean {
  const left = Object.values(a);
  const right = Object.values(b);
  return (
    left.length === right.length && left.every((v, i) => categoryName(v) === categoryName(right[i]))
  );
}
