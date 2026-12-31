"use client";

import { estimateTextWidth } from "./use-text-measurer";
import type { scaleBand } from "@visx/scale";
import type { Transition } from "motion/react";
import { motion } from "motion/react";
import { memo, useId, useMemo } from "react";
import { useSvgId } from "./svg-id";
import { DEFAULT_ANIMATION_DURATION_MS } from "./animation";
import {
  HaloText,
  UNIT_STACK_EMPHASIS,
  UnitStack,
  type UnitStackDirection,
  type UnitStackKind,
} from "../marks";
import { cumulativeStackSegments, insetStackSegment, stackBounds } from "./bar-stacking";
import {
  chartCssVars,
  type ChartPalette,
  type Margin,
  resolvePalette,
  useChart,
  useChartStable,
  useYScale,
} from "./chart-context";
import {
  type ChartDatapointTarget,
  padDatapointRect,
  useActivateDatapoint,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "./chart-datapoint-layer";
import { useChartValueSetFormatter } from "./chart-formatters";
import type { ChartValueFormat } from "./value-format";
import { useBarChartContext } from "./bar-chart-context";
import { useChartLegendHover } from "./legend/legend-hover";
import { ChartSelectionMark, resolveMarkPaint, useChartSelection } from "./chart-selection";
import { transitionWithDelay } from "./motion-utils";
import { useHighDecoration } from "./use-high-decoration";
import { useResolvedRadius } from "./use-resolved-radius";
import {
  HAIRLINE_HATCH_OUTLINE_WIDTH,
  hairlineHatchId,
  isHatchableFill,
  isPaletteFill,
  makeHairlineHatch,
  makeSeriesPattern,
  seriesPatternId,
  type SeriesFillStyle,
} from "./series-pattern";
import { isLoadingChromePhase } from "./y-domain-utils";
import { SELECTION_EXCLUDED_OPACITY } from "./chart-opacity";
import { BAR_PART } from "../definitions/parts/bar.definition";
import { useResolvedChartProps } from "./use-resolved-chart-props";

/** The Unicode MINUS SIGN (not a hyphen) a negative bar's value label signs with. */
const MINUS_SIGN = "−";

/**
 * A `labels` value label hides below this per-bar pixel width rather than
 * shrinking `text-chart-value` below `text-meta` — styling-and-tokens.md
 * "Type is a role, not a size". Wide enough for a halo'd 2-3 digit compact
 * label ("128", "1.2K") at the role's default size.
 */
const MIN_LABEL_BAR_WIDTH = 20;

/** Gap in px between a bar's far end and an `"outside"` value label. */
const VALUE_LABEL_GAP = 6;

/** Gap in px between a bar's far end and an `"inside"` value label. */
const VALUE_LABEL_INSET = 10;

type ScaleBand<Domain extends { toString(): string }> = ReturnType<typeof scaleBand<Domain>>;

/** Stable empty array so a non-interactive BarChart never re-registers targets. */
const EMPTY_BAR_TARGETS: ChartDatapointTarget[] = [];

interface BarGeometry {
  /** RM-113: the segment's `[lo, hi]` value extent when drawn from a stack layout. */
  extent?: readonly [number, number];
  index: number;
  value: number;
  categoryValue: string;
  datum: Record<string, unknown>;
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * The raw `scale(value)` pixel position along the value axis (RM-027) — the
   * bar's FAR end from the zero baseline regardless of sign. Used to place
   * `labels` value labels and the negative-bar asymmetric radius without
   * re-deriving it from `x`/`y`/`width`/`height` and the sign of `value`.
   */
  valuePos: number;
}

/**
 * Path for a bar whose value is negative: capsule radius on the OUTER end
 * only (the end farthest from the zero baseline), square on the end that
 * meets it — lieflat G10 Diverging Bar. `radius` is clamped to the box.
 */
function negativeBarPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  isHorizontal: boolean,
): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (r <= 0) {
    return `M${x},${y} h${width} v${height} h${-width} Z`;
  }
  if (isHorizontal) {
    // Outer end is the LEFT edge (grows leftward from the zero baseline on
    // the right): round its two corners; the right edge stays square.
    return [
      `M${x + r},${y}`,
      `H${x + width}`,
      `V${y + height}`,
      `H${x + r}`,
      `A${r},${r} 0 0 1 ${x},${y + height - r}`,
      `V${y + r}`,
      `A${r},${r} 0 0 1 ${x + r},${y}`,
      "Z",
    ].join(" ");
  }
  // Vertical: outer end is the BOTTOM edge (grows downward from the zero
  // baseline above): round its two corners; the top edge stays square.
  return [
    `M${x},${y}`,
    `H${x + width}`,
    `V${y + height - r}`,
    `A${r},${r} 0 0 1 ${x + width - r},${y + height}`,
    `H${x + r}`,
    `A${r},${r} 0 0 1 ${x},${y + height - r}`,
    `V${y}`,
    "Z",
  ].join(" ");
}

/**
 * A bar's drill-down target (#349). The rect is the bar's own box shifted into
 * container coordinates (the bars live inside a `translate(margin)` group) and
 * padded up to the WCAG 2.5.8 minimum, so a 4px-tall bar is still clickable.
 */
function barTarget(
  bar: BarGeometry,
  dataKey: string,
  seriesIndex: number,
  margin: Margin,
): ChartDatapointTarget {
  return {
    id: `${dataKey}:${bar.index}`,
    index: bar.index,
    seriesIndex,
    seriesKey: dataKey,
    seriesLabel: dataKey,
    datum: bar.datum,
    value: bar.value,
    category: bar.categoryValue,
    rect: padDatapointRect({
      x: bar.x + margin.left,
      y: bar.y + margin.top,
      width: bar.width,
      height: bar.height,
    }),
  };
}

export type BarLineCap = "round" | "butt" | number;
export type BarAnimationType = "grow" | "fade";

/**
 * Value-label spec (RM-110): `placement` `"inside"` | `"outside"` | `"auto"`
 * (inside when the label fits within the bar's length, else outside —
 * default); `visibility` `"always"` (default) | `"hover"` (only the hovered
 * bar prints its value).
 */
export interface BarShowValuesSpec {
  placement?: "inside" | "outside" | "auto";
  visibility?: "always" | "hover";
  /**
   * Label only the bars this returns `true` for — the few columns that are the story,
   * while the context bars stay bare. Receives the raw datum and its row index.
   * Default: every bar is labelled.
   */
  filter?: (datum: Record<string, unknown>, index: number) => boolean;
  /**
   * Explicit on/off, the shared `data-labels` group's own member: `false` turns the
   * label off even though the rest of this object may be a real spec (`placement`,
   * `visibility`, `filter`). Unset: an object means on, same as every other
   * {@link BarShowValues} member.
   */
  show?: boolean;
}

/**
 * `true`/`"outside"` place the value label just past the bar's far end;
 * `"inside"` places it just inside; a {@link BarShowValuesSpec} adds an explicit
 * `show` on/off, hover-only visibility, and its own `"auto"` placement — fits the
 * label inside the bar when there's room, else outside. Its default placement is
 * therefore `"auto"`, not `"outside"`: `{ show: true }` is NOT the same as `true`.
 * See {@link BarProps.labels}.
 */
export type BarShowValues = boolean | "outside" | "inside" | BarShowValuesSpec;

/** Label box along the value axis for `"auto"` placement: font px × this ≈ line box. */
const AUTO_LABEL_LINE_FACTOR = 1.3;
/** `text-chart-value` resolves to the `meta` size (≈ 12 px) — the `"auto"` fit estimate. */
const AUTO_VALUE_FONT_PX = 12;

// BarChart — RM-113: a stack segment (percent / diverging / ordered /
// totalled stacks) centres its label whatever the placement, shows its share
// in a percent stack, and hides it when the segment is shorter than this
// along the value axis.
const MIN_SEGMENT_LABEL_LENGTH = 24;

/**
 * Identifies the one "hero" bar `highlightKey` picks out. A string/number is
 * matched against the bar's category value (`==`-free, via `String(…)`); a
 * function receives the raw datum and its row index.
 */
export type BarHighlightKey =
  | string
  | number
  | ((datum: Record<string, unknown>, index: number) => boolean);

export interface BarProps {
  /** Key in data to use for y values */
  dataKey: string;
  /**
   * Series display name: legend and tooltip text. Unset falls back to `dataKey`, same
   * as `Line`/`Area`'s `name`.
   */
  name?: string;
  /** Y-scale group id for vertical bars (Recharts `yAxisId`). Default: `"left"`. */
  yAxisId?: string | number;
  /** Fill color for the bar. Can be a color, gradient url, or pattern url. Default: var(--chart-line-primary) */
  fill?: string;
  /** Color for tooltip dot. Use when fill is a gradient/pattern. Default: uses fill value */
  stroke?: string;
  /**
   * How the bar is painted. `"solid"` (default) is the flat series fill —
   * today's behaviour. `"hatch"` draws the series as an OUTLINED hairline hatch
   * in its own colour, at any decoration level: the quiet voice next to a solid
   * lead (a comparison, a projection, last year). `fill` must be a colour; a
   * `url()` fill is left as authored. A per-row colour (`colorBy`,
   * `highlightKey`) still wins and paints solid.
   */
  fillStyle?: SeriesFillStyle;
  /** Line cap style for bar ends: "round", "butt", or a number for custom radius. Default: "round" */
  lineCap?: BarLineCap;
  /** Whether to animate the bars. Default: true */
  animate?: boolean;
  /** Animation type: "grow" (height) or "fade" (opacity + blur). Default: "grow" */
  animationType?: BarAnimationType;
  /** Opacity when not hovered (when another bar is hovered). Default: 0.3 */
  fadedOpacity?: number;
  /** Stagger delay between bars in seconds. Auto-calculated if not provided. */
  staggerDelay?: number;
  /**
   * Gap between this series' stacked segments and their neighbours, in
   * pixels. Each boundary between two segments loses half of it from this
   * side; the stack's baseline and total never move. Default: the parent
   * `BarChart`'s `stackGap` (0).
   */
  stackGap?: number;
  /** Gap between grouped bars in pixels. Default: 4 */
  groupGap?: number;
  /**
   * @deprecated Use `labels` — the same values (ADR 0042 A.3, row 12). Read until 7.0.0, with
   * one development warning; when both are set, `labels` wins.
   */
  showValues?: BarShowValues;
  /**
   * Print each bar's value as a `HaloText` label (the `text-chart-value`
   * role, 800-weight — lieflat G3 Chunky Bars). `true`/`"outside"` place it
   * just past the bar's far end; `"inside"` places it just inside. A
   * negative bar's label is signed with a "−" (U+2212, not a hyphen) glyph.
   * A bar narrower than `MIN_LABEL_BAR_WIDTH` hides its label rather than
   * shrinking below `text-meta`. Default: off.
   *
   * A {@link BarShowValuesSpec} (RM-110) adds `"auto"` placement, hover-only
   * visibility and an explicit `show` on/off. The object form's `placement`
   * defaults to `"auto"` (inside when the label fits, else outside) — so
   * `{ show: true }` is NOT the same as `true`, which always places the label
   * outside. In a stack drawn from a layout (percent, diverging, ordered or
   * totalled — RM-113) each segment centres its label whatever the placement,
   * a percent segment prints its share, and a segment shorter than 24 px
   * along the value axis stays unlabelled.
   */
  labels?: BarShowValues;
  /**
   * How `labels` prints this series' numbers — a preset or a spec (`{ suffix: " %" }`,
   * `{ style: "currency", abbreviate: true }`, `{ sign: "always" }`). One notation for the whole
   * series, as without it. Unset: today's locale number. A percent stack still prints shares.
   */
  valueFormat?: ChartValueFormat;
  /**
   * Draw each bar as a countable `UnitStack` of `floor(value / unit)` rungs
   * (vertical bars, `kind="rung"`) or ticks (horizontal bars,
   * `kind="tick"`) instead of a solid fill — lieflat F1 Rung Bars. The rung
   * pitch is derived from the value scale, not the bar's own pixel span, so
   * one rung is worth the same amount in every column and the ladder never
   * counts past the bar's own value (#241) — a value that is not an exact
   * multiple of `unit` draws an honest partial. Width and opacity jitter via
   * `seededRnd`, keyed per bar so neighbours never jitter in lockstep; every
   * 5th unit draws heavier so the stack stays countable. Renders instantly
   * (no `animate`/`animationType` grow-in). Default: off (solid fill).
   */
  unit?: number;
  /**
   * Mark ONE bar as this series' "hero": it draws in `--chart-foreground`
   * ink while every OTHER bar draws from `palette` instead of `fill` —
   * lieflat's one-hero-bar-in-ink convention. A string/number is matched
   * against the bar's category value; a function receives `(datum, index)`.
   * Default: off (every bar draws `fill`).
   */
  highlightKey?: BarHighlightKey;
  /**
   * How `highlightKey` sets the hero apart. `"ink"` (default): the hero draws in
   * `--chart-foreground` and the others from `palette`. `"dim"`: every bar keeps its own fill
   * (and `fillStyle`), and the others step back to a low opacity — use it when the colour
   * carries the series, as in a grouped or stacked chart. A function `highlightKey` that
   * matches nothing dims the whole series.
   */
  highlightMode?: "ink" | "dim";
  /**
   * Palette the non-hero bars draw from when `highlightKey` is set, via
   * `resolvePalette` (RM-018). Default: `"categorical"`.
   */
  palette?: ChartPalette;
  /**
   * Draw a 0.8px `--chart-foreground-muted` hairline at the zero baseline
   * across the whole plot. Default: auto — shown whenever ANY bar series in
   * this chart has a negative value; pass `false` to force it off on this
   * series, or `true` to force it on even with all-positive data.
   */
  zeroLine?: boolean;
}

interface BarInnerProps extends BarProps {
  barScale: ScaleBand<string>;
  bandWidth: number;
  barXAccessor: (d: Record<string, unknown>) => string;
}

interface AnimatedBarProps {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  rx: number;
  ry: number;
  index: number;
  isFaded: boolean;
  animationType: BarAnimationType;
  /**
   * The zero-baseline pixel coordinate along the value axis (RM-027) — where
   * the bar grows FROM. `innerHeight` for a vertical, all-positive series
   * (the pre-RM-027 constant) or `0` for a horizontal one; a diverging
   * series' actual `scale(0)` otherwise, so a negative bar grows from the
   * zero line rather than from the plot's far edge.
   */
  baseline: number;
  fadedOpacity: number;
  staggerDelay: number;
  enterTransition?: Transition;
  revealEpoch: number;
  /** Held by the in-view gate (#175): render the pre-enter state, don't grow yet. */
  held?: boolean;
  isHorizontal: boolean;
  /** Loading-chrome pulse class, applied instead of a real fill while data is fabricated. */
  className?: string;
  /** Pointer drill-down (#349); the keyboard path is the sibling target layer. */
  onClick?: (event: React.MouseEvent) => void;
  /** Hairline edge (`fillStyle="hatch"`). Unset: no stroke attribute is written. */
  outline?: string;
}

function AnimatedBar({
  x,
  y,
  width,
  height,
  fill,
  rx,
  ry,
  index,
  isFaded,
  animationType,
  baseline,
  fadedOpacity,
  staggerDelay,
  enterTransition,
  revealEpoch,
  held = false,
  isHorizontal,
  className,
  onClick,
  outline,
}: AnimatedBarProps) {
  const outlineWidth = outline ? HAIRLINE_HATCH_OUTLINE_WIDTH : undefined;
  const enterAnim = transitionWithDelay(enterTransition, index * staggerDelay);

  if (animationType === "fade") {
    const fadeInitial = { opacity: 0, filter: "blur(2px)" };
    return (
      <motion.rect
        // Held (#175): stay at the pre-enter state; the release bumps
        // `revealEpoch`, which remounts this rect and plays initial → target.
        animate={
          held
            ? fadeInitial
            : {
                opacity: isFaded ? fadedOpacity : 1,
                filter: "blur(0px)",
              }
        }
        className={className}
        fill={fill}
        height={height}
        initial={fadeInitial}
        key={`fade-${index}-${revealEpoch}`}
        onClick={onClick}
        rx={rx}
        ry={ry}
        stroke={outline}
        strokeWidth={outlineWidth}
        transition={enterAnim}
        width={width}
        x={x}
        y={y}
      />
    );
  }

  const initial = isHorizontal
    ? { width: 0, height, x: baseline, y }
    : { width, height: 0, x, y: baseline };
  const target = isHorizontal ? { width, height, x, y } : { width, height, x, y };

  return (
    <g
      opacity={isFaded ? fadedOpacity : 1}
      style={{ transition: "opacity var(--t-fast) var(--ease-standard)" }}
    >
      <motion.rect
        animate={held ? initial : target}
        className={className}
        fill={fill}
        initial={initial}
        key={`grow-${index}-${revealEpoch}`}
        onClick={onClick}
        rx={rx}
        ry={ry}
        stroke={outline}
        strokeWidth={outlineWidth}
        transition={enterAnim}
      />
    </g>
  );
}

const BarInner = memo(function BarInner({
  dataKey,
  yAxisId,
  fill = chartCssVars.linePrimary,
  fillStyle = "solid",
  lineCap = "round",
  animate = true,
  animationType = "grow",
  fadedOpacity = 0.3,
  staggerDelay,
  stackGap: stackGapProp,
  groupGap = 4,
  labels,
  valueFormat,
  unit,
  highlightKey,
  highlightMode = "ink",
  palette,
  barScale,
  bandWidth,
  barXAccessor,
}: BarInnerProps) {
  const {
    data,
    margin,
    yScale: chartYScale,
    innerHeight,
    isLoaded,
    hoveredBarIndex,
    lines,
    orientation,
    stacked,
    stackOffsets,
    stackMode,
    stackExtents,
    stackGap: chartStackGap,
    animationDuration,
    enterTransition,
    revealEpoch = 0,
    revealHeld = false,
    chartPhase,
  } = useChart();
  const { barColorOf, barCrossInset = 0 } = useBarChartContext();
  // RM-164: this Bar's own `stackGap` wins over the chart's.
  const stackGap = stackGapProp ?? chartStackGap ?? 0;

  // While the chart shows loading chrome, the rendered rows are fabricated
  // placeholder data (generateCategoricalSkeletonData) — paint bars with a
  // neutral skeleton fill + pulse instead of the real series color so they
  // can't be mistaken for real values (mirrors Line/Area's stroke de-emphasis).
  const isLoadingPhase = isLoadingChromePhase(chartPhase);

  // Decoration pattern fill: active only under high decoration AND for palette fills
  const high = useHighDecoration();
  const patternRawScope = useSvgId();

  // Calculate stagger delay automatically if not provided
  // Total animation duration (default DEFAULT_ANIMATION_DURATION_MS, 1100ms):
  // 40% for stagger spread and 60% for bar animation
  const totalAnimDuration = animationDuration || DEFAULT_ANIMATION_DURATION_MS;
  const staggerSpread = totalAnimDuration * 0.4; // 40% of time for stagger spread
  const calculatedStaggerDelay =
    staggerDelay ?? (data.length > 1 ? staggerSpread / 1000 / data.length : 0);
  const uniqueId = useId();
  const selection = useChartSelection();

  const isHorizontal = orientation === "horizontal";

  // Find the index of this bar series among all bar series
  const { hoveredIndex: legendHoveredIndex } = useChartLegendHover();

  const seriesIndex = useMemo(() => {
    const idx = lines.findIndex((l) => l.dataKey === dataKey);
    return idx >= 0 ? idx : 0;
  }, [lines, dataKey]);

  // Decoration: pattern fill when high decoration + palette fill
  // The hairline seam: an explicit `fillStyle="hatch"` is the author's choice, so
  // it holds at every decoration level and outranks the high-decoration swap.
  const useHatch = fillStyle === "hatch" && isHatchableFill(fill);
  const usePattern = !useHatch && high && isPaletteFill(fill);
  const patternId = useHatch
    ? hairlineHatchId(seriesIndex, patternRawScope)
    : seriesPatternId(seriesIndex, patternRawScope);
  // Loading chrome overrides the series fill with a neutral skeleton token —
  // the real fill (and pattern) is restored automatically on the loading→ready
  // handoff, since `isLoadingPhase` flips false and this expression re-resolves.
  const resolvedFill = isLoadingPhase
    ? "var(--muted)"
    : usePattern || useHatch
      ? `url(#${patternId})`
      : fill;
  const loadingPulseClassName = isLoadingPhase
    ? "animate-pulse motion-reduce:animate-none"
    : undefined;

  const seriesConfig = lines[seriesIndex];
  const valueScale = useYScale(yAxisId ?? seriesConfig?.yAxisId);
  // One notation across every bar's value label in THIS series (#250) — a
  // per-value formatter mixes "1K" beside "400" whenever the series straddles
  // `COMPACT_THRESHOLD`.
  const seriesValues = useMemo(
    () => data.map((d) => d[dataKey]).filter((v): v is number => typeof v === "number"),
    [data, dataKey],
  );
  const formatValue = useChartValueSetFormatter(seriesValues, valueFormat);
  // A `valueFormat` that sets `sign` prints the sign itself ("+4.2" / "−5.6" / "(5.6)") — adding
  // the label's own minus on top would double it.
  const formatOwnsSign =
    typeof valueFormat === "object" &&
    valueFormat.sign !== undefined &&
    valueFormat.sign !== "auto";
  // Percent stacks (RM-113) label each segment with its SHARE, one notation.
  const formatShare = useChartValueSetFormatter(seriesValues, "percent");

  const isLegendDimmed = legendHoveredIndex !== null && legendHoveredIndex !== seriesIndex;

  const seriesCount = lines.length;
  const isLastSeries = seriesIndex === seriesCount - 1;

  // Calculate the width for each bar within a group (for non-stacked)
  const barWidth = useMemo(() => {
    if (!bandWidth || seriesCount === 0) {
      return 0;
    }
    if (stacked) {
      // Stacked bars use full band width (less a comparison column's inset).
      return bandWidth * (1 - 2 * barCrossInset);
    }
    // Leave a gap between grouped bars (controlled by groupGap prop)
    const effectiveGroupGap = seriesCount > 1 ? groupGap : 0;
    const usable = bandWidth * (1 - 2 * barCrossInset);
    return (usable - effectiveGroupGap * (seriesCount - 1)) / seriesCount;
  }, [bandWidth, barCrossInset, seriesCount, stacked, groupGap]);

  // Calculate corner radius based on lineCap. `round` follows the theme's --radius
  // token (resolved to px) so bars square in high decoration and scale
  // with rounder themes — capped at half the bar width so thin bars never lozenge. #165
  const themeRadius = useResolvedRadius();
  const cornerRadius = useMemo(() => {
    if (typeof lineCap === "number") {
      return lineCap;
    }
    if (lineCap === "round" && barWidth) {
      return Math.min(barWidth / 2, themeRadius);
    }
    return 0;
  }, [lineCap, barWidth, themeRadius]);

  // The zero-baseline pixel coordinate along the value axis (RM-027) — bars
  // draw on EITHER side of it now, not just up from a fixed edge. Falls back
  // to the old fixed edge when the scale can't resolve 0 (never happens for a
  // numeric domain in practice), which is what keeps every all-positive
  // series' geometry byte-identical to pre-RM-027.
  const baseline = useMemo(() => {
    const scale = isHorizontal ? chartYScale : valueScale;
    return scale(0) ?? (isHorizontal ? 0 : innerHeight);
  }, [isHorizontal, chartYScale, valueScale, innerHeight]);

  // Geometry is computed ONCE and consumed twice — by the rendered rects and by
  // the keyboard target registry (#349). Deriving the drill-down hit boxes from
  // the same numbers the bars are drawn from is what guarantees a keyboard user
  // lands exactly where a mouse user clicks, without any layout reads.
  const barLayout = useMemo(() => {
    const scale = isHorizontal ? chartYScale : valueScale;
    const layout: BarGeometry[] = [];
    const seriesKeys = lines.map((line) => line.dataKey);

    data.forEach((d, i) => {
      const value = d[dataKey];
      if (typeof value !== "number") {
        return;
      }

      const categoryValue = barXAccessor(d);
      // RM-141: a category outside the container's scroll window has no band —
      // it is not drawn (and registers no target), but `i` stays its index
      // into the FULL data.
      const band = barScale(categoryValue);
      if (band === undefined) {
        return;
      }
      // A comparison column (RM-113) keeps the band's outer edges; the main
      // column steps in by `barCrossInset` of the band on each side.
      const bandPos = band + bandWidth * barCrossInset;
      const valuePos = scale(value) ?? 0;

      // RM-113 extents layout: the segment IS `[lo, hi]` in value space
      // (fraction space for percent), mapped through the one value scale.
      const rowExtents = stackExtents?.get(i);
      const extent = rowExtents?.get(dataKey);
      if (rowExtents && extent) {
        const a = scale(extent[0]) ?? 0;
        const b = scale(extent[1]) ?? 0;
        // RM-164: `stackGap` comes out of the internal boundaries only.
        const [from, to] =
          stackGap > 0
            ? insetStackSegment(extent, [a, b], stackBounds(rowExtents.values()), stackGap)
            : [a, b];
        const start = Math.min(from, to);
        const length = Math.abs(to - from);
        layout.push({
          index: i,
          value,
          categoryValue,
          datum: d,
          x: isHorizontal ? start : bandPos,
          y: isHorizontal ? bandPos : start,
          width: isHorizontal ? length : barWidth,
          height: isHorizontal ? barWidth : length,
          valuePos: b,
          extent,
        });
        return;
      }

      let x: number;
      let y: number;
      let barHeight: number;
      let barW: number;

      if (isHorizontal) {
        // Horizontal bars: category on y-axis, value on x-axis
        barHeight = barWidth;

        if (stacked && stackOffsets) {
          const offsets = stackOffsets.get(i);
          const offset = offsets?.get(dataKey) ?? 0;
          x = scale(offset) ?? 0;
          barW = valuePos - x;
          // RM-164: `stackGap` comes out of the internal boundaries only.
          if (stackGap > 0) {
            const [from, to] = insetStackSegment(
              [offset, offset + value],
              [x, x + barW],
              stackBounds(cumulativeStackSegments(d, seriesKeys, offsets)),
              stackGap,
            );
            x = from;
            barW = to - from;
          }
        } else {
          // Grows from the zero baseline in EITHER direction — a negative
          // value's bar sits to the LEFT of it (RM-027 diverging).
          x = Math.min(baseline, valuePos);
          barW = Math.abs(valuePos - baseline);
        }
        y = stacked
          ? bandPos
          : bandPos + seriesIndex * (barWidth + (seriesCount > 1 ? groupGap : 0));
      } else {
        // Vertical bars: category on x-axis, value on y-axis
        barW = barWidth;

        if (stacked && stackOffsets) {
          barHeight = innerHeight - valuePos;
          const offsets = stackOffsets.get(i);
          const offset = offsets?.get(dataKey) ?? 0;
          const offsetY = scale(offset) ?? innerHeight;
          y = offsetY - barHeight;
          // RM-164: `stackGap` comes out of the internal boundaries only.
          if (stackGap > 0) {
            const [from, to] = insetStackSegment(
              [offset, offset + value],
              [offsetY, y],
              stackBounds(cumulativeStackSegments(d, seriesKeys, offsets)),
              stackGap,
            );
            y = to;
            barHeight = from - to;
          }
        } else {
          // Grows from the zero baseline in EITHER direction — a negative
          // value's bar sits BELOW it (RM-027 diverging).
          y = Math.min(baseline, valuePos);
          barHeight = Math.abs(baseline - valuePos);
        }
        x = stacked
          ? bandPos
          : bandPos + seriesIndex * (barWidth + (seriesCount > 1 ? groupGap : 0));
      }

      layout.push({
        index: i,
        value,
        categoryValue,
        datum: d,
        x,
        y,
        width: barW,
        height: barHeight,
        valuePos,
      });
    });

    return layout;
  }, [
    bandWidth,
    barScale,
    barWidth,
    barXAccessor,
    baseline,
    chartYScale,
    data,
    dataKey,
    groupGap,
    innerHeight,
    isHorizontal,
    lines,
    seriesCount,
    seriesIndex,
    stackGap,
    stackOffsets,
    stackExtents,
    barCrossInset,
    stacked,
    valueScale,
  ]);

  // Which bar (if any) is this series' "hero" — matched against the category
  // value for a string/number key, or the raw datum for a function key.
  const isHeroBar = useMemo(() => {
    if (highlightKey === undefined) {
      return () => false;
    }
    if (typeof highlightKey === "function") {
      const test = highlightKey;
      return (bar: BarGeometry) => test(bar.datum, bar.index);
    }
    const key = String(highlightKey);
    return (bar: BarGeometry) => bar.categoryValue === key;
  }, [highlightKey]);

  // Colours the NON-hero bars draw from, resolved once per render rather than
  // per bar — `resolvePalette` is the one place "which colours" is decided
  // (RM-018). `explicit` mirrors whether THIS Bar's caller chose `palette`.
  const restColors = useMemo(() => {
    if (highlightKey === undefined || highlightMode === "dim") {
      return null;
    }
    const nonHeroCount = barLayout.filter((bar) => !isHeroBar(bar)).length;
    return resolvePalette(palette, nonHeroCount, { explicit: palette !== undefined });
  }, [highlightKey, highlightMode, palette, barLayout, isHeroBar]);

  const datapointsEnabled = useChartDatapointsEnabled();
  const activateDatapoint = useActivateDatapoint();

  const datapointTargets = useMemo(() => {
    if (!datapointsEnabled) {
      return EMPTY_BAR_TARGETS;
    }
    return barLayout.map((bar) => barTarget(bar, dataKey, seriesIndex, margin));
  }, [barLayout, dataKey, datapointsEnabled, margin, seriesIndex]);

  useRegisterDatapointTargets(`bar:${dataKey}`, datapointTargets);

  // Imperative counter walked across the render loop below — `restColors` is
  // sized to the NON-hero count, and bars render in the same order it was
  // built from, so each non-hero bar claims the next colour in turn.
  let nonHeroRenderIndex = 0;

  const renderBar = (bar: BarGeometry) => {
    const { index: i, categoryValue, x, y, width: barW, height: barHeight, valuePos } = bar;
    const onBarClick = activateDatapoint
      ? (event: React.MouseEvent) =>
          activateDatapoint(barTarget(bar, dataKey, seriesIndex, margin), event)
      : undefined;

    const isFaded = (hoveredBarIndex !== null && hoveredBarIndex !== i) || isLegendDimmed;

    // `highlightMode="dim"` (#674): the bars around the hero step back at rest. Pointing at
    // one, or at its series in the legend, brings it back.
    const isDimmed =
      highlightMode === "dim" &&
      highlightKey !== undefined &&
      !isLoadingPhase &&
      hoveredBarIndex !== i &&
      legendHoveredIndex !== seriesIndex &&
      !isHeroBar(bar);
    const barOpacity = Math.min(
      isFaded ? fadedOpacity : 1,
      isDimmed ? SELECTION_EXCLUDED_OPACITY : 1,
    );

    // Use categoryValue as key since it's the unique identifier from data
    const barKey = `bar-${dataKey}-${categoryValue}`;
    const isNegative = bar.value < 0;

    // Highlight (RM-027): the hero bar draws in --chart-foreground ink;
    // every other bar draws from `restColors` instead of the series fill.
    let barFill = resolvedFill;
    // colorBy (RM-113): the row's own colour wins over the series fill.
    const rowColor = isLoadingPhase ? undefined : barColorOf?.(bar.datum);
    if (rowColor) {
      barFill = rowColor;
    }
    if (highlightKey !== undefined && highlightMode === "ink" && !isLoadingPhase) {
      if (isHeroBar(bar)) {
        barFill = "var(--chart-foreground)";
      } else if (restColors) {
        barFill = restColors[nonHeroRenderIndex] ?? resolvedFill;
        nonHeroRenderIndex += 1;
      }
    }
    // The hairline edge belongs to the hatch: a bar a row colour or the hero
    // highlight repainted solid keeps no outline.
    const barOutline = useHatch && !isLoadingPhase && barFill === resolvedFill ? fill : undefined;
    const barOutlineWidth = barOutline ? HAIRLINE_HATCH_OUTLINE_WIDTH : undefined;

    // Apply rounded corners:
    // - For non-stacked: always apply
    // - For stacked with gap: apply to all bars
    // - For stacked without gap: only apply to the last series
    // An extents segment (RM-113) is square: its neighbours butt against it.
    const applyRounding = !bar.extent && (!stacked || stackGap > 0 || isLastSeries);
    const effectiveRx = applyRounding ? cornerRadius : 0;
    const effectiveRy = applyRounding ? cornerRadius : 0;

    // labels (RM-027): unit mode always prints its value on top; a
    // solid bar only when `labels` asks for it. A bar thinner than
    // MIN_LABEL_BAR_WIDTH hides its label rather than shrinking the
    // `text-chart-value` role below `text-meta`.
    const useUnitMode = Boolean(unit && unit > 0) && !isLoadingPhase;
    const labelMode: BarShowValues | undefined = useUnitMode ? "outside" : labels;
    const labelSpec = typeof labelMode === "object" && labelMode !== null ? labelMode : null;
    const thickness = isHorizontal ? barHeight : barW;
    const settled = useUnitMode || !animate || isLoaded;
    // RM-110: a hover-only spec prints only the hovered bar's value.
    const hoverGate = labelSpec?.visibility !== "hover" || hoveredBarIndex === i;
    // BarChart — RM-113: a stack segment shorter than MIN_SEGMENT_LABEL_LENGTH
    // along the value axis stays unlabelled.
    const segmentFits =
      !bar.extent || (isHorizontal ? barW : barHeight) >= MIN_SEGMENT_LABEL_LENGTH;
    const passesFilter = labelSpec?.filter ? labelSpec.filter(bar.datum, bar.index) : true;
    // RM-193 review P2-7: a bare object always meant "on" — `labelSpec?.show` (the shared
    // `data-labels` group's own member, structurally assignable onto this spec since every
    // field of it is optional) is an explicit override when present, so `{ show: false }`
    // truly turns the label off instead of being ignored as "just some other spec".
    const showLabel =
      (labelSpec?.show ?? Boolean(labelMode)) &&
      thickness >= MIN_LABEL_BAR_WIDTH &&
      settled &&
      hoverGate &&
      segmentFits &&
      passesFilter;

    let labelX = 0;
    let labelY = 0;
    let labelAnchor: "start" | "middle" | "end" = "middle";
    // BarChart — RM-113: a percent-stack segment prints its share.
    const labelText =
      bar.extent && stackMode === "percent"
        ? formatShare(bar.extent[1] - bar.extent[0])
        : isNegative && !formatOwnsSign
          ? `${MINUS_SIGN}${formatValue(Math.abs(bar.value))}`
          : formatValue(bar.value);
    if (showLabel && bar.extent) {
      // BarChart — RM-113: a stack segment's label sits in its middle, whatever
      // the placement — "outside" would land on the neighbouring segment.
      labelX = x + barW / 2;
      labelY = y + barHeight / 2;
      labelAnchor = "middle";
    } else if (showLabel) {
      // RM-110 `"auto"`: inside when the label fits within the bar's length.
      const length = isHorizontal ? barW : barHeight;
      const need =
        (isHorizontal
          ? estimateTextWidth(labelText, AUTO_VALUE_FONT_PX)
          : AUTO_VALUE_FONT_PX * AUTO_LABEL_LINE_FACTOR) +
        VALUE_LABEL_INSET * 2;
      const placement = labelSpec
        ? (labelSpec.placement ?? "auto") === "auto"
          ? length >= need
            ? "inside"
            : "outside"
          : labelSpec.placement
        : labelMode;
      const outside = placement !== "inside";
      if (isHorizontal) {
        const crossCenter = y + barHeight / 2;
        labelY = crossCenter;
        if (outside) {
          labelX = isNegative ? valuePos - VALUE_LABEL_GAP : valuePos + VALUE_LABEL_GAP;
          labelAnchor = isNegative ? "end" : "start";
        } else {
          labelX = isNegative ? valuePos + VALUE_LABEL_INSET : valuePos - VALUE_LABEL_INSET;
          labelAnchor = isNegative ? "start" : "end";
        }
      } else {
        labelX = x + barW / 2;
        labelAnchor = "middle";
        labelY = outside
          ? isNegative
            ? valuePos + VALUE_LABEL_GAP
            : valuePos - VALUE_LABEL_GAP
          : isNegative
            ? valuePos - VALUE_LABEL_INSET
            : valuePos + VALUE_LABEL_INSET;
      }
    }
    const valueLabel = showLabel && (
      <HaloText
        className="text-chart-value tabular-nums"
        dominantBaseline="middle"
        textAnchor={labelAnchor}
        x={labelX}
        y={labelY}
      >
        {labelText}
      </HaloText>
    );

    // unit mode (RM-027, F1 Rung Bars): a countable UnitStack instead of
    // a solid fill. Renders instantly — no animate/animationType grow-in,
    // there being no single rect to tween.
    if (useUnitMode) {
      const unitLength = unit as number;
      const absValue = Math.abs(bar.value);
      // A rung's pitch is derived from the VALUE SCALE (px per unit), not
      // from the bar's own pixel span — deriving it from the span makes a
      // rung worth a different amount in every column and, combined with
      // the `i = 0…n-1` fencepost, always understates the value by one
      // unit (#241). `barHeight`/`barW` are already scaled from a
      // zero-based domain (`charts-honesty`), so they map linearly to
      // `absValue` and a stable px-per-unit falls out directly.
      const pixelSpan = isHorizontal ? barW : barHeight;
      const pxPerUnit = absValue > 0 ? (pixelSpan / absValue) * unitLength : 0;
      // Floor, not round: a rung ladder must never count past the value
      // it encodes. A value that is not an exact multiple of `unit` draws
      // an honest partial (a visible remainder above the top rung).
      const unitCount = Math.floor(absValue / unitLength);
      const kind: UnitStackKind = isHorizontal ? "tick" : "rung";
      const direction: UnitStackDirection = isHorizontal
        ? isNegative
          ? "left"
          : "right"
        : isNegative
          ? "down"
          : "up";
      const originX = isHorizontal ? baseline : x + barW / 2;
      const originY = isHorizontal ? y + barHeight / 2 : baseline;
      // The emphatic (every-5th) mark draws UNIT_STACK_EMPHASIS× the
      // ordinary cross-axis length — reserve that headroom so it never
      // overruns into the neighbouring band's bar.
      const crossLength = (isHorizontal ? barHeight : barW) / UNIT_STACK_EMPHASIS;

      const stack = (
        <UnitStack
          direction={direction}
          jitter
          kind={kind}
          length={crossLength}
          markEvery={5}
          n={unitCount}
          // Mark 0 sits one full pitch from the origin, so the top rung
          // lands at the bar's own end (for an exact multiple of
          // `unit`) instead of one unit short of it.
          originOffset={1}
          seed={i}
          step={pxPerUnit}
          stroke={barFill}
          x={originX}
          y={originY}
        />
      );
      return (
        <g key={barKey}>
          {isDimmed ? <g opacity={barOpacity}>{stack}</g> : stack}
          {valueLabel}
        </g>
      );
    }

    if (animate && !isLoaded) {
      return (
        <AnimatedBar
          animationType={animationType}
          baseline={baseline}
          className={loadingPulseClassName}
          enterTransition={enterTransition}
          fadedOpacity={barOpacity}
          fill={barFill}
          height={barHeight}
          held={revealHeld}
          index={i}
          isFaded={isFaded || isDimmed}
          isHorizontal={isHorizontal}
          key={barKey}
          onClick={onBarClick}
          outline={barOutline}
          revealEpoch={revealEpoch}
          rx={effectiveRx}
          ry={effectiveRy}
          staggerDelay={calculatedStaggerDelay}
          width={barW}
          x={x}
          y={y}
        />
      );
    }

    // Negative, non-stacked bars round the OUTER end only (lieflat G10
    // Diverging Bar) — a plain rx/ry rect rounds every corner alike, which
    // reads wrong once the bar no longer sits flush against a fixed edge.
    if (isNegative && !stacked) {
      return (
        <g key={barKey}>
          <path
            className={loadingPulseClassName}
            d={negativeBarPath(x, y, barW, barHeight, cornerRadius, isHorizontal)}
            data-slot="bar-negative"
            fill={barFill}
            onClick={onBarClick}
            opacity={barOpacity}
            stroke={barOutline}
            strokeWidth={barOutlineWidth}
            style={{
              cursor: onBarClick ? "pointer" : "default",
              transition: "opacity var(--t-fast) var(--ease-standard)",
            }}
          />
          {valueLabel}
        </g>
      );
    }

    // Static bar after animation completes. No label (the common,
    // pre-RM-027 case) renders the bare `<rect>` exactly as before —
    // `labels`/`highlightKey`/`unit` all left unset is a byte-identical
    // no-op, not just a visual one.
    const rect = (
      <rect
        className={loadingPulseClassName}
        fill={barFill}
        height={barHeight}
        key={valueLabel ? undefined : barKey}
        onClick={onBarClick}
        opacity={barOpacity}
        rx={effectiveRx}
        ry={effectiveRy}
        stroke={barOutline}
        strokeWidth={barOutlineWidth}
        style={{
          // The bar itself is aria-hidden and NOT focusable — the keyboard
          // path is the sibling ChartDatapointLayer (#349). The pointer
          // cursor is the only affordance this element carries.
          cursor: onBarClick ? "pointer" : "default",
          transition: "opacity var(--t-fast) var(--ease-standard)",
        }}
        width={barW}
        x={x}
        y={y}
      />
    );
    if (!valueLabel) {
      return rect;
    }
    return (
      <g key={barKey}>
        {rect}
        {valueLabel}
      </g>
    );
  };

  // Selection input (RM-073): resolved only under a `selectionStates` provider,
  // so an unselected chart keeps its exact DOM. The shared seam paints the dim,
  // the full-opacity dashed frame (excluded) and the compound outline (selected).
  const paintBar = (bar: BarGeometry) => {
    const node = renderBar(bar);
    const paint = resolveMarkPaint(selection, {
      category: bar.categoryValue,
      datum: bar.datum,
      seriesKey: dataKey,
    });
    if (paint["data-selection"] === undefined) {
      return node;
    }
    return (
      <ChartSelectionMark
        key={`bar-${dataKey}-${bar.categoryValue}`}
        paint={paint}
        shape={<rect height={bar.height} width={bar.width} x={bar.x} y={bar.y} />}
      >
        {node}
      </ChartSelectionMark>
    );
  };

  return (
    <g className={`bar-series-${uniqueId}`}>
      {usePattern && <defs>{makeSeriesPattern(seriesIndex, patternId, fill)}</defs>}
      {useHatch && <defs>{makeHairlineHatch(patternId, fill)}</defs>}
      {barLayout.map(paintBar)}
    </g>
  );
});

export function Bar(rawProps: BarProps) {
  // RM-182: the part's definition (BAR_PART) maps renamed props (no rows until wave 4)
  // and fills its defaults before anything reads them.
  const props = useResolvedChartProps(BAR_PART, rawProps);
  const { barScale, bandWidth, barXAccessor } = useChartStable();

  if (!(barScale && bandWidth && barXAccessor)) {
    console.warn("Bar component must be used within a BarChart");
    return null;
  }

  return (
    <BarInner {...props} bandWidth={bandWidth} barScale={barScale} barXAccessor={barXAccessor} />
  );
}

Bar.displayName = "Bar";

export default Bar;
