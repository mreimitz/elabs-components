/**
 * defaults-golden.ts — the frozen, hand-kept default values of every definition whose
 * component reads its props through `useResolvedChartProps` (RM-182 review, major finding).
 *
 * Once a family resolves its props through its own definition, the defaults-parity suite can no
 * longer see a changed definition default: the bare render and the explicit render both read the
 * SAME `defaults` object, so they always match. This file is the value pin instead, like
 * `contract-golden.ts` is for contracts: `definitions.test.ts` compares each adopted
 * definition's `defaults` to the row here with `toStrictEqual`.
 *
 * Every value is frozen from the destructured defaults the components carried at e1fa89f1,
 * before they adopted their definitions (constants written out as their values). The only rows
 * that did not exist then are the `status: "ready"` of ScatterChart, CandlestickChart,
 * LiveLineChart and WaterfallChart, which gained the prop in RM-182; "ready" is the one state
 * those charts had before. The RM-184 rows (Treemap, Tree, Sankey, Network,
 * ParallelCoordinates) are frozen the same way from their e1fa89f1 destructuring.
 *
 * Deliberately absent, as in the definitions, because "unset" has its own behaviour: Bar and
 * Area `fill`, Scatter `fill`/`stroke`/`trend`, ScatterChart `enterTransition`, LiveLineChart
 * `plotHeight` (style height, then host or frame, then 300 px), LiveXAxis `formatTime`, YAxis
 * `valueFormat`, Bar `stackGap`/`zeroLine`, Area `gradientToOpacity`.
 *
 * A deliberate default change updates this file in the same PR; anything else failing against it
 * is a real drift. A family that adopts `useResolvedChartProps` adds its row here (the golden
 * suite fails until it does).
 *
 * Test-only: never imported by shipped code (`charts-definitions-pure` skips `__fixtures__/**`).
 */

import type { ChartDefinitionId, PartDefinitionId } from "../registry";

/** The chart definitions whose components resolve their props through their definition. */
export type AdoptedChartDefinitionId = Extract<
  ChartDefinitionId,
  | "LineChart"
  | "AreaChart"
  | "ComposedChart"
  | "BarChart"
  | "ScatterChart"
  | "CandlestickChart"
  | "LiveLineChart"
  | "WaterfallChart"
  | "TreemapChart"
  | "TreeChart"
  | "SankeyChart"
  | "NetworkChart"
  | "ParallelCoordinatesChart"
  // RM-185
  | "ChoroplethChart"
  | "HeatmapChart"
  | "Gantt"
  | "DistributionChart"
  | "DensityScatterChart"
  | "DumbbellChart"
  | "BumpChart"
  // RM-183
  | "PieChart"
  | "RingChart"
  | "FunnelChart"
  | "RadarChart"
  | "UnitChart"
  | "BulletChart"
>;

export const DEFAULTS_GOLDEN: Record<
  AdoptedChartDefinitionId | PartDefinitionId,
  Readonly<Record<string, unknown>>
> = {
  // ── Charts (RM-182) ──────────────────────────────────────────────────────
  LineChart: {
    xDataKey: "date",
    animationDuration: 1100,
    className: "",
    status: "ready",
    yDomainTweenDuration: 500,
    yDomainTween: true,
    tweenYDomainOnXDomainChange: false,
    tooltip: true,
  },
  AreaChart: {
    xDataKey: "date",
    animationDuration: 1100,
    className: "",
    status: "ready",
    yDomainTweenDuration: 500,
    yDomainTween: true,
    tweenYDomainOnXDomainChange: false,
    tooltip: true,
  },
  ComposedChart: {
    xDataKey: "date",
    animationDuration: 1100,
    className: "",
    status: "ready",
    groupGap: 4,
    stacked: false,
    stackGap: 0,
    insetBars: true,
    tooltip: true,
  },
  BarChart: {
    xDataKey: "name",
    animationDuration: 1100,
    animationEasing: "cubic-bezier(0.85, 0, 0.15, 1)",
    className: "",
    status: "ready",
    barGap: 0.2,
    orientation: "vertical",
    stacked: false,
    stackGap: 0,
    stackOrder: "data",
    showTotals: false,
    sort: "none",
    reverse: false,
    track: false,
    comparisonLabel: "none",
    tooltip: true,
  },
  ScatterChart: {
    xDataKey: "date",
    animationDuration: 1100,
    className: "",
    status: "ready",
    tooltip: true,
  },
  CandlestickChart: {
    xDataKey: "date",
    animationDuration: 1100,
    className: "",
    candleGap: 0.2,
    tooltip: true,
    status: "ready",
  },
  LiveLineChart: {
    dataKey: "value",
    windowSeconds: 30,
    numXTicks: 5,
    nowOffsetUnits: 0,
    exaggerate: false,
    lerpSpeed: 0.08,
    paused: false,
    status: "ready",
  },
  WaterfallChart: {
    connectors: true,
    dataFormat: "differences",
    grid: true,
    negativeFill: "var(--chart-2)",
    orientation: "vertical",
    positiveFill: "var(--chart-1)",
    labels: true,
    sort: "data",
    totalFill: "var(--chart-foreground)",
    status: "ready",
  },

  // ── Charts (RM-184) ──────────────────────────────────────────────────────
  TreemapChart: {
    depth: 2,
    palette: "mono",
    gap: 2,
    labelMinArea: 1200,
    labelOverflow: "ellipsis",
    otherThreshold: 0,
    drilldown: false,
    labels: false,
    valueFormat: "compact",
  },
  TreeChart: {
    orientation: "lr",
    nodeSize: 7,
    palette: "mono",
    collapsible: true,
    zoom: false,
    defaultZoom: 1,
    minimap: false,
    nodeWidth: 160,
    nodeHeight: 72,
    plotAlign: "start",
  },
  SankeyChart: {
    animationDuration: 1100,
    nodeWidth: 16,
    nodePadding: 24,
    className: "",
    mode: "aggregate",
  },
  NetworkChart: {
    nodeSize: "value",
    emphasis: "adjacency",
    draggable: false,
    maxNodes: 200,
    valueFormat: "compact",
  },
  ParallelCoordinatesChart: {
    curve: "linear",
    showExtremes: false,
    copyValueOnActivate: false,
  },
  // ── Charts (RM-185) ──────────────────────────────────────────────────────
  ChoroplethChart: {
    animationDuration: 800,
    center: [0, 20],
    zoom: false,
    zoomMin: 0.5,
    zoomMax: 4,
    initialZoom: {
      scaleX: 1,
      scaleY: 1,
      translateX: 0,
      translateY: 0,
      skewX: 0,
      skewY: 0,
    },
    className: "",
    hideNoData: false,
    // RM-194: `emptyTitle` / `emptyMessage` renamed to `empty.*`, same words.
    empty: { title: "No data", message: "No region has data to map." },
    status: "ready",
  },
  HeatmapChart: {
    cellRadius: 4,
    // RM-194: `emptyTitle` / `emptyMessage` renamed to `empty.*` (same words),
    // `loading: false` to `status: "ready"`, `showLegend` to `legend`.
    empty: { title: "No data", message: "No data to plot." },
    emptyMarkScale: 0.6,
    emptyValue: "quiet",
    highlight: "max",
    status: "ready",
    palette: "sequential",
    revealOn: "mount",
    legendLabels: "endpoints",
    legend: true,
    showValueHalo: true,
    steps: 5,
    variant: "matrix",
  },
  Gantt: {
    density: "comfortable",
    labelColumnWidth: 240,
    // RM-194: `loading: false` renamed to `status: "ready"`.
    status: "ready",
  },
  DistributionChart: {
    orientation: "horizontal",
    showMedian: true,
    showOutliers: true,
    status: "ready",
  },
  DensityScatterChart: {
    xDataKey: "x",
    yDataKey: "y",
    zones: [],
    cellSize: 5,
    underlay: 4,
    pointRadius: 1.35,
    pointOpacity: 1,
    sizeRange: [1.2, 6],
    zoom: true,
    zoneTags: true,
    minimap: true,
    zoomControlsPlacement: "top-end",
    showLassoShape: true,
    renderer: "webgl",
    status: "ready",
  },
  DumbbellChart: {
    orientation: "horizontal",
    variant: "dumbbell",
    markers: { start: "hollow", end: "filled" },
    range: false,
    showDelta: false,
    bothEndsLabeled: false,
    showValueAxis: false,
    sortBy: "none",
    reverse: false,
    copyValueOnActivate: false,
    status: "ready",
  },
  BumpChart: {
    variant: "lines",
    showDelta: false,
    maxEntities: 10,
    copyValueOnActivate: false,
    status: "ready",
  },

  // ── Charts (RM-183) ──────────────────────────────────────────────────────
  PieChart: {
    innerRadius: 0,
    padAngle: 0,
    cornerRadius: 0,
    startAngle: -Math.PI / 2,
    endAngle: (3 * Math.PI) / 2,
    className: "",
    hoverOffset: 10,
    enterStaggerScale: 1,
    geometryScrubbing: false,
    seams: 0,
    half: false,
    plotAlign: "start",
  },
  RingChart: {
    strokeWidth: 12,
    ringGap: 6,
    baseInnerRadius: 60,
    className: "",
    startAngle: -Math.PI / 2,
    endAngle: (3 * Math.PI) / 2,
    animationDuration: 1100,
    enterStaggerScale: 1,
    geometryScrubbing: false,
  },
  FunnelChart: {
    orientation: "horizontal",
    color: "var(--chart-1)",
    layers: 3,
    showPercentage: true,
    labels: true,
    showLabels: true,
    staggerDelay: 0.12,
    gap: 4,
    edges: "curved",
    labelLayout: "spread",
    labelAlign: "center",
    showConversion: false,
    grid: false,
  },
  RadarChart: {
    levels: 5,
    // Still a plain number (the kind default), never a `Margin` object.
    margin: 60,
    animate: true,
    // RM-196: `animationDuration`/`enterStaggerScale`/`revealSignature` (formerly
    // `enterDurationMs`/`staggerScale`/`motionReplayKey`) now reference `motionGroup`'s
    // field objects and get their defaults (1100/1/"") from there, not a kind default —
    // same reason `valueFormat` etc. above are absent from this object.
    className: "",
  },
  UnitChart: {
    total: 100,
    unit: 1,
    columns: 10,
    mark: "dot",
    showArithmetic: true,
    sort: "none",
    tooltip: true,
  },
  BulletChart: {
    orientation: "horizontal",
    size: "sm",
    higherIsBetter: true,
  },
  // ── Parts (RM-182) ───────────────────────────────────────────────────────
  XAxis: {
    position: "bottom",
    titlePlacement: "outside",
    tickerHalfWidth: 50,
    tickMode: "domain",
    periodTicks: false,
  },
  YAxis: {
    position: "left",
    titlePlacement: "outside",
    labelPlacement: "outside",
    unitOn: "last",
    matchSeriesColor: false,
  },
  BarValueAxis: {
    position: "bottom",
  },
  // RM-192: `numTicks` is gone (deprecated alias only); `tickCount`'s own field default
  // ("auto") is not repeated here — it was never in `defaults` either.
  LiveXAxis: {},
  Grid: {
    mode: "lines",
    horizontal: true,
    vertical: false,
    numTicksColumns: 10,
    stroke: "var(--chart-grid)",
    strokeOpacity: 1,
    strokeWidth: 0.65,
    strokeDasharray: "4,4",
    highlightRowStroke: "var(--chart-foreground-muted)",
    highlightRowStrokeOpacity: 1,
    highlightRowStrokeWidth: 1,
    highlightRowStrokeDasharray: "0",
    highlightColumnStroke: "var(--chart-foreground-muted)",
    highlightColumnStrokeOpacity: 1,
    highlightColumnStrokeWidth: 1,
    highlightColumnStrokeDasharray: "0",
    fadeHorizontal: true,
    fadeVertical: false,
    shimmer: false,
    shimmerStroke: "color-mix(in oklch, var(--foreground) 68%, transparent)",
    shimmerLength: 140,
    shimmerSpeed: 1,
    shimmerSync: false,
  },
  Bar: {
    fillStyle: "solid",
    lineCap: "round",
    animate: true,
    animationType: "grow",
    fadedOpacity: 0.3,
    groupGap: 4,
    highlightMode: "ink",
  },
  Line: {
    stroke: "var(--chart-line-primary)",
    strokeWidth: 2.5,
    curve: "monotone",
    animate: true,
    fadeEdges: true,
    showHighlight: true,
    showMarkers: false,
    outline: false,
    dashArray: "6,4",
    loadingStroke: "var(--chart-foreground)",
    loadingStrokeOpacity: 0.5,
  },
  Area: {
    fillOpacity: 0.4,
    strokeWidth: 2,
    curve: "monotone",
    animate: true,
    showLine: true,
    showHighlight: true,
    gradientSpan: 1,
    fadeEdges: false,
    showMarkers: false,
    dashArray: "6,4",
    loadingStroke: "var(--chart-foreground)",
    loadingStrokeOpacity: 0.5,
    labelPeaks: false,
  },
  Scatter: {
    strokeWidth: 2,
    ringGap: 2,
    outlineWidth: 0,
    radius: 5,
    animate: true,
    fadeOnHover: true,
    inactiveOpacity: 0.5,
    inactiveBlur: 2,
    enterBlur: 2,
    showActiveHighlight: true,
    dropLines: false,
    fadedOpacity: 0.35,
    yType: "number",
    sizeRange: [4, 22],
  },
  ReferenceLine: {
    labelPosition: "end",
    strokeWidth: 1.5,
  },
};
