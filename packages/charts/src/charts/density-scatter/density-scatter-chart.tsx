"use client";

/**
 * density-scatter-chart.tsx — `DensityScatterChart`: a point plot for
 * 10⁵–10⁶ rows with zones on the axes and a zoom-dependent level of detail.
 *
 * ## The model
 *
 * Every point is always drawn as a dot. Its colour is the density around it
 * (light where sparse, deep where dense — lightness on the class hue, never a
 * second hue), and dots are slightly translucent, so at full zoom-out 10⁵ of
 * them fuse into a solid gradient shape and zooming in spreads the same dots
 * apart. There is nothing to switch between; the transition is continuous by
 * construction. Density is measured by binning in SCREEN pixels (`bin.ts`), so
 * the level of detail follows the zoom for free.
 *
 * ## Layers (bottom → top)
 *
 * 1. `bg` canvas — plot ground, a faint density underlay (opacity-capped so it
 *    never reads as a blur; it fades on its own as zoom thins the cells).
 * 2. points canvas — WebGL point sprites (`points-renderer.ts`), Canvas-2D
 *    fallback. Positions upload once; one byte per point per frame.
 * 3. SVG overlay — grid, zone outlines, the committed selection shapes and
 *    the live gesture. `pointer-events: none`; crisp and themed.
 * 4. HTML — axis ticks/titles, the zone tags (real buttons), keyboard range
 *    sliders in the gutters, the tooltip, the live region.
 *
 * ## Accessibility (the canvas contract, RM-046)
 *
 * Pixels are invisible to AT, so the chart states what they convey: an auto
 * summary (`accessibleDescription` default) with the point count, both extents
 * and the zone shares; a polite live region for selection changes; real
 * `<button>` zone tags; `role="slider"` thumbs for the axis ranges (the
 * keyboard path to the same intersection a pointer reaches by dragging the
 * axis gutters). The lasso is a pointer gesture; its result is reachable by
 * keyboard through the two ranges.
 *
 * ## Selection (ADR 0040)
 *
 * The intersection selection (`selection.ts`) is the chart's own state,
 * controlled or uncontrolled. Every committed gesture ALSO emits one
 * `ChartSelectionIntent` (range / lasso / click-on-zone) with the modifier
 * mode, so a host engine can take over. Gestures mount only with
 * `selectionGestures`; the DOM is otherwise byte-identical.
 */

import {
  forwardRef,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useChartLocale } from "../chart-locale";
import { useLayoutMeasure } from "../layout-size";
import { cn, mergeRefs, useControllableState } from "@elabs-ai/components-ui";
import { resolveTokenColor } from "@elabs-ai/components-tokens";
import { CHART_HAIRLINE_WIDTH } from "../../chart-hairline";
import { ChartA11yLabel, useChartA11yContainerProps } from "../chart-a11y";
import { ChartMessagesScope } from "../chart-messages";
import type { ChartMessages } from "../props/messages";
import {
  ChartPlotRoot,
  type ChartPlotHeight,
  DEFAULT_CHART_PLOT_HEIGHT,
  type Responsive,
  warnChartOnce,
  useStaticPlotSize,
} from "../chart-breakpoint";
import { useChartInteractionPolicy } from "../chart-config-context";
import { ChartZoomControls } from "../gestures/chart-zoom-controls";
import { DensityMinimap } from "./density-minimap";
import { CHART_ZOOM_STEP } from "../gestures/use-window-zoom";
import {
  type ChartLegendEntry,
  type ChartPalette,
  type Margin,
  resolvePalette,
} from "../chart-context";
import { ChartLoadingPlot } from "../chart-loading-plot";
import { resolveChartMargin } from "../chart-margin";
import type { ChartStatus } from "../chart-phase";
import { CHART_TOUCH_ACTION } from "../gestures/touch-action";
import { type ContainerLegendProp, useContainerLegend } from "../legend/use-container-legend";
import { legendWantsValues } from "../legend/legend-values";
import type { ChartStateGroupProps } from "../props/chart-state";
import type { FrameSizeGroupProps } from "../props/frame-size";
import type {
  ChartSelectionGesture,
  ChartSelectionIntent,
  ChartSelectionMode,
} from "../selection/types";
import { resolveMode } from "../selection/gesture-machine";
import type { RangeAxisModel, RangeBand } from "../selection/range-select";
import { RangeThumbs } from "../selection/range-thumbs";
import { ChartTooltipBox, ChartTooltipContent, type TooltipRow } from "../tooltip";
import type { ChartTooltipRect } from "../tooltip/tooltip-box";
import { useContainerSelection } from "../selection/container-selection";
import type { ChartSelectionToolMode } from "../selection/use-selection-session";
import { DENSITY_SCATTER_CHART } from "../../definitions/density-scatter-chart.definition";
import { useResolvedChartProps } from "../use-resolved-chart-props";
import type { ResolvedProps } from "@elabs-ai/components-ui/definition";
import {
  type BinGrid,
  binPoints,
  cellAt,
  cellDensity,
  createBinGrid,
  densityLevels,
  dominantClass,
  smoothField,
} from "./bin";
import { columnExtent, toDensityColumns } from "./columns";
import {
  type ColorRamp,
  createPointsRenderer,
  mixRgb,
  parseRgb,
  type PointsRenderer,
  type Rgb,
  rgbString,
} from "./points-renderer";
import { countSelected, resolveSelection, toggleZoneConstraint, withConstraint } from "./selection";
import {
  DENSITY_MAX_CLASSES,
  DENSITY_OUTSIDE_ID,
  type DensityAxisOptions,
  type DensityOverlayContext,
  type DensityColorBy,
  type DensityOutsideZone,
  type DensityPlotBox,
  type DensityPointDescription,
  type DensityPoints,
  type DensityScatterData,
  type DensityScatterSelection,
  type DensityShapeBy,
  type DensityView,
  type DensityZone,
} from "./types";
import { fixedColorCodes, resolveShapeClasses } from "./shapes";
import { useDensityView } from "./use-density-view";
import { classifyZones, clipPolyline, countClasses, zoneOutline } from "./zones";
import {
  type DensityStatLine,
  resolveStatLines,
  statDash,
  statName,
  type ResolvedStatLine,
} from "./stat-lines";
import { getNumberFormat } from "../chart-formatters";
import { CHART_DASH } from "../chart-stroke";
import { tickTargetForWidth } from "../tick-targets";

// ── Props ───────────────────────────────────────────────────────────────────

/**
 * The chart's own words — the word-bag keys of `messages` (RM-191: they moved there from
 * `labels`, unchanged).
 */
export interface DensityScatterLabels {
  /**
   * Axis-gutter hint and slider group name. Default "Along x".
   *
   * @deprecated The range thumbs render on the shared `RangeThumbs` widget
   * now (RM-185) and no longer read this by default — they use the package's
   * `charts.selection.rangeStart`/`rangeEnd` messages. Setting `xRange`,
   * `yRange`, `from` or `to` still composes the thumbs' old names (kept for
   * one minor for backward-compat); unset, the shared strings apply. Removed
   * in 7.0.0.
   */
  xRange?: string;
  /** @deprecated See {@link DensityScatterLabels.xRange}. */
  yRange?: string;
  /** @deprecated See {@link DensityScatterLabels.xRange}. */
  from?: string;
  /** @deprecated See {@link DensityScatterLabels.xRange}. */
  to?: string;
  /** Tooltip heading for a dense cell. `{n}` is the count. */
  cluster?: string;
  point?: string;
  /** The tooltip row for the mean of the value column. */
  mean?: string;
  /** Live-region template: `{selected}` and `{total}`. */
  selected?: string;
  /** Zone tag accessible name: `{zone}`. */
  selectZone?: string;
  clearSelection?: string;
  resetView?: string;
  /** Legend label for the outside class. */
  outside?: string;
  notSelected?: string;
  /** Statistic names on reference lines (`statLines`). */
  average?: string;
  median?: string;
}

const DEFAULT_LABELS: Required<DensityScatterLabels> = {
  xRange: "x range",
  yRange: "y range",
  from: "from",
  to: "to",
  cluster: "Cluster · {n} points",
  point: "Point",
  mean: "mean",
  selected: "{selected} of {total} points selected",
  selectZone: "Select zone {zone}",
  clearSelection: "Clear selection",
  resetView: "Reset view",
  outside: "Outside",
  notSelected: "not selected",
  average: "Average",
  median: "Median",
};

export interface DensityFrameStats {
  /** Points inside the window (not hidden). */
  visible: number;
  /** Visible AND selected. */
  selected: number;
  /** Max raw count in one cell. */
  maxPerCell: number;
  /** Bin + upload time, ms. */
  ms: number;
  renderer: PointsRenderer["kind"];
  /** Interaction level of detail this frame used (1 = every point). */
  stride: number;
}

export interface DensityScatterChartProps
  extends
    Omit<HTMLAttributes<HTMLDivElement>, "onSelect" | "onSelectionChange">,
    FrameSizeGroupProps,
    Pick<ChartStateGroupProps, "status"> {
  /** Columnar (preferred past ~50k) or rows. */
  data: DensityScatterData;
  /** Row key for x when `data` is rows. Default `"x"`. Also the intent `field` for x ranges. */
  xDataKey?: string;
  /**
   * Row key for x when `data` is rows. Also the intent `field` for x ranges.
   *
   * @deprecated Since 6.0.0, use `xDataKey`. Removed in 7.0.0.
   */
  xKey?: string;
  /** Row key for y when `data` is rows. Default `"y"`. */
  yDataKey?: string;
  /**
   * Row key for y when `data` is rows.
   *
   * @deprecated Since 6.0.0, use `yDataKey`. Removed in 7.0.0.
   */
  yKey?: string;
  /** Row keys lifted as numeric columns (rows input only). */
  valueKeys?: readonly string[];
  /** Row keys lifted as categorical columns (rows input only). */
  categoryKeys?: readonly string[];
  /** Zones on the axes, inner → outer. */
  zones?: readonly DensityZone[];
  /** Label/colour for points matching no zone. */
  outside?: DensityOutsideZone;
  /** What colours the dots. Default `{ kind: "zone" }` (or `"density"` without zones). */
  colorBy?: DensityColorBy;
  /**
   * Dot glyph per value of a category column (`DENSITY_SHAPES`).
   * Independent of `colorBy` — shape by one column, colour by zone or another
   * column. Unset: every dot is a circle. When the legend colours by the SAME
   * column, its swatches take the glyphs; a host that colours by something
   * else draws its own shape key from `dealShapes(labels, shapeBy)`.
   */
  shapeBy?: DensityShapeBy;
  /**
   * The value column whose cell mean the tooltip reports (a `colorBy: value`
   * uses its own key). Unset: no mean row.
   */
  valueKey?: string;
  /** Bin size in CSS px. Default 5. Smaller = finer colour field, more cells. */
  cellSize?: number;
  /**
   * Underlay threshold (points per cell) — a faint body under dense areas.
   * `0` turns it off. Default 4.
   */
  underlay?: number;
  /** Dot radius in CSS px at the home view; grows slightly with zoom. Default 1.35. */
  pointRadius?: number;
  /**
   * Wheel zoom + drag pan. Default `true`. Off, whatever this says, under a
   * host policy with `active: false` (`ChartConfigProvider` `interactions`).
   */
  zoom?: boolean;
  /** The full-data window. Default: the data extent padded 3%. */
  domain?: Partial<DensityView>;
  view?: DensityView;
  defaultView?: DensityView;
  onViewChange?: (view: DensityView) => void;
  selection?: DensityScatterSelection;
  defaultSelection?: DensityScatterSelection;
  onSelectionChange?: (selection: DensityScatterSelection) => void;
  /**
   * Gestures to enable (ADR 0040). `"range"`: drag on an axis gutter (one
   * axis), or — with the toolbar's Range tool — a drag in the plot that sets
   * the x AND the y range at once; keyboard: `role="slider"` thumbs in each
   * gutter. `"lasso"`: the toolbar's Lasso tool, freehand in the plot. The
   * toolbar (`ChartSelectionToolbar`: Pointer / Range / Lasso) mounts above
   * the plot, or in `ChartFrame`'s action slot when framed. Unset: no gesture
   * layer, no toolbar, DOM byte-identical.
   */
  selectionGestures?: readonly ChartSelectionGesture[];
  /** Fires one intent per committed gesture. */
  onSelectionIntent?: (intent: ChartSelectionIntent) => void;
  /** Field name carried in x-range intents. Default `xDataKey`. */
  selectionField?: string;
  /** Y-range intents carry this field. Default `yDataKey`. */
  selectionFieldY?: string;
  /** `"auto"` (default): the toolbar shows when gestures are listed; `"none"` hides it. */
  selectionToolbar?: "auto" | "none";
  /**
   * Container legend (RM-118). `true` → `{ interactive: "toggle" }`.
   * `{ values: true }` prints each entry's point count (per zone, category or
   * the one density/value class).
   */
  legend?: ContainerLegendProp;
  /** Axis titles. */
  xLabel?: ReactNode;
  yLabel?: ReactNode;
  formatX?: (value: number) => string;
  formatY?: (value: number) => string;
  /**
   * Per-axis presentation. `labels: false` drops the tick labels (grid lines
   * stay); `tickSpacing` is the target distance between ticks and grid lines
   * in CSS px (default 90 on x, 60 on y).
   */
  xAxis?: DensityAxisOptions;
  yAxis?: DensityAxisOptions;
  /**
   * The overview in the plot's bottom-right corner while zoomed: every point
   * at the home window plus the current window as a frame; drag in it to pan.
   * Default `true` (shown only when zoom is on and the plot is large enough).
   */
  minimap?: boolean;
  /**
   * Where the + / − / reset buttons sit while zoomed. `"top-end"` (default)
   * or `"bottom-end"` — stacked above the minimap, clear of host chrome that
   * overlays the top-right corner (e.g. an embedding app's object menu).
   */
  zoomControlsPlacement?: "top-end" | "bottom-end";
  /**
   * Per-point size: a `data` value column. Dots scale by area between
   * `sizeRange[0]` and `sizeRange[1]` (CSS px radii, default `[1.2, 6]`).
   */
  sizeKey?: string;
  sizeRange?: [number, number];
  /** Multiplies the dots' opacity (0–1). Default `1`. */
  pointOpacity?: number;
  /**
   * The lightest a lone dot is drawn, 0–1 along its class ramp (background →
   * class colour). Raise it to keep sparse dots — the outside class above all —
   * clearly visible; `1` draws every dot in its full class colour. Default `0.32`.
   */
  densityFloor?: number;
  /**
   * The active selection tool, controlled — for a host that renders its own
   * tool switch (e.g. a BI host's selection toolbar). Unset: the toolbar owns it.
   */
  selectionTool?: ChartSelectionToolMode;
  /**
   * A click (no drag) on a dot: the nearest visible point within its radius,
   * by row index. Lets a host select that row's category.
   */
  onPointClick?: (index: number, event: ReactPointerEvent<HTMLDivElement>) => void;
  /**
   * A click (no drag) on the plot that hits no dot — e.g. a BI host opening
   * its selection session (and toolbar) the way a native chart does.
   */
  onBackgroundClick?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  /**
   * Extra tooltip content for one hovered dot: a title (e.g. the row's
   * dimension value) and rows appended after the coordinates.
   */
  describePoint?: (index: number) => DensityPointDescription | undefined;
  /**
   * Keep the committed lasso outline drawn while its constraint is active
   * (default `true`). `false`: the dimmed / highlighted dots alone show it.
   */
  showLassoShape?: boolean;
  formatValue?: (value: number) => string;
  plotHeight?: Responsive<ChartPlotHeight>;
  aspectRatio?: string;
  /** Space around the plot: one number for every side, or per side. */
  margin?: number | Partial<Margin>;
  accessibleLabel?: string;
  accessibleDescription?: string;
  /**
   * This chart's own words (the `messages` group, RM-191): the word-bag keys of
   * `DensityScatterLabels` (tooltip headings, zone and selection names, the live-region
   * template), and overrides of the catalogue's `charts.*` keys the shared parts it renders
   * print (legend, loading text), for this chart only. The two key sets never collide: a
   * catalogue key always starts with `charts.`.
   */
  messages?: DensityScatterLabels & ChartMessages;
  /**
   * @deprecated Use `messages` — the same object, the same keys (RM-191, ADR 0042 A.1). Still
   * read until 7.0.0, with one development warning; when both are set, `messages` wins.
   */
  labels?: DensityScatterLabels;
  /** Per-frame statistics (stories, diagnostics). */
  onFrame?: (stats: DensityFrameStats) => void;
  /** Force the Canvas-2D path (tests, screenshots). */
  renderer?: "webgl" | "canvas2d";
  /**
   * In-plot zone tags (named buttons that select a zone). Default `true`.
   */
  zoneTags?: boolean;
  /**
   * Average / median / standard-deviation reference lines, over all points or
   * one per colour class (zone or category). Per-class lines take their
   * class's outline colour and run across that class's points; overall lines
   * take `--chart-foreground`. Each statistic has its own dash, every line is
   * tagged in the plot, and all of them are restated in the accessible
   * description. Hidden classes get no line.
   */
  statLines?: readonly DensityStatLine[];
  /**
   * A host layer drawn over the plot (above the zone outlines, below the
   * tooltip) — e.g. an editor for the zones. It receives the current window,
   * the plot box and both projections; it re-renders on every view change.
   * Pointer events reach the chart unless the layer handles them itself.
   */
  renderOverlay?: (context: DensityOverlayContext) => ReactNode;
  /** Hidden classes, controlled. Keys are zone ids / category labels. */
  hiddenKeys?: ReadonlySet<string>;
  onHiddenKeysChange?: (keys: ReadonlySet<string>) => void;
  /**
   * A click on a legend entry, handed to the host instead of the chart's own
   * behaviour. With `legend={{ toggleControl: "checkbox" }}` the checkboxes
   * still hide and show classes, so an entry click is free for, say, a BI
   * engine's own selection. Unset, an entry click toggles the class (or, in
   * checkbox mode, selects its zone).
   */
  onLegendItemClick?: (key: string, event: ReactMouseEvent | ReactKeyboardEvent) => void;
  /**
   * Loading vs ready (RM-185). `"loading"` shows a skeleton in the plot box the
   * chart will fill, with one polite status message, until the data is ready.
   * Default: `"ready"`.
   */
  status?: ChartStatus;
}

const DEFAULT_MARGIN: Margin = { top: 12, right: 12, bottom: 40, left: 56 };
const DEFAULT_ZONE_TOKENS = [
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--chart-6",
  "--chart-7",
  "--chart-8",
  "--chart-9",
  "--chart-10",
  "--chart-11",
  "--chart-12",
];
const OUTSIDE_TOKEN = "--chart-mono-4";
const DENSITY_TOKEN = "--chart-mono-7";
const SEQ_LO_TOKEN = "--chart-seq-1";
const SEQ_HI_TOKEN = "--chart-seq-7";
const CLUSTER_TOOLTIP_FROM = 4;
/** The two bounds of an axis range, in drag order: stable keys for their edge lines. */
const RANGE_EDGES = ["start", "end"] as const;
/** DensityMinimap's default size. */
const MINIMAP_W = 132;
const MINIMAP_H = 88;
const MAX_CATEGORY_CLASSES = 12;
const EMPTY_KEYS: ReadonlySet<string> = new Set();

/**
 * The default per-value format — grouped integers from 1,000, two decimals
 * under 1, otherwise at most one decimal. RM-187: bound to the
 * `LocaleProvider` locale (it was a module-level host-locale `Intl`), with
 * the en-US output unchanged: no grouping below 1,000, `-0` prints as `0`.
 */
function makeDefaultFormat(locale: string): (v: number) => string {
  const whole = getNumberFormat(locale, { maximumFractionDigits: 0 });
  const small = getNumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  });
  const mid = getNumberFormat(locale, { maximumFractionDigits: 1, useGrouping: false });
  return (v: number) => {
    if (Math.abs(v) >= 1000) return whole.format(Math.round(v));
    if (Math.abs(v) < 1 && v !== 0) return small.format(v);
    const rounded = Math.round(v * 10) / 10;
    return mid.format(Object.is(rounded, -0) ? 0 : rounded);
  };
}

/**
 * The default format for a TICK SET (#250): the per-value rule above decided
 * once for the whole set, so an axis never prints "0.50" beside "1.5". Every
 * finite, non-zero tick at or above 1,000 → grouped integers; any under 1 →
 * two decimals for all; otherwise at most one decimal, grouped.
 */
function makeDefaultSetFormat(locale: string, values: readonly number[]): (v: number) => string {
  const members = values.filter((v) => Number.isFinite(v) && v !== 0).map(Math.abs);
  const fmt =
    members.length > 0 && members.every((v) => v >= 1000)
      ? getNumberFormat(locale, { maximumFractionDigits: 0 })
      : members.some((v) => v < 1)
        ? getNumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : getNumberFormat(locale, { maximumFractionDigits: 1 });
  return (v: number) => fmt.format(Object.is(v, -0) ? 0 : v);
}

function tokenName(color: string): string | null {
  const m = /^var\(\s*(--[\w-]+)\s*\)$/.exec(color.trim());
  if (m) return m[1]!;
  if (color.trim().startsWith("--")) return color.trim();
  return null;
}

function niceStep(span: number, target: number): number {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

// One shared 2D context measures axis-label widths in the chart's own font.
let labelCtx: CanvasRenderingContext2D | null | undefined;
function measureLabel(text: string, el: Element | null): number {
  if (labelCtx === undefined) {
    labelCtx =
      typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  }
  if (!labelCtx) return text.length * 6.5;
  const cs = el && typeof getComputedStyle === "function" ? getComputedStyle(el) : null;
  const size = cs?.getPropertyValue("--text-meta").trim() || "12px";
  labelCtx.font = `${/px$/.test(size) ? size : "12px"} ${cs?.fontFamily || "sans-serif"}`;
  // tabular-nums widens digits slightly over the proportional measure; a
  // context that cannot measure (no fonts, a test stub) falls back to an estimate.
  const w = labelCtx.measureText(text).width;
  return w > 0 ? w * 1.06 : text.length * 6.5;
}

/** Tick count for a span of `px` at a target spacing (dense spacing may exceed `max`). */
function tickCount(px: number, spacing: number, max: number): number {
  const cap = spacing < 60 ? Math.max(max, 16) : max;
  return Math.max(3, Math.min(cap, Math.round(px / Math.max(20, spacing))));
}

function ticks(lo: number, hi: number, count: number): number[] {
  const step = niceStep(hi - lo, count);
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
    out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

// RM-185 (F22): a thin adapter over the shared gesture machine's `resolveMode`
// (`../selection/gesture-machine`) — DensityScatter's own selection has no
// `selectionConfirm` prop, so `confirm` stays its "immediate" default and this
// resolves byte-identically to the private reducer it replaces.
function modeFor(event: {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): ChartSelectionMode {
  return resolveMode({ ctrlOrMeta: event.ctrlKey || event.metaKey, shift: event.shiftKey });
}

// ── Component ───────────────────────────────────────────────────────────────

/** The props `DensityScatterChart` hands its body: old names mapped, defaults filled. */
type ResolvedDensityScatterChartProps = ResolvedProps<
  DensityScatterChartProps,
  typeof DENSITY_SCATTER_CHART
>;

/** The chart itself, under its `messages` scope; `DensityScatterChart` below resolves its props. */
const DensityScatterChartBody = forwardRef<HTMLDivElement, ResolvedDensityScatterChartProps>(
  function DensityScatterChartBody(resolvedProps, forwardedRef) {
    // RM-185: every default comes from the definition (`DENSITY_SCATTER_CHART`);
    // `formatX`/`formatY`/`formatValue` keep their own inline default — a
    // function value, not modeled by the (pure, serializable) definition.
    const {
      data,
      xDataKey,
      yDataKey,
      valueKeys,
      categoryKeys,
      zones,
      outside,
      colorBy,
      shapeBy,
      valueKey,
      cellSize,
      underlay,
      pointRadius,
      zoom,
      domain,
      view: viewProp,
      defaultView,
      onViewChange,
      selection: selectionProp,
      defaultSelection,
      onSelectionChange,
      selectionGestures,
      onSelectionIntent,
      selectionField,
      selectionFieldY,
      selectionToolbar,
      legend,
      xLabel,
      yLabel,
      formatX: formatXProp,
      formatY: formatYProp,
      xAxis,
      yAxis,
      minimap,
      zoomControlsPlacement,
      sizeKey,
      sizeRange,
      pointOpacity,
      densityFloor,
      selectionTool,
      onPointClick,
      onBackgroundClick,
      describePoint,
      showLassoShape,
      formatValue: formatValueProp,
      plotHeight,
      aspectRatio,
      margin: marginProp,
      accessibleLabel,
      accessibleDescription,
      messages: labelsProp,
      onFrame,
      renderer: rendererPref,
      hiddenKeys: hiddenKeysProp,
      onHiddenKeysChange,
      onLegendItemClick,
      zoneTags: showZoneTags,
      statLines,
      renderOverlay,
      status,
      className,
      style,
      palette,
      ...props
    } = resolvedProps;
    // RM-187: the default formats read the LocaleProvider locale.
    const { locale } = useChartLocale();
    const defaultFormat = useMemo(() => makeDefaultFormat(locale), [locale]);
    const nf = useMemo(() => getNumberFormat(locale), [locale]);
    const formatX = formatXProp ?? defaultFormat;
    const formatY = formatYProp ?? defaultFormat;
    const formatValue = formatValueProp ?? defaultFormat;
    const labels = { ...DEFAULT_LABELS, ...labelsProp };
    // RM-185 review fix3: `messages.xRange`/`yRange`/`from`/`to` are `@deprecated`
    // (the range thumbs now default to the shared `charts.selection.range*`
    // strings) but still compose the thumbs' old names when a caller set any
    // of them, so a caller that localised these keeps working.
    (["xRange", "yRange", "from", "to"] as const).forEach((key) => {
      if (labelsProp?.[key] === undefined) return;
      warnChartOnce(
        `DensityScatterChart.messages.${key}`,
        `[DensityScatterChart] \`${key}\` in \`messages\` (or \`labels\`) is deprecated: the ` +
          `range thumbs now default to the shared "Range start/end, {axis}" wording. ` +
          `\`${key}\` still composes the thumbs' old name for one minor; removed in 7.0.0.`,
      );
    });
    const customRangeLabels =
      labelsProp?.xRange !== undefined ||
      labelsProp?.yRange !== undefined ||
      labelsProp?.from !== undefined ||
      labelsProp?.to !== undefined;
    const [sizeMin, sizeMax] = sizeRange;
    const margin = resolveChartMargin(marginProp, DEFAULT_MARGIN);
    // The sides the caller pinned (a single number pins all four): an unpinned
    // left / right / bottom gutter fits its labels (see "Auto gutters" below).
    const marginPinned = (side: keyof Margin) =>
      marginProp !== undefined &&
      (typeof marginProp === "number" || marginProp[side] !== undefined);
    const hasZones = zones.length > 0;
    // Keyed by value, not identity: an inline `colorBy={{ … }}` must not re-upload the points.
    const colorByKey = JSON.stringify(colorBy ?? null);
    const resolvedColorBy = useMemo<DensityColorBy>(
      () =>
        (JSON.parse(colorByKey) as DensityColorBy | null) ??
        (hasZones ? { kind: "zone" } : { kind: "density" }),
      [colorByKey, hasZones],
    );
    // Keyed by value too: an inline `shapeBy={{ … }}` must not re-upload the glyph bytes.
    const shapeByKey = JSON.stringify(shapeBy ?? null);
    const resolvedShapeBy = useMemo<DensityShapeBy | undefined>(
      () => (JSON.parse(shapeByKey) as DensityShapeBy | null) ?? undefined,
      [shapeByKey],
    );

    // ── Data → typed arrays (once per identity) ─────────────────────────────
    const warnedRef = useRef(false);
    const points = useMemo<DensityPoints>(
      () =>
        toDensityColumns(data, {
          // `toDensityColumns`'s own options keep their `xKey`/`yKey` names (RM-196 leaves
          // `columns.ts` alone) — mapped from the container's `xDataKey`/`yDataKey` props.
          xKey: xDataKey,
          yKey: yDataKey,
          valueKeys: [
            ...(valueKeys ?? []),
            ...(valueKey ? [valueKey] : []),
            ...(resolvedColorBy.kind === "value" ? [resolvedColorBy.key] : []),
          ],
          categoryKeys: [
            ...(categoryKeys ?? []),
            ...(resolvedColorBy.kind === "category" ? [resolvedColorBy.key] : []),
            ...(resolvedShapeBy ? [resolvedShapeBy.key] : []),
          ],
          warn: (message) => {
            if (!warnedRef.current && process.env.NODE_ENV !== "production") {
              warnedRef.current = true;
              console.warn(message);
            }
          },
        }),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- key lists are read once per data identity
      [data, xDataKey, yDataKey],
    );
    const positions = useMemo(() => {
      const out = new Float32Array(points.n * 2);
      for (let i = 0; i < points.n; i++) {
        out[i * 2] = points.x[i]!;
        out[i * 2 + 1] = points.y[i]!;
      }
      return out;
    }, [points]);

    const zoneOrder = useMemo(() => zones.map((z) => z.id), [zones]);
    const zoneCls = useMemo(() => classifyZones(points, zones), [points, zones]);
    const zoneCounts = useMemo(
      () => countClasses(zoneCls, zones.length + 1),
      [zoneCls, zones.length],
    );

    // What the renderer paints by: the class array + the legend classes.
    const basePaint = useMemo(() => {
      if (resolvedColorBy.kind === "zone" && zones.length) {
        return {
          cls: zoneCls,
          classes: [
            ...zones.map((z) => ({ key: z.id, label: z.label, color: z.color })),
            {
              key: DENSITY_OUTSIDE_ID,
              label: outside?.label ?? labels.outside,
              color: outside?.color ?? `var(${OUTSIDE_TOKEN})`,
            },
          ],
          tMin: 0.32,
        };
      }
      if (resolvedColorBy.kind === "category") {
        const cat = points.categories[resolvedColorBy.key];
        if (cat) {
          const n = Math.min(cat.labels.length, MAX_CATEGORY_CLASSES);
          const cls = new Uint8Array(points.n);
          for (let i = 0; i < points.n; i++) cls[i] = Math.min(cat.codes[i]!, n);
          // Palette — RM-186: a caller's palette through `resolvePalette`; unset keeps
          // the twelve series tokens.
          const paletteColors =
            palette === undefined ? null : resolvePalette(palette, n, { explicit: true });
          // `colorBy.colors` pins a value to a colour: the class takes that ink
          // instead of the ramp slot its first-seen position would give it, so a
          // host can keep a value's colour across data changes.
          const pinned = resolvedColorBy.colors;
          const classes = cat.labels.slice(0, n).map((label, k) => ({
            key: label,
            label,
            color: pinned?.[label] ?? paletteColors?.[k] ?? `var(${DEFAULT_ZONE_TOKENS[k % 12]})`,
          }));
          if (cat.labels.length > n)
            classes.push({ key: "__other", label: "Other", color: `var(${OUTSIDE_TOKEN})` });
          return { cls, classes, tMin: 0.32 };
        }
      }
      if (resolvedColorBy.kind === "value") {
        return {
          cls: new Uint8Array(points.n),
          classes: [{ key: "__value", label: resolvedColorBy.key, color: `var(${SEQ_HI_TOKEN})` }],
          tMin: 0,
        };
      }
      return {
        cls: new Uint8Array(points.n),
        classes: [{ key: "__density", label: "Density", color: `var(${DENSITY_TOKEN})` }],
        tMin: 0.32,
      };
    }, [resolvedColorBy, zones, zoneCls, points, outside, labels.outside, palette]);
    // Fixed colours (`shapeBy.colors`) beat every colouring: a value of the shape
    // column paints its own ink. Same column as a category colouring → recolour
    // that class; otherwise each fixed colour is a class of its own, appended
    // while the renderer has class slots left.
    const paint = useMemo(() => {
      const fixed = fixedColorCodes(points, resolvedShapeBy);
      if (!fixed.length || !resolvedShapeBy) return basePaint;
      const cat = points.categories[resolvedShapeBy.key]!;
      if (resolvedColorBy.kind === "category" && resolvedColorBy.key === resolvedShapeBy.key) {
        const classes = basePaint.classes.map((c, k) => {
          const hit = fixed.find(([code]) => code === k && k < cat.labels.length);
          return hit ? { ...c, color: hit[1] } : c;
        });
        return { ...basePaint, classes };
      }
      const classes = [...basePaint.classes];
      const cls = new Uint8Array(basePaint.cls);
      const byCode = new Map<number, number>();
      for (const [code, color] of fixed) {
        if (classes.length >= DENSITY_MAX_CLASSES) break;
        byCode.set(code, classes.length);
        classes.push({ key: `__fixed:${cat.labels[code]}`, label: cat.labels[code]!, color });
      }
      if (!byCode.size) return basePaint;
      for (let i = 0; i < points.n; i++) {
        const k = byCode.get(cat.codes[i]!);
        if (k !== undefined) cls[i] = k;
      }
      return { ...basePaint, cls, classes };
    }, [basePaint, points, resolvedShapeBy, resolvedColorBy]);
    const isValueMode = resolvedColorBy.kind === "value";
    const valueColumn = isValueMode
      ? points.values[resolvedColorBy.key]
      : valueKey
        ? points.values[valueKey]
        : undefined;
    const valueDomain = useMemo<[number, number]>(() => {
      if (resolvedColorBy.kind === "value" && resolvedColorBy.domain) return resolvedColorBy.domain;
      return (valueColumn && columnExtent(valueColumn)) ?? [0, 1];
    }, [resolvedColorBy, valueColumn]);
    /** Static levels for value colouring (never per frame). */
    const valueLevels = useMemo(() => {
      if (!isValueMode || !valueColumn) return null;
      const out = new Uint8Array(points.n);
      const [lo, hi] = valueDomain;
      const f = 255 / Math.max(hi - lo, Number.EPSILON);
      for (let i = 0; i < points.n; i++)
        out[i] = Math.min(255, Math.max(0, (valueColumn[i]! - lo) * f)) | 0;
      return out;
    }, [isValueMode, valueColumn, points.n, valueDomain]);
    /** Size bytes by area (sqrt), `null` without a size column. */
    const sizeColumn = sizeKey ? points.values[sizeKey] : undefined;
    const sizeLevels = useMemo(() => {
      if (!sizeColumn) return null;
      const ext = columnExtent(sizeColumn);
      if (!ext) return null;
      const lo = Math.max(0, ext[0]);
      const span = Math.max(Math.sqrt(Math.max(ext[1], 0)) - Math.sqrt(lo), Number.EPSILON);
      const out = new Uint8Array(points.n);
      for (let i = 0; i < points.n; i++) {
        const v = sizeColumn[i]!;
        out[i] = Number.isFinite(v)
          ? Math.min(255, Math.max(0, ((Math.sqrt(Math.max(v, 0)) - Math.sqrt(lo)) / span) * 255)) |
            0
          : 0;
      }
      return out;
    }, [sizeColumn, points.n]);

    /** One glyph byte per point (`shapeBy`), `null` = circles. */
    const shapeClasses = useMemo(
      () => resolveShapeClasses(points, resolvedShapeBy),
      [points, resolvedShapeBy],
    );

    // ── Home window ─────────────────────────────────────────────────────────
    // Keyed by value: an inline `domain={{ … }}` must not rebuild the window each render.
    const domainKey = JSON.stringify(domain ?? null);
    const home = useMemo<DensityView>(() => {
      const domain = JSON.parse(domainKey) as Partial<DensityView> | null;
      const ex = columnExtent(points.x) ?? [0, 1];
      const ey = columnExtent(points.y) ?? [0, 1];
      const padX = (ex[1] - ex[0] || 1) * 0.03;
      const padY = (ey[1] - ey[0] || 1) * 0.03;
      return {
        x0: domain?.x0 ?? ex[0] - padX,
        x1: domain?.x1 ?? ex[1] + padX,
        y0: domain?.y0 ?? ey[0] - padY,
        y1: domain?.y1 ?? ey[1] + padY,
      };
    }, [points, domainKey]);
    const viewApi = useDensityView({ home, view: viewProp, defaultView, onViewChange });
    const { view } = viewApi;

    // ── Selection state ─────────────────────────────────────────────────────
    const [selectionState, setSelection] = useControllableState<DensityScatterSelection>(
      selectionProp,
      defaultSelection ?? {},
      onSelectionChange,
    );
    const selection: DensityScatterSelection | undefined = selectionState;
    // A FRESH byte array per selection change: identity is what tells the frame
    // (and the GPU upload) that the selection moved — never an in-place mutation.
    const { selectedBytes, hasSel } = useMemo(() => {
      const out = new Uint8Array(points.n);
      const has = resolveSelection(points, zoneCls, zoneOrder, selection, out);
      return { selectedBytes: out, hasSel: has };
    }, [points, zoneCls, zoneOrder, selection]);

    // ── Hidden classes (legend toggles) ─────────────────────────────────────
    const [hiddenKeys, setHidden] = useControllableState<ReadonlySet<string>>(
      hiddenKeysProp,
      EMPTY_KEYS,
      onHiddenKeysChange,
    );
    const hiddenFlags = useMemo(
      () => paint.classes.map((c) => hiddenKeys.has(c.key)),
      [paint.classes, hiddenKeys],
    );

    // ── Reference lines (average / median / σ, overall or per class) ───────
    const resolvedStatLines = useMemo<ResolvedStatLine[]>(
      () =>
        statLines?.length
          ? resolveStatLines({
              points,
              cls: paint.cls,
              classCount: paint.classes.length,
              hidden: hiddenFlags,
              lines: statLines,
            })
          : [],
      [statLines, points, paint, hiddenFlags],
    );

    // ── Layout ──────────────────────────────────────────────────────────────
    const rootRef = useRef<HTMLDivElement | null>(null);
    const plotBox = { aspectRatio, plotHeight, defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT };
    const staticSize = useStaticPlotSize(plotBox);
    const [measureRef, bounds] = useLayoutMeasure({ staticSize });
    const width = Math.round(bounds.width);
    const height = Math.round(bounds.height);
    // Auto gutters: unless the host pins `margin.left` / `margin.right`, the
    // left gutter grows to the widest y tick label (plus the rotated y title)
    // and the right one to half the last x label, so long formatted numbers
    // are never clipped and the y title never sits on the tick labels.
    // Without tick labels (or without a title) the bottom gutter shrinks.
    const autoBottom = !marginPinned("bottom")
      ? Math.max(8, (xAxis?.labels !== false ? 20 : 0) + (xLabel ? 20 : 4))
      : margin.bottom;
    const plotH = Math.max(0, height - margin.top - autoBottom);
    // Measured with the same set format the y tick labels render with (RM-187).
    const yTickValues =
      plotH > 0 ? ticks(view.y0, view.y1, tickCount(plotH, yAxis?.tickSpacing ?? 60, 8)) : [];
    const yTickTexts = yTickValues.map(formatYProp ?? makeDefaultSetFormat(locale, yTickValues));
    const yLabelsOn = yAxis?.labels !== false;
    const xLabelsOn = xAxis?.labels !== false;
    const fitLeft = !marginPinned("left")
      ? Math.max(
          yLabel ? 28 : 12,
          (yLabelsOn && yTickTexts.length
            ? Math.ceil(Math.max(...yTickTexts.map((t) => measureLabel(t, rootRef.current)))) + 8
            : 0) + (yLabel ? 24 : 6),
        )
      : margin.left;
    const fitRight =
      !marginPinned("right") && width > 0 && xLabelsOn
        ? Math.max(margin.right, Math.ceil(measureLabel(formatX(view.x1), rootRef.current) / 2) + 4)
        : margin.right;
    // Steady gutters: fitted widths snap up to 8 px steps, and while zoomed they
    // only ever grow — label widths change on every frame of a zoom or pan, and
    // a plot box that followed them would shake (and every overlay with it).
    // Back at the home window (or on a resize) they fit exactly again.
    const snap8 = (v: number) => Math.ceil(v / 8) * 8;
    const gutterKey = `${width}|${height}|${home.x0}|${home.x1}|${home.y0}|${home.y1}|${yLabelsOn}|${xLabelsOn}|${Boolean(yLabel)}`;
    const gutterRef = useRef({ key: "", left: 0, right: 0 });
    let autoLeft = marginPinned("left") ? fitLeft : snap8(fitLeft);
    let autoRight = marginPinned("right") ? fitRight : snap8(fitRight);
    if (viewApi.isZoomed && gutterRef.current.key === gutterKey) {
      autoLeft = Math.max(autoLeft, gutterRef.current.left);
      autoRight = Math.max(autoRight, gutterRef.current.right);
    }
    gutterRef.current = { key: gutterKey, left: autoLeft, right: autoRight };
    const box = useMemo<DensityPlotBox>(
      () => ({
        left: autoLeft,
        top: margin.top,
        width: Math.max(0, width - autoLeft - autoRight),
        height: Math.max(0, height - margin.top - autoBottom),
      }),
      [width, height, autoLeft, autoRight, margin.top, autoBottom],
    );
    const setRootRef = useMemo(
      () => mergeRefs(rootRef, measureRef, forwardedRef),
      [forwardedRef, measureRef],
    );

    // ── Colours (resolved from tokens, re-read on theme change) ─────────────
    const [themeTick, setThemeTick] = useState(0);
    useEffect(() => {
      if (typeof document === "undefined") return;
      const observer = new MutationObserver(() => setThemeTick((t) => t + 1));
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "class", "style"],
      });
      const mq =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(prefers-color-scheme: dark)")
          : null;
      const onChange = () => setThemeTick((t) => t + 1);
      mq?.addEventListener?.("change", onChange);
      return () => {
        observer.disconnect();
        mq?.removeEventListener?.("change", onChange);
      };
    }, []);
    const probeRef = useRef<CanvasRenderingContext2D | null | undefined>(undefined);
    const resolveRgb = useCallback((color: string, fallback: Rgb): Rgb => {
      const el = rootRef.current;
      const name = tokenName(color);
      const css = name ? resolveTokenColor(name, { el: el ?? undefined, fallback: "" }) : color;
      // No computed value (jsdom, a detached root): the fallback, without a
      // canvas probe a `var()` string could never satisfy anyway.
      if (!css) return fallback;
      if (probeRef.current === undefined) {
        try {
          probeRef.current = document.createElement("canvas").getContext("2d");
        } catch {
          probeRef.current = null;
        }
      }
      return parseRgb(css || color, probeRef.current) ?? fallback;
    }, []);
    const colors = useMemo(() => {
      // Ground first: every ramp's sparse end is the class hue pulled toward it.
      const ground = resolveRgb(`var(--chart-background)`, [255, 255, 255]);
      const ramps: ColorRamp[] = paint.classes.map((c) => {
        const hi = resolveRgb(c.color, [64, 64, 64]);
        return { lo: mixRgb(hi, ground, 0.72), hi };
      });
      if (isValueMode) {
        const lo = resolveRgb(`var(${SEQ_LO_TOKEN})`, [220, 235, 240]);
        const hi = resolveRgb(`var(${SEQ_HI_TOKEN})`, [10, 90, 110]);
        ramps[0] = { lo, hi };
      }
      const outlines = paint.classes.map((c) => rgbString(resolveRgb(c.color, [64, 64, 64])));
      return { ground, ramps, outlines };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- themeTick forces a re-read
    }, [paint.classes, isValueMode, resolveRgb, themeTick, width]);

    // ── Renderer + bins ─────────────────────────────────────────────────────
    const bgRef = useRef<HTMLCanvasElement | null>(null);
    const ptsRef = useRef<HTMLCanvasElement | null>(null);
    const rendererRef = useRef<PointsRenderer | null>(null);
    const gridRef = useRef<BinGrid | null>(null);
    const levelsRef = useRef<Uint8Array>(new Uint8Array(0));
    const offRef = useRef<HTMLCanvasElement | null>(null);
    const [rendererKind, setRendererKind] = useState<PointsRenderer["kind"]>("none");
    // The renderer is bound to one <canvas> ELEMENT. The plot subtree can remount
    // (a container legend or selection wrapper appearing re-parents it), so the
    // canvas is tracked as state and every renderer gets a generation number that
    // re-uploads points/selection and re-sizes the backing stores.
    const [ptsCanvas, setPtsCanvas] = useState<HTMLCanvasElement | null>(null);
    const [rendererGen, setRendererGen] = useState(0);
    const setPtsRef = useCallback((node: HTMLCanvasElement | null) => {
      ptsRef.current = node;
      setPtsCanvas(node);
    }, []);
    const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;

    useEffect(() => {
      const canvas = ptsCanvas;
      if (!canvas) return;
      const r = createPointsRenderer(canvas, rendererPref);
      rendererRef.current = r;
      setRendererKind(r.kind);
      setRendererGen((g) => g + 1);
      return () => {
        r.dispose();
        if (rendererRef.current === r) rendererRef.current = null;
      };
    }, [rendererPref, ptsCanvas]);

    useEffect(() => {
      rendererRef.current?.setPoints(positions, paint.cls);
      levelsRef.current = new Uint8Array(points.n);
      if (valueLevels) rendererRef.current?.setLevels(valueLevels);
      rendererRef.current?.setSizes(sizeLevels);
      rendererRef.current?.setShapes(shapeClasses?.shapes ?? null);
    }, [positions, paint.cls, points.n, valueLevels, sizeLevels, shapeClasses, rendererGen]);

    useEffect(() => {
      rendererRef.current?.setSelected(selectedBytes);
    }, [selectedBytes, rendererGen]);

    const [frameStats, setFrameStats] = useState<DensityFrameStats | null>(null);
    const onFrameRef = useRef(onFrame);
    onFrameRef.current = onFrame;

    // ── Interaction level of detail ─────────────────────────────────────────
    // While a gesture is live (wheel, pan, zoom buttons, minimap) a frame that
    // overran its budget makes the next one visit every `stride`-th point only
    // (bin pass, and the Canvas-2D raster); the stride halves again as frames
    // get cheap. 180 ms after the last gesture a full-detail frame is drawn.
    // Machines without a GPU (the Canvas-2D path) are where this matters: a
    // million-point pan stays fluid instead of freezing per frame.
    const lodRef = useRef({
      stride: 1,
      interactingUntil: 0,
      refine: 0 as ReturnType<typeof setTimeout> | 0,
    });
    const drawRef = useRef<() => void>(() => undefined);
    const markInteracting = useCallback(() => {
      lodRef.current.interactingUntil = performance.now() + 160;
    }, []);
    const LOD_BUDGET_MS = 16;
    const LOD_MAX_STRIDE = 32;

    // The frame. Everything it reads is a ref or a memoised value.
    const draw = useCallback(() => {
      const bg = bgRef.current;
      const r = rendererRef.current;
      if (!bg || !r || box.width <= 0 || box.height <= 0) return;
      const t0 = performance.now();
      const lod = lodRef.current;
      const interacting = t0 < lod.interactingUntil;
      const stride = interacting ? lod.stride : 1;
      const grid = createBinGrid(box, cellSize, paint.classes.length, gridRef.current ?? undefined);
      gridRef.current = grid;
      const input = {
        x: points.x,
        y: points.y,
        n: points.n,
        cls: paint.cls,
        hidden: hiddenFlags,
        selected: hasSel ? selectedBytes : null,
        value: valueColumn,
        view,
        box,
        stride,
      };
      binPoints(grid, input);
      smoothField(grid);
      if (!isValueMode) {
        densityLevels(grid, input, levelsRef.current);
        r.setLevels(levelsRef.current);
      }

      // Background: ground + underlay.
      const ctx = bg.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        if (underlay > 0 && grid.smoothMax > 0) {
          const off = (offRef.current ??= document.createElement("canvas"));
          off.width = grid.cols;
          off.height = grid.rows;
          const octx = off.getContext("2d");
          // A 2D stub without ImageData (jsdom) simply skips the underlay.
          const img =
            octx && typeof octx.createImageData === "function"
              ? octx.createImageData(grid.cols, grid.rows)
              : null;
          if (octx && img && img.data) {
            const d = img.data;
            const cells = grid.cols * grid.rows;
            const threshold = underlay * 0.5;
            for (let idx = 0; idx < cells; idx++) {
              const s = grid.smooth[idx]!;
              if (s < threshold) continue;
              const dens = cellDensity(grid, idx);
              let ramp: ColorRamp;
              let t: number;
              if (isValueMode && valueColumn) {
                ramp = colors.ramps[0]!;
                const c = grid.counts[idx]!;
                const mean = c ? grid.sums[idx]! / c : valueDomain[0];
                t = Math.min(
                  1,
                  Math.max(
                    0,
                    (mean - valueDomain[0]) /
                      Math.max(valueDomain[1] - valueDomain[0], Number.EPSILON),
                  ),
                );
              } else {
                ramp = colors.ramps[dominantClass(grid, idx)] ?? colors.ramps[0]!;
                t = 0.45 + 0.55 * dens;
              }
              const a = Math.min(1, (s - threshold) / underlay);
              const o = idx * 4;
              d[o] = ramp.lo[0] + (ramp.hi[0] - ramp.lo[0]) * t;
              d[o + 1] = ramp.lo[1] + (ramp.hi[1] - ramp.lo[1]) * t;
              d[o + 2] = ramp.lo[2] + (ramp.hi[2] - ramp.lo[2]) * t;
              d[o + 3] = 255 * 0.28 * a * dens;
            }
            octx.putImageData(img, 0, 0);
            ctx.save();
            ctx.beginPath();
            ctx.rect(box.left, box.top, box.width, box.height);
            ctx.clip();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(off, box.left, box.top, grid.cols * cellSize, grid.rows * cellSize);
            ctx.restore();
          }
        }
      }

      const zoomK = Math.log2((home.x1 - home.x0) / (view.x1 - view.x0));
      const grow = Math.min(pointRadius * 1.4, Math.max(0, 0.32 * zoomK));
      const radius = sizeLevels ? sizeMin + grow : pointRadius + grow;
      const radiusMax = sizeLevels ? sizeMax + grow : radius;
      const alpha =
        (grid.visible > 120_000 ? 0.6 : grid.visible > 40_000 ? 0.72 : 0.86) *
        Math.min(1, Math.max(0.05, pointOpacity));
      r.draw({
        view,
        box,
        width,
        height,
        dpr,
        radius,
        radiusMax,
        alpha,
        ramps: colors.ramps,
        hidden: hiddenFlags,
        hasSelection: hasSel,
        tMin:
          paint.tMin > 0 && densityFloor !== undefined
            ? Math.min(1, Math.max(0, densityFloor))
            : paint.tMin,
        stride,
      });
      const ms = performance.now() - t0;
      // Adapt the stride for the NEXT interactive frame from this one's cost,
      // and book a full-detail frame once the gesture has settled.
      if (interacting) {
        // Proportional: aim the next frame at the budget from this one's cost.
        const w =
          typeof window !== "undefined"
            ? (window as Window & { __qhdsLodMax?: unknown })
            : undefined;
        const override = Number(w?.__qhdsLodMax);
        const maxStride =
          Number.isFinite(override) && override >= 1 ? Math.floor(override) : LOD_MAX_STRIDE;
        lod.stride = Math.min(maxStride, Math.max(1, Math.round((stride * ms) / LOD_BUDGET_MS)));
      }
      if (stride > 1) {
        if (lod.refine) clearTimeout(lod.refine);
        lod.refine = setTimeout(() => {
          lod.refine = 0;
          if (performance.now() >= lod.interactingUntil)
            requestAnimationFrame(() => drawRef.current());
        }, 180);
      }
      const stats: DensityFrameStats = {
        visible: grid.visible,
        selected: grid.selected,
        maxPerCell: grid.max,
        ms,
        renderer: r.kind,
        stride,
      };
      onFrameRef.current?.(stats);
      setFrameStats((prev) =>
        prev && prev.visible === stats.visible && prev.selected === stats.selected ? prev : stats,
      );
    }, [
      box,
      cellSize,
      paint,
      points,
      hiddenFlags,
      hasSel,
      selectedBytes,
      valueColumn,
      view,
      isValueMode,
      dpr,
      width,
      height,
      underlay,
      colors,
      valueDomain,
      home,
      pointRadius,
      sizeLevels,
      sizeMin,
      sizeMax,
      pointOpacity,
      densityFloor,
    ]);

    drawRef.current = draw;

    // Size the backing stores, then draw (one rAF per change burst).
    const rafRef = useRef(0);
    useEffect(() => {
      for (const c of [bgRef.current, ptsRef.current]) {
        if (!c) continue;
        const w = Math.round(width * dpr);
        const h = Math.round(height * dpr);
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
      }
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(draw);
      return () => cancelAnimationFrame(rafRef.current);
    }, [draw, width, height, dpr, rendererGen]);

    // ── Gestures + the selection session (RM-145 toolbar) ───────────────────
    // RM-167: pan / wheel zoom / reset are the host's `active` layer; a
    // selection gesture needs `active` (the drag) AND `select` (the commit);
    // a zone tag, a modified legend click and Esc commit, so they need `select`.
    const { active: activeLayer, select: selectLayer } = useChartInteractionPolicy();
    const zoomOn = zoom && activeLayer;
    const showMinimap = Boolean(
      zoomOn && minimap && viewApi.isZoomed && box.width >= 260 && box.height >= 170,
    );
    const gestures = new Set(activeLayer && selectLayer ? (selectionGestures ?? []) : []);
    const rangeOn = gestures.has("range");
    // The session is enabled by the gesture list alone: the intersection
    // selection is this chart's own state, so a host handler is optional —
    // the session forwards every intent to it when present.
    const onSelectionIntentRef = useRef(onSelectionIntent);
    onSelectionIntentRef.current = onSelectionIntent;
    const forwardIntent = useCallback(
      (intent: ChartSelectionIntent) => onSelectionIntentRef.current?.(intent),
      [],
    );
    const selectedTotal = useMemo(
      () => (hasSel ? countSelected(selectedBytes) : 0),
      [hasSel, selectedBytes],
    );
    const selectionHost = useMemo(() => ({ selectedCount: selectedTotal }), [selectedTotal]);
    const containerSelection = useContainerSelection(
      {
        selectionGestures,
        onSelectionIntent: selectionGestures?.length ? forwardIntent : undefined,
        selectionField: selectionField ?? xDataKey,
        selectionToolbar,
      },
      xDataKey,
      selectionHost,
    );
    const tool = containerSelection.session.enabled
      ? (selectionTool ?? containerSelection.session.mode)
      : "pointer";
    const lassoOn = tool === "lasso" && gestures.has("lasso");
    // Range / Rectangle tool: a drag in the plot sets BOTH ranges at once.
    const rectOn = (tool === "range" || tool === "rect") && rangeOn;
    type Drag =
      | { kind: "pan"; startX: number; startY: number; from: DensityView }
      | { kind: "xaxis"; a: number; b: number }
      | { kind: "yaxis"; a: number; b: number }
      | { kind: "rect"; x0: number; y0: number; x1: number; y1: number }
      | { kind: "lasso"; pts: [number, number][] };
    const [drag, setDrag] = useState<Drag | null>(null);
    const dragRef = useRef<Drag | null>(null);
    const setDragBoth = (d: Drag | null) => {
      dragRef.current = d;
      setDrag(d);
    };
    const local = (e: { clientX: number; clientY: number }) => {
      const rect = rootRef.current?.getBoundingClientRect();
      return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
    };
    const emit = useCallback(
      (
        intent: Omit<ChartSelectionIntent, "datapoints" | "source"> & {
          source?: "pointer" | "keyboard";
        },
      ) => {
        const full: ChartSelectionIntent = { datapoints: [], source: "pointer", ...intent };
        // With gestures the session owns the intent (toolbar count, confirm
        // mode); without them (zone tags, legend) it goes straight to the host.
        if (containerSelection.session.enabled) containerSelection.session.receive(full);
        else onSelectionIntentRef.current?.(full);
      },
      [containerSelection.session],
    );

    const commitRange = (
      axis: "x" | "y",
      a: number,
      b: number,
      mode: ChartSelectionMode,
      source: "pointer" | "keyboard",
    ) => {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      setSelection(withConstraint(selection, axis === "x" ? { x: [lo, hi] } : { y: [lo, hi] }));
      emit({
        field: axis === "x" ? (selectionField ?? xDataKey) : (selectionFieldY ?? yDataKey),
        values: [lo, hi],
        mode,
        gesture: { kind: "range", axis, from: lo, to: hi },
        source,
      });
    };
    const clearRange = (axis: "x" | "y") =>
      setSelection(withConstraint(selection, axis === "x" ? { x: undefined } : { y: undefined }));

    /** Where the current press started — a release within 4 px is a click. */
    const downRef = useRef<{ x: number; y: number } | null>(null);
    /** The nearest visible dot to a plot pixel, within its radius (+3 px), or -1. */
    const hitPoint = (hx: number, hy: number): number => {
      const sx = box.width / (view.x1 - view.x0);
      const sy = box.height / (view.y1 - view.y0);
      const reach = Math.max(
        6,
        (sizeLevels ? sizeMax : pointRadius) * (shapeClasses ? 1.3 : 1) + 3,
      );
      let best = -1;
      let bestD = reach * reach;
      for (let i = 0; i < points.n; i++) {
        if (hiddenFlags[paint.cls[i]!]) continue;
        const dx = box.left + (points.x[i]! - view.x0) * sx - hx;
        if (dx > reach || dx < -reach) continue;
        const dy = box.top + (view.y1 - points.y[i]!) * sy - hy;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      return best;
    };
    const onPlotPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const { x, y } = local(e);
      e.currentTarget.setPointerCapture(e.pointerId);
      downRef.current = { x, y };
      setTip(null);
      if (lassoOn) setDragBoth({ kind: "lasso", pts: [[x, y]] });
      else if (rectOn) setDragBoth({ kind: "rect", x0: x, y0: y, x1: x, y1: y });
      else if (zoomOn)
        setDragBoth({ kind: "pan", startX: e.clientX, startY: e.clientY, from: view });
    };
    const onPlotPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      const { x, y } = local(e);
      if (d?.kind === "pan") {
        markInteracting();
        viewApi.set(viewApi.panned(d.from, e.clientX - d.startX, e.clientY - d.startY, box));
        return;
      }
      if (d?.kind === "lasso") {
        const last = d.pts[d.pts.length - 1]!;
        if (Math.hypot(x - last[0], y - last[1]) > 3)
          setDragBoth({ kind: "lasso", pts: [...d.pts, [x, y]] });
        return;
      }
      if (d?.kind === "rect") {
        setDragBoth({
          ...d,
          x1: Math.min(Math.max(x, box.left), box.left + box.width),
          y1: Math.min(Math.max(y, box.top), box.top + box.height),
        });
        return;
      }
      hover(x, y);
    };
    const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      const down = downRef.current;
      downRef.current = null;
      if (down && (onPointClick || onBackgroundClick) && (!d || d.kind === "pan")) {
        const { x, y } = local(e);
        if (Math.hypot(x - down.x, y - down.y) < 4) {
          setDragBoth(null);
          const hit = onPointClick ? hitPoint(x, y) : -1;
          if (hit >= 0) onPointClick!(hit, e);
          else onBackgroundClick?.(e);
          return;
        }
      }
      if (!d) return;
      setDragBoth(null);
      const mode = modeFor(e);
      if (d.kind === "lasso") {
        if (d.pts.length >= 3) {
          const path = d.pts.map(([px, py]) => viewApi.toData(px, py, box));
          setSelection(withConstraint(selection, { lasso: path }));
          emit({
            field: selectionField ?? xDataKey,
            values: [],
            mode,
            gesture: { kind: "lasso", path: path.map(([px, py]) => ({ x: px, y: py })) },
          });
        }
      } else if (d.kind === "rect") {
        if (Math.abs(d.x1 - d.x0) >= 3 && Math.abs(d.y1 - d.y0) >= 3) {
          const [ax, ay] = viewApi.toData(d.x0, d.y0, box);
          const [bx, by] = viewApi.toData(d.x1, d.y1, box);
          const xr: [number, number] = [Math.min(ax, bx), Math.max(ax, bx)];
          const yr: [number, number] = [Math.min(ay, by), Math.max(ay, by)];
          setSelection(withConstraint(selection, { x: xr, y: yr }));
          emit({
            field: selectionField ?? xDataKey,
            values: [xr[0], xr[1]],
            mode,
            gesture: { kind: "rect", x: xr, y: yr },
          });
        }
      } else if (d.kind === "xaxis") {
        if (Math.abs(d.b - d.a) >= 3)
          commitRange(
            "x",
            viewApi.toData(d.a, 0, box)[0],
            viewApi.toData(d.b, 0, box)[0],
            mode,
            "pointer",
          );
        else clearRange("x");
      } else if (d.kind === "yaxis") {
        if (Math.abs(d.b - d.a) >= 3)
          commitRange(
            "y",
            viewApi.toData(0, d.a, box)[1],
            viewApi.toData(0, d.b, box)[1],
            mode,
            "pointer",
          );
        else clearRange("y");
      }
    };
    const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
      if (!zoomOn) return;
      e.preventDefault();
      const { x, y } = local(e);
      markInteracting();
      viewApi.zoomAt(Math.exp(e.deltaY * 0.0018), x, y, box);
      setTip(null);
    };
    // Wheel listeners must be non-passive to preventDefault page scroll. A
    // callback ref (not a mount-once effect): the legend / selection wrappers
    // can change the tree shape after first render (a host enabling selection
    // late), which remounts the plot area — the listener must follow it.
    const onWheelRef = useRef(onWheel);
    onWheelRef.current = onWheel;
    const wheelCleanupRef = useRef<(() => void) | null>(null);
    const plotAreaRef = useCallback((el: HTMLDivElement | null) => {
      wheelCleanupRef.current?.();
      wheelCleanupRef.current = null;
      if (!el) return;
      const handler = (e: WheelEvent) =>
        onWheelRef.current(e as unknown as React.WheelEvent<HTMLDivElement>);
      el.addEventListener("wheel", handler, { passive: false });
      wheelCleanupRef.current = () => el.removeEventListener("wheel", handler);
    }, []);

    const onGutterPointerDown = (axis: "x" | "y") => (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!rangeOn || e.button !== 0) return;
      const { x, y } = local(e);
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragBoth(axis === "x" ? { kind: "xaxis", a: x, b: x } : { kind: "yaxis", a: y, b: y });
    };
    const onGutterPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      const { x, y } = local(e);
      if (d?.kind === "xaxis")
        setDragBoth({ ...d, b: Math.min(Math.max(x, box.left), box.left + box.width) });
      else if (d?.kind === "yaxis")
        setDragBoth({ ...d, b: Math.min(Math.max(y, box.top), box.top + box.height) });
    };

    // ── Hover tooltip (LOD-aware) ───────────────────────────────────────────
    const [tip, setTip] = useState<{
      x: number;
      y: number;
      node: ReactNode;
      mark: ChartTooltipRect;
    } | null>(null);
    const hover = (px: number, py: number) => {
      const grid = gridRef.current;
      if (!grid) return;
      const idx = cellAt(grid, box, px, py);
      const count = idx < 0 ? 0 : grid.counts[idx]!;
      // A lone dot (or a big, size-scaled bubble reaching into an empty cell)
      // is found by distance, not by the cell under the cursor.
      const near = count < CLUSTER_TOOLTIP_FROM ? hitPoint(px, py) : -1;
      if (!count && near < 0) {
        setTip(null);
        return;
      }
      const [dx, dy] = viewApi.toData(px, py, box);
      const xName = typeof xLabel === "string" ? xLabel : "x";
      const yName = typeof yLabel === "string" ? yLabel : "y";
      const valueName =
        resolvedColorBy.kind === "value" ? resolvedColorBy.key : (valueKey ?? labels.mean);
      let node: ReactNode;
      if (count >= CLUSTER_TOOLTIP_FROM) {
        const base = idx * grid.classCount;
        const rows: TooltipRow[] = [];
        if (paint.classes.length > 1) {
          paint.classes.forEach((c, k) => {
            const share = grid.classCounts[base + k]!;
            if (share)
              rows.push({
                color: colors.outlines[k]!,
                label: c.label,
                value: `${Math.round((100 * share) / count)} %`,
              });
          });
        }
        if (valueColumn)
          rows.push({
            color: "transparent",
            label: `${labels.mean} ${valueName}`,
            value: formatValue(grid.sums[idx]! / count),
          });
        rows.push({ color: "transparent", label: xName, value: formatX(dx), muted: true });
        rows.push({ color: "transparent", label: yName, value: formatY(dy), muted: true });
        node = (
          <ChartTooltipContent
            rows={rows}
            title={labels.cluster.replace("{n}", nf.format(count))}
          />
        );
      } else {
        const i = near >= 0 ? near : grid.firstIndex[idx]!;
        const k = paint.cls[i]!;
        const extra = describePoint?.(i);
        const rows: TooltipRow[] = [];
        if (paint.classes.length > 1)
          rows.push({
            color: colors.outlines[k]!,
            label: paint.classes[k]?.label ?? "",
            value: "",
          });
        rows.push({ color: "transparent", label: xName, value: formatX(points.x[i]!) });
        rows.push({ color: "transparent", label: yName, value: formatY(points.y[i]!) });
        if (valueColumn)
          rows.push({
            color: "transparent",
            label: valueName,
            value: formatValue(valueColumn[i]!),
          });
        for (const r of extra?.rows ?? [])
          rows.push({ color: "transparent", label: r.label, value: r.value });
        const title = `${extra?.title ?? labels.point}${count > 1 && near < 0 ? ` · 1/${count}` : ""}${
          hasSel && !selectedBytes[i] ? ` · ${labels.notSelected}` : ""
        }`;
        node = <ChartTooltipContent rows={rows} title={title} />;
      }
      // The hovered grid cell in container px: the hit area for a cluster AND a lone point.
      const mark =
        near >= 0 && count < CLUSTER_TOOLTIP_FROM
          ? {
              x: px - 4,
              y: py - 4,
              width: 8,
              height: 8,
            }
          : {
              x: box.left + (idx % grid.cols) * grid.cell,
              y: box.top + Math.floor(idx / grid.cols) * grid.cell,
              width: grid.cell,
              height: grid.cell,
            };
      setTip({ x: px, y: py, node, mark });
    };

    // ── Legend (RM-118): hide/show via the engine; Shift/Ctrl+click selects ─
    // F09: `legend={{ values: true }}` prints each class's point count. It is
    // counted only then: one pass over every point.
    const legendValues = legendWantsValues(legend);
    const legendShapes =
      shapeClasses &&
      resolvedColorBy.kind === "category" &&
      resolvedColorBy.key === resolvedShapeBy?.key
        ? shapeClasses.entries
        : null;
    const legendItems = useMemo<ChartLegendEntry[]>(() => {
      const counts = legendValues ? countClasses(paint.cls, paint.classes.length) : null;
      const hideOutside = outside?.legend === false;
      return paint.classes.flatMap((c, k) =>
        hideOutside && c.key === DENSITY_OUTSIDE_ID
          ? []
          : [
              {
                key: c.key,
                label: c.label,
                color: c.color,
                kind: "color" as const,
                ...(counts ? { value: counts[k] } : {}),
                ...(legendShapes?.[k] ? { shape: legendShapes[k]!.shape } : {}),
              },
            ],
      );
    }, [paint.classes, paint.cls, legendValues, outside?.legend, legendShapes]);
    const legendConfig: ContainerLegendProp | undefined =
      legend === true
        ? { interactive: "toggle" }
        : legend && typeof legend === "object"
          ? { interactive: "toggle", ...legend }
          : legend;
    const pendingToggleRef = useRef<string | null>(null);
    const legendCheckbox =
      typeof legendConfig === "object" && legendConfig.toggleControl === "checkbox";
    const toggleHidden = (key: string) => {
      const next = new Set(hiddenKeys);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      setHidden(next);
    };
    const containerLegend = useContainerLegend({
      legend: legendConfig,
      items: legendItems,
      hiddenKeys,
      onToggleKey: (key) => {
        // The checkbox toggles on its own. An entry toggle is deferred:
        // `ChartLegend` calls `onItemClick` (with the event) right after.
        if (legendCheckbox) toggleHidden(key);
        else pendingToggleRef.current = key;
      },
      onItemClick: (key, event) => {
        const pending = pendingToggleRef.current;
        pendingToggleRef.current = null;
        if (onLegendItemClick) {
          onLegendItemClick(key, event);
          return;
        }
        const zoneKey = paint.classes.find(
          (c) => c.key === key && !(c.key === DENSITY_OUTSIDE_ID && outside?.selectable === false),
        )?.key;
        if (
          (legendCheckbox || event.shiftKey || event.ctrlKey || event.metaKey) &&
          selectLayer &&
          zoneKey &&
          resolvedColorBy.kind === "zone"
        ) {
          setSelection(toggleZoneConstraint(selection, zoneKey));
          emit({
            field: "zone",
            values: [zoneKey],
            mode: modeFor(event),
            gesture: { kind: "click", category: zoneKey },
            source: "pointer",
          });
          return;
        }
        if (pending !== null) toggleHidden(pending);
      },
    });

    // ── Reference-line text ("Core · Average of y 1.2k") ───────────────────
    // One class and no zones (density / value colouring): no class prefix.
    const statClassLabel = (l: ResolvedStatLine) =>
      l.cls < 0 || paint.classes.length < 2 ? "" : (paint.classes[l.cls]?.label ?? "");
    const statLineText = (
      l: ResolvedStatLine,
      mode: ResolvedStatLine["label"],
      describe = false,
    ): string => {
      const fmt = l.axis === "x" ? formatX : formatY;
      const prefix = statClassLabel(l);
      const join = (t: string) => (prefix ? `${prefix} · ${t}` : t);
      const name = statName(l, { average: labels.average, median: labels.median });
      // The description names the axis; on screen the line's direction does.
      if (describe) return join(`${name} ${l.axis} ${fmt(l.value)}`);
      if (mode === "value") return join(fmt(l.value));
      if (mode === undefined || mode === "computation" || mode === "none")
        return join(`${name} ${fmt(l.value)}`);
      return join(mode);
    };

    // ── A11y text ───────────────────────────────────────────────────────────
    const autoDescription = useMemo(() => {
      const ex = columnExtent(points.x);
      const ey = columnExtent(points.y);
      const parts = [`${nf.format(points.n)} points`];
      if (ex) parts.push(`x from ${formatX(ex[0])} to ${formatX(ex[1])}`);
      if (ey) parts.push(`y from ${formatY(ey[0])} to ${formatY(ey[1])}`);
      if (zones.length) {
        const shares = [...zones.map((z) => z.label), outside?.label ?? labels.outside]
          .map(
            (label, k) => `${label} ${Math.round((100 * zoneCounts[k]!) / Math.max(points.n, 1))}%`,
          )
          .join(", ");
        parts.push(`zones: ${shares}`);
      }
      if (resolvedStatLines.length) {
        parts.push(
          `reference lines: ${resolvedStatLines.map((l) => statLineText(l, undefined, true)).join(", ")}`,
        );
      }
      return parts.join("; ");
      // eslint-disable-next-line react-hooks/exhaustive-deps -- statLineText reads the same inputs
    }, [
      points,
      zones,
      zoneCounts,
      outside,
      labels.outside,
      formatX,
      formatY,
      nf,
      resolvedStatLines,
    ]);
    const description = accessibleDescription ?? autoDescription;
    const {
      role,
      "aria-label": ariaLabel,
      "aria-describedby": ariaDescribedby,
      tabIndex,
      descId,
    } = useChartA11yContainerProps(accessibleLabel, description);
    const liveText = useMemo(
      () =>
        hasSel && frameStats
          ? labels.selected
              .replace("{selected}", nf.format(frameStats.selected))
              .replace("{total}", nf.format(frameStats.visible))
          : "",
      [hasSel, frameStats, labels.selected, nf],
    );

    // ── Keyboard range sliders (APG multi-thumb) ────────────────────────────
    // Rendered below on the shared `RangeThumbs` widget in its `"immediate"`
    // mode (RM-185, F22): DensityScatter's own thumbs are always live (no arm
    // step), so every key commits straight through `commitRange`.
    const sliderId = useId();

    // ── Geometry helpers for the overlay ────────────────────────────────────
    // An unbounded rectangle edge (`x` omitted) is ±Infinity in data units —
    // clamp to the window so the overlay never receives a non-finite coordinate.
    const clampX = (x: number) =>
      Math.min(Math.max(x, view.x0 - (view.x1 - view.x0)), view.x1 + (view.x1 - view.x0));
    const clampY = (y: number) =>
      Math.min(Math.max(y, view.y0 - (view.y1 - view.y0)), view.y1 + (view.y1 - view.y0));
    const px = (x: number) => viewApi.toPixel(clampX(x), 0, box)[0];
    // Zone outlines are CUT to this window, never clamped per coordinate — a
    // clamped vertex slides along one axis and bends the edge while zooming.
    const clipWin = {
      x0: view.x0 - (view.x1 - view.x0),
      x1: view.x1 + (view.x1 - view.x0),
      y0: view.y0 - (view.y1 - view.y0),
      y1: view.y1 + (view.y1 - view.y0),
    };
    const zoneEdges = (z: DensityZone) =>
      zoneOutline(z).flatMap((poly) => clipPolyline(poly, clipWin));
    const py = (y: number) => viewApi.toPixel(0, clampY(y), box)[1];
    const xTicks =
      box.width > 0
        ? // RM-188: the default x target comes from the one tick table (`tickTargetForWidth`:
          // one per 90 px, at most 10) — this axis keeps its floor of 3. `xAxis.tickSpacing`
          // sets its own spacing instead.
          ticks(
            view.x0,
            view.x1,
            xAxis?.tickSpacing === undefined
              ? Math.max(3, tickTargetForWidth(box.width))
              : tickCount(box.width, xAxis.tickSpacing, 10),
          )
        : [];
    const yTicks =
      box.height > 0
        ? ticks(view.y0, view.y1, tickCount(box.height, yAxis?.tickSpacing ?? 60, 8))
        : [];
    const formatXTick = formatXProp ?? makeDefaultSetFormat(locale, xTicks);
    const formatYTick = formatYProp ?? makeDefaultSetFormat(locale, yTicks);
    const gutterCursor = rangeOn ? "cursor-col-resize" : "";
    // Data units per pixel, to keep tags a few px inside the plot (the tag
    // hangs up and right of its anchor, so the top and right insets are larger).
    const upx = (view.x1 - view.x0) / Math.max(1, box.width);
    const upy = (view.y1 - view.y0) / Math.max(1, box.height);
    const tagWin = {
      x0: view.x0 + upx * 2,
      x1: view.x1 - upx * 48,
      y0: view.y0 + upy * 2,
      y1: view.y1 - upy * 22,
    };
    const zoneTags = (showZoneTags ? zones : []).flatMap((z, k) => {
      // The first edge's first point inside the window, inset so the tag never
      // sits ON the plot edge (where rounding flips it in and out while zooming);
      // a zone with nothing there (off-screen, or a polygon under 3 vertices)
      // gets no tag.
      const first = clipPolyline(zoneOutline(z)[0] ?? [], tagWin)[0]?.[0];
      if (!first) return [];
      const [tx, ty] = viewApi.toPixel(first[0], first[1], box);
      return [{ zone: z, k, x: tx, y: ty, selected: selection?.zones?.includes(z.id) ?? false }];
    });
    // Reference lines in px, cut to the plot, plus their tags. A tag takes the
    // first candidate spot inside the plot that overlaps no zone tag and no
    // earlier tag; one that fits nowhere is dropped (the description keeps it).
    const TAG_H = 18;
    const plotR = box.left + box.width;
    const plotB = box.top + box.height;
    const placed: { x: number; y: number; w: number; h: number }[] = zoneTags.map((t) => ({
      x: t.x + 4,
      y: t.y - 2 - TAG_H,
      w: measureLabel(t.zone.label, rootRef.current) + 14,
      h: TAG_H,
    }));
    const fits = (r: { x: number; y: number; w: number; h: number }) =>
      r.x >= box.left &&
      r.y >= box.top &&
      r.x + r.w <= plotR &&
      r.y + r.h <= plotB &&
      !placed.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
    const statGeom = resolvedStatLines.flatMap((l) => {
      const horizontal = l.axis === "y";
      const at = horizontal ? py(l.value) : px(l.value);
      if (horizontal ? at < box.top || at > plotB : at < box.left || at > plotR) return [];
      const lo = l.extent ? (horizontal ? px(l.extent[0]) : py(l.extent[1])) : -Infinity;
      const hi = l.extent ? (horizontal ? px(l.extent[1]) : py(l.extent[0])) : Infinity;
      const a0 = Math.max(lo, horizontal ? box.left : box.top);
      const a1 = Math.min(hi, horizontal ? plotR : plotB);
      if (a1 - a0 < 1) return [];
      const ink = l.cls >= 0 ? colors.outlines[l.cls] : "var(--chart-foreground)";
      let tag: { x: number; y: number; text: string } | null = null;
      if (l.label !== "none") {
        const text = statLineText(l, l.label);
        const w = measureLabel(text, rootRef.current) + 12;
        const cands = horizontal
          ? [0, 1, 2, 3].flatMap((step) => {
              const x = a1 - 4 - w - step * (w + 8);
              return [
                { x, y: at - 2 - TAG_H },
                { x, y: at + 2 },
              ];
            })
          : [0, 1, 2, 3, 4, 5].flatMap((step) => {
              const y = a0 + 4 + step * (TAG_H + 2);
              return [
                { x: at + 4, y },
                { x: at - 4 - w, y },
              ];
            });
        const spot = cands.find((c) => fits({ ...c, w, h: TAG_H }));
        if (spot) {
          placed.push({ ...spot, w, h: TAG_H });
          tag = { ...spot, text };
        }
      }
      return [{ line: l, horizontal, at, a0, a1, ink, tag }];
    });
    const overlay = renderOverlay
      ? renderOverlay({
          view,
          box,
          width,
          height,
          toPixel: (x: number, y: number) => viewApi.toPixel(x, y, box),
          toData: (x: number, y: number) => viewApi.toData(x, y, box),
        })
      : null;

    // The live (dragging) or settled axis ranges, in px, and their bounds.
    const xRangePx: [number, number] | null =
      drag?.kind === "xaxis" && Math.abs(drag.b - drag.a) >= 3
        ? [drag.a, drag.b]
        : selection?.x
          ? [px(selection.x[0]), px(selection.x[1])]
          : null;
    const yRangePx: [number, number] | null =
      drag?.kind === "yaxis" && Math.abs(drag.b - drag.a) >= 3
        ? [drag.a, drag.b]
        : selection?.y
          ? [py(selection.y[0]), py(selection.y[1])]
          : null;
    const xRangeVals = xRangePx
      ? xRangePx.map((edge) => viewApi.toData(edge, 0, box)[0]).sort((a, b) => a - b)
      : null;
    const yRangeVals = yRangePx
      ? yRangePx.map((edge) => viewApi.toData(0, edge, box)[1]).sort((a, b) => a - b)
      : null;
    const bubble =
      "absolute whitespace-nowrap rounded-sm border bg-card px-1.5 py-0.5 text-meta tabular-nums text-foreground shadow-sm";

    const clearAll = () => {
      if (selectLayer && selection && Object.keys(selection).length) setSelection({});
    };

    // RM-185: while loading, the same plot box holds a skeleton; the legend
    // (read from `legend`) keeps its place, so nothing moves once data lands.
    if (status === "loading") {
      return containerSelection.wrap(
        containerLegend.wrap(
          <ChartLoadingPlot
            className={cn("relative w-full", className)}
            plotBox={plotBox}
            ref={setRootRef}
            style={style}
          />,
        ),
      );
    }

    return containerSelection.wrap(
      containerLegend.wrap(
        <ChartPlotRoot
          aria-describedby={ariaDescribedby}
          aria-label={ariaLabel}
          className={cn("relative w-full select-none overflow-hidden", className)}
          data-renderer={rendererKind}
          data-selection-tool={containerSelection.session.enabled ? tool : undefined}
          data-slot="density-scatter-chart"
          onKeyDown={(e) => {
            // Esc anywhere in the chart drops every constraint (a thumb's own
            // Esc, which clears one axis, stops propagation first).
            if (e.key === "Escape") {
              e.preventDefault();
              clearAll();
            }
          }}
          plotBox={plotBox}
          ref={setRootRef}
          role={role}
          style={{ touchAction: activeLayer ? "none" : CHART_TOUCH_ACTION, ...style }}
          tabIndex={tabIndex}
          {...props}
        >
          <ChartA11yLabel descId={descId} description={description} />
          <canvas
            aria-hidden="true"
            className="absolute inset-0 size-full"
            data-slot="density-scatter-chart-ground"
            ref={bgRef}
          />
          <canvas
            aria-hidden="true"
            className="absolute inset-0 size-full"
            data-slot="density-scatter-chart-points"
            ref={setPtsRef}
          />

          {/* Overlay: grid, zones, selection, live gesture. */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            data-slot="density-scatter-chart-overlay"
          >
            <defs>
              <clipPath id={`${sliderId}-clip`}>
                <rect height={box.height} width={box.width} x={box.left} y={box.top} />
              </clipPath>
            </defs>
            <g clipPath={`url(#${sliderId}-clip)`}>
              <g stroke="var(--chart-grid)" strokeWidth={CHART_HAIRLINE_WIDTH}>
                {xTicks.map((t) => (
                  <line
                    key={`gx${t}`}
                    x1={px(t)}
                    x2={px(t)}
                    y1={box.top}
                    y2={box.top + box.height}
                  />
                ))}
                {yTicks.map((t) => (
                  <line
                    key={`gy${t}`}
                    x1={box.left}
                    x2={box.left + box.width}
                    y1={py(t)}
                    y2={py(t)}
                  />
                ))}
              </g>
              {showLassoShape && selection?.lasso && selection.lasso.length >= 3 ? (
                <polygon
                  className="fill-chart-foreground-muted"
                  fillOpacity={0.12}
                  points={selection.lasso.map(([lx, ly]) => `${px(lx)},${py(ly)}`).join(" ")}
                  stroke="var(--chart-foreground)"
                  strokeDasharray={CHART_DASH.dashed}
                  strokeWidth={1}
                />
              ) : null}
              {zones.map((z, k) => (
                <g
                  fill="none"
                  key={z.id}
                  opacity={hiddenFlags[k] ? 0.3 : 1}
                  stroke={colors.outlines[k]}
                  strokeDasharray={z.invert ? "6 4" : undefined}
                  strokeWidth={1.25}
                >
                  {zoneEdges(z).map((poly, edge) => (
                    // Edge pieces in a fixed order for this view — the index IS the id.
                    <polyline
                      key={`${z.id}-edge-${edge}`}
                      points={poly.map(([zx, zy]) => `${px(zx)},${py(zy)}`).join(" ")}
                    />
                  ))}
                </g>
              ))}
              {statGeom.map(({ line: l, horizontal, at, a0, a1, ink }) => (
                <line
                  data-slot="density-scatter-chart-stat-line"
                  key={`stat-${l.key}`}
                  stroke={ink}
                  strokeDasharray={statDash(l.style)}
                  strokeWidth={1.5}
                  x1={horizontal ? a0 : at}
                  x2={horizontal ? a1 : at}
                  y1={horizontal ? at : a0}
                  y2={horizontal ? at : a1}
                />
              ))}
              {drag?.kind === "rect" ? (
                <rect
                  className="fill-chart-foreground-muted"
                  fillOpacity={0.14}
                  height={Math.abs(drag.y1 - drag.y0)}
                  stroke="var(--chart-foreground)"
                  strokeDasharray={CHART_DASH.dashed}
                  strokeWidth={1}
                  width={Math.abs(drag.x1 - drag.x0)}
                  x={Math.min(drag.x0, drag.x1)}
                  y={Math.min(drag.y0, drag.y1)}
                />
              ) : null}
              {drag?.kind === "lasso" && drag.pts.length > 1 ? (
                <polygon
                  className="fill-chart-foreground-muted"
                  fillOpacity={0.14}
                  points={drag.pts.map(([lx, ly]) => `${lx},${ly}`).join(" ")}
                  stroke="var(--chart-foreground)"
                  strokeWidth={1.25}
                />
              ) : null}
            </g>
            {/* Axis ranges, the BI-suite way: a strip on the axis, an edge line
                across the plot at each bound, and a value bubble ON each line —
                x bubbles along the plot's top, y bubbles along its far side (HTML layer). */}
            {xRangePx ? (
              <g data-slot="density-scatter-chart-x-range" pointerEvents="none">
                <rect
                  fill="var(--chart-range, var(--primary))"
                  fillOpacity={0.3}
                  height={xLabelsOn ? 20 : 6}
                  width={Math.abs(xRangePx[1] - xRangePx[0])}
                  x={Math.min(xRangePx[0], xRangePx[1])}
                  y={box.top + box.height}
                />
                {RANGE_EDGES.map((edgeId, k) => (
                  <line
                    key={edgeId}
                    stroke="var(--chart-foreground)"
                    strokeWidth={1}
                    x1={xRangePx[k]}
                    x2={xRangePx[k]}
                    y1={box.top}
                    y2={box.top + box.height + (xLabelsOn ? 20 : 6)}
                  />
                ))}
              </g>
            ) : null}
            {yRangePx ? (
              <g data-slot="density-scatter-chart-y-range" pointerEvents="none">
                <rect
                  fill="var(--chart-range, var(--primary))"
                  fillOpacity={0.3}
                  height={Math.abs(yRangePx[1] - yRangePx[0])}
                  width={Math.min(box.left, yLabelsOn ? box.left - 4 : 6)}
                  x={box.left - Math.min(box.left, yLabelsOn ? box.left - 4 : 6)}
                  y={Math.min(yRangePx[0], yRangePx[1])}
                />
                {RANGE_EDGES.map((edgeId, k) => (
                  <line
                    key={edgeId}
                    stroke="var(--chart-foreground)"
                    strokeWidth={1}
                    x1={box.left - Math.min(box.left, yLabelsOn ? box.left - 4 : 6)}
                    x2={box.left + box.width}
                    y1={yRangePx[k]}
                    y2={yRangePx[k]}
                  />
                ))}
              </g>
            ) : null}
            <line
              stroke="var(--chart-grid)"
              strokeWidth={CHART_HAIRLINE_WIDTH}
              x1={box.left}
              x2={box.left + box.width}
              y1={box.top + box.height}
              y2={box.top + box.height}
            />
            <line
              stroke="var(--chart-grid)"
              strokeWidth={CHART_HAIRLINE_WIDTH}
              x1={box.left}
              x2={box.left}
              y1={box.top}
              y2={box.top + box.height}
            />
          </svg>

          {/* Axis tick labels (HTML, the package's x-axis convention). */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            {(xLabelsOn ? xTicks : []).map((t) => (
              <span
                className="absolute -translate-x-1/2 whitespace-nowrap text-chart-label text-meta tabular-nums"
                key={`x${t}`}
                style={{ left: px(t), top: box.top + box.height + 6 }}
              >
                {formatXTick(t)}
              </span>
            ))}
            {(yLabelsOn ? yTicks : []).map((t) => (
              <span
                className="absolute -translate-y-1/2 whitespace-nowrap text-chart-label text-meta tabular-nums"
                key={`y${t}`}
                style={{ right: width - box.left + 8, top: py(t) }}
              >
                {formatYTick(t)}
              </span>
            ))}
            {xLabel ? (
              <span
                className="absolute -translate-x-1/2 whitespace-nowrap text-chart-label text-meta"
                style={{ left: box.left + box.width / 2, bottom: 2 }}
              >
                {xLabel}
              </span>
            ) : null}
            {yLabel ? (
              <span
                className="absolute origin-center -translate-x-1/2 -translate-y-1/2 -rotate-90 whitespace-nowrap text-chart-label text-meta"
                style={{ left: 10, top: box.top + box.height / 2 }}
              >
                {yLabel}
              </span>
            ) : null}
            {xRangePx && xRangeVals
              ? [
                  { id: "lo", edge: Math.min(...xRangePx), value: xRangeVals[0]! },
                  { id: "hi", edge: Math.max(...xRangePx), value: xRangeVals[1]! },
                ].map(({ id, edge, value }) => (
                  <span
                    className={cn(bubble, "-translate-x-1/2")}
                    data-slot="density-scatter-chart-range-bubble"
                    key={`xb-${id}`}
                    style={{ left: edge, top: box.top + 2 }}
                  >
                    {formatX(value)}
                  </span>
                ))
              : null}
            {yRangePx && yRangeVals
              ? [
                  // Screen y grows downward: the lower value sits on the lower edge.
                  { id: "lo", edge: Math.max(...yRangePx), value: yRangeVals[0]! },
                  { id: "hi", edge: Math.min(...yRangePx), value: yRangeVals[1]! },
                ].map(({ id, edge, value }) => (
                  <span
                    className={cn(bubble, "-translate-y-1/2")}
                    data-slot="density-scatter-chart-range-bubble"
                    key={`yb-${id}`}
                    style={{ right: width - (box.left + box.width) + 4, top: edge }}
                  >
                    {formatY(value)}
                  </span>
                ))
              : null}
          </div>

          {/* The plot area: pan / lasso / wheel / hover. */}
          <div
            className={cn(
              "absolute",
              lassoOn || rectOn
                ? "cursor-crosshair"
                : zoomOn
                  ? drag?.kind === "pan"
                    ? "cursor-grabbing"
                    : "cursor-grab"
                  : "",
            )}
            data-slot="density-scatter-chart-plot"
            onDoubleClick={activeLayer ? () => viewApi.reset() : undefined}
            onPointerCancel={endDrag}
            onPointerDown={onPlotPointerDown}
            onPointerLeave={() => setTip(null)}
            onPointerMove={onPlotPointerMove}
            onPointerUp={endDrag}
            ref={plotAreaRef}
            style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
          />
          {/* + / − / reset while zoomed (the package's zoom-controls convention). */}
          {zoomOn && viewApi.isZoomed ? (
            <ChartZoomControls
              onReset={() => {
                viewApi.reset();
                rootRef.current?.focus({ preventScroll: true });
              }}
              onZoomIn={() =>
                viewApi.zoomAt(
                  1 / CHART_ZOOM_STEP,
                  box.left + box.width / 2,
                  box.top + box.height / 2,
                  box,
                )
              }
              onZoomOut={() =>
                viewApi.zoomAt(
                  CHART_ZOOM_STEP,
                  box.left + box.width / 2,
                  box.top + box.height / 2,
                  box,
                )
              }
              style={
                zoomControlsPlacement === "bottom-end"
                  ? {
                      // bottom edge 6px above the minimap (or 8px above the plot's bottom)
                      top: showMinimap
                        ? box.top + box.height - MINIMAP_H - 8 - 6
                        : box.top + box.height - 8,
                      transform: "translateY(-100%)",
                      insetInlineEnd: width - box.left - box.width + 8,
                    }
                  : { top: box.top + 4, insetInlineEnd: width - box.left - box.width + 4 }
              }
            />
          ) : null}

          {showMinimap ? (
            <DensityMinimap
              home={home}
              n={points.n}
              onCenter={(cx, cy) => {
                const w = view.x1 - view.x0;
                const h = view.y1 - view.y0;
                markInteracting();
                viewApi.set({ x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 });
              }}
              style={{
                left: box.left + box.width - MINIMAP_W - 8,
                top: box.top + box.height - MINIMAP_H - 8,
              }}
              view={view}
              x={points.x}
              y={points.y}
            />
          ) : null}

          {/* Axis gutters: drag = range select. */}
          {rangeOn ? (
            <>
              <div
                className={cn("absolute", gutterCursor)}
                data-slot="density-scatter-chart-x-gutter"
                onPointerCancel={endDrag}
                onPointerDown={onGutterPointerDown("x")}
                onPointerMove={onGutterPointerMove}
                onPointerUp={endDrag}
                style={{
                  left: box.left,
                  top: box.top + box.height,
                  width: box.width,
                  height: Math.max(8, height - box.top - box.height),
                }}
              />
              <div
                className={cn("absolute", rangeOn && "cursor-row-resize")}
                data-slot="density-scatter-chart-y-gutter"
                onPointerCancel={endDrag}
                onPointerDown={onGutterPointerDown("y")}
                onPointerMove={onGutterPointerMove}
                onPointerUp={endDrag}
                style={{ left: 0, top: box.top, width: box.left, height: box.height }}
              />
              {/* Keyboard parity: two thumbs per axis, on the shared `RangeThumbs`
                  widget (RM-185, F22) in its always-live `"immediate"` mode —
                  DensityScatter has no arm step, so every key commits straight
                  through `commitRange`. */}
              {(["x", "y"] as const).map((axis) => {
                const isX = axis === "x";
                const lo = isX ? view.x0 : view.y0;
                const hi = isX ? view.x1 : view.y1;
                const span = hi - lo;
                const current =
                  (isX ? selection?.x : selection?.y) ?? ([lo, hi] as [number, number]);
                const axisName = isX
                  ? typeof xLabel === "string"
                    ? xLabel
                    : "x"
                  : typeof yLabel === "string"
                    ? yLabel
                    : "y";
                const model: RangeAxisModel = {
                  axis,
                  kind: "linear",
                  min: lo,
                  max: hi,
                  step: span * 0.01,
                  page: span * 0.1,
                  size: isX ? box.width : box.height,
                  toPixel: (value) => (isX ? px(value) - box.left : py(value) - box.top),
                  fromPixel: (p) =>
                    isX
                      ? viewApi.toData(p + box.left, box.top, box)[0]
                      : viewApi.toData(box.left, p + box.top, box)[1],
                  toData: (value) => value,
                  format: isX ? formatX : formatY,
                  editable: true,
                  label: axisName,
                };
                const band: RangeBand = { axis, lo: current[0], hi: current[1] };
                // RM-185 review fix3: a caller that set `labels.xRange`/`yRange`/
                // `from`/`to` keeps its own composed names; unset, `RangeThumbs`
                // falls back to the shared strings.
                const rangeLabel = isX ? labels.xRange : labels.yRange;
                return (
                  <RangeThumbs
                    active
                    band={band}
                    groupLabel={customRangeLabels ? rangeLabel : undefined}
                    gutter={{ bottom: autoBottom, left: box.left }}
                    innerHeight={box.height}
                    innerWidth={box.width}
                    key={axis}
                    mode="immediate"
                    model={model}
                    offset={{ left: box.left, top: box.top }}
                    onCancel={() => clearRange(axis)}
                    onCommit={(next) =>
                      next && commitRange(axis, next.lo, next.hi, "replace", "keyboard")
                    }
                    thumbLabel={
                      customRangeLabels
                        ? (edge) => `${rangeLabel} ${edge === "lo" ? labels.from : labels.to}`
                        : undefined
                    }
                  />
                );
              })}
            </>
          ) : null}

          {/* Zone tags: named, real buttons; plain click selects the zone. */}
          {zoneTags.map(({ zone, k, x, y, selected }) =>
            x >= box.left - 1 &&
            x <= box.left + box.width + 1 &&
            y >= box.top - 1 &&
            y <= box.top + box.height + 1 ? (
              <button
                aria-label={labels.selectZone.replace("{zone}", zone.label)}
                aria-pressed={selected}
                className={cn(
                  "focus-ring absolute -translate-y-full rounded-sm border bg-card px-1.5 py-0.5 text-meta leading-none",
                  selected ? "border-foreground" : "border-border",
                  hiddenFlags[k] && "opacity-40",
                )}
                data-slot="density-scatter-chart-zone-tag"
                key={zone.id}
                onClick={(e: ReactMouseEvent<HTMLButtonElement>) => {
                  // The tag stays (it names the zone); selecting is a no-op without `select`.
                  if (!selectLayer) return;
                  setSelection(toggleZoneConstraint(selection, zone.id));
                  emit({
                    field: "zone",
                    values: [zone.id],
                    mode: modeFor(e),
                    gesture: { kind: "click", category: zone.id },
                    source: e.detail === 0 ? "keyboard" : "pointer",
                  });
                }}
                style={{
                  left: x + 4,
                  top: y - 2,
                  borderLeftWidth: 3,
                  borderLeftColor: colors.outlines[k],
                }}
                type="button"
              >
                {zone.label}
              </button>
            ) : null,
          )}

          {/* Reference-line tags: ink only, restated in the description. */}
          {statGeom.map(({ line: l, ink, tag }) =>
            tag ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute whitespace-nowrap rounded-sm bg-card px-1.5 py-0.5 text-meta leading-none tabular-nums text-foreground"
                data-slot="density-scatter-chart-stat-tag"
                key={`stat-tag-${l.key}`}
                style={{ left: tag.x, top: tag.y, borderLeft: `3px solid ${ink}` }}
              >
                {tag.text}
              </span>
            ) : null,
          )}

          {overlay ? (
            <div
              className="pointer-events-none absolute inset-0"
              data-slot="density-scatter-chart-host-overlay"
            >
              {overlay}
            </div>
          ) : null}

          <span
            aria-live="polite"
            className="sr-only"
            data-slot="density-scatter-chart-status"
            role="status"
          >
            {liveText}
          </span>

          {tip ? (
            <ChartTooltipBox
              avoid={tip.mark}
              containerHeight={height}
              containerRef={rootRef}
              containerWidth={width}
              visible
              x={tip.x}
              y={tip.y}
            >
              {tip.node}
            </ChartTooltipBox>
          ) : null}
        </ChartPlotRoot>,
      ),
    );
  },
);
DensityScatterChartBody.displayName = "DensityScatterChartBody";

/**
 * @dataShape hundreds of thousands of rows of two continuous measures — where the points pile up, and which zone each falls in
 * @avoidWhen under ~20k rows — use ScatterChart, which keeps labels, shapes and per-point marks
 */
export const DensityScatterChart = forwardRef<HTMLDivElement, DensityScatterChartProps>(
  function DensityScatterChart(rawProps, ref) {
    // RM-185: every default comes from the definition (`DENSITY_SCATTER_CHART`). RM-191:
    // `labels` is read as `messages` (ADR 0042 A.1 row 4), with one development warning, and
    // the `messages` group scopes this chart's `charts.*` overrides to its subtree.
    const props = useResolvedChartProps(DENSITY_SCATTER_CHART, rawProps);
    return (
      <ChartMessagesScope messages={props.messages}>
        <DensityScatterChartBody {...props} ref={ref} />
      </ChartMessagesScope>
    );
  },
);
DensityScatterChart.displayName = "DensityScatterChart";

// Palette — RM-186
export interface DensityScatterChartProps {
  /**
   * Colour ramp for `colorBy={{ kind: "category" }}` classes (RM-186), through
   * `resolvePalette`. Unset: the twelve series tokens, as before. Zones keep
   * their own `color`.
   */
  palette?: ChartPalette;
}
