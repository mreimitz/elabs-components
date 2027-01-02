"use client";

/**
 * `ChartMultiples` (RM-120) — small multiples: one chart per facet value, in a
 * responsive grid, with shared or range-rounded value scales, panel sort, a
 * repeated muted baseline, synced hover and per-breakpoint panel visibility.
 *
 * The children render function returns any chart container (line / area /
 * bar / pie …); the container reads the panel's facet scope for its domain,
 * ticks, axis visibility and hover — no prop threading. The panels reuse the
 * breakpoint, axis, format, label and annotation engines unchanged.
 */
import {
  forwardRef,
  type ForwardedRef,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { cn, mergeRefs } from "@elabs-ai/components-ui";

import { useChartLocale } from "../charts/chart-locale";
import {
  StaticChartWidthScope,
  isCaptureWindow,
  useStaticFirstRender,
  useStaticChartWidth,
} from "../charts/static-chart-preview-context";
import type { ChartAnnotation } from "../charts/annotations/annotation-types";
import {
  breakpointForWidth,
  type ChartPlotHeight,
  type Responsive,
  resolveResponsive,
  useStaticRootWidth,
} from "../charts/chart-breakpoint";
import { type ChartFacetScopeValue, useChartConfig } from "../charts/chart-config-context";
import { parseDateValue } from "../charts/chart-x-value-utils";
import { type AxisLabelRoom, widestAxisLabelRoom } from "../charts/axis-label-room";
import type { ChartHoverCategory } from "../charts/chart-hover-link";
import type { AxisDomain } from "../charts/y-axis-scales";
import {
  FACET_GAP,
  FACET_DEFAULT_PANEL_HEIGHT,
  FACET_MIN_PANEL_WIDTH,
  facetCell,
  isFacetColumnBottom,
  resolveFacetColumns,
  splitFacetRows,
} from "./facet-layout";
import { FacetPanel } from "./facet-panel";
import { FacetPanelTitle } from "./facet-panel-title";
import { tickTargetForHeight } from "../charts/tick-targets";
import { computeFacetScales, facetValueExtent } from "./facet-scales";
import {
  type FacetPanelStats,
  type FacetSort,
  facetPanelStats,
  sortFacetPanels,
} from "./facet-sort";

/** Row key a `baseline: { key }` panel's values are joined into every panel under. */
export const FACET_BASELINE_KEY = "__facetBaseline";

/** Default column count: auto-packed, one column at `narrow`. */
export const FACET_DEFAULT_COLUMNS: Responsive<number | "auto"> = { base: "auto", narrow: 1 };

/** A panel given explicitly (instead of `data` + `by`). */
export interface ChartMultiplesPanelInput<T> {
  key: string;
  /** Visible title. Default: `key`. */
  title?: string;
  data: T[];
  /** Show this panel per breakpoint (`{ base: true, narrow: false }` hides it on phones). */
  showAt?: Responsive<boolean>;
}

/** What the children render function and `panelTitle` receive. */
export interface ChartMultiplesPanel<T> {
  key: string;
  title: string;
  /** The panel's rows (a `baseline: { key }` value is joined in under {@link FACET_BASELINE_KEY}). */
  data: T[];
  /** Start / end / delta / % change / range of the first `dataKeys` column. */
  stats: FacetPanelStats;
  /** 0-based position among the visible, sorted panels. */
  index: number;
  /** The annotations for this panel (`panel` unset or `"all"` → every panel). */
  annotations: ChartAnnotation[];
}

/** The synced-hover state a panel title can show (value-in-title). */
export interface ChartMultiplesHover<T> {
  /** The hovered category (x value) — the same in every panel. */
  category: Exclude<ChartHoverCategory, null>;
  /** This panel's row at that category, if it has one. */
  row: T | undefined;
  /** This panel's first `dataKeys` value at that category, or `null`. */
  value: number | null;
}

export interface ChartMultiplesScales {
  /**
   * `"shared"` (default): one x range, labels on the bottom panel of each column only.
   * `"independent"`: each panel keeps its own range and prints its own labels. A heatmap
   * lines its columns up in every panel either way.
   */
  x?: "shared" | "independent";
  /**
   * `"shared"` (default): one domain, labels on the outer column only. For a heatmap this
   * is the colour ramp: one for all panels, or one per panel.
   */
  y?: "shared" | "independent";
  /** With `y: "independent"`: nice domains cut into the same number of steps, so gridlines align. */
  rangeRounding?: boolean;
  /** Pin either end of every panel's value domain (RM-108 `AxisDomain`). */
  yDomain?: AxisDomain;
  /**
   * Values the axis also covers, by the data key they belong to: a target line, a threshold.
   * They count in every panel that draws that key, except a stacked area: its axis holds totals.
   */
  include?: Readonly<Record<string, readonly number[]>>;
}

export type ChartMultiplesBaseline = ({ key: string } | { series: string }) & {
  /** Stroke style of the repeated series. Default `"solid"`. */
  style?: "solid" | "dashed" | "dotted";
};

export interface ChartMultiplesProps<
  T extends Record<string, unknown> = Record<string, unknown>,
> extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "title"> {
  /** Long rows, split into panels by `by`. Ignored when `panels` is set. */
  data?: T[];
  /**
   * A column key (one panel per value), or `{ series: true }` — one panel per
   * `dataKeys` entry over the same rows (split bars).
   */
  by?: string | { series: true };
  /** Explicit panels (instead of `data` + `by`). */
  panels?: ChartMultiplesPanelInput<T>[];
  /** Row key of the x value (hover lookup, shared x extent, baseline join). */
  xDataKey: string;
  /** Row keys of the plotted values; the first drives sort, stats and the hovered value. */
  dataKeys: string[];
  /** Panels per row, per breakpoint. Default `{ base: "auto", narrow: 1 }`. */
  columns?: Responsive<number | "auto">;
  /** Minimum panel width `columns: "auto"` packs to. Default 240. */
  minPanelWidth?: number;
  /** Each panel's plot height (px or `{ aspect }`), per breakpoint. Default 200. */
  panelHeight?: Responsive<ChartPlotHeight>;
  scales?: ChartMultiplesScales;
  /** Panel order. Default `"data"` (input order). Numeric keys sort largest first. */
  sort?: FacetSort;
  /** Reverse the sort order. */
  reverse?: boolean;
  /** A series drawn muted behind every panel's own series: a panel `key` (removed from the grid) or a row `series` key. */
  baseline?: ChartMultiplesBaseline;
  /** Per-panel visibility, per breakpoint (a panel's own `showAt` wins). */
  showAt?: (panel: ChartMultiplesPanel<T>) => Responsive<boolean>;
  /**
   * Synced hover: every panel shows the crosshair at the hovered category and
   * `panelTitle` receives the hovered value. Line, Area and Composed panels
   * only; bar and pie panels get the shared layout and domains. Default `true`.
   */
  syncHover?: boolean;
  /** Title slot; `hovered` is set while any panel is hovered (value-in-title). */
  panelTitle?: (panel: ChartMultiplesPanel<T>, hovered?: ChartMultiplesHover<T>) => ReactNode;
  /** Annotations; `panel` names one panel, `"all"`/unset repeats it in every panel. */
  annotations?: Array<ChartAnnotation & { panel?: string }>;
  /** Renders one panel's chart. `panels` are all the panels drawn at this width, in drawn order. */
  children: (panel: ChartMultiplesPanel<T>, panels: readonly ChartMultiplesPanel<T>[]) => ReactNode;
}

// A category as one comparable primitive. A non-time chart reports its hovered
// category as its axis LABEL (a string), so a numeric x value (week 3) must
// match its label ("3") — never read as a date.
function categoryTime(value: unknown): unknown {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string" && value.trim() !== "") {
    const numeric = Number(value);
    if (!Number.isNaN(numeric)) return numeric;
    const time = parseDateValue(value).getTime();
    return Number.isNaN(time) ? value : time;
  }
  return value;
}

function sameCategory(a: unknown, b: unknown): boolean {
  return a === b || categoryTime(a) === categoryTime(b);
}

function timeExtent(
  rows: readonly Record<string, unknown>[],
  xKey: string,
): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  for (const row of rows) {
    const value = row[xKey];
    if (value == null) continue;
    if (!(value instanceof Date)) return null;
    const time = value.getTime();
    if (Number.isNaN(time)) continue;
    min = Math.min(min, time);
    max = Math.max(max, time);
  }
  return min <= max ? [min, max] : null;
}

/** Whether any row has an x at all: a panel without one says nothing about the shared range. */
function hasXValue(rows: readonly Record<string, unknown>[], xKey: string): boolean {
  return rows.some((row) => row[xKey] != null);
}

/** One `[min, max]` around every panel's, or `undefined` when no panel has one. */
function unionExtent(
  extents: ReadonlyArray<[number, number] | null>,
): [number, number] | undefined {
  const known = extents.filter((e): e is [number, number] => e !== null);
  if (known.length === 0) return undefined;
  return [Math.min(...known.map((e) => e[0])), Math.max(...known.map((e) => e[1]))];
}

function useElementWidth(): [(node: HTMLDivElement | null) => void, number] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const still = useStaticChartWidth();
  const [width, setWidth] = useState(still?.width ?? 0);
  useLayoutEffect(() => {
    if (!node) return undefined;
    setWidth(node.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry && !isCaptureWindow()) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, still?.fixed ? still.width : width];
}

function ChartMultiplesInner<T extends Record<string, unknown>>(
  {
    data,
    by,
    panels: panelsProp,
    xDataKey,
    dataKeys,
    columns = FACET_DEFAULT_COLUMNS,
    minPanelWidth = FACET_MIN_PANEL_WIDTH,
    panelHeight = FACET_DEFAULT_PANEL_HEIGHT,
    scales,
    sort = "data",
    reverse = false,
    baseline,
    showAt,
    syncHover = true,
    panelTitle,
    annotations,
    children,
    className,
    style,
    ...props
  }: ChartMultiplesProps<T>,
  ref: ForwardedRef<HTMLDivElement>,
) {
  const { locale } = useChartLocale();
  const { breakpoint: forcedBreakpoint } = useChartConfig();
  const [measureRef, width] = useElementWidth();
  const setRef = useMemo(() => mergeRefs(measureRef, ref), [measureRef, ref]);
  const breakpoint = forcedBreakpoint ?? breakpointForWidth(width);

  // 1. Panels in input order (explicit, or split by `by`), baseline joined in.
  const bySeries = typeof by === "object" && by !== null && by.series === true;
  const byColumn = typeof by === "string" ? by : undefined;
  const inputs = useMemo<ChartMultiplesPanelInput<T>[]>(() => {
    if (panelsProp) return panelsProp;
    if (!data) return [];
    if (bySeries) return dataKeys.map((dataKey) => ({ key: dataKey, data }));
    if (!byColumn) return [];
    return splitFacetRows(data, byColumn).map((group) => ({
      key: group.key,
      data: group.rows as T[],
    }));
  }, [panelsProp, data, bySeries, byColumn, dataKeys]);

  const baselinePanelKey = baseline && "key" in baseline ? baseline.key : undefined;
  const baselineKey = baseline
    ? "key" in baseline
      ? FACET_BASELINE_KEY
      : baseline.series
    : undefined;
  const firstKey = dataKeys[0];
  /** The value column a panel's stats, sort, hover value and scale read. */
  const valueKeyOf = useCallback(
    (panelKey: string) => (bySeries && !panelsProp ? panelKey : firstKey),
    [bySeries, panelsProp, firstKey],
  );

  const sortedPanels = useMemo(() => {
    const baselineRows = baselinePanelKey
      ? inputs.find((panel) => panel.key === baselinePanelKey)?.data
      : undefined;
    const joined = inputs
      .filter((panel) => panel.key !== baselinePanelKey)
      .map((panel) => {
        const valueKey = valueKeyOf(panel.key);
        const rows =
          baselineRows && valueKey !== undefined
            ? panel.data.map((row) => {
                const match = baselineRows.find((b) => sameCategory(b[xDataKey], row[xDataKey]));
                return { ...row, [FACET_BASELINE_KEY]: match?.[valueKey] } as T;
              })
            : panel.data;
        return {
          input: panel,
          key: panel.key,
          title: panel.title ?? panel.key,
          data: rows,
          stats: facetPanelStats(rows, valueKey),
        };
      });
    return sortFacetPanels(joined, sort, reverse, locale);
  }, [inputs, baselinePanelKey, valueKeyOf, xDataKey, sort, reverse, locale]);

  // 2. Visibility at this breakpoint.
  const visible = useMemo(() => {
    const out: ChartMultiplesPanel<T>[] = [];
    for (const entry of sortedPanels) {
      const panel: ChartMultiplesPanel<T> = {
        key: entry.key,
        title: entry.title,
        data: entry.data,
        stats: entry.stats,
        index: out.length,
        annotations: (annotations ?? []).filter(
          (a) => a.panel === undefined || a.panel === "all" || a.panel === entry.key,
        ),
      };
      const rule = entry.input.showAt ?? showAt?.(panel) ?? true;
      if (resolveResponsive(rule, breakpoint)) out.push(panel);
    }
    return out;
  }, [sortedPanels, annotations, showAt, breakpoint]);

  // 3. Scales, computed once for the visible panels.
  const scaleKeys = useMemo(
    () => (baselineKey ? [...dataKeys, baselineKey] : dataKeys),
    [dataKeys, baselineKey],
  );
  // a-15: a short panel gets fewer shared ticks, the same rule a lone chart
  // follows (`tickTargetForHeight`) — at `panelHeight={140}` five labels sat
  // 15 px apart with a 15 px line box, so "1,000" and "1,500" overlapped by
  // 31.8 px². An aspect-sized panel keeps the default target.
  const panelTickTarget = useMemo(() => {
    const resolved = resolveResponsive(panelHeight, breakpoint);
    return typeof resolved === "number" ? tickTargetForHeight(resolved) : undefined;
  }, [panelHeight, breakpoint]);
  const sharedX = scales?.x !== "independent";
  const yMode = scales?.y ?? "shared";
  const rangeRounding = scales?.rangeRounding;
  const yDomain = scales?.yDomain;
  const include = scales?.include;
  // What each stacked panel's bands cover, as its chart reports it (#664). Read
  // from the chart, not from its element: `children` may wrap it in anything. The
  // report lands in a layout effect, so the first paint already has the right axis.
  const [stackExtents, setStackExtents] = useState<ReadonlyMap<string, readonly [number, number]>>(
    () => new Map(),
  );
  const reportStackExtent = useCallback(
    (panelKey: string, extent: readonly [number, number] | null) =>
      setStackExtents((prev) => {
        const known = prev.get(panelKey);
        if (extent ? known?.[0] === extent[0] && known[1] === extent[1] : !known) return prev;
        const next = new Map(prev);
        if (extent) next.set(panelKey, extent);
        else next.delete(panelKey);
        return next;
      }),
    [],
  );
  const scaleOptions = useMemo(
    () => ({ y: yMode, rangeRounding, tickTarget: panelTickTarget, yDomain }),
    [yMode, rangeRounding, panelTickTarget, yDomain],
  );
  const ownExtentOf = useCallback(
    (panelKey: string, rows: readonly Record<string, unknown>[]) => {
      const own = valueKeyOf(panelKey);
      const keys = bySeries && !panelsProp && own !== undefined ? [own] : scaleKeys;
      return facetValueExtent(
        rows,
        baselineKey && keys !== scaleKeys ? [...keys, baselineKey] : keys,
        include,
      );
    },
    [scaleKeys, valueKeyOf, bySeries, panelsProp, baselineKey, include],
  );
  const panelExtents = useMemo(
    () =>
      visible.map((panel): [number, number] | null => {
        const stackExtent = stackExtents.get(panel.key);
        return stackExtent ? [stackExtent[0], stackExtent[1]] : ownExtentOf(panel.key, panel.data);
      }),
    [visible, stackExtents, ownExtentOf],
  );
  const panelScales = useMemo(
    () => computeFacetScales(panelExtents, scaleOptions),
    [panelExtents, scaleOptions],
  );
  // Still mode (#647): server HTML never gets a report, so each stacked chart works
  // out the same scales while it renders, over every panel's rows. Not for
  // `{ series: true }`, where a panel's chart does not draw the other panels' series.
  const stillFirstRender = useStaticFirstRender();
  const stackScaleResolvers = useMemo(
    () =>
      stillFirstRender && (panelsProp || !bySeries)
        ? visible.map(
            (_, index): ChartFacetScopeValue["resolveStackScale"] =>
              (extentOf) =>
                computeFacetScales(
                  visible.map((panel) => extentOf(panel.data)),
                  scaleOptions,
                )[index],
          )
        : undefined,
    [stillFirstRender, panelsProp, bySeries, visible, scaleOptions],
  );
  // One margin for the whole grid (#514): the widest any panel's value-axis labels need, so
  // the plots stay the same width. Reported in a layout effect, so before the first paint.
  const [axisLabelRooms, setAxisLabelRooms] = useState<ReadonlyMap<string, AxisLabelRoom>>(
    () => new Map(),
  );
  const reportAxisLabelRoom = useCallback(
    (panelKey: string, room: AxisLabelRoom | null) =>
      setAxisLabelRooms((prev) => {
        const next = new Map(prev);
        if (room) next.set(panelKey, room);
        else next.delete(panelKey);
        return next;
      }),
    [],
  );
  const axisLabelRoom = useMemo(
    () => widestAxisLabelRoom(axisLabelRooms.values()),
    [axisLabelRooms],
  );
  const sharedXDomain = useMemo<[Date, Date] | undefined>(() => {
    if (!sharedX) return undefined;
    const withX = visible.filter((panel) => hasXValue(panel.data, xDataKey));
    const extents = withX.map((panel) => timeExtent(panel.data, xDataKey));
    if (visible.length < 2 || extents.some((e) => e === null)) return undefined;
    const union = unionExtent(extents);
    if (!union) return undefined;
    const [lo, hi] = union;
    const differ =
      withX.length < visible.length || extents.some((e) => e?.[0] !== lo || e[1] !== hi);
    return differ ? [new Date(lo), new Date(hi)] : undefined;
  }, [visible, xDataKey, sharedX]);
  // #695: what a chart whose position, colour or size is not the plain value axis shares.
  const xExtent = useMemo(() => {
    if (!sharedX) return undefined;
    const numeric = visible.every((panel) =>
      panel.data.every((row) => row[xDataKey] == null || typeof row[xDataKey] === "number"),
    );
    return numeric
      ? unionExtent(visible.map((panel) => facetValueExtent(panel.data, [xDataKey])))
      : undefined;
  }, [visible, xDataKey, sharedX]);
  const yExtent = useMemo(
    () => (yMode === "shared" ? unionExtent(panelExtents) : undefined),
    [yMode, panelExtents],
  );
  const gridPanels = useMemo(
    () => inputs.filter((panel) => panel.key !== baselinePanelKey),
    [inputs, baselinePanelKey],
  );
  const panelRows = useMemo(() => gridPanels.map((panel) => panel.data), [gridPanels]);
  const colorExtent = useMemo(
    () =>
      yMode === "shared"
        ? unionExtent(gridPanels.map((panel) => ownExtentOf(panel.key, panel.data)))
        : undefined,
    [yMode, gridPanels, ownExtentOf],
  );

  // 4. Synced hover: the last panel to report a category owns it.
  const [hover, setHover] = useState<{ owner: string; category: ChartHoverCategory } | null>(null);
  const reporters = useMemo(() => {
    const map = new Map<string, (category: ChartHoverCategory) => void>();
    for (const panel of visible) {
      map.set(panel.key, (category) =>
        setHover((prev) => {
          if (category !== null) return { owner: panel.key, category };
          return prev?.owner === panel.key ? null : prev;
        }),
      );
    }
    return map;
  }, [visible]);
  const hoverCategory = syncHover ? (hover?.category ?? null) : null;

  const columnCount = resolveFacetColumns(
    resolveResponsive(columns, breakpoint),
    width,
    visible.length,
    minPanelWidth,
    FACET_GAP,
  );
  const sharedY = yMode === "shared";
  // Still mode (#647): the grid keeps the width its panels are drawn for.
  const stillGrid = useStaticRootWidth();
  const stillPanelWidth = (width - FACET_GAP * (columnCount - 1)) / columnCount;

  return (
    <div
      ref={setRef}
      className={cn("grid w-full gap-4", className)}
      data-chart-breakpoint={breakpoint}
      data-columns={columnCount}
      data-slot="chart-multiples"
      style={{
        gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
        ...style,
        ...stillGrid,
      }}
      {...props}
    >
      {visible.map((panel, index) => {
        const scale = panelScales[index] ?? {};
        const scope: ChartFacetScopeValue = {
          panelKey: panel.key,
          ...facetCell(index, visible.length, columnCount),
          bottom: isFacetColumnBottom(index, visible.length, columnCount),
          sharedY,
          sharedX,
          yDomain: scale.domain,
          yTicks: scale.ticks,
          xDomain: sharedXDomain,
          xExtent,
          yExtent,
          panelRows,
          colorExtent,
          baselineKey,
          baselineStyle: baseline?.style,
          hoverCategory: syncHover ? hoverCategory : undefined,
          onHoverCategory: syncHover ? reporters.get(panel.key) : undefined,
          onStackExtent: reportStackExtent,
          resolveStackScale: stackScaleResolvers?.[index],
          axisLabelRoom,
          onAxisLabelRoom: reportAxisLabelRoom,
        };
        let hovered: ChartMultiplesHover<T> | undefined;
        if (hoverCategory !== null) {
          const row = panel.data.find((r) => sameCategory(r[xDataKey], hoverCategory));
          const valueKey = valueKeyOf(panel.key);
          const raw = row && valueKey !== undefined ? row[valueKey] : undefined;
          hovered = {
            category: hoverCategory,
            row,
            value: typeof raw === "number" && Number.isFinite(raw) ? raw : null,
          };
        }
        return (
          <FacetPanel
            key={panel.key}
            hostBreakpoint={breakpoint}
            plotHeight={panelHeight}
            scope={scope}
            title={
              panelTitle ? (
                panelTitle(panel, hovered)
              ) : (
                <FacetPanelTitle title={panel.title} value={hovered?.value} />
              )
            }
          >
            <StaticChartWidthScope width={stillPanelWidth}>
              {children(panel, visible)}
            </StaticChartWidthScope>
          </FacetPanel>
        );
      })}
    </div>
  );
}

/**
 * Small multiples: one chart per facet value in a responsive grid, with
 * shared or range-rounded scales, sort, a muted baseline and synced hover.
 * Panel furniture density follows the HOST grid's tier, not each panel's own
 * width (an explicit host `narrow` density still wins), while every panel still
 * publishes its own `data-chart-breakpoint`.
 *
 * @dataShape many overlapping lines over time — one panel per series instead of a
 *   spaghetti chart, so each trend reads on its own
 * @dataShape one measure across many categories or groups — a grid of panels that
 *   share a scale, read as one picture
 * @avoidWhen fewer than 3 panels, or the comparison IS the overlap — use one chart
 */
export const ChartMultiples = forwardRef(ChartMultiplesInner) as (<
  T extends Record<string, unknown> = Record<string, unknown>,
>(
  props: ChartMultiplesProps<T> & { ref?: ForwardedRef<HTMLDivElement> },
) => ReactElement | null) & { displayName?: string };
ChartMultiples.displayName = "ChartMultiples";
