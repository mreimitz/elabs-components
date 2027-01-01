"use client";

/**
 * ParallelCoordinatesChart — the same entity set plotted across 3–6 mixed-unit
 * dimensions, one hairline per entity, one entity promoted to a hero line
 * (RM-034, `docs/review/2026-09-04-lieflat-charts-gap-analysis.md` §3 Tier 2 #9,
 * lieflat's L20 Parallel Coordinates).
 *
 * ## Why `RadarChart` does not already cover this
 *
 * `RadarChart` is the closest existing container, and it is SINGLE-POLE: every
 * metric shares one radial scale (0–100 by convention), which is only honest
 * when every dimension is already normalized to the same unit. The moment two
 * dimensions carry different units — price in dollars, latency in
 * milliseconds, an NPS score — a shared radius silently lies about their
 * relative size. A parallel-coordinates plot gives every dimension its OWN
 * vertical axis and its OWN scale, so mixed units are the ordinary case, not a
 * workaround the caller has to pre-normalize away.
 *
 * ## The two things this draws that a caller does not compute
 *
 * 1. **Per-axis normalization** ({@link buildParallelAxes}) — each dimension's
 *    domain (explicit `domain`, or the data's own min/max) is mapped to the
 *    SAME 0–1 vertical band independently of every other axis, so a reader
 *    compares SHAPE (which axes an entity is high/low on) rather than absolute
 *    position.
 * 2. **Hero promotion** ({@link resolveHeroEntity}, {@link orderRowsForRender}) —
 *    `highlightKey` (a literal entity id, a number, or a predicate over the row datum)
 *    names ONE entity to draw last (so it stacks visually on top), at 2px ink
 *    and full opacity, with a halo label. Every other entity draws at a
 *    seeded 0.5–0.8 opacity hairline (0.65px) — lieflat's "lightness is data"
 *    contract: the reader's eye is drawn to the hero without the rest
 *    disappearing. The hero also gets a DEDICATED ink (`var(--chart-foreground)`,
 *    {@link resolveParallelEntityColors}) rather than a colour read out of the
 *    context ladder by its row position — the same pattern as
 *    `bump-chart.tsx`'s `resolveEntityColors` (#280): otherwise how loudly the
 *    hero reads depends on where it happens to sit in the caller's array. A
 *    HOVERED non-hero line is deliberately NOT re-coloured (only promoted in
 *    width/opacity, `resolveEntityLineStyle`) — it keeps its own ladder
 *    colour, matching `BumpChart`'s hover treatment, so hovering never makes a
 *    context line indistinguishable from the hero.
 *
 * ## What this does NOT compute
 *
 * `highlightKey` does not score anything — the lieflat L20 card promotes
 * "the product scored highest across three dimensions", but that scoring is
 * the CALLER's business logic (which dimensions matter, how they are
 * weighted). This component only draws whichever entity the caller names.
 *
 * ## Test double contract
 *
 * Every `dimensions[].key` must be numeric on every row, and `dimensions`
 * must carry 3–6 entries — enforced by the `@elabs-ai/components-charts/test` double via
 * `ChartContractSpec.dynamicKeys`'s `arrayOf` generalization (RM-034; see
 * `packages/charts/src/test/contract.ts`), reusing the existing
 * "row key named by a prop" field rather than adding a fourth one alongside
 * `propNamedKeys`/`keyProps`. The REAL component is more forgiving at
 * runtime — see {@link resolveParallelDimensions} and {@link buildParallelRows}.
 */

import { curveLinear, curveMonotoneX } from "@visx/curve";
import { line as d3Line } from "d3-shape";
import { forwardRef, useCallback, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useChartLocale, withoutTimeZone } from "../chart-locale";
import { dateOnlyX, itemLabels } from "../chart-x-value-utils";
import { useLayoutMeasure } from "../layout-size";
import { cn, mergeRefs, Skeleton, StatePanel } from "@elabs-ai/components-ui";
import { CHART_STAGGER_BAR_MS, DrawPath, HaloText, seededRnd, stagger } from "../../marks";
import { ChartA11yLabel, type ChartA11yProps, useChartA11yContainerProps } from "../chart-a11y";
import { warnChartOnce } from "../chart-breakpoint";
import { type ChartPalette, type Margin, resolvePalette } from "../chart-context";
import { ChartLoadingLabel } from "../chart-loading-label";
import { DEFAULT_CHART_STATUS, type ChartStatus } from "../chart-phase";
import { makeValueFmt, makeValueSetFmt } from "../chart-formatters";
import type { ChartEmptyState } from "../props/chart-state";
import { useResolvedChartProps } from "../use-resolved-chart-props";
import { PARALLEL_COORDINATES_CHART } from "../../definitions/parallel-coordinates-chart.definition";
import type {
  ChartDatapoint,
  ChartDatapointClickHandler,
  ChartDatapointLabel,
  ChartInteractionProps,
} from "../chart-datapoint";
import {
  ChartDatapointLayer,
  AutoChartDatapointProvider,
  type ChartDatapointTarget,
  padDatapointRect,
  useActivateDatapoint,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "../chart-datapoint-layer";
import { ChartTooltipBox } from "../tooltip/tooltip-box";
import { ChartTooltipContent, type TooltipRow } from "../tooltip/tooltip-content";
import type { ChartValueFormat } from "../value-format";
import {
  ChartPlotRoot,
  type ChartPlotHeight,
  DEFAULT_CHART_PLOT_HEIGHT,
  type Responsive,
  useStaticPlotSize,
} from "../chart-breakpoint";
import { CHART_TOUCH_ACTION } from "../gestures/touch-action";
import { HOVER_DIM_OPACITY } from "../chart-opacity";
import { AxisRule } from "../../marks/reference-rule";
import { ChartMessagesScope, useChartTranslate } from "../chart-messages";
import {
  dimensionValue,
  PARALLEL_COORDINATES_MAX_DIMENSIONS,
  PARALLEL_COORDINATES_MIN_DIMENSIONS,
} from "./dimension-value";
import type { ChartMessages } from "../props/messages";

// ─── Public types ───────────────────────────────────────────────────────────

export type ParallelCoordinatesCurve = "linear" | "monotone";

export interface ParallelCoordinatesDimension {
  /** Key in each `data` row holding this axis's numeric value. */
  key: string;
  /** Axis label. Defaults to `key`. */
  label?: string;
  /** Explicit `[min, max]`. Defaults to the data's own min/max on this key. */
  domain?: [number, number];
  /** Flip the axis (max at the foot, min at the head). Default `false`. */
  invert?: boolean;
  /** How this axis's values are formatted (extremes label, tooltip row). */
  format?: ChartValueFormat;
}

export interface ParallelCoordinatesChartProps extends ChartInteractionProps {
  /**
   * messages group (RM-187): this chart's own words, keyed by the ui
   * catalogue's `charts.*` message keys. A key set here wins over the
   * `LocaleProvider`; every other key reads the catalogue as before.
   */
  messages?: ChartMessages;
  /** Data array — one row per entity. */
  data: Record<string, unknown>[];
  /** Key in `data` for the entity label (drawn in the tooltip title and the hero halo label). */
  entity: string;
  /** 3–6 axes, left to right. See {@link resolveParallelDimensions} for what happens outside that range. */
  dimensions: ParallelCoordinatesDimension[];
  /**
   * Names the ONE entity promoted to the hero line — a string or number
   * matched against `entity`'s column (`==`-free, via `String(…)`, the same
   * rule `Bar`'s `highlightKey` uses), or a predicate over the row datum.
   * `undefined` (default): no hero, every line draws at the same seeded
   * hairline opacity.
   */
  highlightKey?: string | number | ((datum: Record<string, unknown>) => boolean);
  /** `"linear"` (default) or `"monotone"` (curveMonotoneX) between axes. */
  curve?: ParallelCoordinatesCurve;
  /** Draw each axis's min/max value at its foot. Default `false`. */
  showExtremes?: boolean;
  /**
   * Which colour family entity lines draw from. Default `"mono"` — many
   * hairlines read as a texture, not a legend, so `"categorical"` is
   * honoured only up to `resolvePalette`'s own six-entity soft cap (past
   * that it degrades to `"mono"` and warns, exactly like every other
   * container — see `chart-context.tsx`).
   */
  palette?: ChartPalette;
  /** Chart margins. */
  margin?: Partial<Margin>;
  /**
   * Aspect ratio as `"width / height"`. Default `"2 / 1"`, and `"1.25 / 1"` at
   * the narrow tier (`DEFAULT_CHART_PLOT_HEIGHT`).
   */
  aspectRatio?: string;
  /**
   * The plot's own height (ADR 0039): px, or `{ aspect }` (width ÷ height),
   * optionally per breakpoint. Wins over `aspectRatio`, which stays an alias.
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  className?: string;
  /** Accessible name for the chart region (announces to AT on focus). */
  accessibleLabel?: ChartA11yProps["accessibleLabel"];
  /** Supplemental description read by AT (e.g. entity count + dimension list). */
  accessibleDescription?: ChartA11yProps["accessibleDescription"];
  /** Show the loading skeleton until the data is ready (ADR 0042 §9). Default `"ready"`. */
  status?: ChartStatus;
  /** Title and message shown when there is nothing to plot. */
  empty?: ChartEmptyState;
}

// ─── Constants ──────────────────────────────────────────────────────────────

export { PARALLEL_COORDINATES_MAX_DIMENSIONS, PARALLEL_COORDINATES_MIN_DIMENSIONS };

const DEFAULT_MARGIN: Margin = { top: 28, right: 40, bottom: 56, left: 40 };
const HERO_STROKE_WIDTH = 2;
const LINE_STROKE_WIDTH = 0.65;
/** lieflat's own "0.65px at 0.5–0.8 opacity" hairline band. */
const MIN_LINE_OPACITY = 0.5;
const LINE_OPACITY_RANGE = 0.3;
const AXIS_TICK_LENGTH = 6;
const HIT_STROKE_WIDTH = 16;
const HERO_LABEL_OFFSET = 8;
/** A value between two gaps has no line through it, so it is drawn as a dot of this radius (px). */
const LONE_POINT_RADIUS = 2.5;

// ─── Row shaping ────────────────────────────────────────────────────────────

export interface ParallelCoordinatesRow {
  index: number;
  datum: Record<string, unknown>;
  entity: string;
  /** Dimension key → value. A dimension the datum has no number for is ABSENT, never `0`. */
  values: Record<string, number>;
}

/**
 * Coerces `data` into rows. A row with no number on SOME dimension stays: its
 * line breaks there and its name says so. Only a row with no number on ANY
 * dimension is left out — there is no point to draw — with a dev warning.
 */
export function buildParallelRows(
  data: Record<string, unknown>[],
  entity: string,
  dimensions: ParallelCoordinatesDimension[],
): ParallelCoordinatesRow[] {
  if (dimensions.length === 0) {
    return [];
  }
  const rows: ParallelCoordinatesRow[] = [];
  data.forEach((datum, index) => {
    const values: Record<string, number> = {};
    for (const dim of dimensions) {
      const value = dimensionValue(datum[dim.key]);
      if (value !== undefined) {
        values[dim.key] = value;
      }
    }
    if (Object.keys(values).length > 0) {
      rows.push({ index, datum, entity: String(datum[entity] ?? ""), values });
    }
  });
  const left = data.length - rows.length;
  if (left > 0) {
    const message = `${left} of ${data.length} rows have no number on any axis and are not drawn.`;
    warnChartOnce(message, `[ParallelCoordinatesChart] ${message}`);
  }
  return rows;
}

// ─── Axis-count guard (dev-only, warn-and-clamp — never throws) ────────────

function warnDimensionCount(message: string): void {
  warnChartOnce(message, `[ParallelCoordinatesChart] ${message}`);
}

/**
 * Clamps `dimensions` to the {@link PARALLEL_COORDINATES_MAX_DIMENSIONS}
 * ceiling (keeping the first N — the caller's own ordering — and dropping the
 * rest, with a dev warning) and dev-warns (without clamping — there is
 * nothing to add) below {@link PARALLEL_COORDINATES_MIN_DIMENSIONS}. Never
 * throws: a chart that renders fewer/more axes than ideal is still more
 * useful than one that crashes the page.
 */
export function resolveParallelDimensions(
  dimensions: ParallelCoordinatesDimension[],
): ParallelCoordinatesDimension[] {
  if (dimensions.length > PARALLEL_COORDINATES_MAX_DIMENSIONS) {
    warnDimensionCount(
      `${dimensions.length} dimensions exceeds the ${PARALLEL_COORDINATES_MAX_DIMENSIONS}-axis ` +
        `maximum — only the first ${PARALLEL_COORDINATES_MAX_DIMENSIONS} are drawn. Past six axes ` +
        "a parallel-coordinates plot stops being readable; group or drop dimensions instead.",
    );
    return dimensions.slice(0, PARALLEL_COORDINATES_MAX_DIMENSIONS);
  }
  if (dimensions.length > 0 && dimensions.length < PARALLEL_COORDINATES_MIN_DIMENSIONS) {
    warnDimensionCount(
      `${dimensions.length} dimension(s) is below the ${PARALLEL_COORDINATES_MIN_DIMENSIONS}-axis ` +
        "minimum — a parallel-coordinates plot needs at least three axes to be worth reading over " +
        "a simpler chart (a DumbbellChart for two, a MetricCard for one).",
    );
  }
  return dimensions;
}

// ─── Per-axis normalization ─────────────────────────────────────────────────

export interface ParallelCoordinatesAxis {
  key: string;
  label: string;
  min: number;
  max: number;
  invert: boolean;
  format?: ChartValueFormat;
  /**
   * Projects a raw value to a `0..1` fraction along the axis — `0` is the
   * FOOT (drawn at the bottom, `min` unless `invert`), `1` is the HEAD
   * (drawn at the top, `max` unless `invert`). Independent of every other
   * axis's own domain, which is the entire point: two dimensions in
   * different units both fill the same vertical band.
   */
  normalize: (value: number) => number;
}

function dimensionDomain(
  rows: Pick<ParallelCoordinatesRow, "values">[],
  key: string,
): [number, number] {
  const values = rows
    .map((row) => row.values[key])
    .filter((value): value is number => Number.isFinite(value));
  if (values.length === 0) {
    return [0, 1];
  }
  return [Math.min(...values), Math.max(...values)];
}

/**
 * One independent linear scale per dimension — the "mixed units are the
 * normal case" property `RadarChart`'s shared radius cannot express. A
 * degenerate domain (`min === max`, e.g. every entity ties on one axis) is
 * padded by ±1 so the axis still has a span to normalize against instead of
 * dividing by zero.
 */
export function buildParallelAxes(
  dimensions: ParallelCoordinatesDimension[],
  rows: Pick<ParallelCoordinatesRow, "values">[],
): ParallelCoordinatesAxis[] {
  return dimensions.map((dim) => {
    let [min, max] = dim.domain ?? dimensionDomain(rows, dim.key);
    if (!(Number.isFinite(min) && Number.isFinite(max))) {
      min = 0;
      max = 1;
    }
    if (min === max) {
      min -= 1;
      max += 1;
    }
    const span = max - min;
    const invert = Boolean(dim.invert);
    const normalize = (value: number): number => {
      const t = (value - min) / span;
      return invert ? 1 - t : t;
    };
    return {
      key: dim.key,
      label: dim.label ?? dim.key,
      min,
      max,
      invert,
      format: dim.format,
      normalize,
    };
  });
}

/**
 * One `[x, y]` per axis, in the plot's own inner (margin-stripped) coordinate
 * space — `null` where the row has no value, which is where its line breaks.
 */
export function computeRowPoints(
  values: Record<string, number>,
  axes: ParallelCoordinatesAxis[],
  innerWidth: number,
  innerHeight: number,
): ([number, number] | null)[] {
  const step = axes.length > 1 ? innerWidth / (axes.length - 1) : 0;
  return axes.map((axis, i) => {
    const x = axes.length > 1 ? i * step : innerWidth / 2;
    const raw = values[axis.key];
    if (raw === undefined) {
      return null;
    }
    return [x, innerHeight * (1 - axis.normalize(raw))];
  });
}

/** The points with a gap on both sides: no line reaches them, so each needs a mark of its own. */
function lonePoints(points: readonly ([number, number] | null)[]): [number, number][] {
  return points.filter(
    (point, i): point is [number, number] => point !== null && !points[i - 1] && !points[i + 1],
  );
}

// ─── Hero promotion ─────────────────────────────────────────────────────────

/**
 * Resolves `highlightKey` to a concrete entity id — a literal id is only
 * honoured when it actually names a row (a typo silently means "no hero", not
 * a crash); a predicate is run against every row's raw `datum` and the FIRST
 * match wins.
 */
export function resolveHeroEntity(
  rows: ParallelCoordinatesRow[],
  highlightKey: ParallelCoordinatesChartProps["highlightKey"],
): string | undefined {
  if (highlightKey == null) {
    return undefined;
  }
  if (typeof highlightKey === "function") {
    return rows.find((row) => highlightKey(row.datum))?.entity;
  }
  const key = String(highlightKey);
  return rows.some((row) => row.entity === key) ? key : undefined;
}

/**
 * Reorders rows so the hero draws LAST (SVG paints in document order, so
 * "last" is "on top" — the hero's 2px ink stacks visually over every
 * hairline it crosses instead of being occluded by one drawn after it).
 * Every other row keeps its original relative order.
 */
export function orderRowsForRender(
  rows: ParallelCoordinatesRow[],
  heroEntity: string | undefined,
): ParallelCoordinatesRow[] {
  if (heroEntity == null) {
    return rows;
  }
  const rest: ParallelCoordinatesRow[] = [];
  const hero: ParallelCoordinatesRow[] = [];
  for (const row of rows) {
    (row.entity === heroEntity ? hero : rest).push(row);
  }
  return hero.length > 0 ? [...rest, ...hero] : rows;
}

/** The seeded 0.5–0.8 opacity band for a non-hero hairline (lieflat's own range). */
export function nonHeroLineOpacity(seed: number): number {
  return MIN_LINE_OPACITY + LINE_OPACITY_RANGE * seededRnd(seed, 0);
}

export interface ParallelCoordinatesLineStyle {
  strokeWidth: number;
  opacity: number;
}

/**
 * `entity → colour`. With a hero, the hero is EXCLUDED from the mono ladder and
 * given a dedicated ink (`var(--chart-foreground)`) instead of a colour read out
 * of the ladder by its row position — the pattern `bump-chart.tsx`'s
 * `resolveEntityColors` already uses (`bump-chart.tsx:303-320`), adopted here to
 * fix #280 (the hero's prominence was a function of where it happened to sit in
 * the caller's row order). `palette` is ignored while a hero is set — hero
 * promotion is a "wire" look (one hero over a neutral ladder) independent of
 * which palette the rest of the chart would otherwise use, matching BumpChart.
 *
 * The context ladder is resolved over ONE EXTRA rung, then the inkiest one is
 * dropped — reserving it for the hero — so the darkest context line stays
 * visually separated from `var(--chart-foreground)` at every entity count
 * (#280 step 3), rather than only when there happen to be many rows.
 *
 * With NO hero, this is byte-identical to resolving `palette` over every row
 * (today's behaviour) — order preserved, one colour per row by position.
 */
export function resolveParallelEntityColors(
  rows: ParallelCoordinatesRow[],
  heroEntity: string | undefined,
  palette: ChartPalette | undefined,
): Map<string, string> {
  const colors = new Map<string, string>();
  if (heroEntity != null) {
    const rest = rows.filter((row) => row.entity !== heroEntity);
    const restColors = resolvePalette("mono", Math.max(rest.length, 1) + 1).slice(0, -1);
    colors.set(heroEntity, "var(--chart-foreground)");
    rest.forEach((row, i) => colors.set(row.entity, restColors[i % restColors.length] as string));
    return colors;
  }
  const resolved = resolvePalette(palette ?? "mono", Math.max(rows.length, 1), {
    explicit: palette !== undefined,
  });
  rows.forEach((row, i) => colors.set(row.entity, resolved[i % resolved.length] as string));
  return colors;
}

/**
 * The stroke width + opacity for one row, given whether it is the hero and
 * whether ANY row (hero or not) is currently hovered/focused. A row is known by
 * its `index`: two rows may share a name.
 *
 * - Hero, nothing hovered elsewhere → full ink (2px, opacity 1).
 * - Hovered (hero or not) → promoted to full ink for the duration of the hover.
 * - Everything else while something IS hovered → dimmed further (0.15), so the
 *   hovered/hero line reads unambiguously against the rest.
 * - Otherwise → the seeded hairline (0.65px, 0.5–0.8 opacity).
 */
export function resolveEntityLineStyle(
  row: ParallelCoordinatesRow,
  isHero: boolean,
  hoveredIndex: number | null,
): ParallelCoordinatesLineStyle {
  const isHovered = hoveredIndex === row.index;
  if (hoveredIndex != null && !isHovered) {
    return {
      strokeWidth: isHero ? HERO_STROKE_WIDTH : LINE_STROKE_WIDTH,
      opacity: HOVER_DIM_OPACITY,
    };
  }
  if (isHero || isHovered) {
    return { strokeWidth: HERO_STROKE_WIDTH, opacity: 1 };
  }
  return { strokeWidth: LINE_STROKE_WIDTH, opacity: nonHeroLineOpacity(row.index) };
}

// ─── The component ──────────────────────────────────────────────────────────

interface PlotProps {
  width: number;
  height: number;
  margin: Margin;
  rows: ParallelCoordinatesRow[];
  /** The column with each row's name. */
  entity: string;
  axes: ParallelCoordinatesAxis[];
  heroEntity?: string;
  curve: ParallelCoordinatesCurve;
  showExtremes: boolean;
  palette?: ChartPalette;
  containerRef: MutableRefObject<HTMLDivElement | null>;
}

function buildTooltipRows(
  row: ParallelCoordinatesRow,
  axes: ParallelCoordinatesAxis[],
  color: string,
  formatters: ((value: number) => string)[],
  noValue: string,
): TooltipRow[] {
  return axes.map((axis, i) => ({
    color,
    label: axis.label,
    value: axisValueText(row, axis, formatters[i], noValue),
  }));
}

/** One axis's value in words — shared by the hover box and the accessible name. */
function axisValueText(
  row: ParallelCoordinatesRow,
  axis: ParallelCoordinatesAxis,
  format: ((value: number) => string) | undefined,
  noValue: string,
): string {
  const value = row.values[axis.key];
  return value === undefined ? noValue : (format ?? String)(value);
}

function ParallelCoordinatesPlot({
  width,
  height,
  margin,
  rows,
  entity,
  axes,
  heroEntity,
  curve,
  showExtremes,
  palette,
  containerRef,
}: PlotProps) {
  const innerWidth = Math.max(width - margin.left - margin.right, 0);
  const innerHeight = Math.max(height - margin.top - margin.bottom, 0);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const tChart = useChartTranslate();
  const datapointsEnabled = useChartDatapointsEnabled();
  const activateDatapoint = useActivateDatapoint();
  const { locale } = useChartLocale();
  const labels = useEntityLabels(rows, entity);

  const entityColors = useMemo(
    () => resolveParallelEntityColors(rows, heroEntity, palette),
    [rows, heroEntity, palette],
  );

  const dimFormatters = useMemo(
    () => axes.map((axis) => makeValueFmt(locale, axis.format)),
    [axes, locale],
  );
  // #250: an axis' printed extremes are one pair — one notation for both.
  const extremeFormatters = useMemo(
    () => axes.map((axis) => makeValueSetFmt(locale, [axis.min, axis.max], axis.format)),
    [axes, locale],
  );

  const lineGenerator = useMemo(() => {
    const generator = d3Line<[number, number] | null>()
      .defined((point) => point !== null)
      .x((point) => point?.[0] ?? 0)
      .y((point) => point?.[1] ?? 0)
      .curve(curve === "monotone" ? curveMonotoneX : curveLinear);
    return generator;
  }, [curve]);

  const orderedRows = useMemo(() => orderRowsForRender(rows, heroEntity), [rows, heroEntity]);

  const rowPoints = useMemo(() => {
    const map = new Map<number, ([number, number] | null)[]>();
    for (const row of rows) {
      map.set(row.index, computeRowPoints(row.values, axes, innerWidth, innerHeight));
    }
    return map;
  }, [rows, axes, innerWidth, innerHeight]);

  const targets = useMemo<ChartDatapointTarget[]>(() => {
    if (!datapointsEnabled) {
      return [];
    }
    return rows.map((row) => {
      const points = (rowPoints.get(row.index) ?? []).filter((p) => p !== null);
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const minX = xs.length ? Math.min(...xs) : 0;
      const maxX = xs.length ? Math.max(...xs) : 0;
      const minY = ys.length ? Math.min(...ys) : 0;
      const maxY = ys.length ? Math.max(...ys) : 0;
      return {
        id: `parallel:${row.index}`,
        index: row.index,
        seriesIndex: 0,
        category: row.entity,
        datum: row.datum,
        value: undefined,
        rect: padDatapointRect({
          x: minX + margin.left,
          y: minY + margin.top,
          width: Math.max(maxX - minX, 0),
          height: Math.max(maxY - minY, 0),
        }),
      };
    });
  }, [datapointsEnabled, margin.left, margin.top, rowPoints, rows]);
  useRegisterDatapointTargets("parallel-coordinates", targets);

  const hoveredRow =
    hoveredIndex === null ? undefined : rows.find((row) => row.index === hoveredIndex);
  const hoveredPoints = (hoveredRow ? (rowPoints.get(hoveredRow.index) ?? []) : []).filter(
    (p) => p !== null,
  );
  const tooltipX =
    hoveredPoints.length > 0
      ? margin.left + hoveredPoints.reduce((sum, p) => sum + p[0], 0) / hoveredPoints.length
      : 0;
  const tooltipY =
    hoveredPoints.length > 0
      ? margin.top + hoveredPoints.reduce((sum, p) => sum + p[1], 0) / hoveredPoints.length
      : 0;
  // The hovered polyline's bounding box (its axis vertices; either curve stays inside them).
  const hoveredXs = hoveredPoints.map((p) => p[0]);
  const hoveredYs = hoveredPoints.map((p) => p[1]);
  const tooltipAvoid =
    hoveredPoints.length > 0
      ? {
          x: margin.left + Math.min(...hoveredXs),
          y: margin.top + Math.min(...hoveredYs),
          width: Math.max(...hoveredXs) - Math.min(...hoveredXs),
          height: Math.max(...hoveredYs) - Math.min(...hoveredYs),
        }
      : undefined;
  const hoveredColor = hoveredRow
    ? (entityColors.get(hoveredRow.entity) ?? "var(--chart-foreground)")
    : "var(--chart-foreground)";

  return (
    <>
      <svg aria-hidden="true" height={height} width={width}>
        <rect fill="transparent" height={height} width={width} x={0} y={0} />
        <g transform={`translate(${margin.left},${margin.top})`}>
          {/* Axes — vertical hairlines with end ticks, drawn under every entity line. */}
          {axes.map((axis, i) => {
            const x = axes.length > 1 ? (i * innerWidth) / (axes.length - 1) : innerWidth / 2;
            return (
              <g data-slot="parallel-coordinates-axis" key={axis.key}>
                {/* RM-188: spine and end ticks through the shared axis rule. */}
                <AxisRule x1={x} x2={x} y1={0} y2={innerHeight} />
                <AxisRule
                  x1={x - AXIS_TICK_LENGTH / 2}
                  x2={x + AXIS_TICK_LENGTH / 2}
                  y1={0}
                  y2={0}
                />
                <AxisRule
                  x1={x - AXIS_TICK_LENGTH / 2}
                  x2={x + AXIS_TICK_LENGTH / 2}
                  y1={innerHeight}
                  y2={innerHeight}
                />
                <HaloText
                  className="text-meta"
                  data-slot="parallel-coordinates-axis-label"
                  fill="var(--chart-label)"
                  textAnchor="middle"
                  x={x}
                  y={innerHeight + 20}
                >
                  {axis.label}
                </HaloText>
                {showExtremes ? (
                  <HaloText
                    className="text-meta"
                    data-slot="parallel-coordinates-axis-extremes"
                    fill="var(--chart-foreground-muted)"
                    textAnchor="middle"
                    x={x}
                    y={innerHeight + 34}
                  >
                    {(extremeFormatters[i] ?? String)(axis.min)}
                    {"–"}
                    {(extremeFormatters[i] ?? String)(axis.max)}
                  </HaloText>
                ) : null}
              </g>
            );
          })}
          {/* Entity lines — hairlines first, hero last (drawn on top). */}
          {orderedRows.map((row) => {
            const isHero = heroEntity != null && row.entity === heroEntity;
            const style = resolveEntityLineStyle(row, isHero, hoveredIndex);
            const points = rowPoints.get(row.index) ?? [];
            const d = lineGenerator(points) ?? undefined;
            const color = entityColors.get(row.entity) ?? "var(--chart-foreground)";
            const lastPoint = points.filter((point) => point !== null).at(-1);
            const dots = lonePoints(points);
            return (
              <g data-slot="parallel-coordinates-line" key={row.index}>
                <DrawPath
                  d={d}
                  data-entity={row.entity}
                  data-slot="parallel-coordinates-path"
                  delay={stagger(row.index, 0, CHART_STAGGER_BAR_MS)}
                  opacity={style.opacity}
                  stroke={color}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={style.strokeWidth}
                />
                {dots.map(([cx, cy]) => (
                  <circle
                    cx={cx}
                    cy={cy}
                    data-slot="parallel-coordinates-point"
                    fill={color}
                    key={cx}
                    opacity={style.opacity}
                    r={LONE_POINT_RADIUS}
                  />
                ))}
                {/* Invisible wide hit path — hover/click target, independent of the visible stroke width. */}
                <path
                  d={d}
                  data-slot="parallel-coordinates-hit"
                  fill="none"
                  onClick={
                    activateDatapoint
                      ? (event) => {
                          const target = targets.find((t) => t.index === row.index);
                          if (target) {
                            activateDatapoint(target, event);
                          }
                        }
                      : undefined
                  }
                  onMouseEnter={() => setHoveredIndex(row.index)}
                  onMouseLeave={() =>
                    setHoveredIndex((current) => (current === row.index ? null : current))
                  }
                  stroke="transparent"
                  strokeLinecap="round"
                  strokeWidth={HIT_STROKE_WIDTH}
                  style={{ cursor: activateDatapoint ? "pointer" : "default" }}
                />
                {isHero && lastPoint ? (
                  <HaloText
                    className="text-meta font-medium"
                    data-slot="parallel-coordinates-hero-label"
                    fill="var(--chart-foreground)"
                    textAnchor="start"
                    x={lastPoint[0] + HERO_LABEL_OFFSET}
                    y={lastPoint[1]}
                  >
                    {labels.get(row.index)}
                  </HaloText>
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>
      {datapointsEnabled ? <ChartDatapointLayer /> : null}
      <ChartTooltipBox
        avoid={tooltipAvoid}
        containerHeight={height}
        containerRef={containerRef}
        containerWidth={width}
        visible={hoveredRow != null}
        x={tooltipX}
        y={tooltipY}
      >
        {hoveredRow ? (
          <ChartTooltipContent
            rows={buildTooltipRows(
              hoveredRow,
              axes,
              hoveredColor,
              dimFormatters,
              tChart("charts.chart.noValue"),
            )}
            title={labels.get(hoveredRow.index)}
          />
        ) : null}
      </ChartTooltipBox>
    </>
  );
}

interface BodyProps extends PlotProps {
  onDatapointClick?: ChartDatapointClickHandler;
  copyValueOnActivate?: boolean;
  datapointLabel?: ChartDatapointLabel;
  maxInteractiveDatapoints?: number;
}

/** Each row's name as it is shown, by row index; `row.entity` stays the raw key (#676). */
function useEntityLabels(
  rows: ParallelCoordinatesRow[],
  entity: string,
): ReadonlyMap<number, string> {
  const { locale, dateOptions } = useChartLocale();
  return useMemo(() => {
    const data = rows.map((row) => row.datum);
    const options = dateOnlyX(data, entity) === "none" ? dateOptions : withoutTimeZone(dateOptions);
    const values = data.map((datum) => datum[entity]);
    const names = itemLabels(values, locale, options);
    return new Map(rows.map((row, i) => [row.index, names[i] as string]));
  }, [rows, entity, locale, dateOptions]);
}

/**
 * The default accessible name of a keyboard target (#269) — every axis's
 * label + its formatted value, in axis order, exactly what the mouse-hover
 * tooltip lists (`buildTooltipRows`). A parallel-coordinates target is an
 * ENTITY across N axes, not one scalar, so `ChartDatapointTarget.value` is
 * structurally `undefined` (see the target construction above) and the
 * shared generic default (`"<category>: <value>"`) would emit a dangling
 * separator with nothing after it. Built here (not a module-level pure
 * function like `defaultNetworkDatapointLabel`) because it needs the
 * resolved axes and the locale-bound formatters, which the label signature
 * does not carry — the same reason `SankeyChart`'s `threadDatapointLabel`
 * closes over local state (`sankey-chart.tsx:383-391`). Reuses
 * `makeValueFmt(locale, axis.format)` verbatim so a name never diverges from
 * the tooltip it stands in for.
 */
function useDefaultParallelDatapointLabel(
  rows: ParallelCoordinatesRow[],
  axes: ParallelCoordinatesAxis[],
  entity: string,
): ChartDatapointLabel {
  const { locale } = useChartLocale();
  const dimFormatters = useMemo(
    () => axes.map((axis) => makeValueFmt(locale, axis.format)),
    [axes, locale],
  );
  const tChart = useChartTranslate();
  const labels = useEntityLabels(rows, entity);
  // By index, never by name: two rows may share one.
  const rowByIndex = useMemo(() => new Map(rows.map((row) => [row.index, row])), [rows]);
  return useCallback(
    (point: Omit<ChartDatapoint, "source">) => {
      const head = labels.get(point.index) ?? String(point.category ?? "");
      const row = rowByIndex.get(point.index);
      if (!row) {
        return head;
      }
      const noValue = tChart("charts.chart.noValue");
      const dimParts = axes.map(
        (axis, i) => `${axis.label} ${axisValueText(row, axis, dimFormatters[i], noValue)}`,
      );
      return [head, ...dimParts].join(", ");
    },
    [axes, dimFormatters, labels, rowByIndex, tChart],
  );
}

function ParallelCoordinatesBody({
  onDatapointClick,
  copyValueOnActivate,
  datapointLabel,
  maxInteractiveDatapoints,
  ...plotProps
}: BodyProps) {
  const defaultDatapointLabel = useDefaultParallelDatapointLabel(
    plotProps.rows,
    plotProps.axes,
    plotProps.entity,
  );
  const core = <ParallelCoordinatesPlot {...plotProps} />;
  return (
    <AutoChartDatapointProvider
      copyValueOnActivate={copyValueOnActivate}
      datapointLabel={datapointLabel ?? defaultDatapointLabel}
      maxInteractiveDatapoints={maxInteractiveDatapoints}
      onDatapointClick={onDatapointClick}
    >
      {core}
    </AutoChartDatapointProvider>
  );
}

const ParallelCoordinatesChartUnscoped = forwardRef<HTMLDivElement, ParallelCoordinatesChartProps>(
  function ParallelCoordinatesChart(props, forwardedRef) {
    const {
      data,
      entity,
      dimensions,
      highlightKey,
      curve = "linear",
      showExtremes = false,
      palette,
      margin: marginProp,
      aspectRatio,
      plotHeight,
      status = DEFAULT_CHART_STATUS,
      empty,
      className,
      accessibleLabel,
      accessibleDescription,
      onDatapointClick,
      copyValueOnActivate = false,
      datapointLabel,
      maxInteractiveDatapoints,
    } = useResolvedChartProps(PARALLEL_COORDINATES_CHART, props);
    const tChart = useChartTranslate();
    const containerRef = useRef<HTMLDivElement | null>(null);
    const staticSize = useStaticPlotSize({
      aspectRatio,
      plotHeight,
      defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT,
    });
    const [measureRef, bounds] = useLayoutMeasure({ staticSize });
    const margin = { ...DEFAULT_MARGIN, ...marginProp };
    const {
      role,
      "aria-label": ariaLabel,
      "aria-describedby": ariaDescribedby,
      tabIndex,
      descId,
    } = useChartA11yContainerProps(accessibleLabel, accessibleDescription);

    const setContainerRef = mergeRefs(containerRef, measureRef, forwardedRef);

    const resolvedDimensions = useMemo(() => resolveParallelDimensions(dimensions), [dimensions]);
    const rows = useMemo(
      () => buildParallelRows(data, entity, resolvedDimensions),
      [data, entity, resolvedDimensions],
    );
    const axes = useMemo(
      () => buildParallelAxes(resolvedDimensions, rows),
      [resolvedDimensions, rows],
    );
    const heroEntity = useMemo(() => resolveHeroEntity(rows, highlightKey), [rows, highlightKey]);

    const width = bounds.width ?? 0;
    const height = bounds.height ?? 0;
    // Empty is a STATE of the chart region (ADR 0042 §4 chart-state): read from
    // the built rows, so it is true before the first measured frame too, and
    // when no row has a number on any axis.
    // `status: "loading"` wins over an empty result.
    const isEmpty = status !== "loading" && rows.length === 0;
    // Read as locals, never inline in the JSX below: a literal default inside
    // a `title={…}`/`aria-label={…}` expression trips the `microcopy` gate
    // (ADR 0017), which cannot see a fallback already resolved up here.
    const emptyTitle = empty?.title ?? tChart("charts.chart.emptyTitle");
    const emptyMessage = empty?.message ?? tChart("charts.chart.emptyMessage");

    return (
      <ChartPlotRoot
        plotBox={{ aspectRatio, plotHeight, defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT }}
        aria-describedby={ariaDescribedby}
        aria-label={ariaLabel}
        className={cn("relative w-full", className)}
        data-slot="parallel-coordinates-chart"
        ref={setContainerRef}
        role={role}
        style={{ touchAction: CHART_TOUCH_ACTION }}
        tabIndex={tabIndex}
      >
        <ChartA11yLabel descId={descId} description={accessibleDescription} />
        {status === "loading" ? (
          <>
            <Skeleton className="absolute inset-0 size-full" />
            <ChartLoadingLabel text={tChart("charts.chart.loading")} />
          </>
        ) : isEmpty ? (
          <div
            aria-live="polite"
            className="size-full"
            data-slot="parallel-coordinates-chart-empty"
            role="status"
          >
            <StatePanel
              actions={empty?.action}
              className="size-full gap-1 overflow-hidden py-2"
              description={emptyMessage}
              kind="empty"
              title={emptyTitle}
            />
          </div>
        ) : (
          width > 0 &&
          height > 0 && (
            <ParallelCoordinatesBody
              axes={axes}
              containerRef={containerRef}
              copyValueOnActivate={copyValueOnActivate}
              curve={curve}
              datapointLabel={datapointLabel}
              entity={entity}
              height={height}
              heroEntity={heroEntity}
              margin={margin}
              maxInteractiveDatapoints={maxInteractiveDatapoints}
              onDatapointClick={onDatapointClick}
              palette={palette}
              rows={rows}
              showExtremes={showExtremes}
              width={width}
            />
          )
        )}
      </ChartPlotRoot>
    );
  },
);

// RM-187: scopes this chart's `messages` overrides (the `messages` group) to
// its subtree — see `chart-messages.tsx`. Renders no DOM of its own.
/**
 * @dataShape many numeric dimensions compared across entities at once
 * @avoidWhen more than about 2 entities need per-entity detail — use small-multiple radar
 */
export const ParallelCoordinatesChart = forwardRef<HTMLDivElement, ParallelCoordinatesChartProps>(
  function ParallelCoordinatesChart({ messages, ...props }, ref) {
    return (
      <ChartMessagesScope messages={messages}>
        <ParallelCoordinatesChartUnscoped {...props} ref={ref} />
      </ChartMessagesScope>
    );
  },
);

ParallelCoordinatesChart.displayName = "ParallelCoordinatesChart";

export default ParallelCoordinatesChart;
