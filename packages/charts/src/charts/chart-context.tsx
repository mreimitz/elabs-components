"use client";

import type { AreaBandOf } from "./area-stacked";
import type { scaleBand, scaleLinear, scaleTime } from "@visx/scale";

type ScaleLinear<Output, _Input = number> = ReturnType<typeof scaleLinear<Output>>;
type ScaleTime<Output, _Input = Date | number> = ReturnType<typeof scaleTime<Output>>;
type ScaleBand<Domain extends { toString(): string }> = ReturnType<typeof scaleBand<Domain>>;

import type { Transition } from "motion/react";
import {
  Children,
  cloneElement,
  createContext,
  type Dispatch,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useContext,
  useMemo,
} from "react";
import type { ChartRevealOn } from "./animation";
import type { ChartPhase, ChartStatus } from "./chart-phase";
import type { ChartXScaleType } from "./x-scale-mode";
import { ChartHtmlLayerScope } from "./chart-html-layer";
import { DEFAULT_Y_AXIS_ID } from "./y-axis-scales";
import type { SeriesMarkerShape } from "./series-pattern";
import type { YDomain } from "./y-domain-utils";
import type { Margin } from "./chart-margin";
import { BarChartContext, type BarChartContextValue, useBarChartSlice } from "./bar-chart-context";
import { warnChartOnce } from "./chart-breakpoint";
import { getChartChildComponentName } from "./chart-defs";
import {
  ComposedChartContext,
  type ComposedChartContextValue,
  useComposedChartSlice,
} from "./composed-chart-context";
import type {
  LegendEntryMarker,
  LegendItemShape,
  LegendRowMarker,
} from "./legend/chart-legend-item";

// CSS variable references for theming
export const chartCssVars = {
  background: "var(--chart-background)",
  foreground: "var(--chart-foreground)",
  foregroundMuted: "var(--chart-foreground-muted)",
  label: "var(--chart-label)",
  linePrimary: "var(--chart-line-primary)",
  lineSecondary: "var(--chart-line-secondary)",
  crosshair: "var(--chart-crosshair)",
  grid: "var(--chart-grid)",
  indicatorColor: "var(--chart-indicator-color)",
  indicatorSecondaryColor: "var(--chart-indicator-secondary-color)",
  markerBackground: "var(--chart-marker-background)",
  markerBorder: "var(--chart-marker-border)",
  markerForeground: "var(--chart-marker-foreground)",
  badgeBackground: "var(--chart-marker-badge-background)",
  badgeForeground: "var(--chart-marker-badge-foreground)",
  segmentBackground: "var(--chart-segment-background)",
  segmentLine: "var(--chart-segment-line)",
  brushBorder: "var(--chart-brush-border)",
  /**
   * The sign pair (RM-186): the colour of a GAIN and of a LOSS, over the two
   * far arms of the diverging ramp — no token of its own. The two arms sit at
   * the same lightness, so the pair carries sign by hue alone: a mark needs a
   * second channel (DumbbellChart's arrowhead points the way; CandlestickChart
   * draws a rising body hollow and a falling one solid, with this pair or its
   * default one).
   */
  signPositive: "var(--chart-div-pos-2)",
  signNegative: "var(--chart-div-neg-2)",
};

/** Default scatter series colors from the chart palette (`--chart-1` … `--chart-12`). */
export const defaultScatterColors = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
  "var(--chart-9)",
  "var(--chart-10)",
  "var(--chart-11)",
  "var(--chart-12)",
] as const;

/**
 * The ORDERED chart ramps (RM-018), as `var()` references. Ordinal siblings of
 * `defaultScatterColors`: that answers *which series*, these answer *how much*.
 * Ramp DIRECTION is a property of the active theme's plot ground, so never
 * reverse one here — `--chart-seq-7` is "most intense" in every theme, whether
 * that renders darker (light ground) or lighter (dark ground).
 */
export const chartSequentialRamp = [
  "var(--chart-seq-1)",
  "var(--chart-seq-2)",
  "var(--chart-seq-3)",
  "var(--chart-seq-4)",
  "var(--chart-seq-5)",
  "var(--chart-seq-6)",
  "var(--chart-seq-7)",
] as const;

/** The neutral ladder — a categorical chart's fallback past six series. */
export const chartMonoRamp = [
  "var(--chart-mono-1)",
  "var(--chart-mono-2)",
  "var(--chart-mono-3)",
  "var(--chart-mono-4)",
  "var(--chart-mono-5)",
  "var(--chart-mono-6)",
  "var(--chart-mono-7)",
] as const;

/** Diverging, in ramp order: far-negative → neutral → far-positive. */
export const chartDivergingRamp = [
  "var(--chart-div-neg-2)",
  "var(--chart-div-neg-1)",
  "var(--chart-div-mid)",
  "var(--chart-div-pos-1)",
  "var(--chart-div-pos-2)",
] as const;

/** The single hero colour the `"accent"` palette draws over the mono ladder. */
export const chartAccentColor = "var(--chart-accent)";

/**
 * Which family of colours a chart container should draw with.
 *
 * - `categorical` — the twelve independent series colours. The default, and the
 *   only one that answers "which series". **Capped at six** (see
 *   `CATEGORICAL_SOFT_CAP`).
 * - `sequential` — the single-hue ordered ladder: heatmap, calendar, treemap,
 *   choropleth, anything where the number IS the colour.
 * - `diverging` — signed data around a meaningful zero: signed bars, a
 *   correlation matrix.
 * - `mono` — the neutral ladder on its own.
 * - `accent` — the "wire" look: the neutral ladder with ONE hero colour on top,
 *   for the series that is actually the point.
 */
export type ChartPalette = "categorical" | "sequential" | "diverging" | "mono" | "accent";

/**
 * Past this many categories, colour stops distinguishing anything: a reader
 * cannot hold seven-plus hues against a legend, and the twelve-colour ramp is
 * three hue FAMILIES, so series 7+ are near-neighbours of series 1-6 by
 * construction. `resolvePalette` therefore degrades to the neutral ladder rather
 * than handing back colours that only look like categories.
 */
export const CATEGORICAL_SOFT_CAP = 6;

/**
 * Pick `n` entries spread evenly across `ramp`, INCLUDING both ends — the first
 * entry is always the quietest step and the last always the most intense, which
 * is what makes two charts with different bucket counts read on the same scale.
 *
 * `n === 1` returns the MOST intense step, not the middle: one bucket means "the
 * value", and a lone pale cell reads as no data.
 *
 * `n` greater than the ramp length REPEATS steps (there is no interpolation —
 * these are `var()` references, not colours we can mix). That is a signal to
 * bucket the data to the ramp's length, not a licence to ask for 20 steps.
 */
function spread(ramp: readonly string[], n: number): string[] {
  if (n <= 0) return [];
  const last = ramp.length - 1;
  if (n === 1) return [ramp[last] as string];
  return Array.from({ length: n }, (_, i) => ramp[Math.round((i * last) / (n - 1))] as string);
}

/** Options for {@link resolvePalette}. */
export interface ResolvePaletteOptions {
  /**
   * Did the CALLER of the container actually pass `palette`, as opposed to the
   * container defaulting it? Only the container knows, so it has to say
   * (`explicit: props.palette !== undefined`).
   *
   * It matters for exactly one case: `"categorical"` past
   * {@link CATEGORICAL_SOFT_CAP}. Left to itself, that degrades to the neutral
   * ladder and warns — the right default, because nobody CHOSE nine colours,
   * the data had nine rows. Asked for deliberately, it is honoured in silence:
   * a soft cap that cannot be overridden is a wall, and the caller who typed the
   * word has already been told.
   */
  explicit?: boolean;
}

/**
 * Resolve a palette + series count into `n` CSS colour references.
 *
 * The ONE thing every chart container calls, so that "which colours" is a
 * token-level decision made once rather than a `defaultColors` array copied per
 * family. Returns `var(--chart-…)` strings — never literals — so the result
 * re-colours on a theme flip with no re-render.
 *
 * @param palette - the family to draw from; defaults to `"categorical"`.
 * @param n - how many colours are needed (one per series / bucket).
 * @param options - see {@link ResolvePaletteOptions}.
 */
export function resolvePalette(
  palette: ChartPalette = "categorical",
  n = 1,
  options: ResolvePaletteOptions = {},
): string[] {
  if (n <= 0) return [];
  switch (palette) {
    case "sequential":
      return spread(chartSequentialRamp, n);
    case "mono":
      return spread(chartMonoRamp, n);
    case "diverging":
      return spread(chartDivergingRamp, n);
    case "accent":
      // The hero first, then as much neutral ground as the rest of the series
      // need. One series means the hero alone.
      return [chartAccentColor, ...spread(chartMonoRamp, n - 1)];
    default: {
      if (n > CATEGORICAL_SOFT_CAP && !options.explicit) {
        // Keyed by `n` (not a fixed key), so a DIFFERENT series count still gets
        // its own warning — matching the pre-shared-helper `warnOnce`, which
        // keyed by the full (n-dependent) message.
        warnChartOnce(
          `palette-categorical-soft-cap:${n}`,
          `[brand-ui/charts] ${n} categorical series exceeds the ${CATEGORICAL_SOFT_CAP}-category ` +
            'cap, so the neutral ladder (palette="mono") is used instead. Group the tail into ' +
            'an "Other" series, or pass palette="categorical" explicitly to override.',
        );
        return spread(chartMonoRamp, n);
      }
      // Cycles past twelve. A chart drawing more than twelve categorical series
      // has already lost the plot; repeating is the honest failure.
      return Array.from(
        { length: n },
        (_, i) => defaultScatterColors[i % defaultScatterColors.length] as string,
      );
    }
  }
}

/**
 * Colour bars by ANOTHER column (RM-113) instead of by series. `scale`
 * picks the family: `"categorical"` (default) gives one hue per distinct
 * value, `"sequential"`/`"diverging"` bucket a numeric column into `steps`
 * ramp steps (default 5).
 */
export interface ChartColorBy {
  key: string;
  scale?: "categorical" | "sequential" | "diverging";
  steps?: number;
  /**
   * Categorical only: pin a category to a colour (`{ Before: "var(--chart-mono-1)" }`).
   * Categories left out keep their palette colour. Default: none pinned.
   */
  colors?: Readonly<Record<string, string>>;
}

/** One entry of a colour key: a category, or a numeric bucket `[from, to]`. */
export interface ChartColorKeyItem {
  key: string;
  color: string;
  /** Categorical: the category itself. Absent for a numeric bucket. */
  label?: string;
  from?: number;
  to?: number;
}

/** One entry of a colour key as a legend row: a category, or a formatted `from–to` bucket. */
export interface ChartColorLegendItem {
  label: string;
  color: string;
}

export interface ResolvedColorBy {
  /** The mark colour for a row; `undefined` when the row has no usable value. */
  colorOf: (row: Record<string, unknown>) => string | undefined;
  /** The colour key, one entry per category or bucket, in legend order. */
  items: ChartColorKeyItem[];
  /** The same key as ready-made legend rows (`Scatter`'s shape, RM-118). */
  legend: ChartColorLegendItem[];
}

/**
 * How {@link resolveColorBy} treats the three cases where its two former
 * copies disagreed (RM-186). Each is now a named choice the CALLER makes, so
 * one implementation serves both: the defaults are the public export's
 * behaviour (what `Scatter colorBy` has always done), and `BarChart` passes
 * {@link BAR_COLOR_BY_OPTIONS}.
 */
export interface ResolveColorByOptions {
  /**
   * Where a `"diverging"` scale's domain comes from. `"extent"` (default): the
   * data's own `[min, max]`. `"symmetric"`: `[-m, m]`, `m` the largest
   * absolute value, so the middle step always means "no change".
   */
  divergingDomain?: "extent" | "symmetric";
  /**
   * `"as-given"` (default): `steps` is used as passed. `"clamped"`: rounded to
   * a whole number and held to 2…7, the length of the longest ramp.
   */
  steps?: "as-given" | "clamped";
  /**
   * A numeric scale with nothing to spread. `"empty"` (default): no finite
   * value gives an empty key and `colorOf` always `undefined`, and a single
   * repeated value draws every row in the first step. `"unit"`: no finite value
   * falls back to the `0…1` domain (`-1…1` when symmetric) and a zero-width
   * domain widens by one, so the key is never empty.
   */
  degenerateDomain?: "empty" | "unit";
  /** Prints a bucket boundary in the key. Default: whole numbers bare, the rest to one decimal. */
  formatBoundary?: (value: number) => string;
}

/**
 * `BarChart colorBy`'s choices (RM-113): a diverging key centred on zero,
 * steps clamped to the ramp, and a key that never comes back empty.
 */
export const BAR_COLOR_BY_OPTIONS: Readonly<
  Required<Omit<ResolveColorByOptions, "formatBoundary">>
> = {
  divergingDomain: "symmetric",
  steps: "clamped",
  degenerateDomain: "unit",
};

const DEFAULT_COLOR_BY_STEPS = 5;

/** A bucket boundary as legend text: whole numbers bare, the rest to one decimal. */
function formatColorByBoundary(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/**
 * Resolve `colorBy` over the rows through {@link resolvePalette} — the one
 * place colours are chosen, so the categorical soft cap (six hues, then the
 * neutral ladder plus one dev warning) applies here exactly as it does to
 * series. The ONE implementation behind `BarChart colorBy` and
 * `Scatter colorBy` (RM-186); see {@link ResolveColorByOptions} for the three
 * choices a caller makes. `colorBy` unset resolves to an empty key.
 */
export function resolveColorBy(
  rows: readonly Record<string, unknown>[],
  colorBy: ChartColorBy | undefined,
  options: ResolveColorByOptions = {},
): ResolvedColorBy {
  if (!colorBy) {
    return { colorOf: () => undefined, items: [], legend: [] };
  }
  const { key, scale = "categorical" } = colorBy;
  if (scale === "categorical") {
    // Stable first-seen order — never sorted, so a re-render never reshuffles the key.
    const categories: string[] = [];
    for (const row of rows) {
      const raw = row[key];
      if (raw === undefined || raw === null) continue;
      const name = String(raw);
      if (!categories.includes(name)) categories.push(name);
    }
    const colors = resolvePalette("categorical", categories.length);
    const byName = new Map(
      categories.map((name, i) => [name, colorBy.colors?.[name] ?? (colors[i] as string)]),
    );
    return {
      colorOf: (row) => {
        const raw = row[key];
        return raw === undefined || raw === null ? undefined : byName.get(String(raw));
      },
      items: categories.map((name) => ({
        key: name,
        label: name,
        color: byName.get(name) as string,
      })),
      legend: categories.map((name) => ({
        label: name,
        color: byName.get(name) as string,
      })),
    };
  }

  const {
    divergingDomain = "extent",
    steps: stepsMode = "as-given",
    degenerateDomain = "empty",
    formatBoundary = formatColorByBoundary,
  } = options;
  const requestedSteps = colorBy.steps ?? DEFAULT_COLOR_BY_STEPS;
  const steps =
    stepsMode === "clamped" ? Math.max(2, Math.min(7, Math.round(requestedSteps))) : requestedSteps;
  const values = rows
    .map((row) => row[key])
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (values.length === 0 && degenerateDomain === "empty") {
    return { colorOf: () => undefined, items: [], legend: [] };
  }
  const colors = resolvePalette(scale, steps);
  let lo: number;
  let hi: number;
  if (scale === "diverging" && divergingDomain === "symmetric") {
    // Symmetric about zero, so the middle step is always "no change".
    const m = values.reduce((acc, v) => Math.max(acc, Math.abs(v)), 0);
    const half = m === 0 && degenerateDomain === "unit" ? 1 : m;
    lo = -half;
    hi = half;
  } else {
    lo = values.length > 0 ? Math.min(...values) : 0;
    hi = values.length > 0 ? Math.max(...values) : 1;
    if (hi === lo && degenerateDomain === "unit") hi = lo + 1;
  }
  const boundary = (i: number) => lo + ((hi - lo) * i) / steps;
  const bucketOf = (v: number) =>
    hi <= lo ? 0 : Math.min(steps - 1, Math.max(0, Math.floor(((v - lo) / (hi - lo)) * steps)));
  const items = colors.map((color, i) => ({
    key: `${key}-${i}`,
    color,
    from: boundary(i),
    to: boundary(i + 1),
  }));
  return {
    colorOf: (row) => {
      const v = row[key];
      return typeof v === "number" && Number.isFinite(v) ? colors[bucketOf(v)] : undefined;
    },
    items,
    legend: items.map((item) => ({
      label: `${formatBoundary(item.from)}–${formatBoundary(item.to)}`,
      color: item.color,
    })),
  };
}

/**
 * A signed family's gain / loss colours for `palette` (RM-186) — for a family
 * whose caller passed `palette`. `"diverging"` is the sign pair itself (its two
 * far arms, `chartCssVars.signPositive` / `signNegative`); every other palette
 * gives its first two colours, gain first.
 */
export function resolveSignPalette(palette: ChartPalette): {
  positive: string;
  negative: string;
} {
  if (palette === "diverging") {
    return {
      positive: chartCssVars.signPositive,
      negative: chartCssVars.signNegative,
    };
  }
  const [positive, negative] = resolvePalette(palette, 2, { explicit: true });
  return { positive: positive as string, negative: negative as string };
}

/** Which prop carries a series child's own colour, keyed by the child component's name. */
export type SeriesPaletteSlots = Readonly<Record<string, "fill" | "stroke">>;

function seriesSlotOf(child: ReactElement, slots: SeriesPaletteSlots): "fill" | "stroke" | null {
  const name = getChartChildComponentName(child);
  if (!name) return null;
  const slot = slots[name];
  if (!slot) return null;
  const props = child.props as {
    dataKey?: unknown;
    fill?: unknown;
    stroke?: unknown;
  };
  // A series that already carries a colour of its own is never touched
  // (`LiveLine`'s boolean `fill` is an area switch, not a colour).
  const hasColor = (value: unknown) => typeof value === "string" && value.length > 0;
  if (typeof props.dataKey !== "string" || hasColor(props.fill) || hasColor(props.stroke)) {
    return null;
  }
  return slot;
}

function countUncolouredSeries(children: ReactNode, slots: SeriesPaletteSlots): number {
  let n = 0;
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) {
      n += countUncolouredSeries((child.props as { children?: ReactNode }).children, slots);
    } else if (seriesSlotOf(child, slots)) {
      n += 1;
    }
  });
  return n;
}

/**
 * Colour a container's series children from `palette` (RM-186): every series
 * child named in `slots` that sets no `fill`/`stroke` of its own gets the next
 * colour of `resolvePalette(palette, n)` on its slot prop, in child order
 * (fragments included). `palette` unset returns `children` untouched, so a
 * family's own default (`--chart-line-primary` for Line / Area) stands.
 */
export function applySeriesPalette(
  children: ReactNode,
  palette: ChartPalette | undefined,
  slots: SeriesPaletteSlots,
): ReactNode {
  if (palette === undefined) return children;
  const n = countUncolouredSeries(children, slots);
  if (n === 0) return children;
  const colors = resolvePalette(palette, n, { explicit: true });
  let next = 0;
  const visit = (nodes: ReactNode): ReactNode =>
    Children.map(nodes, (child) => {
      if (!isValidElement(child)) return child;
      if (child.type === Fragment) {
        return cloneElement(
          child as ReactElement<{ children?: ReactNode }>,
          undefined,
          visit((child.props as { children?: ReactNode }).children),
        );
      }
      const slot = seriesSlotOf(child, slots);
      if (!slot) return child;
      const color = colors[next] as string;
      next += 1;
      return cloneElement(child as ReactElement<Record<string, unknown>>, {
        [slot]: color,
      });
    });
  return visit(children);
}

/**
 * One entry a chart exposes for its legend: a series, a colour-key category,
 * a comparison column, or an overlay. The chart only PUBLISHES these on its
 * context; rendering them is the legend's job. `key`, `label`, `color` and
 * `kind` are always set; `value` (shown only with `legend={{ values: true }}`),
 * `marker` and `pattern` may be omitted.
 */
export interface ChartLegendEntry extends LegendItemShape<
  "key" | "label" | "color" | "kind",
  "value" | "pattern" | "shape"
> {
  /**
   * Overlay / comparison glyph — how the legend swatch should be drawn.
   * `"hollow"`: a ring, not a fill — the container legend forwards it
   * straight through to the legend row's `marker`.
   */
  marker?: LegendEntryMarker;
}

// `Margin` moved to `./chart-margin` (RM-173) — a pure leaf, so the future
// `frame-size` prop group can reference it without pulling React into the
// definition layer. Re-exported here so every existing import keeps working.
export type { Margin } from "./chart-margin";

export interface TooltipData {
  /** The data point being hovered */
  point: Record<string, unknown>;
  /** Index in the data array */
  index: number;
  /** X position in pixels (relative to chart area) */
  x: number;
  /** Y positions for each line, keyed by dataKey */
  yPositions: Record<string, number>;
  /** X positions for each series (for grouped bars), keyed by dataKey */
  xPositions?: Record<string, number>;
}

export interface LineConfig {
  dataKey: string;
  /** Series display name (`name` on `Line`/`Area`, RM-110): legend and tooltip text. Default: `dataKey`. */
  name?: string;
  stroke: string;
  strokeWidth: number;
  /** Scale group id (the React chart library `yAxisId`). Default: `"left"`. */
  yAxisId?: string | number;
  /**
   * `false` for a series drawn at its own value beside a stacked area (a target
   * `Line` in an `AreaChart` with `offset`). Default: part of the stack, if any.
   */
  stacked?: boolean;
  /** The legend swatch of a series not drawn plain: `"hollow"` hatched bars, `"dashed"` a dashed line. */
  legendMarker?: LegendRowMarker;
  /** A point series' own marker shape: its legend swatch draws the same one. */
  shape?: SeriesMarkerShape;
}

/**
 * Hover/selection state — every field here changes on mouse movement.
 * Lives in its own context so cold consumers (Grid, YAxis, PatternArea, …)
 * can subscribe to the stable slice and skip re-rendering on every hover.
 */
export interface ChartHoverContextValue {
  // Tooltip state
  tooltipData: TooltipData | null;
  setTooltipData: Dispatch<SetStateAction<TooltipData | null>>;

  // Bar chart hover (optional - only present in BarChart)
  /** Index of currently hovered bar */
  hoveredBarIndex?: number | null;
  /** Setter for hovered bar index */
  setHoveredBarIndex?: (index: number | null) => void;

  // Candlestick hover (optional - only present in CandlestickChart)
  /** Index of currently hovered candle */
  hoveredCandleIndex?: number | null;
  /** Setter for hovered candle index */
  setHoveredCandleIndex?: (index: number | null) => void;
}

/**
 * The categorical (band) x-scale variant of the cartesian commons: set by a
 * chart whose x-axis is a band of categories (a bar layout), absent on a
 * time or linear x-axis. Shared layers — tooltip, gestures, grid,
 * annotations, analytics — branch on `barScale` being present.
 */
export interface ChartBandXScaleFields {
  /** Band scale for categorical x-axis (bar charts) */
  barScale?: ScaleBand<string>;
  /** Width of each bar band */
  bandWidth?: number;
  /** X accessor for bar charts (returns string instead of Date) */
  barXAccessor?: (d: Record<string, unknown>) => string;
  /** Bar chart orientation */
  orientation?: "vertical" | "horizontal";
  /** Whether bars are stacked */
  stacked?: boolean;
  /** Raw running totals (data index → dataKey), signs summed together. Bars draw from `stackExtents`. */
  stackOffsets?: Map<number, Map<string, number>>;
  /** Stack layout mode when stacked: `"stacked"`, `"percent"` (fraction space) or `"diverging"`. */
  stackMode?: "stacked" | "percent" | "diverging";
  /** Per-segment `[lo, hi]` value extents (data index → dataKey); set on every stacked `BarChart`. */
  stackExtents?: Map<number, Map<string, readonly [number, number]>>;
  /** `BarChart stackGap`: px cut out of each internal stack boundary. A `Bar`'s own `stackGap` wins. */
  stackGap?: number;
}

/**
 * Everything a cartesian chart publishes to its parts: the commons (data,
 * scales, dimensions, animation state), the band x-scale variant, and the
 * fields only `BarChart` or `ComposedChart` set — each of those unset
 * outside its family.
 */
export interface ChartContextValue
  extends
    ChartHoverContextValue,
    ChartBandXScaleFields,
    BarChartContextValue,
    ComposedChartContextValue {
  // Data
  data: Record<string, unknown>[];
  /** Decimated subset for SVG path rendering; equals `data` when no decimation is needed. */
  renderData: Record<string, unknown>[];

  // Scales
  xScale: ScaleTime<number, number>;
  /** Primary (left) y-scale — alias for `yScales[DEFAULT_Y_AXIS_ID]`. */
  yScale: ScaleLinear<number, number>;
  /** Per-axis y-scales keyed by `yAxisId`. */
  yScales: Record<string, ScaleLinear<number, number>>;
  /**
   * A stacked `AreaChart`'s bands, in the units of the y-scales (#664): anything
   * that marks a series' value sits on its band's top edge. Unset: not stacked.
   */
  areaBandOf?: AreaBandOf;

  // Dimensions
  width: number;
  height: number;
  innerWidth: number;
  innerHeight: number;
  margin: Margin;

  // Column width for spacing calculations
  columnWidth: number;

  // Container ref for portals
  containerRef: RefObject<HTMLDivElement | null>;

  // Line configurations (extracted from children)
  lines: LineConfig[];

  // Loading / lifecycle (LineChart status transitions)
  chartPhase: ChartPhase;
  chartStatus: ChartStatus;
  /** Centered label while `chartPhase` shows loading chrome. */
  loadingLabel?: string;
  /** Y-domain tween duration when transitioning loading ↔ ready (ms). */
  yDomainTweenDuration: number;
  /** Nice’d y-domains per axis from skeleton data (placeholder). */
  yDomainSkeletonByAxis: Record<string, YDomain>;
  /** Nice’d y-domains per axis from the current target data. */
  yDomainTargetByAxis: Record<string, YDomain>;

  // Animation state
  isLoaded: boolean;
  animationDuration: number;
  /** CSS easing for clip-reveal / line draw (cartesian charts). */
  animationEasing?: string;
  /** Motion enter transition (spring or tween) — drives clip reveal when spring. */
  enterTransition?: Transition;
  /** Increments when enter animation should replay. */
  revealEpoch?: number;
  /**
   * When the enter reveal is allowed to play (RM-020, forwarded on `LineChart`/
   * `AreaChart`/`BarChart`'s public props since #175). `"mount"` (default, unset behaves
   * the same) plays as soon as the chart renders — no change from today.
   * `"inView"` defers the first reveal until the chart scrolls into the
   * viewport; see `ChartRevealClip`'s `revealOn`/`viewportRef` props, which
   * `time-series-chart-shell.tsx` wires this through to. Published here so a
   * future per-series consumer (`Bar`, `Line`, …) can read the same decision
   * from context instead of threading another prop.
   */
  revealOn?: ChartRevealOn;
  /**
   * Clicking the chart body replays the enter reveal (RM-020). Default
   * `false`. Must never swallow a datapoint activation click — see
   * `ChartRevealClip`'s `shouldReplayOnClick`.
   */
  replayOnClick?: boolean;
  /**
   * The enter reveal is currently held by the in-view gate (`revealOn="inView"`
   * before the chart has scrolled into view; never under reduced motion).
   * Published by `BarChart` (#175) so each `Bar` renders at its pre-enter
   * state instead of growing off-screen. Unset/`false` everywhere else.
   */
  revealHeld?: boolean;
  /** Fired when a one-shot loading pulse (exit / enter) completes. */
  notifyLoadingPulseComplete?: () => void;

  // X accessor - how to get the x value from data points
  xAccessor: (d: Record<string, unknown>) => Date;

  /**
   * Projects a raw `xDataKey`-domain VALUE (not a row) onto the same
   * synthetic positional axis as `xAccessor` — for a reference mark keyed by
   * a domain value rather than a data row (`Grid`'s `highlightColumnValues`).
   * Optional: absent for shells (e.g. `ScatterChart`) that do not publish it;
   * a consumer falls back to treating the value as already Date-like.
   */
  xValueToPosition?: (raw: unknown) => Date;
  /** The inverse of `xValueToPosition` on a numeric (`linear`) x axis; absent in other modes. */
  xPositionToValue?: (position: Date) => number;
  /** The distinct raw x values in drawn order on a `band` x axis; absent in other modes. */
  xCategories?: readonly unknown[];

  /**
   * How the shell interpreted `xDataKey` (#352). `"time"` (or absent) is the
   * historical behaviour; `"band"`/`"linear"` mean `xAccessor` returns a
   * SYNTHETIC positional instant and the human-readable x value lives in
   * `dateLabels` — read labels from there, never by formatting `xAccessor(d)`.
   * See `x-scale-mode.ts`.
   */
  xScaleType?: ChartXScaleType;

  // Pre-computed date labels for ticker animation
  dateLabels: string[];

  /** Active brush zoom range — when set, axis ticks align to visible data rows. */
  xDomain?: [Date, Date];
  /** Full dataset length when brush zoom is enabled (for zoom vs full-range detection). */
  xDomainSlotCount?: number;

  /** Legend entries the chart exposes (series, colour key, comparison, overlays). */
  legendItems?: readonly ChartLegendEntry[];
}

/**
 * Stable slice of the chart context — everything that doesn't change on hover
 * (data, scales, dimensions, animation state, layout config). Consumers that
 * subscribe via `useChartStable()` skip re-renders on every mouse move.
 */
export type ChartStableContextValue = Omit<ChartContextValue, keyof ChartHoverContextValue>;

/**
 * What the raw stable context actually carries: the stable slice without the
 * Bar and Composed fields, which live in their own sub-contexts. Only
 * `useChartStable()` merges those back in; a direct reader of the raw context
 * can therefore not read one by mistake and get `undefined`.
 */
type ChartStableCommons = Omit<
  ChartStableContextValue,
  keyof BarChartContextValue | keyof ComposedChartContextValue
>;

const ChartStableContext = createContext<ChartStableCommons | null>(null);
const ChartHoverContext = createContext<ChartHoverContextValue | null>(null);

/**
 * Splits the merged `value` into a stable slice and a volatile hover slice,
 * publishing each to its own context. Each slice is memoized on its own
 * field identities, so changing `tooltipData` does not bust the stable
 * slice — consumers of `useChartStable()` skip re-renders on hover.
 */
export function ChartProvider({
  children,
  value,
}: {
  children: ReactNode;
  value: ChartContextValue;
}) {
  const stable = useMemo<ChartStableCommons>(
    () => ({
      data: value.data,
      renderData: value.renderData,
      xScale: value.xScale,
      yScale: value.yScale,
      yScales: value.yScales,
      areaBandOf: value.areaBandOf,
      width: value.width,
      height: value.height,
      innerWidth: value.innerWidth,
      innerHeight: value.innerHeight,
      margin: value.margin,
      columnWidth: value.columnWidth,
      containerRef: value.containerRef,
      lines: value.lines,
      chartPhase: value.chartPhase,
      chartStatus: value.chartStatus,
      loadingLabel: value.loadingLabel,
      yDomainTweenDuration: value.yDomainTweenDuration,
      yDomainSkeletonByAxis: value.yDomainSkeletonByAxis,
      yDomainTargetByAxis: value.yDomainTargetByAxis,
      isLoaded: value.isLoaded,
      animationDuration: value.animationDuration,
      animationEasing: value.animationEasing,
      enterTransition: value.enterTransition,
      revealEpoch: value.revealEpoch,
      revealOn: value.revealOn,
      replayOnClick: value.replayOnClick,
      revealHeld: value.revealHeld,
      notifyLoadingPulseComplete: value.notifyLoadingPulseComplete,
      xAccessor: value.xAccessor,
      xValueToPosition: value.xValueToPosition,
      xPositionToValue: value.xPositionToValue,
      xCategories: value.xCategories,
      xScaleType: value.xScaleType,
      dateLabels: value.dateLabels,
      xDomain: value.xDomain,
      xDomainSlotCount: value.xDomainSlotCount,
      barScale: value.barScale,
      bandWidth: value.bandWidth,
      barXAccessor: value.barXAccessor,
      orientation: value.orientation,
      stacked: value.stacked,
      stackOffsets: value.stackOffsets,
      stackMode: value.stackMode,
      stackExtents: value.stackExtents,
      stackGap: value.stackGap,
      legendItems: value.legendItems,
    }),
    [
      value.data,
      value.renderData,
      value.xScale,
      value.yScale,
      value.yScales,
      value.areaBandOf,
      value.width,
      value.height,
      value.innerWidth,
      value.innerHeight,
      value.margin,
      value.columnWidth,
      value.containerRef,
      value.lines,
      value.chartPhase,
      value.chartStatus,
      value.loadingLabel,
      value.yDomainTweenDuration,
      value.yDomainSkeletonByAxis,
      value.yDomainTargetByAxis,
      value.isLoaded,
      value.animationDuration,
      value.animationEasing,
      value.enterTransition,
      value.revealEpoch,
      value.revealOn,
      value.replayOnClick,
      value.revealHeld,
      value.notifyLoadingPulseComplete,
      value.xAccessor,
      value.xValueToPosition,
      value.xPositionToValue,
      value.xCategories,
      value.xScaleType,
      value.dateLabels,
      value.xDomain,
      value.xDomainSlotCount,
      value.barScale,
      value.bandWidth,
      value.barXAccessor,
      value.orientation,
      value.stacked,
      value.stackOffsets,
      value.stackMode,
      value.stackExtents,
      value.stackGap,
      value.legendItems,
    ],
  );

  const hover = useMemo<ChartHoverContextValue>(
    () => ({
      tooltipData: value.tooltipData,
      setTooltipData: value.setTooltipData,
      hoveredBarIndex: value.hoveredBarIndex,
      setHoveredBarIndex: value.setHoveredBarIndex,
      hoveredCandleIndex: value.hoveredCandleIndex,
      setHoveredCandleIndex: value.setHoveredCandleIndex,
    }),
    [
      value.tooltipData,
      value.setTooltipData,
      value.hoveredBarIndex,
      value.setHoveredBarIndex,
      value.hoveredCandleIndex,
      value.setHoveredCandleIndex,
    ],
  );

  // The family-only fields ride in their own sub-contexts, outside the commons.
  const bar = useBarChartSlice(value);
  const composed = useComposedChartSlice(value);

  return (
    <ChartStableContext.Provider value={stable}>
      <ChartHoverContext.Provider value={hover}>
        <BarChartContext.Provider value={bar}>
          <ComposedChartContext.Provider value={composed}>
            <ChartHtmlLayerScope>{children}</ChartHtmlLayerScope>
          </ComposedChartContext.Provider>
        </BarChartContext.Provider>
      </ChartHoverContext.Provider>
    </ChartStableContext.Provider>
  );
}

/**
 * Stable slice — data, scales, dimensions, animation state, layout config.
 * Subscribers skip re-renders on hover (the hover slice lives in a separate
 * context). Prefer this in cold consumers like axes, grid, pattern fills.
 */
export function useChartStable(): ChartStableContextValue {
  const commons = useContext(ChartStableContext);
  const bar = useContext(BarChartContext);
  const composed = useContext(ComposedChartContext);
  // The family fields are read back onto the one stable value, so a caller
  // sees the same fields it always has; identity changes only when one of
  // the three slices does.
  const context = useMemo<ChartStableContextValue | null>(
    () => (commons ? { ...commons, ...bar, ...composed } : null),
    [commons, bar, composed],
  );
  if (!context) {
    throw new Error(
      "useChartStable must be used within a ChartProvider. " +
        "Make sure your component is wrapped in <LineChart>, <AreaChart>, <BarChart>, or <ComposedChart>.",
    );
  }
  return context;
}

/** Y-scale for a series axis (`yAxisId` on Line / Area / YAxis). */
export function useYScale(yAxisId?: string | number): ScaleLinear<number, number> {
  const { yScales, yScale } = useChartStable();
  const id = yAxisId == null || yAxisId === "" ? DEFAULT_Y_AXIS_ID : String(yAxisId);
  return yScales[id] ?? yScale;
}

/**
 * Hover slice — tooltipData, hovered bar / candle indices.
 * Subscribers re-render on every mouse move. Use only when the component
 * actually reads hover state.
 */
export function useChartHover(): ChartHoverContextValue {
  const context = useContext(ChartHoverContext);
  if (!context) {
    throw new Error(
      "useChartHover must be used within a ChartProvider. " +
        "Make sure your component is wrapped in <LineChart>, <AreaChart>, <BarChart>, or <ComposedChart>.",
    );
  }
  return context;
}

/**
 * Merged stable + hover context. Convenient for components that need both,
 * but re-renders on every hover (because hover changes). Prefer
 * `useChartStable()` or `useChartHover()` for hot consumers that only need
 * one slice.
 */
export function useChart(): ChartContextValue {
  const stable = useChartStable();
  const hover = useChartHover();
  // Identity changes on every hover (hover is the volatile slice) — that's
  // fine for consumers using this merged hook; they explicitly opted in to
  // re-rendering on hover. It stays the same object while neither slice changes.
  return useMemo(() => ({ ...stable, ...hover }), [stable, hover]);
}

export default ChartStableContext;

/**
 * The container's `palette` (RM-186), for the marks deep in a family's tree
 * that pick a colour themselves (Sankey nodes and links, Choropleth features).
 * `undefined` — no provider, or the caller passed none — means "the family's
 * own default".
 */
const ChartPaletteContext = createContext<ChartPalette | undefined>(undefined);

/** Provides a container's `palette` to its marks; see {@link useChartPalette}. */
export const ChartPaletteProvider = ChartPaletteContext.Provider;

/** The nearest container's `palette`, or `undefined` for the family's own default. */
export function useChartPalette(): ChartPalette | undefined {
  return useContext(ChartPaletteContext);
}
