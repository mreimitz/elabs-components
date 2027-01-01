"use client";

/**
 * UnitChart (RM-024) — "one mark = one honest unit", lieflat's default
 * replacement for pie charts.
 *
 * Three layouts, one contract:
 * - `waffle` (G4 Dot Waffle) — a column-major grid, marks assigned to series
 *   in order.
 * - `field` (L14 Hundred Field) — a golden-angle phyllotaxis cluster per
 *   series, cluster area proportional to its share.
 * - `rows` (L15 Ballot Tally) — one tick row per series; rows may each sum
 *   past `total` (a multi-select survey).
 *
 * See `packages/charts/src/charts/unit-layouts.ts` for the pure geometry and
 * the rounding rule, and `docs/review/2026-09-04-lieflat-charts-gap-analysis.md`
 * §1(1) for the provenance.
 *
 * ## Interaction & a11y
 *
 * The SVG body is `aria-hidden` (every mark is decorative); a hover on any
 * mark of a series shows that series in a floating tooltip regardless of
 * whether the consumer wired `onDatapointClick`. Keyboard drill-down mounts
 * ONE target per SERIES, never per mark — a 1,000-mark field would otherwise
 * register 1,000 keyboard stops for a handful of real categories. A
 * `role="img"` summary lists every series' value and share for AT, and the
 * per-mark reveal is a CSS `transition-delay` stagger (never per-mark
 * `motion`), so a 1,000-mark stress case stays a single paint.
 */

import {
  type CSSProperties,
  forwardRef,
  type HTMLAttributes,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn, mergeRefs, Skeleton, StatePanel, useLocale } from "@elabs-ai/components-ui";
import { Leader } from "../marks/leader";
import { UnitStack } from "../marks/unit-stack";
import { ChartA11yLabel, type ChartA11yProps, useChartA11yContainerProps } from "./chart-a11y";
import { type ChartPalette, resolvePalette } from "./chart-context";
import type { ChartInteractionProps } from "./chart-datapoint";
import {
  ChartDatapointLayer,
  AutoChartDatapointProvider,
  type ChartDatapointTarget,
  padDatapointRect,
  useActivateDatapoint,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "./chart-datapoint-layer";
import { useChartFormatters } from "./chart-formatters";
import { useChartLocale } from "./chart-locale";
import { ChartLegend, type LegendItem } from "./chart-legend";
import { ChartTooltipBox } from "./tooltip/tooltip-box";
import { ChartTooltipContent, type TooltipRow } from "./tooltip/tooltip-content";
import {
  buildUnitChartSummary,
  computeArithmetic,
  layoutField,
  layoutRows,
  layoutWaffle,
  type UnitChartDatum,
  type UnitMark,
  type UnitRect,
} from "./unit-layouts";
import {
  type ChartSelectionProps,
  ChartSelectionMark,
  ChartSelectionProvider,
  resolveMarkPaint,
  useChartSelection,
} from "./chart-selection";
import { useStaticChartPreview } from "./static-chart-preview-context";
import { ChartPlotBox, ChartPlotRoot, useStaticPlotSize } from "./chart-breakpoint";
import { marginPaddingStyle, resolveChartMargin, ZERO_MARGIN } from "./chart-margin";
import { useLayoutMeasure } from "./layout-size";
import type { ChartStateGroupProps } from "./props/chart-state";
import type { FrameSizeGroupProps } from "./props/frame-size";
import type { TooltipGroupProps } from "./props/tooltip";
import { UNIT_CHART } from "../definitions/unit-chart.definition";
import { useResolvedChartProps } from "./use-resolved-chart-props";

export type { UnitChartDatum } from "./unit-layouts";

/** Which of the three lieflat layouts to draw. */
export type UnitChartLayout = "waffle" | "field" | "rows";

/** The mark shape for `waffle`/`field` (`rows` always draws ticks via `UnitStack`). */
export type UnitChartMark = "dot" | "tick" | "square";

const ROW_HEIGHT = 28;
const ROW_LABEL_WIDTH = 96;
const ROW_VALUE_WIDTH = 48;
/**
 * Minimum px per waffle grid row (RM-183 review fix3, F12 follow-up): a
 * `plotHeight` far shorter than the grid needs (`ChartFrame plotHeight={160}`
 * with a full footer + legend below it) left `min-h-0 shrink` squeeze the
 * plot to a sliver once the legend claimed its space. One row's worth of this
 * many px keeps every mark a dot rather than a smear.
 */
const MIN_UNIT_WAFFLE_ROW_PX = 10;
/** Same floor for `field`, which has no row count of its own to scale from. */
const MIN_UNIT_FIELD_PLOT_PX = 96;

export interface UnitChartProps
  extends
    ChartSelectionProps,
    ChartInteractionProps,
    Pick<FrameSizeGroupProps, "margin" | "plotHeight">,
    Pick<ChartStateGroupProps, "status" | "empty">,
    Pick<TooltipGroupProps, "tooltip">,
    Omit<HTMLAttributes<HTMLDivElement>, "color"> {
  /** The series — one labeled quantity per row. */
  data: UnitChartDatum[];
  /** Which lieflat layout to draw. */
  layout: UnitChartLayout;
  /** What 100% of the marks represents. Default 100 (percent). Ignored by `rows`. */
  total?: number;
  /** Value per mark. Default 1 — a `unit={2}` chart draws one mark per two incidents. */
  unit?: number;
  /** "one dot = one person in a hundred" — rendered as a caption and folded into the a11y summary. */
  unitLabel?: string;
  /** Grid columns for `waffle`. Default 10. */
  columns?: number;
  /** Mark shape for `waffle`/`field`. Default `"dot"`. */
  mark?: UnitChartMark;
  /**
   * Color family. Default categorical; left unset, past 6 series it degrades to
   * the neutral ladder and warns (RM-018). Passing it — even `"categorical"` —
   * is an explicit choice and is honoured at any series count.
   */
  palette?: ChartPalette;
  /** Show the footer arithmetic ("41 + 35 + 12 + 12 = 100 · 2 rounded away"). Default `true`. Ignored by `rows`. */
  showArithmetic?: boolean;
  /** Sort series by value, descending, before laying out. Default `"none"` (caller order). */
  sort?: "desc" | "none";
  /** Accessible name for the chart region. */
  accessibleLabel?: ChartA11yProps["accessibleLabel"];
  /** Supplemental description read by AT. */
  accessibleDescription?: ChartA11yProps["accessibleDescription"];
  // frame-size group (RM-183): `margin` — CSS padding on the root; `undefined`
  // at `ZERO_MARGIN`, byte-identical to before. `plotHeight` — a host or
  // frame plot height, or an explicit px/aspect, now reaches the plot
  // (F12): unset keeps today's `aspectRatio`/`rowsHeight`-driven sizing.
  //
  // chart-state group (RM-183): `status` — show the loading skeleton until
  // the data is ready, default `"ready"`; `empty` — title/message/action
  // shown when `data` is empty (today an empty `data` silently renders
  // nothing).
  //
  // tooltip group (RM-183): `tooltip` — opt out of the hover readout
  // (`ChartTooltipBox`), the only one of the six families with a real one
  // today; default `true`, unchanged.
  //
  // RM-183 review (fix3): the value-format group is NOT adopted here. Unit's
  // numbers print via its own `intFmt`/`UnitStack` vocabulary, not a
  // configurable formatter — accepting `valueFormat`/`locale`/`currency`/
  // `maxFractionDigits` would silently do nothing, which the review called
  // out as the actual defect. Wiring the tooltip/footer/waffle-label text
  // through a real formatter is future work; only then does this group
  // belong on `UnitChartProps`.
}

function markElement(
  mark: UnitChartMark,
  m: UnitMark,
  color: string,
  mounted: boolean,
  variant: "solid" | "outline" = "solid",
): React.ReactNode {
  const style: CSSProperties = {
    opacity: mounted ? 1 : 0,
    transitionDelay: `${m.delayMs}ms`,
  };
  const cls = "transition-opacity duration-fast ease-standard motion-reduce:transition-none";
  // `outline`: stroke only, no fill — `UnitChartDatum.variant`'s second channel,
  // for a `square`/`circle` mark only (a `tick` is already stroke-only).
  const fillProps =
    variant === "outline" ? { fill: "none", stroke: color, strokeWidth: 1.5 } : { fill: color };
  if (mark === "square") {
    return (
      <rect
        className={cls}
        data-slot="unit-chart-mark"
        height={m.size * 2}
        key={`${m.seriesIndex}:${m.positionInGroup}`}
        style={style}
        width={m.size * 2}
        x={m.x - m.size}
        y={m.y - m.size}
        {...fillProps}
      />
    );
  }
  if (mark === "tick") {
    return (
      <line
        className={cls}
        data-slot="unit-chart-mark"
        key={`${m.seriesIndex}:${m.positionInGroup}`}
        stroke={color}
        strokeWidth={Math.max(1, m.size * 0.5)}
        style={style}
        x1={m.x}
        x2={m.x}
        y1={m.y - m.size}
        y2={m.y + m.size}
      />
    );
  }
  return (
    <circle
      className={cls}
      cx={m.x}
      cy={m.y}
      data-slot="unit-chart-mark"
      key={`${m.seriesIndex}:${m.positionInGroup}`}
      {...fillProps}
      r={m.size}
      style={style}
    />
  );
}

/** Bare geometry of one mark — the selection channel / outline clones it (RM-073). */
function markShape(mark: UnitChartMark, m: UnitMark): React.ReactElement {
  const key = `${m.seriesIndex}:${m.positionInGroup}`;
  if (mark === "square") {
    return (
      <rect height={m.size * 2} key={key} width={m.size * 2} x={m.x - m.size} y={m.y - m.size} />
    );
  }
  if (mark === "tick") {
    return <line key={key} x1={m.x} x2={m.x} y1={m.y - m.size} y2={m.y + m.size} />;
  }
  return <circle cx={m.x} cy={m.y} key={key} r={m.size} />;
}

const EMPTY_UNIT_TARGETS: ChartDatapointTarget[] = [];

// Exported (RM-183 review fix3, `defaults reality` in `definitions.test.ts`
// only) so that suite can compare its OWN destructuring defaults — never
// `CHART_DEFINITIONS.UnitChart.defaults` — against the public component's DOM.
export const UnitChartBody = forwardRef<HTMLDivElement, UnitChartProps>(function UnitChartBody(
  {
    data,
    layout,
    total = 100,
    unit = 1,
    unitLabel,
    columns = 10,
    mark = "dot",
    // No default here: `resolvePalette` defaults to `"categorical"` itself, and
    // `explicit` below must know whether the CALLER passed `palette` (RM-166).
    palette,
    showArithmetic = true,
    sort = "none",
    className,
    style,
    accessibleLabel,
    accessibleDescription,
    margin: marginProp,
    plotHeight,
    status,
    empty,
    tooltip = true,
    // Consumed by the outer `UnitChart` wrapper (`ChartDatapointProvider`) —
    // named here only so they don't fall into `...rest` and leak onto the DOM
    // `<div>` as unknown attributes (see `FunnelChartBody`'s identical shape).
    onDatapointClick: _onDatapointClick,
    copyValueOnActivate: _copyValueOnActivate,
    datapointLabel: _datapointLabel,
    maxInteractiveDatapoints: _maxInteractiveDatapoints,
    selectionStates: _selectionStates,
    dimExcluded: _dimExcluded,
    ...rest
  }: UnitChartProps,
  forwardedRef,
) {
  const internalRef = useRef<HTMLDivElement | null>(null);
  // The PLOT box is measured, not the root: the footer + legend flow below it,
  // so the absolutely-positioned SVG never paints over them.
  const plotRef = useRef<HTMLDivElement | null>(null);
  const rowsHeight = layout === "rows" ? Math.max(1, data.length) * ROW_HEIGHT : 0;
  // The plot's own shape; the loading placeholder shares it so the box never jumps.
  const plotAspectRatio =
    layout === "waffle"
      ? `${columns} / ${Math.max(1, Math.ceil(total / Math.max(1, columns)))}`
      : layout === "field"
        ? "1 / 1"
        : undefined;
  const staticSize = useStaticPlotSize({
    plotHeight,
    defaultPlotHeight: plotAspectRatio ?? "",
  });
  const [measureRef, measuredBox] = useLayoutMeasure({ staticSize });
  const measuredPlotRef = useCallback(
    (node: HTMLDivElement | null) => {
      plotRef.current = node;
      measureRef(node);
    },
    [measureRef],
  );
  const ref = useMemo(() => mergeRefs(internalRef, forwardedRef), [forwardedRef]);

  const {
    role,
    "aria-label": ariaLabel,
    "aria-describedby": ariaDescribedby,
    tabIndex,
    descId,
  } = useChartA11yContainerProps(accessibleLabel, accessibleDescription);

  const { t } = useLocale();
  const { intFmt } = useChartFormatters();
  const { formatNumber } = useChartLocale();

  const displayData = useMemo(
    () => (sort === "desc" ? [...data].sort((a, b) => b.value - a.value) : data),
    [data, sort],
  );

  const colors = useMemo(
    () =>
      resolvePalette(palette, Math.max(displayData.length, 1), { explicit: palette !== undefined }),
    [palette, displayData.length],
  );

  const arithmetic = useMemo(
    () => computeArithmetic(displayData, unit, total),
    [displayData, unit, total],
  );

  const summary = useMemo(
    () =>
      buildUnitChartSummary(
        displayData,
        total,
        (value) => formatNumber(value, { maximumFractionDigits: 6 }),
        (share) => formatNumber(share, { style: "percent", maximumFractionDigits: 0 }),
      ),
    [displayData, total, formatNumber],
  );

  // Moved above the loading/empty branches (RM-183 review round 2, F6): both
  // the caption text and these swatches come straight from `displayData`,
  // known synchronously regardless of `status` — computing them once, here,
  // lets the loading view reserve the SAME footer the ready view renders
  // instead of the box growing the moment `status` flips to `"ready"`.
  const legendItems: LegendItem[] = useMemo(
    () =>
      displayData.map((d, i) => ({
        label: d.label,
        value: d.value,
        color: colors[i] ?? colors[colors.length - 1] ?? "var(--chart-1)",
        seriesIndex: i,
      })),
    [displayData, colors],
  );

  // The one chart measurement path (RM-189): `useLayoutMeasure` on the node the
  // ref callback hands it. The last non-zero box is kept, as before — a root that
  // collapses to 0 (a hidden tab) holds its layout instead of redrawing at 0.
  const [sz, setSz] = useState({ w: 0, h: 0 });
  if (
    measuredBox.width > 0 &&
    measuredBox.height > 0 &&
    (measuredBox.width !== sz.w || measuredBox.height !== sz.h)
  ) {
    setSz({ w: measuredBox.width, h: measuredBox.height });
  }

  // chart-state group (RM-183): `status`/`empty`. Neither had a loading/empty
  // vocabulary before (F11) — an empty `data` array rendered nothing at all.
  const isLoading = status === "loading";
  const isEmptyState = Boolean(empty) && displayData.length === 0;

  const still = useStaticChartPreview();
  const [hasMounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const mounted = hasMounted || still;

  const [hoveredSeries, setHoveredSeries] = useState<number | null>(null);
  const selection = useChartSelection();

  const rowsGeom = useMemo(
    () =>
      layout === "rows"
        ? layoutRows({ data: displayData, unit, width: sz.w, rowHeight: ROW_HEIGHT })
        : null,
    [layout, displayData, unit, sz.w],
  );
  const waffleGeom = useMemo(
    () =>
      layout === "waffle" && sz.w > 0 && sz.h > 0
        ? layoutWaffle({ data: displayData, unit, total, columns, width: sz.w, height: sz.h })
        : null,
    [layout, displayData, unit, total, columns, sz.w, sz.h],
  );
  const fieldGeom = useMemo(
    () =>
      layout === "field" && sz.w > 0 && sz.h > 0
        ? layoutField({ data: displayData, unit, width: sz.w, height: sz.h })
        : null,
    [layout, displayData, unit, sz.w, sz.h],
  );

  const seriesRects: UnitRect[] = useMemo(
    () => waffleGeom?.seriesRects ?? fieldGeom?.seriesRects ?? rowsGeom?.seriesRects ?? [],
    [waffleGeom, fieldGeom, rowsGeom],
  );

  // Drill-down (#349): one keyboard target per SERIES, never per mark.
  const datapointsEnabled = useChartDatapointsEnabled();
  const activateDatapoint = useActivateDatapoint();
  const targets = useMemo(() => {
    if (!datapointsEnabled || seriesRects.length === 0) return EMPTY_UNIT_TARGETS;
    return displayData.map((d, i) => ({
      id: `unit:${i}`,
      index: i,
      seriesIndex: i,
      datum: d as unknown as Record<string, unknown>,
      value: d.value,
      category: d.label,
      rect: padDatapointRect(seriesRects[i] ?? { x: 0, y: 0, width: 0, height: 0 }),
    }));
  }, [datapointsEnabled, displayData, seriesRects]);
  useRegisterDatapointTargets("unit-series", targets);

  // F12 review fix (RM-183 review fix3): the plot claims this many px before
  // the caption/legend below it get whatever room is left — see the constants'
  // own docblocks. `rows` sizes itself (`rowsHeight`, `shrink-0`) and never
  // shrinks, so it has no floor of its own here.
  const plotMinHeight =
    layout === "waffle"
      ? Math.ceil(total / Math.max(1, columns)) * MIN_UNIT_WAFFLE_ROW_PX
      : layout === "field"
        ? MIN_UNIT_FIELD_PLOT_PX
        : undefined;

  // frame-size group (RM-183): `margin` — CSS padding on the root;
  // `undefined` at `ZERO_MARGIN`, so an unset `margin` renders byte-identical
  // to before this prop existed. The caller's own `style` still wins.
  const marginBox = resolveChartMargin(marginProp, ZERO_MARGIN);
  const rootStyle = { ...marginPaddingStyle(marginBox), ...style };

  // RM-183 review round 2 (F1): the sized box lives on the PLOT alone — the
  // root below stays auto height in every branch (the same `fillsFrame` root
  // + descendant `ChartPlotBox` split `HeatmapChart` uses), so a short
  // `plotHeight` can only shrink the plot, never push the caption/legend
  // (loading) or `StatePanel` (empty) past the root's own bottom edge.
  const plotBoxSizing = {
    plotHeight,
    defaultPlotHeight: layout === "rows" ? "" : (plotAspectRatio ?? ""),
  };

  // RM-183 review round 2 (G1): NEVER build `{ height: undefined }` here — an
  // explicitly-`undefined`-valued key, spread last onto `ChartPlotBox`'s
  // already-resolved style, still shadows its `height`/`minHeight` (an
  // object's key is "present but empty", not "absent"), which silently threw
  // away every resolved `plotHeight` (own prop, `ChartFrame`'s, or
  // `AutoChart`'s) for the waffle/field layouts and collapsed the plot to its
  // bare content floor. `rows` sizes itself exactly (`rowsHeight` is always a
  // real number) and needs no floor of its own; waffle/field take only the
  // content-floor key, leaving `plotBoxSizing`'s own resolved height alone.
  const plotBoxOwnStyle: CSSProperties =
    layout === "rows" ? { height: rowsHeight } : { minHeight: plotMinHeight };

  if (isLoading) {
    return (
      <ChartPlotRoot
        aria-describedby={ariaDescribedby}
        aria-label={ariaLabel}
        className={cn("relative flex w-full select-none flex-col overflow-visible", className)}
        data-slot="unit-chart"
        fillsFrame
        ref={ref}
        role={role}
        style={rootStyle}
        tabIndex={tabIndex}
        {...rest}
      >
        <ChartA11yLabel descId={descId} description={accessibleDescription} />
        {/* Mirrors the real plot's own box (aspect ratio / rows height) instead
            of `StatePanel`'s fixed placeholder height, so the box does not
            resize once `status` flips to "ready" (CLS review fix). */}
        <ChartPlotBox
          className={cn("w-full", layout === "rows" ? "shrink-0" : "min-h-0 shrink")}
          plotBox={plotBoxSizing}
          style={plotBoxOwnStyle}
        >
          <Skeleton className="size-full" />
        </ChartPlotBox>
        {/* F6 (RM-183 review round 2): the SAME caption + legend bands the
            ready view renders below the plot, using the real values — known
            synchronously from `data`/`unitLabel`/`showArithmetic` regardless
            of `status` — so the box never grows once `status` flips to
            `"ready"` (mirrors Pie/Radar/Funnel's `containerLegend.wrap`,
            computed above their own loading branch too). */}
        {layout !== "rows" && (unitLabel || showArithmetic) && (
          <div className="mt-2 shrink-0 space-y-0.5 text-center">
            {unitLabel && <p className="text-chart-label text-caption">{unitLabel}</p>}
            {showArithmetic && (
              <p className="text-chart-foreground-muted text-caption tabular-nums">
                {arithmetic.text}
              </p>
            )}
          </div>
        )}
        {layout === "waffle" && (
          <ChartLegend
            className="mt-3 shrink-0"
            items={legendItems}
            labelClassName="text-meta"
            valueClassName="text-meta tabular-nums"
          />
        )}
        <span aria-live="polite" className="sr-only" role="status">
          {t("loading")}
        </span>
      </ChartPlotRoot>
    );
  }

  if (isEmptyState) {
    return (
      <ChartPlotRoot
        aria-describedby={ariaDescribedby}
        aria-label={ariaLabel}
        className={cn("relative flex w-full select-none flex-col overflow-visible", className)}
        data-slot="unit-chart"
        fillsFrame
        ref={ref}
        role={role}
        style={rootStyle}
        tabIndex={tabIndex}
        {...rest}
      >
        <ChartA11yLabel descId={descId} description={accessibleDescription} />
        <StatePanel
          kind="empty"
          title={empty?.title}
          description={empty?.message}
          actions={empty?.action}
        />
      </ChartPlotRoot>
    );
  }

  if (displayData.length === 0) {
    return null;
  }

  const hoveredRect = hoveredSeries != null ? seriesRects[hoveredSeries] : undefined;
  const hoveredDatum = hoveredSeries != null ? displayData[hoveredSeries] : undefined;
  const tooltipRows: TooltipRow[] =
    hoveredDatum && hoveredSeries != null
      ? [
          {
            color: colors[hoveredSeries] ?? "var(--chart-1)",
            label: hoveredDatum.label,
            value: hoveredDatum.value,
          },
        ]
      : [];

  // Selection input (RM-073): one series is one category (`d.label`). The
  // channel is painted over the series' own mark geometry; unresolved → the
  // group is returned untouched, so the opt-out DOM is unchanged.
  const paintSeries = (
    seriesIndex: number,
    node: React.ReactNode,
    shape: () => React.ReactElement<React.SVGProps<SVGElement>>,
  ): React.ReactNode => {
    const d = displayData[seriesIndex];
    const paint = resolveMarkPaint(selection, {
      category: d?.label,
      datum: d as unknown as Record<string, unknown>,
    });
    if (paint["data-selection"] === undefined) return node;
    return (
      <ChartSelectionMark key={seriesIndex} paint={paint} shape={shape()}>
        {node}
      </ChartSelectionMark>
    );
  };
  const seriesGroupProps = (i: number) => ({
    className: "cursor-pointer",
    "data-slot": "unit-chart-series",
    onClick: (event: React.MouseEvent) => {
      const target = targets[i];
      if (target) activateDatapoint?.(target, event);
    },
    onMouseEnter: () => setHoveredSeries(i),
    onMouseLeave: () => setHoveredSeries((current) => (current === i ? null : current)),
  });

  return (
    <ChartPlotRoot
      aria-describedby={ariaDescribedby}
      aria-label={ariaLabel}
      className={cn("relative flex w-full select-none flex-col overflow-visible", className)}
      data-slot="unit-chart"
      fillsFrame
      ref={ref}
      role={role}
      style={rootStyle}
      tabIndex={tabIndex}
      {...rest}
    >
      <ChartA11yLabel descId={descId} description={accessibleDescription} />
      {/* The `role="img"` per-series summary — the required a11y contract, independent of `accessibleLabel`. */}
      <div
        className="sr-only"
        role="img"
        aria-label={unitLabel ? `${unitLabel}. ${summary}` : summary}
      />

      <ChartPlotBox
        // Column flex: with no height from outside the plot takes its aspect
        // ratio; with one (a host's own `plotHeight`, or an ambient
        // `ChartFrame`'s), it shrinks to the room the caption and legend
        // leave instead of overflowing them — down to `plotMinHeight` (F12
        // review fix, RM-183 review fix3): below that floor the plot keeps
        // its minimum and the caption/legend get whatever is left instead
        // (the root's `overflow-visible` lets that show). RM-183 review
        // round 2 (F1): the sized box lives HERE, on the plot alone — never
        // on `ChartPlotRoot` above, which stays auto height (the same
        // `fillsFrame` root + descendant `ChartPlotBox` split `HeatmapChart`
        // uses) — a short `plotHeight` used to shrink the ROOT, which could
        // only push the caption and legend out past its bottom edge.
        className={cn(
          "relative w-full overflow-visible",
          layout === "rows" ? "shrink-0" : "min-h-0 shrink",
        )}
        data-slot="unit-chart-plot"
        plotBox={plotBoxSizing}
        ref={measuredPlotRef}
        style={plotBoxOwnStyle}
      >
        {layout === "rows" && sz.w > 0 && rowsGeom && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            preserveAspectRatio="none"
            viewBox={`0 0 ${Math.max(sz.w, 1)} ${rowsHeight}`}
          >
            {rowsGeom.rows.map((row) => {
              const d = displayData[row.seriesIndex];
              if (!d) return null;
              const tickWidth = Math.max(sz.w - ROW_LABEL_WIDTH - ROW_VALUE_WIDTH, 1);
              const step = row.count > 0 ? Math.min(6, Math.max(1.5, tickWidth / row.count)) : 3;
              return paintSeries(
                row.seriesIndex,
                <g key={row.seriesIndex}>
                  <text
                    dominantBaseline="middle"
                    fill="var(--chart-foreground-muted)"
                    fontSize={12}
                    x={0}
                    y={row.y}
                  >
                    {d.label}
                  </text>
                  <UnitStack
                    direction="right"
                    jitter={false}
                    kind="tick"
                    length={ROW_HEIGHT * 0.55}
                    markEvery={10}
                    n={row.count}
                    seed={row.seriesIndex}
                    step={step}
                    stroke={colors[row.seriesIndex] ?? "var(--chart-1)"}
                    x={ROW_LABEL_WIDTH}
                    y={row.y}
                  />
                  <text
                    dominantBaseline="middle"
                    fill="var(--chart-foreground)"
                    fontSize={13}
                    fontWeight={800}
                    textAnchor="end"
                    x={sz.w}
                    y={row.y}
                  >
                    {intFmt(d.value)}
                  </text>
                </g>,
                () => (
                  <rect
                    height={ROW_HEIGHT * 0.55}
                    width={Math.min(tickWidth, row.count * step)}
                    x={ROW_LABEL_WIDTH}
                    y={row.y - (ROW_HEIGHT * 0.55) / 2}
                  />
                ),
              );
            })}
          </svg>
        )}

        {layout !== "rows" && sz.w > 0 && sz.h > 0 && (
          <svg
            aria-hidden="true"
            className="absolute inset-0 h-full w-full overflow-visible"
            preserveAspectRatio="xMidYMid meet"
            viewBox={`0 0 ${sz.w} ${sz.h}`}
          >
            {waffleGeom &&
              displayData.map((_, seriesIndex) => {
                const marks = waffleGeom.marks.filter((m) => m.seriesIndex === seriesIndex);
                return paintSeries(
                  seriesIndex,
                  <g key={seriesIndex} {...seriesGroupProps(seriesIndex)}>
                    {marks.map((m) =>
                      markElement(
                        mark,
                        m,
                        colors[seriesIndex] ?? "var(--chart-1)",
                        mounted,
                        displayData[seriesIndex]?.variant,
                      ),
                    )}
                  </g>,
                  () => <g>{marks.map((m) => markShape(mark, m))}</g>,
                );
              })}
            {fieldGeom &&
              fieldGeom.clusters.map((cluster) => {
                const d = displayData[cluster.seriesIndex];
                if (!d) return null;
                const labelAngle =
                  fieldGeom.clusters.length <= 1
                    ? -Math.PI / 2
                    : (2 * Math.PI * cluster.seriesIndex) / fieldGeom.clusters.length - Math.PI / 2;
                const anchorR = Math.min(sz.w, sz.h) * 0.44;
                const anchorX = sz.w / 2 + anchorR * Math.cos(labelAngle);
                const anchorY = sz.h / 2 + anchorR * Math.sin(labelAngle);
                const rightSide = Math.cos(labelAngle) >= 0;
                const clusterMarks = fieldGeom.marks.filter(
                  (m) => m.seriesIndex === cluster.seriesIndex,
                );
                return paintSeries(
                  cluster.seriesIndex,
                  <g key={cluster.seriesIndex} {...seriesGroupProps(cluster.seriesIndex)}>
                    {fieldGeom.clusters.length > 1 && (
                      <Leader
                        dash="1 3"
                        from={[cluster.cx, cluster.cy]}
                        kind="curve"
                        to={[anchorX, anchorY]}
                      />
                    )}
                    {clusterMarks.map((m) =>
                      markElement(
                        mark,
                        m,
                        colors[cluster.seriesIndex] ?? "var(--chart-1)",
                        mounted,
                        displayData[cluster.seriesIndex]?.variant,
                      ),
                    )}
                    <text
                      dominantBaseline="middle"
                      fill="var(--chart-foreground)"
                      fontSize={12}
                      fontWeight={600}
                      textAnchor={rightSide ? "start" : "end"}
                      x={anchorX}
                      y={anchorY}
                    >
                      {d.label}
                    </text>
                  </g>,
                  () => <g>{clusterMarks.map((m) => markShape(mark, m))}</g>,
                );
              })}
          </svg>
        )}

        {tooltip && hoveredRect && (
          <ChartTooltipBox
            // The hovered series' bounding rect, in plotRef space like x/y.
            avoid={hoveredRect}
            containerHeight={layout === "rows" ? rowsHeight : sz.h}
            containerRef={plotRef}
            containerWidth={sz.w}
            visible
            x={hoveredRect.x + hoveredRect.width / 2}
            y={hoveredRect.y + hoveredRect.height / 2}
          >
            <ChartTooltipContent rows={tooltipRows} />
          </ChartTooltipBox>
        )}

        <ChartDatapointLayer />
      </ChartPlotBox>

      {layout !== "rows" && (unitLabel || showArithmetic) && (
        <div className="mt-2 shrink-0 space-y-0.5 text-center">
          {unitLabel && <p className="text-chart-label text-caption">{unitLabel}</p>}
          {showArithmetic && (
            <p className="text-chart-foreground-muted text-caption tabular-nums">
              {arithmetic.text}
            </p>
          )}
        </div>
      )}

      {layout === "waffle" && (
        <ChartLegend
          className="mt-3 shrink-0"
          items={legendItems}
          labelClassName="text-meta"
          valueClassName="text-meta tabular-nums"
        />
      )}
    </ChartPlotRoot>
  );
});
UnitChartBody.displayName = "UnitChartBody";

// Unwrapped implementation; the public docblock sits on `UnitChart` below.
const UnitChartBase = forwardRef<HTMLDivElement, UnitChartProps>(function UnitChart(props, ref) {
  const { copyValueOnActivate, datapointLabel, maxInteractiveDatapoints, onDatapointClick } = props;
  return (
    <AutoChartDatapointProvider
      copyValueOnActivate={copyValueOnActivate}
      datapointLabel={datapointLabel}
      maxInteractiveDatapoints={maxInteractiveDatapoints}
      onDatapointClick={onDatapointClick}
    >
      <UnitChartBody {...props} ref={ref} />
    </AutoChartDatapointProvider>
  );
});
UnitChartBase.displayName = "UnitChartBase";

// Selection input (RM-073): mounted outermost so marks AND the datapoint
// layer's accessible names read it; with `selectionStates` unset it adds no DOM.
/**
 * `UnitChart` — draws `layout="waffle" | "field" | "rows"`. When
 * `onDatapointClick`/`copyValueOnActivate` is set the body is wrapped in a
 * `ChartDatapointProvider` so its series can register keyboard targets — the
 * provider has to sit ABOVE the component that registers (#349).
 *
 * @dataShape parts of a whole as discrete unit counts rather than a percentage, as
 *   layout="waffle"
 * @dataShape one tally row per category, ticks summing to a total — ticket volume by
 *   weekday, for example, as layout="rows"
 * @avoidWhen exact per-unit counts do not matter — a pie or bar chart reads faster
 */
export const UnitChart = forwardRef<HTMLDivElement, UnitChartProps>(
  function UnitChart(rawProps, ref) {
    // RM-183: every default comes from the definition (`UNIT_CHART`).
    const props = useResolvedChartProps(UNIT_CHART, rawProps);
    return (
      <ChartSelectionProvider
        dimExcluded={props.dimExcluded}
        selectionStates={props.selectionStates}
      >
        <UnitChartBase {...props} ref={ref} />
      </ChartSelectionProvider>
    );
  },
);
UnitChart.displayName = "UnitChart";
