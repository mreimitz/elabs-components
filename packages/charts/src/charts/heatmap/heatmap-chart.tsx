"use client";

/**
 * heatmap-chart.tsx — two discrete dimensions × one value (RM-021).
 *
 * Six lieflat cards are this one chart: L16 Matrix Heat (8×8, shade), G20
 * Matrix Heat (5×6, shade + a number in every cell), F10 Dot Heat (7×12, dot
 * area), G14 Single Axis (7 rows × 24 h, symbol size), L4 Arc Matrix (8×12
 * bubbles) and L17 Calendar Heat (52×7, dot area with month ticks). They differ
 * in `mode`, `variant` and `labels` — not in kind — so they are one
 * container with three encodings, not six components.
 *
 * ## The four decisions worth knowing before changing anything here
 *
 * 1. **No per-cell `motion` node.** A 7×24 punch card is 168 cells and a year
 *    calendar is 365; each one wrapped in a `motion` component is that many
 *    animation drivers competing for one frame. The stagger is a CSS
 *    `animation-delay` on each cell's `<g>` — see `heatmap-cell.tsx`.
 * 2. **Hover state lives in its own context.** Folding it into the layout
 *    context would hand every cell a new context value on every pointer move.
 * 3. **A diverging ramp never ships on hue alone.** Mirrored steps of a
 *    diverging ramp are lightness-symmetric BY CONSTRUCTION, so in greyscale a
 *    `+1` cell and a `-1` cell are the same cell (WCAG 1.4.1; the package rule
 *    names this item by name). So `palette="diverging"` turns on a second
 *    channel it cannot turn off: the value labels (`labels` defaults to
 *    `true` there), and a 45° hatch on every negative cell when they are off.
 * 4. **Keyboard targets are real `<button>`s outside the `<svg>`.** The chart
 *    body is `aria-hidden`; a focusable node inside it is the axe
 *    `aria-hidden-focus` violation. Cells publish their geometry to
 *    `ChartDatapointLayer`, which is a positioned sibling.
 *
 * ## Why the scale is resolved above the measured box
 *
 * Everything colour-related (domain, buckets, legend swatches, the peak cell,
 * the accessible sentence) is geometry-free, so it is computed in the container
 * and handed DOWN. The alternative — computing it inside the `ChartParentSize` child
 * and reporting it back up — is a parent setState during a child's render, which
 * React rejects outright.
 */

import { useChartLocale } from "../chart-locale";
import { ChartParentSize } from "../chart-parent-size";
import { useStaticChartPreview } from "../static-chart-preview-context";
import { scaleBand } from "@visx/scale";
// Selection gestures — RM-143/144
import { ChartSelectionGestureHost } from "../selection/chart-gesture-layer";
import type { ChartSelectionGestureProps } from "../selection/types";
import {
  HeatmapSelectionHitArea,
  HeatmapSelectionLayer,
  HeatmapSelectionScope,
} from "./heatmap-selection";
import { useContainerSelection } from "../selection/container-selection";
import { useInView } from "motion/react";
import {
  type CSSProperties,
  forwardRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSvgId } from "../svg-id";
import { cn, mergeRefs, StatePanel } from "@elabs-ai/components-ui";
import { type ChartRevealOn, getChartStaggerDotMs } from "../animation";
import {
  ChartA11yLabel,
  type ChartA11yProps,
  useChartA11yContainerProps,
  useDescriptionWithNote,
} from "../chart-a11y";
import { chartCssVars, resolvePalette } from "../chart-context";
import { warnChartOnce } from "../chart-breakpoint";
import { useChartFacetScope } from "../chart-config-context";
import type { ChartInteractionProps } from "../chart-datapoint";
import {
  ChartDatapointLayer,
  AutoChartDatapointProvider,
  type ChartDatapointTarget,
  padDatapointRect,
  useActivateDatapoint,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "../chart-datapoint-layer";
import { useChartValueFormatter, useChartValueSetFormatterFactory } from "../chart-formatters";
import { ChartLoadingLabel } from "../chart-loading-label";
import type { OnMarkInk } from "../on-mark-ink";
import { useOnMarkInk } from "../use-on-mark-ink";
import type { ChartValueFormat } from "../value-format";
import { buildCalendarLayout, type CalendarCellPosition } from "./calendar-layout";
import { HeatmapCell } from "./heatmap-cell";
import {
  type HeatmapCellDatum,
  type HeatmapContextValue,
  type HeatmapEmptyValue,
  type HeatmapHighlight,
  type HeatmapHoverContextValue,
  type HeatmapMode,
  type HeatmapPalette,
  HeatmapProvider,
  type HeatmapVariant,
  useHeatmap,
  useHeatmapHover,
} from "./heatmap-context";
import { HeatmapLegend, type HeatmapLegendSwatch } from "./heatmap-legend";
import {
  type HeatmapBucket,
  buildHeatmapBuckets,
  bucketIndexOf,
  continuousInk,
  heatmapDomain,
  heatmapSummary,
  sampleContinuousInk,
} from "./heatmap-scale";
import { HeatmapTooltip } from "./heatmap-tooltip";
import { useFormatValueText } from "../tooltip/series-value-text";
import { type ChartSelectionProps, ChartSelectionProvider } from "../chart-selection";
import {
  ChartPlotBox,
  ChartPlotRoot,
  type ChartPlotHeight,
  type Responsive,
} from "../chart-breakpoint";
// Category scrolling — RM-141: a column window.
import { maxReadableCategories } from "../category-axis-plan";
import {
  CategoryNavigatorStrip,
  useCategoryStripThickness,
  useCategoryWindow,
} from "../navigator/category-window";
import { CategoryZoom } from "../gestures/category-zoom";
import type { ChartCategoryNavigatorProps } from "../navigator/types";
import type { ResolvedProps } from "@elabs-ai/components-ui/definition";
import { HEATMAP_CHART } from "../../definitions/heatmap-chart.definition";
import { resolveChartMargin } from "../chart-margin";
import { isDataLabelsOn, type ChartDataLabelsConfig } from "../props/data-labels";
import type { FrameSizeGroupProps } from "../props/frame-size";
import type { ChartStatus } from "../chart-phase";
import type { ChartEmptyState, ChartStateGroupProps } from "../props/chart-state";
import { useResolvedChartProps } from "../use-resolved-chart-props";
import { useChartTranslate } from "../chart-messages";
import type { ChartMessages } from "../props/messages";
import { ChartMessagesScope } from "../chart-messages";
import { CHART_DASH } from "../chart-stroke";

/** Plot-area insets. */
export interface HeatmapMargin {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Countable steps, the lieflat default. `0` asks for a continuous ramp. */
export const DEFAULT_HEATMAP_STEPS = 5;

/** How many samples the legend takes of a continuous scale. */
const CONTINUOUS_LEGEND_SAMPLES = 7;

/** Narrowest a calendar week column may get before the grid scrolls instead. */
const MIN_CALENDAR_COLUMN_PX = 12;

/** Weekday row labels, Monday first (ISO). */
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const DEFAULT_MATRIX_MARGIN: HeatmapMargin = { top: 8, right: 8, bottom: 26, left: 68 };
const DEFAULT_CALENDAR_MARGIN: HeatmapMargin = { top: 22, right: 8, bottom: 6, left: 34 };

/** Stable empty array so a non-interactive heatmap never re-registers targets. */
const EMPTY_TARGETS: ChartDatapointTarget[] = [];

/** A label that is NOT on a plate (dot mode, empty cell): the plot's own text ink. */
const PLOT_GROUND_LABEL: OnMarkInk = {
  ink: chartCssVars.foreground,
  halo: chartCssVars.background,
};

export interface HeatmapChartProps
  extends
    ChartSelectionProps,
    ChartInteractionProps,
    // Selection gestures — RM-143/144: column / row ranges, rect / lasso on cells.
    ChartSelectionGestureProps,
    FrameSizeGroupProps,
    // chart-state group — RM-194: `status` and `empty`.
    ChartStateGroupProps,
    // Category scrolling — RM-141: `scrollbar` (below), `maxVisibleItems`, `window` /
    // `defaultWindow` / `onWindowChange` (kind `"index"`, over COLUMNS), `minSpan`,
    // `align`, `windowDomain` (`"visible"` refits the ramp to the window).
    ChartCategoryNavigatorProps {
  /**
   * messages group (RM-187): this chart's own words, keyed by the ui
   * catalogue's `charts.*` message keys. A key set here wins over the
   * `LocaleProvider`; every other key reads the catalogue as before.
   */
  messages?: ChartMessages;
  /** One row per cell. Rows the grid has no place for are ignored. */
  data: Record<string, unknown>[];
  /** Row key holding the number. A non-finite or missing value is an empty cell. */
  valueKey: string;
  /**
   * Row field holding the column value (discrete; an ISO date in the calendar variant).
   * Passing neither this nor the deprecated `x` still renders — every row collapses onto
   * one unnamed column — and logs one development warning naming `xDataKey`. Required
   * from 7.0.0.
   */
  xDataKey?: string;
  /**
   * Row field holding the column value (discrete; an ISO date in the calendar variant).
   *
   * @deprecated Since 6.0.0, use `xDataKey`. Removed in 7.0.0.
   */
  x?: string;
  /**
   * Row field holding the row value (discrete). Ignored by `variant="calendar"`. Passing
   * neither this nor the deprecated `y` still renders on `variant="matrix"` (every row
   * collapses onto one unnamed row) and logs one development warning naming `yDataKey`.
   * Required on `variant="matrix"` from 7.0.0.
   */
  yDataKey?: string;
  /**
   * Row field holding the row value (discrete). Ignored by `variant="calendar"`.
   *
   * @deprecated Since 6.0.0, use `yDataKey`. Removed in 7.0.0.
   */
  y?: string;
  /**
   * How a cell encodes its value.
   *
   * - `"cell"` — a filled square whose SHADE is the value (L16, G20).
   * - `"dot"` — a dot whose AREA is the value (F10, L4, L17); the shade still
   *   tracks the ramp, so the two encodings are redundant, not rival.
   *
   * Default: `"cell"` for `variant="matrix"`, `"dot"` for `variant="calendar"`.
   */
  mode?: HeatmapMode;
  /**
   * Which grid the cells land on. `"calendar"` reads `xDataKey` as an ISO date, lays
   * the days out as 7 weekday rows × one column per ISO week, ticks the first
   * Monday of each month, and ignores `yDataKey` entirely.
   */
  variant?: HeatmapVariant;
  /** Which ordered ramp the values are drawn from. Default `"sequential"`. */
  palette?: HeatmapPalette;
  /**
   * How many countable ramp steps. Default {@link DEFAULT_HEATMAP_STEPS}.
   * `0` asks for a continuous ramp — one hue at a continuously varying opacity,
   * because the ramp entries are `var()` references nothing can interpolate.
   */
  steps?: number;
  /**
   * @deprecated Use `labels` — `true`/`false` keep meaning the same thing (ADR 0042 A.3,
   * row 14). Read until 7.0.0, with one development warning; when both are set, `labels` wins.
   */
  showValues?: boolean;
  /**
   * Print each cell's value on it, as halo text (G20). Default `false`, except
   * on `palette="diverging"` where it defaults to `true` — see decision 3 in
   * the module docblock for why sign cannot ride on hue alone.
   */
  labels?: boolean | ChartDataLabelsConfig;
  /**
   * Which cell gets the dashed peak ring. Default `"max"`, the lieflat
   * convention; the ringed cell is also the one the accessible summary names.
   */
  highlight?: HeatmapHighlight;
  /**
   * Every row this predicate matches (by its \`y\` label) gets a dashed rail
   * around the whole row plus a bold row label -- emphasis for "the finding
   * is about this ROW", not just one cell in it (#280). Shape + weight, never
   * hue alone (WCAG 1.4.1). Default \`undefined\` -- no row emphasis.
   */
  rowHighlight?: (rowLabel: string) => boolean;
  /**
   * The same rail for every column this predicate matches (by its `x` label), with a bold
   * column label. Together with `rowHighlight`, only the cells where both match are outlined:
   * "the finding is about this CELL". Ignored on `variant="calendar"`. Default: none.
   */
  columnHighlight?: (columnLabel: string) => boolean;
  /**
   * Halo behind a \`mode="cell"\` value label. Default \`true\`. A flat filled
   * plate already carries its own on-mark ink pair (#238); set \`false\` when
   * that alone reads clean and a halo would ring-fringe a mid-tone fill
   * (#280) -- never needed for \`mode="dot"\`, where the label sits on the
   * busier plot ground.
   */
  showValueHalo?: boolean;
  /**
   * Side of the no-data outline, as a fraction of the cell's shorter side.
   * Default {@link DEFAULT_EMPTY_MARK_SCALE}. Shrink it for a denser grid or
   * a deliberately quieter empty state (#280); the legend's swatch is a KEY
   * at its own fixed size and does not scale with this.
   */
  emptyMarkScale?: number;
  /**
   * What a cell with nothing to shade draws. `"quiet"` (default) keeps the two
   * facts apart: a measured `0` is the 0.9px pinprick (measured, and the answer
   * was nothing), a `null` is a hairline outline of the empty cell (never
   * measured). Each gets its own legend key, shown only when the grid holds
   * one. `"blank"` draws neither.
   */
  emptyValue?: HeatmapEmptyValue;
  /** Column order. Defaults to first-seen order in `data`. */
  xOrder?: string[];
  /** Row order. Defaults to first-seen order in `data`. */
  yOrder?: string[];
  /** Corner radius of a `mode="cell"` square, in px. Default 4 (L16). */
  cellRadius?: number;
  /** How values are rendered in labels, the tooltip and the legend. Default `"compact"`. */
  valueFormat?: ChartValueFormat;
  /** Show the ramp key below the plot. Default `true`. */
  legend?: boolean;
  /**
   * Show the ramp key below the plot.
   *
   * @deprecated Since 6.0.0, use `legend` (the same boolean). Removed in 7.0.0.
   */
  showLegend?: boolean;
  /**
   * How the legend key states the scale — the same `"ranges"`/`"endpoints"`
   * vocabulary `RampLegend`'s `scale.labels` uses (RM-118). `"endpoints"`
   * (default, unchanged): `lo`/`hi` bracket the strip. `"ranges"`: one
   * `from–to` label under every swatch, so a reader can place a cell in its
   * step without hovering it — most useful together with a small `steps`.
   */
  legendLabels?: "endpoints" | "ranges";
  /**
   * A visible title for the column axis (#280), e.g. "Months since signup" —
   * printed directly under the plot, ABOVE the legend, so it reads as the
   * axis's own caption rather than a floating sentence after the key. Default
   * `undefined` (no title printed). Not a substitute for `accessibleLabel`/
   * `accessibleDescription`, which already state the axis in prose for AT.
   */
  xAxisLabel?: string;
  /**
   * Plot-area insets: one number for every side, or per side. Merged over
   * the variant's own defaults.
   */
  margin?: number | Partial<HeatmapMargin>;
  /** Aspect ratio of the plot body. Default `"16 / 9"` (`"6 / 1"` for calendar). */
  aspectRatio?: string;
  /**
   * The plot's own height (ADR 0039): px, or `{ aspect }` (width ÷ height),
   * optionally per breakpoint.
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  /**
   * When the enter stagger plays (RM-020). `"mount"` (default) plays as soon as
   * the chart renders; `"inView"` holds every cell hidden until the plot
   * scrolls into view, then plays once.
   */
  revealOn?: ChartRevealOn;
  /**
   * `"loading"` draws a layout-shaped skeleton instead of the data, until the
   * data is `"ready"`. Default `"ready"`.
   */
  status?: ChartStatus;
  /**
   * What the chart shows when there is nothing to plot: a `title`, a supporting
   * `message`, and an `action` rendered below the message — typically the
   * control that undoes the filter which emptied the grid. Each key you leave
   * out keeps its default. Default `{ title: "No data", message: "No data to plot." }`.
   */
  empty?: ChartEmptyState;
  /**
   * Layout-shaped skeleton instead of the data.
   *
   * @deprecated Since 6.0.0, use `status` — `loading={true}` is `status="loading"`,
   * `loading={false}` is `status="ready"`. Removed in 7.0.0.
   */
  loading?: boolean;
  /**
   * Supporting sentence of the empty state, shown when there is nothing to plot.
   *
   * @deprecated Since 6.0.0, use `empty.message`. Removed in 7.0.0.
   */
  emptyMessage?: string;
  /**
   * Title of the empty state.
   *
   * @deprecated Since 6.0.0, use `empty.title`. Removed in 7.0.0.
   */
  emptyTitle?: string;
  /**
   * An action for the empty state, rendered below the message.
   *
   * @deprecated Since 6.0.0, use `empty.action`. Removed in 7.0.0.
   */
  emptyAction?: ReactNode;
  /**
   * Accessible name for the chart region. Defaults to a generated summary
   * ("Heatmap, 7 rows × 24 columns, peak 42 at Wed 14:00.") — passing one
   * overrides it. The generated sentence is already localized: its words are
   * the `charts.heatmap.*` messages and its numbers follow the `LocaleProvider`.
   */
  accessibleLabel?: ChartA11yProps["accessibleLabel"];
  /** Supplemental description read after the label. */
  accessibleDescription?: ChartA11yProps["accessibleDescription"];
  className?: string;
  style?: CSSProperties;
  /**
   * Overview strip style. Default `"none"`. `"miniChart"` / `"bar"` / `"auto"`
   * mount it once the categories overflow `maxVisibleItems`.
   */
  scrollbar?: ChartCategoryNavigatorProps["scrollbar"];
}

// ── Grid assembly (pure, geometry-free) ──────────────────────────────────────

function toKey(value: unknown): string {
  return value == null ? "" : String(value);
}

function toValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** A cell before it has any geometry — the grid, not the drawing. */
interface PlacedCell {
  id: string;
  x: string;
  y: string;
  value: number | null;
  datum: Record<string, unknown>;
  index: number;
  column: number;
  row: number;
  date: Date | null;
}

export interface Grid {
  cells: PlacedCell[];
  columns: number;
  rows: number;
  /** Column labels by index. Empty in the calendar variant (months tick instead). */
  columnLabels: string[];
  /** Row labels by index. */
  rowLabels: string[];
  /** Month ticks — calendar only. */
  monthTicks: { column: number; year: number; month: number }[];
}

/** The column strip's shadow pools each column's largest value (RM-141). */
const HEATMAP_OVERVIEW_KEYS = ["value"] as const;

/**
 * The labels of every panel in one order (#695). Panels usually agree on an order and one of
 * them misses a label, so a label not seen before goes in front of the next label its own
 * panel shares with the list, and to the end when there is none.
 */
export function mergeLabelOrder(
  panels: ReadonlyArray<readonly Record<string, unknown>[]>,
  key: string,
): string[] {
  const merged: string[] = [];
  const known = new Set<string>();
  for (const rows of panels) {
    const labels = [...new Set(rows.map((row) => toKey(row[key])))];
    labels.forEach((label, index) => {
      if (known.has(label)) return;
      const next = labels.slice(index + 1).find((later) => known.has(later));
      merged.splice(next === undefined ? merged.length : merged.indexOf(next), 0, label);
      known.add(label);
    });
  }
  return merged;
}

const EMPTY_GRID: Grid = {
  cells: [],
  columns: 0,
  rows: 0,
  columnLabels: [],
  rowLabels: [],
  monthTicks: [],
};

export function buildMatrixGrid(
  data: Record<string, unknown>[],
  x: string,
  y: string,
  valueKey: string,
  xOrder: string[] | undefined,
  yOrder: string[] | undefined,
): Grid {
  const columnLabels = xOrder ?? [...new Set(data.map((row) => toKey(row[x])))];
  const rowLabels = yOrder ?? [...new Set(data.map((row) => toKey(row[y])))];
  const columnIndex = new Map(columnLabels.map((label, i) => [label, i]));
  const rowIndex = new Map(rowLabels.map((label, i) => [label, i]));

  const byCell = new Map<string, { datum: Record<string, unknown>; index: number }>();
  data.forEach((row, index) => {
    const ci = columnIndex.get(toKey(row[x]));
    const ri = rowIndex.get(toKey(row[y]));
    if (ci === undefined || ri === undefined) return;
    byCell.set(`${ci}:${ri}`, { datum: row, index });
  });

  // The full cross product is materialized, not just the supplied rows: a
  // combination with no row is still a cell that was LOOKED AT, so it draws a
  // pinprick rather than a hole (see `QuietDot`).
  const cells: PlacedCell[] = [];
  for (let ri = 0; ri < rowLabels.length; ri += 1) {
    for (let ci = 0; ci < columnLabels.length; ci += 1) {
      const hit = byCell.get(`${ci}:${ri}`);
      cells.push({
        id: `${ci}:${ri}`,
        x: columnLabels[ci] as string,
        y: rowLabels[ri] as string,
        value: hit ? toValue(hit.datum[valueKey]) : null,
        datum: hit?.datum ?? {},
        index: hit?.index ?? -1,
        column: ci,
        row: ri,
        date: null,
      });
    }
  }
  return {
    cells,
    columns: columnLabels.length,
    rows: rowLabels.length,
    columnLabels,
    rowLabels,
    monthTicks: [],
  };
}

function buildCalendarGrid(data: Record<string, unknown>[], x: string, valueKey: string): Grid {
  const layout = buildCalendarLayout(data.map((row) => toKey(row[x])));
  const byDay = new Map<string, CalendarCellPosition>(layout.cells.map((cell) => [cell.key, cell]));

  const cells: PlacedCell[] = [];
  data.forEach((row, index) => {
    const position = byDay.get(toKey(row[x]));
    if (!position) return;
    cells.push({
      id: `${position.column}:${position.row}`,
      x: toKey(row[x]),
      y: WEEKDAY_LABELS[position.row] as string,
      value: toValue(row[valueKey]),
      datum: row,
      index,
      column: position.column,
      row: position.row,
      date: position.date,
    });
  });

  return {
    cells,
    columns: layout.columns,
    rows: layout.rows,
    columnLabels: [],
    rowLabels: [...WEEKDAY_LABELS],
    monthTicks: layout.monthTicks,
  };
}

/** Everything colour-related. Geometry-free on purpose — see the module docblock. */
interface HeatmapScale {
  lo: number;
  hi: number;
  maxAbs: number;
  buckets: HeatmapBucket[];
  continuous: boolean;
  diverging: boolean;
  positiveInk: string;
  negativeInk: string | undefined;
  swatches: HeatmapLegendSwatch[];
  /** Id of the cell the peak ring goes around, or `null`. */
  peakId: string | null;
  /** The peak cell's facts, for the accessible sentence. */
  peak: { x: string; y: string; value: number } | null;
  /** How many cells hold a measured `0`. */
  zeroCount: number;
  /** How many cells hold no value at all (`null`). */
  missingCount: number;
}

/** The chart's own defaults, for the shared key of a faceted heatmap (#695). Internal. */
export const HEATMAP_DEFAULTS = HEATMAP_CHART.defaults;

export function buildHeatmapScale(
  grid: Grid,
  palette: HeatmapPalette,
  steps: number,
  showValues: boolean,
  highlight: HeatmapHighlight,
  /** The value range of the ramp, when it covers more than these cells (a facet grid, #695). */
  extent?: readonly [number, number],
): HeatmapScale {
  const values = grid.cells
    .map((cell) => cell.value)
    .filter((value): value is number => value !== null);
  const missingCount = grid.cells.length - values.length;
  const zeroCount = values.filter((value) => value === 0).length;
  const [min, max] =
    extent ?? (values.length ? [Math.min(...values), Math.max(...values)] : [0, 0]);
  const maxAbs = Math.max(Math.abs(min), Math.abs(max));
  const diverging = palette === "diverging";
  const { lo, hi } = heatmapDomain(min, max, diverging);

  const continuous = steps <= 0;
  const rampColors = resolvePalette(palette, continuous ? 5 : steps);
  const positiveInk = rampColors[rampColors.length - 1] as string;
  const negativeInk = diverging ? (rampColors[0] as string) : undefined;
  const buckets = continuous ? [] : buildHeatmapBuckets(lo, hi, rampColors);

  let maxCell: PlacedCell | null = null;
  for (const cell of grid.cells) {
    if (cell.value !== null && (maxCell === null || cell.value > (maxCell.value as number))) {
      maxCell = cell;
    }
  }
  const peakCell =
    highlight === "max"
      ? maxCell
      : typeof highlight === "function"
        ? (grid.cells.find((cell) => cell.index >= 0 && highlight(cell.datum)) ?? null)
        : null;
  // With the ring off the sentence still names the largest value, not "no values" (#695).
  const named = highlight === "none" ? maxCell : peakCell;

  // A hatched swatch is the legend's half of decision 3: the key has to show
  // the second channel, or it describes a chart nobody is looking at.
  const hatchedFrom = (value: number) => diverging && !showValues && value < 0;
  const swatches: HeatmapLegendSwatch[] = continuous
    ? sampleContinuousInk(CONTINUOUS_LEGEND_SAMPLES, lo, hi, positiveInk, negativeInk).map(
        (ink, i) => ({
          ...ink,
          hatched: hatchedFrom(lo + ((hi - lo) * i) / (CONTINUOUS_LEGEND_SAMPLES - 1)),
        }),
      )
    : buckets.map((bucket) => ({
        color: bucket.color,
        opacity: 1,
        hatched: hatchedFrom(bucket.to),
      }));

  return {
    lo,
    hi,
    maxAbs,
    buckets,
    continuous,
    diverging,
    positiveInk,
    negativeInk,
    swatches,
    peakId: peakCell?.id ?? null,
    peak: named && named.value !== null ? { x: named.x, y: named.y, value: named.value } : null,
    zeroCount,
    missingCount,
  };
}

// ── Body (the measured half) ─────────────────────────────────────────────────

interface HeatmapBodyProps {
  grid: Grid;
  scale: HeatmapScale;
  width: number;
  height: number;
  margin: HeatmapMargin;
  mode: HeatmapMode;
  variant: HeatmapVariant;
  showValues: boolean;
  showValueHalo: boolean;
  emptyValue: HeatmapEmptyValue;
  emptyMarkScale: number;
  cellRadius: number;
  formatValue: (value: number) => string;
  /** The value in a target's accessible name. */
  valueText: ReturnType<typeof useFormatValueText>;
  formatColumnLabel: (cell: HeatmapCellDatum) => string;
  revealOn: ChartRevealOn;
  rowHighlight?: (rowLabel: string) => boolean;
  columnHighlight?: (columnLabel: string) => boolean;
  loading: boolean;
  /**
   * RM-118: notifies the hovered cell up to `HeatmapChartShell`, which is
   * outside this measured box, so it can feed `HeatmapLegend`'s `hover`
   * marker — the legend sits as a SIBLING of the `ChartParentSize` box (see the
   * file docblock), so it has no access to `HeatmapProvider`'s hover context.
   */
  onHoverChange?: (hover: HeatmapHoverContextValue) => void;
  /** RM-141: the visible column window `[start, end)`; unset draws every column. */
  columnWindow?: { start: number; end: number };
  /** RM-141: reports the measured plot width up, for the `"auto"` column count. */
  onPlotWidth?: (width: number) => void;
}

function HeatmapBody({
  cellRadius,
  emptyMarkScale,
  emptyValue,
  formatColumnLabel,
  formatValue,
  grid,
  height,
  loading,
  margin,
  mode,
  onHoverChange,
  columnWindow,
  onPlotWidth,
  revealOn,
  rowHighlight,
  columnHighlight,
  scale,
  showValueHalo,
  showValues,
  valueText,
  variant,
  width,
}: HeatmapBodyProps) {
  const tChart = useChartTranslate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<HeatmapHoverContextValue>({ hovered: null, pointer: null });
  useEffect(() => {
    onHoverChange?.(hover);
  }, [hover, onHoverChange]);
  const hatchId = `heatmap-neg-${useSvgId()}`;
  const datapointsEnabled = useChartDatapointsEnabled();
  const activate = useActivateDatapoint();

  // RM-020: hold the enter stagger until the plot is actually on screen.
  const inView = useInView(containerRef, { amount: 0.3, once: true });
  const still = useStaticChartPreview();
  const revealed = still ? "still" : revealOn === "mount" || inView;
  const staggerMs = useMemo(() => getChartStaggerDotMs(containerRef.current), []);
  // #238 — a value label's ink is picked from the cell's RESOLVED fill.
  const inkFor = useOnMarkInk(containerRef);

  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);

  useEffect(() => {
    onPlotWidth?.(width);
  }, [onPlotWidth, width]);

  // RM-141: with a column window the band scale covers the visible columns
  // only; every other column's cells stay in the grid (and `data`) undrawn.
  const windowStart = columnWindow?.start ?? 0;
  const windowEnd = columnWindow?.end ?? grid.columns;
  const xScale = useMemo(
    () =>
      scaleBand<number>({
        domain: Array.from({ length: windowEnd - windowStart }, (_, i) => windowStart + i),
        range: [0, innerWidth],
        padding: mode === "cell" ? 0.06 : 0.12,
      }),
    [innerWidth, mode, windowEnd, windowStart],
  );
  const gridCells = useMemo(
    () =>
      columnWindow
        ? grid.cells.filter((cell) => cell.column >= windowStart && cell.column < windowEnd)
        : grid.cells,
    [columnWindow, grid.cells, windowEnd, windowStart],
  );
  const yScale = useMemo(
    () =>
      scaleBand<number>({
        domain: Array.from({ length: grid.rows }, (_, i) => i),
        range: [0, innerHeight],
        padding: mode === "cell" ? 0.06 : 0.12,
      }),
    [grid.rows, innerHeight, mode],
  );

  const bandWidth = xScale.bandwidth();
  const bandHeight = yScale.bandwidth();

  const cells: HeatmapCellDatum[] = useMemo(
    () =>
      gridCells.map((cell) => {
        const x0 = xScale(cell.column) ?? 0;
        const y0 = yScale(cell.row) ?? 0;
        let color: string | null = null;
        let fillOpacity = 1;
        let bucketIndex = -1;
        if (cell.value !== null && cell.value !== 0) {
          if (scale.continuous) {
            const ink = continuousInk(
              cell.value,
              scale.lo,
              scale.hi,
              scale.positiveInk,
              scale.negativeInk,
            );
            color = ink.color;
            fillOpacity = ink.opacity;
          } else {
            bucketIndex = bucketIndexOf(scale.buckets, cell.value);
            color = scale.buckets[bucketIndex]?.color ?? null;
          }
        }
        // A label sits on the cell's plate only in `mode="cell"`; a dot is
        // area-encoded and rarely covers its label, so there the label keeps
        // the plot's own text ink against the plot ground. On a continuous
        // ramp the plate is the fill composited at its opacity (#238).
        const onMark =
          mode === "cell" && color !== null ? inkFor(color, fillOpacity) : PLOT_GROUND_LABEL;
        return {
          ...cell,
          state: cell.value === null ? "missing" : cell.value === 0 ? "zero" : "value",
          ink: onMark.ink,
          inkHalo: onMark.halo,
          x0,
          y0,
          width: bandWidth,
          height: bandHeight,
          color,
          fillOpacity,
          bucketIndex,
          isPeak: scale.peakId === cell.id,
        };
      }),
    [bandHeight, bandWidth, gridCells, inkFor, mode, scale, xScale, yScale],
  );

  const targets = useMemo(() => {
    if (!datapointsEnabled) return EMPTY_TARGETS;
    return cells
      .filter((cell) => cell.index >= 0)
      .map((cell) => ({
        id: cell.id,
        index: cell.index,
        seriesIndex: cell.row,
        datum: cell.datum,
        value: cell.value ?? undefined,
        category: cell.x,
        seriesLabel: cell.y,
        rect: padDatapointRect({
          x: margin.left + cell.x0,
          y: margin.top + cell.y0,
          width: cell.width,
          height: cell.height,
        }),
      }));
  }, [cells, datapointsEnabled, margin.left, margin.top]);
  useRegisterDatapointTargets("heatmap-cells", targets);

  const targetById = useMemo(
    () => new Map(targets.map((target) => [target.id, target])),
    [targets],
  );
  const activateCell = useMemo(() => {
    if (!activate) return undefined;
    return (cell: HeatmapCellDatum, event: ReactMouseEvent) => {
      const target = targetById.get(cell.id);
      if (target) activate(target, event);
    };
  }, [activate, targetById]);

  const setHovered = useCallback((cell: HeatmapCellDatum | null) => {
    setHover((previous) => (previous.hovered === cell ? previous : { ...previous, hovered: cell }));
  }, []);

  const handleMouseMove = useCallback((event: ReactMouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const point = { x: event.clientX - box.left, y: event.clientY - box.top };
    setHover((previous) => ({ ...previous, pointer: point }));
  }, []);

  const handleMouseLeave = useCallback(() => {
    setHover({ hovered: null, pointer: null });
  }, []);

  const contextValue: HeatmapContextValue = useMemo(
    () => ({
      cells,
      buckets: scale.buckets,
      mode,
      variant,
      emptyValue,
      emptyMarkScale,
      cellRadius,
      showValues,
      showValueHalo,
      maxAbs: scale.maxAbs,
      dotMaxRadius: Math.min(bandWidth, bandHeight) / 2,
      formatValue,
      formatColumnLabel,
      setHovered,
      activateCell,
      containerRef,
      width,
      height,
      margin,
      revealed,
      staggerMs,
      negativeHatchId: scale.diverging && !showValues ? hatchId : null,
    }),
    [
      activateCell,
      bandHeight,
      bandWidth,
      cellRadius,
      cells,
      emptyMarkScale,
      emptyValue,
      formatColumnLabel,
      formatValue,
      hatchId,
      height,
      margin,
      mode,
      revealed,
      scale.buckets,
      scale.diverging,
      scale.maxAbs,
      setHovered,
      showValueHalo,
      showValues,
      staggerMs,
      variant,
      width,
    ],
  );

  if (innerWidth <= 0 || innerHeight <= 0) {
    return null;
  }

  return (
    <HeatmapProvider hover={hover} value={contextValue}>
      <div className="relative h-full w-full" ref={containerRef}>
        <svg
          aria-hidden="true"
          height={height}
          onMouseLeave={handleMouseLeave}
          onMouseMove={handleMouseMove}
          width={width}
        >
          <defs>
            {/* The diverging second channel. Token-inked, so it reads the same
                on a dark card as on a light one. */}
            <pattern
              height={4}
              id={hatchId}
              patternTransform="rotate(45)"
              patternUnits="userSpaceOnUse"
              width={4}
            >
              <line
                stroke="var(--chart-foreground-muted)"
                strokeWidth={1}
                x1={0}
                x2={0}
                y1={0}
                y2={4}
              />
            </pattern>
          </defs>
          <g transform={`translate(${margin.left},${margin.top})`}>
            {/* RM-143/144: a drag may start between cells; null unless gestures are on. */}
            <HeatmapSelectionHitArea height={innerHeight} width={innerWidth} />
            {loading ? (
              <HeatmapSkeleton
                bandHeight={bandHeight}
                bandWidth={bandWidth}
                cellRadius={cellRadius}
                cells={cells}
                mode={mode}
              />
            ) : (
              <>
                {cells.map((cell) => (
                  <HeatmapCell cell={cell} key={cell.id} />
                ))}
                <HeatmapHoverOutline />
                {rowHighlight ? (
                  columnHighlight ? (
                    <HeatmapCellHighlight
                      cellRadius={cellRadius}
                      cells={cells}
                      columnHighlight={columnHighlight}
                      rowHighlight={rowHighlight}
                    />
                  ) : (
                    <HeatmapRowHighlight
                      bandHeight={bandHeight}
                      cellRadius={cellRadius}
                      grid={grid}
                      innerWidth={innerWidth}
                      rowHighlight={rowHighlight}
                      yScale={yScale}
                    />
                  )
                ) : columnHighlight ? (
                  <HeatmapColumnHighlight
                    bandWidth={bandWidth}
                    cellRadius={cellRadius}
                    columnHighlight={columnHighlight}
                    grid={grid}
                    innerHeight={innerHeight}
                    xScale={xScale}
                  />
                ) : null}
              </>
            )}
            <HeatmapAxes
              bandHeight={bandHeight}
              bandWidth={bandWidth}
              columnHighlight={columnHighlight}
              grid={grid}
              innerHeight={innerHeight}
              rowHighlight={rowHighlight}
              variant={variant}
              xScale={xScale}
              yScale={yScale}
            />
            {/* RM-143/144: renders null unless selection gestures are enabled. */}
            {loading ? null : (
              <HeatmapSelectionLayer
                cells={cells}
                columnLabels={grid.columnLabels}
                innerHeight={innerHeight}
                innerWidth={innerWidth}
                margin={margin}
                rowLabels={grid.rowLabels}
                xScale={xScale}
                yScale={yScale}
              />
            )}
          </g>
        </svg>
        {loading ? <ChartLoadingLabel text={tChart("charts.chart.loading")} /> : <HeatmapTooltip />}
        {/* Real <button>s, never inside the aria-hidden SVG (#349). */}
        <ChartDatapointLayer valueText={valueText} />
        <ChartSelectionGestureHost />
      </div>
    </HeatmapProvider>
  );
}

/** The one element that follows the pointer — see the hover-context note. */
function HeatmapHoverOutline() {
  const { cellRadius } = useHeatmap();
  const { hovered } = useHeatmapHover();
  if (!hovered) return null;
  return (
    <rect
      data-slot="heatmap-hover-outline"
      fill="none"
      height={hovered.height}
      pointerEvents="none"
      rx={Math.min(cellRadius, hovered.width / 2, hovered.height / 2)}
      stroke="var(--chart-foreground)"
      strokeWidth={1}
      width={hovered.width}
      x={hovered.x0}
      y={hovered.y0}
    />
  );
}

/**
 * A dashed rail around every row `rowHighlight` matches (#280) — "the finding
 * is about this ROW", read from a single `PeakRing`'d cell alone. Neutral ink,
 * same as {@link HeatmapHoverOutline}: emphasis here is carried by the OUTLINE
 * plus the row label's weight (see `HeatmapAxes`), never by hue alone.
 */
function HeatmapRowHighlight({
  bandHeight,
  cellRadius,
  grid,
  innerWidth,
  rowHighlight,
  yScale,
}: {
  bandHeight: number;
  cellRadius: number;
  grid: Grid;
  innerWidth: number;
  rowHighlight: (rowLabel: string) => boolean;
  yScale: ReturnType<typeof scaleBand<number>>;
}) {
  const inset = 2;
  return (
    <g data-slot="heatmap-row-highlight">
      {grid.rowLabels.map((label, row) =>
        rowHighlight(label) ? (
          <rect
            data-row-highlight={label}
            fill="none"
            height={bandHeight + inset * 2}
            key={`row-highlight-${label}`}
            pointerEvents="none"
            rx={Math.min(cellRadius + inset, bandHeight / 2)}
            stroke="var(--chart-foreground)"
            strokeDasharray={CHART_DASH.guide}
            strokeWidth={1.5}
            width={innerWidth + inset * 2}
            x={-inset}
            y={(yScale(row) ?? 0) - inset}
          />
        ) : null,
      )}
    </g>
  );
}

/** {@link HeatmapRowHighlight} for columns; a column scrolled out of the window has no rail. */
function HeatmapColumnHighlight({
  bandWidth,
  cellRadius,
  columnHighlight,
  grid,
  innerHeight,
  xScale,
}: {
  bandWidth: number;
  cellRadius: number;
  columnHighlight: (columnLabel: string) => boolean;
  grid: Grid;
  innerHeight: number;
  xScale: ReturnType<typeof scaleBand<number>>;
}) {
  const inset = 2;
  return (
    <g data-slot="heatmap-column-highlight">
      {grid.columnLabels.map((label, column) => {
        const x = xScale(column);
        return x !== undefined && columnHighlight(label) ? (
          <rect
            data-column-highlight={label}
            fill="none"
            height={innerHeight + inset * 2}
            key={`column-highlight-${label}`}
            pointerEvents="none"
            rx={Math.min(cellRadius + inset, bandWidth / 2)}
            stroke="var(--chart-foreground)"
            strokeDasharray={CHART_DASH.guide}
            strokeWidth={1.5}
            width={bandWidth + inset * 2}
            x={x - inset}
            y={-inset}
          />
        ) : null;
      })}
    </g>
  );
}

/** The cells where a highlighted row crosses a highlighted column, outlined one by one. */
function HeatmapCellHighlight({
  cellRadius,
  cells,
  columnHighlight,
  rowHighlight,
}: {
  cellRadius: number;
  cells: HeatmapCellDatum[];
  columnHighlight: (columnLabel: string) => boolean;
  rowHighlight: (rowLabel: string) => boolean;
}) {
  const inset = 2;
  return (
    <g data-slot="heatmap-cell-highlight">
      {cells.map((cell) =>
        rowHighlight(cell.y) && columnHighlight(cell.x) ? (
          <rect
            data-cell-highlight={cell.id}
            fill="none"
            height={cell.height + inset * 2}
            key={`cell-highlight-${cell.id}`}
            pointerEvents="none"
            rx={Math.min(cellRadius + inset, cell.width / 2, cell.height / 2)}
            stroke="var(--chart-foreground)"
            strokeDasharray={CHART_DASH.guide}
            strokeWidth={1.5}
            width={cell.width + inset * 2}
            x={cell.x0 - inset}
            y={cell.y0 - inset}
          />
        ) : null,
      )}
    </g>
  );
}

/**
 * The layout-shaped skeleton: the SAME grid, in the neutral surface token. A
 * spinner over an empty box would collapse and then expand; this reserves the
 * exact space the cells will take (`.claude/rules/loading-states.md`).
 */
function HeatmapSkeleton({
  bandHeight,
  bandWidth,
  cellRadius,
  cells,
  mode,
}: {
  bandHeight: number;
  bandWidth: number;
  cellRadius: number;
  cells: HeatmapCellDatum[];
  mode: HeatmapMode;
}) {
  return (
    <g
      className="animate-pulse motion-reduce:animate-none"
      data-slot="heatmap-skeleton"
      fill="var(--muted)"
    >
      {cells.map((cell) =>
        mode === "cell" ? (
          <rect
            height={bandHeight}
            key={cell.id}
            rx={Math.min(cellRadius, bandWidth / 2, bandHeight / 2)}
            width={bandWidth}
            x={cell.x0}
            y={cell.y0}
          />
        ) : (
          <circle
            cx={cell.x0 + bandWidth / 2}
            cy={cell.y0 + bandHeight / 2}
            key={cell.id}
            r={Math.min(bandWidth, bandHeight) / 4}
          />
        ),
      )}
    </g>
  );
}

/** Row/column labels — weekday rows + month ticks in the calendar variant. */
function HeatmapAxes({
  bandHeight,
  bandWidth,
  columnHighlight,
  grid,
  innerHeight,
  rowHighlight,
  variant,
  xScale,
  yScale,
}: {
  bandHeight: number;
  bandWidth: number;
  columnHighlight?: (columnLabel: string) => boolean;
  grid: Grid;
  innerHeight: number;
  rowHighlight?: (rowLabel: string) => boolean;
  variant: HeatmapVariant;
  xScale: ReturnType<typeof scaleBand<number>>;
  yScale: ReturnType<typeof scaleBand<number>>;
}) {
  const { locale } = useChartLocale();
  const monthFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }),
    [locale],
  );

  if (variant === "calendar") {
    // Every second weekday only: seven labels in a 7-row strip overprint each
    // other at any card size a calendar actually ships at.
    return (
      <g data-slot="heatmap-axes">
        {[0, 2, 4].map((row) => (
          <text
            dominantBaseline="central"
            fill="var(--chart-foreground-muted)"
            fontSize={10}
            key={grid.rowLabels[row]}
            textAnchor="end"
            x={-6}
            y={(yScale(row) ?? 0) + bandHeight / 2}
          >
            {grid.rowLabels[row]}
          </text>
        ))}
        {grid.monthTicks
          .filter((tick) => xScale(tick.column) !== undefined)
          .map((tick) => (
            <text
              data-slot="heatmap-month-tick"
              fill="var(--chart-label)"
              fontSize={10}
              key={`${tick.year}-${tick.month}`}
              textAnchor="start"
              x={xScale(tick.column) ?? 0}
              y={-7}
            >
              {monthFmt.format(new Date(Date.UTC(tick.year, tick.month, 1)))}
            </text>
          ))}
      </g>
    );
  }

  // A column label every `stride` columns, so 24 hours do not overprint each
  // other on a narrow card. Derived from the band width, never measured.
  const stride = Math.max(1, Math.ceil(34 / Math.max(bandWidth, 1)));
  // A highlighted column always names itself; the regular labels it would overprint give way.
  const named = columnHighlight
    ? grid.columnLabels.flatMap((label, column) => (columnHighlight(label) ? [column] : []))
    : [];
  const showsLabel = (column: number) =>
    named.includes(column) ||
    (column % stride === 0 && !named.some((other) => Math.abs(other - column) < stride));

  return (
    <g data-slot="heatmap-axes">
      {grid.rowLabels.map((label, row) => (
        <text
          dominantBaseline="central"
          fill="var(--chart-label)"
          fontSize={11}
          fontWeight={rowHighlight?.(label) ? 700 : undefined}
          key={label}
          textAnchor="end"
          x={-8}
          y={(yScale(row) ?? 0) + bandHeight / 2}
        >
          {label}
        </text>
      ))}
      {grid.columnLabels.map((label, column) =>
        showsLabel(column) && xScale(column) !== undefined ? (
          <text
            fill="var(--chart-foreground-muted)"
            fontSize={11}
            fontWeight={columnHighlight?.(label) ? 700 : undefined}
            key={label}
            textAnchor="middle"
            x={(xScale(column) ?? 0) + bandWidth / 2}
            y={innerHeight + 16}
          >
            {label}
          </text>
        ) : null,
      )}
    </g>
  );
}

// ── Container ────────────────────────────────────────────────────────────────

// Owner decision, 2026-09-27: neither `xDataKey` nor `yDataKey` is compile-time required
// (DEPRECATION.md §2), so both stay optional all the way through — `HeatmapChartUnscoped`
// warns once in development when one is missing; every grid-building read below defaults
// a missing key to `""`, the same "one unnamed column/row" fallback an empty string caller
// value already produced.
type HeatmapChartShellProps = ResolvedProps<HeatmapChartProps, typeof HEATMAP_CHART>;

const HeatmapChartShell = forwardRef<HTMLDivElement, HeatmapChartShellProps>(
  function HeatmapChartShell(
    {
      accessibleDescription: accessibleDescriptionProp,
      accessibleLabel,
      aspectRatio,

      plotHeight,
      cellRadius,
      className,
      data,
      empty,
      emptyMarkScale,
      emptyValue,
      highlight,
      status,
      margin: marginProp,
      mode,
      palette,
      revealOn,
      rowHighlight,
      columnHighlight,
      legendLabels,
      legend,
      showValueHalo,
      labels,
      steps,
      style,
      valueFormat,
      variant,
      valueKey,
      xDataKey,
      xAxisLabel,
      xOrder,
      yDataKey,
      yOrder,
      // Category scrolling — RM-141
      scrollbar,
      window: navigatorWindow,
      defaultWindow,
      onWindowChange,
      minSpan,
      align,
      maxVisibleItems,
      windowDomain,
      zoom,
    },
    ref,
  ) {
    // RM-194: `status` is the chart-state name; the old `loading` flag arrives here
    // already mapped onto it by `useResolvedChartProps`.
    const loading = status === "loading";
    // Per key, so a caller who sets only `empty.message` keeps the default title.
    const emptyTitle = empty.title ?? HEATMAP_CHART.defaults.empty.title;
    const emptyMessage = empty.message ?? HEATMAP_CHART.defaults.empty.message;
    const { locale } = useChartLocale();
    const rootRef = useRef<HTMLDivElement | null>(null);
    const mergedRootRef = useMemo(() => mergeRefs(ref, rootRef), [ref]);
    const formatValue = useChartValueFormatter(valueFormat);
    const valueText = useFormatValueText(valueFormat);
    const formatValueSet = useChartValueSetFormatterFactory(valueFormat);
    const resolvedMode: HeatmapMode = mode ?? (variant === "calendar" ? "dot" : "cell");
    // RM-193 — `labels` replaces `showValues`; the palette-computed default now lives in
    // `HEATMAP_CHART.normalize`, which `useResolvedChartProps` already ran (RM-193 review
    // P2-6) before this shell ever sees `labels` — this only unwraps the `{ show }` shape
    // the `boolean-to-labels` alias transform can still leave behind. No fallback here:
    // duplicating `palette === "diverging"` a second time is what the review flagged.
    const resolvedShowValues = isDataLabelsOn(labels, false);
    const margin = useMemo(
      () =>
        resolveChartMargin(
          marginProp,
          variant === "calendar" ? DEFAULT_CALENDAR_MARGIN : DEFAULT_MATRIX_MARGIN,
        ),
      [marginProp, variant],
    );

    // #695: in a `ChartMultiples` panel the rows, the columns and (shared y) the ramp are the
    // grid's, so the same cell sits at the same place and an equal value has an equal shade.
    const facet = useChartFacetScope();
    const panelRows = facet?.panelRows;
    const rampExtent = facet?.colorExtent;
    const columnOrder = useMemo(
      () => xOrder ?? (panelRows ? mergeLabelOrder(panelRows, xDataKey ?? "") : undefined),
      [panelRows, xDataKey, xOrder],
    );
    const rowOrder = useMemo(
      () => yOrder ?? (panelRows ? mergeLabelOrder(panelRows, yDataKey ?? "") : undefined),
      [panelRows, yDataKey, yOrder],
    );
    const grid = useMemo(() => {
      if (data.length === 0) return EMPTY_GRID;
      return variant === "calendar"
        ? buildCalendarGrid(data, xDataKey ?? "", valueKey)
        : buildMatrixGrid(data, xDataKey ?? "", yDataKey ?? "", valueKey, columnOrder, rowOrder);
    }, [columnOrder, data, rowOrder, valueKey, variant, xDataKey, yDataKey]);

    const scale = useMemo(
      () => buildHeatmapScale(grid, palette, steps, resolvedShowValues, highlight, rampExtent),
      [grid, highlight, palette, rampExtent, resolvedShowValues, steps],
    );

    // Category scrolling — RM-141: a COLUMN window. `"auto"` shows as many
    // columns as a readable band allows at the measured plot width (unknown
    // until the body has measured: no strip before that).
    const [plotWidth, setPlotWidth] = useState(0);
    const categoryWindow = useCategoryWindow(
      {
        scrollbar,
        window: navigatorWindow,
        defaultWindow,
        onWindowChange,
        minSpan,
        align,
        maxVisibleItems,
        windowDomain,
        zoom,
      },
      grid.columns,
      plotWidth > 0
        ? maxReadableCategories(plotWidth - margin.left - margin.right, "bottom", 16)
        : grid.columns,
    );
    const stripThickness = useCategoryStripThickness(categoryWindow);
    const windowActive = categoryWindow.active && !loading && grid.cells.length > 0;
    // Pinch zoom slices the same column window with no strip. Matrix only: a
    // calendar scrolls its weeks sideways natively, which a zoom would claim.
    const zoomOn = variant !== "calendar" && !loading && grid.cells.length > 0;
    const windowSliced = windowActive || (zoomOn && categoryWindow.zoomed);
    const windowStart = categoryWindow.start;
    const windowEnd = categoryWindow.end;
    const columnWindow = useMemo(
      () => (windowSliced ? { start: windowStart, end: windowEnd } : undefined),
      [windowSliced, windowEnd, windowStart],
    );
    const labelOfColumn = useCallback(
      (index: number) => grid.columnLabels[index] ?? "",
      [grid.columnLabels],
    );
    // `windowDomain="visible"` refits the ramp to the window; `"all"` (default)
    // keeps the full grid's ramp so a colour means the same value while scrolling.
    const bodyScale = useMemo(
      () =>
        columnWindow && categoryWindow.windowDomain === "visible"
          ? buildHeatmapScale(
              {
                ...grid,
                cells: grid.cells.filter(
                  (cell) => cell.column >= columnWindow.start && cell.column < columnWindow.end,
                ),
              },
              palette,
              steps,
              resolvedShowValues,
              highlight,
              rampExtent,
            )
          : scale,
      [
        categoryWindow.windowDomain,
        columnWindow,
        grid,
        highlight,
        palette,
        rampExtent,
        resolvedShowValues,
        scale,
        steps,
      ],
    );
    // The strip's shadow: one row per column, its largest value.
    const columnOverview = useMemo(() => {
      if (!windowActive) return undefined;
      const rows: { value: number | null }[] = Array.from({ length: grid.columns }, () => ({
        value: null,
      }));
      for (const cell of grid.cells) {
        const row = rows[cell.column];
        if (row && cell.value !== null && (row.value === null || cell.value > row.value)) {
          row.value = cell.value;
        }
      }
      return rows;
    }, [grid, windowActive]);

    const dateFmt = useMemo(
      () =>
        new Intl.DateTimeFormat(locale, {
          weekday: "short",
          year: "numeric",
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        }),
      [locale],
    );
    const formatColumnLabel = useCallback(
      (cell: HeatmapCellDatum) => (cell.date ? dateFmt.format(cell.date) : cell.x),
      [dateFmt],
    );

    const tChart = useChartTranslate();
    const summary = useMemo(
      () =>
        heatmapSummary(
          {
            rows: grid.rows,
            columns: grid.columns,
            calendar: variant === "calendar",
            peak: scale.peak,
            missing: scale.missingCount,
          },
          formatValue,
          tChart,
        ),
      [tChart, formatValue, grid.columns, grid.rows, scale.missingCount, scale.peak, variant],
    );

    // A panel's title is its name, so without this the grid would never say what it holds.
    const accessibleDescription = useDescriptionWithNote(
      accessibleLabel ?? summary,
      accessibleDescriptionProp ?? (facet && accessibleLabel ? summary : undefined),
    );
    const {
      role,
      "aria-label": ariaLabel,
      "aria-describedby": ariaDescribedby,
      tabIndex,
      descId,
    } = useChartA11yContainerProps(accessibleLabel ?? summary, accessibleDescription);

    // Empty is a STATE of the chart region, not an exit from it (#256): it renders
    // inside the same aspect-ratio box as the cells and the loading skeleton, so
    // the region keeps its footprint, its figure name and its slot when a filter
    // empties the grid or data arrives.
    const isEmpty = grid.cells.length === 0 && !loading;

    // A calendar never squeezes its week columns below the point where a month
    // tick stops being legible — it scrolls instead. The scroll box is OUTSIDE
    // `ChartParentSize` because a box that measures its own scrolling content cannot
    // settle.
    const minPlotWidth =
      variant === "calendar" && !windowActive
        ? grid.columns * MIN_CALENDAR_COLUMN_PX + margin.left + margin.right
        : 0;

    // RM-118: the live-hovered cell, lifted here from `HeatmapBody` (which owns
    // the pointer math) so `HeatmapLegend` below — a SIBLING of the measured
    // plot box, outside `HeatmapProvider` — can move its marker with it.
    const [liveHover, setLiveHover] = useState<HeatmapHoverContextValue>({
      hovered: null,
      pointer: null,
    });

    return (
      <ChartPlotRoot
        aria-describedby={ariaDescribedby}
        aria-label={ariaLabel}
        className={cn("flex w-full flex-col gap-2", className)}
        data-slot="heatmap-chart"
        fillsFrame
        ref={mergedRootRef}
        role={role}
        style={style}
        tabIndex={tabIndex}
      >
        <ChartA11yLabel descId={descId} description={accessibleDescription} />
        <ChartPlotBox
          plotBox={{
            aspectRatio,
            plotHeight,
            defaultPlotHeight: variant === "calendar" ? "6 / 1" : "16 / 9",
          }}
          className="relative w-full overflow-x-auto"
        >
          {isEmpty ? (
            // The one live region of the empty state. `StatePanel kind="empty"`
            // carries no role of its own, so the wrapper announces it.
            <div
              aria-live="polite"
              className="size-full"
              data-slot="heatmap-chart-empty"
              role="status"
            >
              <StatePanel
                actions={empty.action}
                className="size-full gap-1 overflow-hidden py-2"
                description={emptyMessage}
                kind="empty"
                title={emptyTitle}
              />
            </div>
          ) : (
            <div className="h-full" style={minPlotWidth ? { minWidth: minPlotWidth } : undefined}>
              <ChartParentSize>
                {({ width, height }) =>
                  width > 0 && height > 0 ? (
                    <HeatmapBody
                      cellRadius={cellRadius}
                      emptyMarkScale={emptyMarkScale}
                      emptyValue={emptyValue}
                      formatColumnLabel={formatColumnLabel}
                      formatValue={formatValue}
                      valueText={valueText}
                      grid={grid}
                      height={height}
                      loading={loading}
                      margin={margin}
                      mode={resolvedMode}
                      onHoverChange={setLiveHover}
                      columnWindow={columnWindow}
                      onPlotWidth={setPlotWidth}
                      revealOn={revealOn}
                      rowHighlight={rowHighlight}
                      columnHighlight={variant === "calendar" ? undefined : columnHighlight}
                      scale={bodyScale}
                      showValueHalo={showValueHalo}
                      showValues={resolvedShowValues}
                      variant={variant}
                      width={width}
                    />
                  ) : null
                }
              </ChartParentSize>
            </div>
          )}
          {/* Pinch zoom over the columns: nothing at rest. */}
          <CategoryZoom
            containerRef={rootRef}
            count={grid.columns}
            enabled={zoomOn}
            labelOf={labelOfColumn}
            margin={margin}
            state={categoryWindow}
          />
        </ChartPlotBox>
        {/* Category scrolling — RM-141: the column strip, in the flow under the
          plot box (outside its height). */}
        {windowActive ? (
          <CategoryNavigatorStrip
            count={grid.columns}
            data={columnOverview}
            inset={{ start: margin.left, end: margin.right }}
            orientation="horizontal"
            state={categoryWindow}
            thickness={stripThickness}
            valueKeys={HEATMAP_OVERVIEW_KEYS}
          />
        ) : null}
        {xAxisLabel && !isEmpty ? (
          <p
            className="text-center text-caption text-muted-foreground"
            data-slot="heatmap-x-axis-label"
          >
            {xAxisLabel}
          </p>
        ) : null}
        {legend && !isEmpty ? (
          <HeatmapLegend
            continuous={bodyScale.continuous}
            emptyValue={emptyValue}
            formatValue={formatValue}
            formatValueSet={formatValueSet}
            hi={bodyScale.hi}
            hover={liveHover.hovered?.value ?? null}
            labelMode={legendLabels}
            lo={bodyScale.lo}
            missingCount={bodyScale.missingCount}
            swatches={bodyScale.swatches}
            zeroCount={bodyScale.zeroCount}
          />
        ) : null}
      </ChartPlotRoot>
    );
  },
);

// Unwrapped implementation; the public docblock sits on `HeatmapChart` below.
const HeatmapChartBase = forwardRef<HTMLDivElement, HeatmapChartShellProps>(
  function HeatmapChart(props, ref) {
    const { copyValueOnActivate, datapointLabel, maxInteractiveDatapoints, onDatapointClick } =
      props;
    return (
      <AutoChartDatapointProvider
        copyValueOnActivate={copyValueOnActivate}
        datapointLabel={datapointLabel}
        maxInteractiveDatapoints={maxInteractiveDatapoints}
        onDatapointClick={onDatapointClick}
      >
        <HeatmapChartShell {...props} ref={ref} />
      </AutoChartDatapointProvider>
    );
  },
);

// Selection input (RM-073): mounted outermost so marks AND the datapoint
// layer's accessible names read it; with `selectionStates` unset it adds no DOM.
// Unwrapped implementation; the public docblock sits on `HeatmapChart` below (RM-187).
const HeatmapChartUnscoped = forwardRef<HTMLDivElement, HeatmapChartProps>(
  function HeatmapChart(rawProps, ref) {
    // RM-185: every default comes from the definition (`HEATMAP_CHART`), aliases first.
    // RM-193: `HEATMAP_CHART.normalize` fills the palette-computed `labels` default;
    // `useResolvedChartProps` now calls it itself, inside its own memo (RM-193 review
    // P2-6) — `labels` below is already resolved, not only the defaults `resolveProps`
    // fills on its own.
    const props = useResolvedChartProps(HEATMAP_CHART, rawProps) as HeatmapChartShellProps;
    // Owner decision, 2026-09-27 (F2, DEPRECATION.md §2): neither pair is compile-time
    // required, so this is the runtime diagnostic that replaces the old type error —
    // dev-only, silent in production, one message per missing key per page load.
    // `warnChartOnce` (review R2-1) dedupes through the SAME shared, test-resettable set
    // every other chart warning uses — a local module-level `Set` never gets cleared by
    // `resetWarnOnce()`, which leaked a warned message across tests in file order.
    useEffect(() => {
      if (!props.xDataKey) {
        warnChartOnce(
          "HeatmapChart:xDataKey",
          "[brand-ui/charts] HeatmapChart needs `xDataKey` (or the deprecated `x`); every " +
            "row is collapsing onto one unnamed column until one is given.",
        );
      }
      if (!props.yDataKey && props.variant !== "calendar") {
        warnChartOnce(
          "HeatmapChart:yDataKey",
          "[brand-ui/charts] HeatmapChart needs `yDataKey` (or the deprecated `y`); every " +
            "row is collapsing onto one unnamed row until one is given.",
        );
      }
    }, [props.variant, props.xDataKey, props.yDataKey]);
    // RM-145: the selection session + toolbar; a pass-through with gestures off.
    const containerSelection = useContainerSelection(props, props.xDataKey, {
      rows: props.data,
      selectionStates: props.selectionStates,
    });
    return containerSelection.wrap(
      // RM-143/144: a pass-through unless gestures AND a handler are set.
      <HeatmapSelectionScope
        onSelectionIntent={props.onSelectionIntent}
        selectionConfirm={props.selectionConfirm}
        selectionField={props.selectionField}
        selectionGestures={props.selectionGestures}
        selectionHitRule={props.selectionHitRule}
        selectionToolbar={props.selectionToolbar}
        x={props.xDataKey ?? ""}
        y={props.yDataKey ?? ""}
      >
        <ChartSelectionProvider
          dimExcluded={props.dimExcluded}
          selectionStates={props.selectionStates}
        >
          <HeatmapChartBase {...props} ref={ref} />
        </ChartSelectionProvider>
      </HeatmapSelectionScope>,
    );
  },
);

// RM-187: scopes this chart's `messages` overrides (the `messages` group) to
// its subtree — see `chart-messages.tsx`. Renders no DOM of its own.
/**
 * Two discrete dimensions × one value: `weekday × hour × count`,
 * `product × region × revenue`, or a year of days.
 *
 * With `onDatapointClick` (or `copyValueOnActivate`) set, the body is wrapped in
 * a `ChartDatapointProvider` so the cells can register keyboard targets — the
 * provider has to sit ABOVE whatever registers. With neither set there is no
 * provider, no layer and no extra DOM.
 *
 * @dataShape two categorical axes (weekday by hour, for example) with one numeric value per
 *   cell — ticket volume, event counts; many small cells favour mode="dot" over the default
 *   cell fill
 * @dataShape one measure per calendar day over several months, as variant="calendar"
 * @avoidWhen more than about 10 columns of continuous data, or exact cell values matter
 *   more than the pattern
 * @avoidWhen fewer than about two months of days — too sparse to read as a calendar grid
 */
export const HeatmapChart = forwardRef<HTMLDivElement, HeatmapChartProps>(function HeatmapChart(
  { messages, ...props },
  ref,
) {
  return (
    <ChartMessagesScope messages={messages}>
      <HeatmapChartUnscoped {...props} ref={ref} />
    </ChartMessagesScope>
  );
});

HeatmapChart.displayName = "HeatmapChart";
