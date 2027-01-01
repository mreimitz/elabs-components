// Chart context and hooks

// Re-export visx gradient and pattern components for bar fill styling
export {
  GradientDarkgreenGreen,
  GradientLightgreenGreen,
  GradientOrangeRed,
  GradientPinkBlue,
  GradientPinkRed,
  GradientPurpleOrange,
  GradientPurpleTeal,
  GradientSteelPurple,
  GradientTealBlue,
  LinearGradient,
  RadialGradient,
} from "@visx/gradient";
// Area chart components
export { Area, type AreaProps } from "./area";
export { AreaBand, type AreaBandProps } from "./area-band";
export { AreaChart, type AreaChartProps } from "./area-chart";
export { AreaChartLoading, type AreaChartLoadingProps } from "./area-chart-loading";
// Bar chart components
export { Bar, type BarAnimationType, type BarLineCap, type BarProps } from "./bar";
export { BarChart, type BarChartProps, type BarOrientation } from "./bar-chart";
export { BarXAxis, type BarXAxisProps } from "./bar-x-axis";
export { BarYAxis, type BarYAxisProps } from "./bar-y-axis";
// BarValueAxis — the value axis of a horizontal BarChart
export { BarValueAxis, type BarValueAxisProps } from "./bar-value-axis";
export { Candlestick, type CandlestickProps } from "./candlestick";
export {
  CandlestickChart,
  type CandlestickChartProps,
  type OHLCDataPoint,
} from "./candlestick-chart";
export { ChartBrush, type ChartBrushProps, type ChartBrushSelection } from "./chart-brush";
export {
  ChartBrushLayout,
  type ChartBrushLayoutProps,
  type ChartBrushLayoutState,
} from "./chart-brush-layout";
export {
  type ChartBrushPatternPreset,
  ChartBrushSelectionOverlay,
  type ChartBrushSelectionOverlayProps,
  type ChartBrushSelectionPattern,
} from "./chart-brush-selection-overlay";
export {
  ChartBrushTrackOverlay,
  type ChartBrushTrackOverlayProps,
  type ChartBrushTrackOverlayStyle,
} from "./chart-brush-track-overlay";
export {
  chartCenterContainerClassName,
  chartCenterLabelClassName,
  chartCenterValueClassName,
} from "./chart-center-typography";
export { CHART_CLIP_PASSTHROUGH } from "./chart-child-passthrough";
export {
  ChartConfigProvider,
  type ChartConfigProviderProps,
  type ChartConfigValue,
  DEFAULT_CHART_CONFIG,
  type SpringConfig,
  useChartConfig,
} from "./chart-config-context";
export type { ChartDateOptions } from "./chart-locale-tag";
export { CHART_HAIRLINE_WIDTH } from "../chart-hairline";
export {
  type ChartContextValue,
  type ChartHoverContextValue,
  ChartProvider,
  type ChartStableContextValue,
  chartAccentColor,
  type ChartPalette,
  chartCssVars,
  chartDivergingRamp,
  chartMonoRamp,
  chartSequentialRamp,
  CATEGORICAL_SOFT_CAP,
  defaultScatterColors,
  type LineConfig,
  type Margin,
  type TooltipData,
  useChart,
  useChartHover,
  resolvePalette,
  type ResolvePaletteOptions,
  useChartStable,
  useYScale,
} from "./chart-context";
// Drill-down interaction contract (#349) — one payload shape for every family.
export type {
  ChartDatapoint,
  ChartDatapointClickHandler,
  ChartDatapointLabel,
  ChartInteractionProps,
} from "./chart-datapoint";
export {
  ChartDatapointLayer,
  type ChartDatapointLayerProps,
  ChartDatapointProvider,
  type ChartDatapointProviderProps,
  type ChartDatapointTarget,
  DEFAULT_MAX_INTERACTIVE_DATAPOINTS,
  MIN_DATAPOINT_TARGET_SIZE,
  padDatapointRect,
  useActivateDatapoint,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "./chart-datapoint-layer";
// Legacy legend component (backward compatibility)
export { ChartLegend, type ChartLegendProps, type LegendItem } from "./chart-legend";
export { ChartLegendHoverProvider, useChartLegendHover } from "./legend/legend-hover";
export { ChartLoadingLabel, type ChartLoadingLabelProps } from "./chart-loading-label";
export {
  type ChartPhase,
  type ChartStatus,
  DEFAULT_CHART_LIFECYCLE,
  DEFAULT_CHART_STATUS,
  DEFAULT_Y_DOMAIN_TWEEN_MS,
  isChartInteractionPhase,
  resolveRestingChartPhase,
} from "./chart-phase";
export {
  ChartRevealClip,
  type ChartRevealClipProps,
  type ChartRevealOn,
} from "./chart-reveal-clip";
export {
  ChartStatFlow,
  type ChartStatFlowFormat,
  type ChartStatFlowProps,
  defaultChartStatFlowFormat,
} from "./chart-stat-flow";
// Choropleth chart components
export {
  ChoroplethChart,
  type ChoroplethChartProps,
  type ChoroplethContextValue,
  type ChoroplethFeature,
  ChoroplethFeatureComponent,
  type ChoroplethFeatureProperties,
  type ChoroplethFeatureProps,
  ChoroplethGraticule,
  type ChoroplethGraticuleProps,
  ChoroplethProvider,
  ChoroplethTooltip,
  type ChoroplethTooltipData,
  type ChoroplethTooltipProps,
  choroplethCssVars,
  defaultChoroplethColors,
  type TransformMatrix,
  useChoropleth,
  useChoroplethZoom,
} from "./choropleth";
// Composed time-series (line + area + SeriesBar on shared time scale)
export { ComposedChart, type ComposedChartProps } from "./composed-chart";
// Funnel chart components
export {
  FunnelChart,
  type FunnelChartProps,
  type FunnelGradientStop,
  type FunnelStage,
} from "./funnel-chart";
// Gauge chart
export { Gauge, type GaugeLabels, type GaugeProps, type GaugeThreshold } from "./gauge";
export {
  type GenerateCategoricalSkeletonDataOptions,
  type GenerateChartSkeletonDataOptions,
  generateCategoricalSkeletonData,
  generateChartSkeletonData,
} from "./generate-chart-skeleton-data";
// Shared chart elements
export { Grid, type GridProps } from "./grid";
export { ReferenceLine, type ReferenceLineProps } from "./reference-line";
// Composable legend components
export {
  Legend,
  type LegendContextValue,
  LegendItem as LegendItemComponent,
  type LegendItemContextValue,
  type LegendItemData,
  type LegendItemProps,
  LegendLabel,
  type LegendLabelProps,
  LegendMarker,
  type LegendMarkerProps,
  LegendProgress,
  type LegendProgressProps,
  type LegendProps,
  LegendValue,
  type LegendValueProps,
  legendCssVars,
  useLegend,
  useLegendItem,
} from "./legend";
// Legend engine — RM-118
export {
  RampLegend,
  rampPositionOf,
  SizeLegend,
  useContainerLegend,
  type ContainerLegendConfig,
  type ContainerLegendInteractive,
  type ContainerLegendLayoutMode,
  type ContainerLegendPosition,
  type ContainerLegendProp,
  type ContainerLegendResult,
  type RampLegendLabelMode,
  type RampLegendProps,
  type RampLegendScale,
  type SizeLegendProps,
  type UseContainerLegendOptions,
} from "./legend";
// Line chart components
export { Line, type LineProps } from "./line";
export { LineChart, type LineChartProps } from "./line-chart";
export { LineChartLoading, type LineChartLoadingProps } from "./line-chart-loading";
export {
  type LineLoadingPulseMode,
  LineLoadingPulseStroke,
  type LineLoadingPulseStrokeProps,
  resolveLineLoadingPulseMode,
} from "./line-loading-pulse";
export {
  detectMomentum,
  LiveLine,
  type LiveLineProps,
  type Momentum,
  type MomentumColors,
} from "./live-line";
// Live line chart (real-time streaming)
export { LiveLineChart, type LiveLineChartProps, type LiveLinePoint } from "./live-line-chart";
export { LiveXAxis, type LiveXAxisProps } from "./live-x-axis";
export { LiveYAxis, type LiveYAxisProps } from "./live-y-axis";
// Marker components
export {
  type ChartMarker,
  ChartMarkers,
  type ChartMarkersProps,
  MarkerGroup,
  type MarkerGroupProps,
  MarkerTooltipContent,
  type MarkerTooltipContentProps,
  useActiveMarkers,
} from "./markers";
export { PatternArea, type PatternAreaProps } from "./pattern-area";
// Pie chart components
export { PieCenter, type PieCenterProps } from "./pie-center";
export { PieCenterShell, type PieCenterShellProps } from "./pie-center-shell";
export {
  DEFAULT_HOVER_OFFSET,
  PieChart,
  type PieChartLabelsConfig,
  type PieChartProps,
} from "./pie-chart";
export {
  defaultPieColors,
  type PieArcData,
  type PieContextValue,
  type PieData,
  PieProvider,
  pieCssVars,
  usePie,
  usePieHover,
  usePieStable,
} from "./pie-context";
export { PieSlice, type PieSliceHoverEffect, type PieSliceProps } from "./pie-slice";
// Pie labels & grouping — RM-114
export {
  groupSmallSlices,
  pieLegendItems,
  type PieGroupResult,
  type PieGroupSmallOptions,
  type PieLegendItem,
  type PieLegendItemsOptions,
} from "./pie-grouping";
export {
  anyPieLabelRectsOverlap,
  DEFAULT_PIE_LABEL_MIN_ANGLE,
  formatPieLabelText,
  layoutOutsideLabels,
  PieLabels,
  type PieLabelField,
  type PieLabelPlacement,
  type PieLabelRect,
  type PieLabelsConfig,
  type PieLabelsProps,
  type PieLabelTextParts,
  type PieOutsideLabelLayout,
} from "./pie-labels";
// Profit/loss line (sign-colored segments on LineChart)
export {
  PROFIT_LOSS_LEGEND_ITEMS,
  ProfitLossLegend,
  type ProfitLossLegendProps,
} from "./profit-loss-legend";
export { ProfitLossLegendHoverProvider, useProfitLossLegendHover } from "./legend/legend-hover";
export {
  PROFIT_LOSS_NEGATIVE_COLOR,
  PROFIT_LOSS_POSITIVE_COLOR,
  PROFIT_LOSS_TOOLTIP_LABEL_FALLBACK,
  ProfitLossLine,
  type ProfitLossLineProps,
  profitLossColor,
  resolveProfitLossTooltipLabel,
} from "./profit-loss-line";
export { type ProfitLossSegment, splitProfitLossSegments } from "./profit-loss-segments";
// Radar chart components
export { RadarArea, type RadarAreaProps } from "./radar-area";
export { RadarAxis, type RadarAxisProps } from "./radar-axis";
export { RadarChart, type RadarChartProps } from "./radar-chart";
export {
  defaultRadarColors,
  type RadarContextValue,
  type RadarData,
  type RadarMetric,
  RadarProvider,
  radarCssVars,
  useRadar,
  useRadarHover,
  useRadarStable,
} from "./radar-context";
export { RadarGrid, type RadarGridProps } from "./radar-grid";
export { RadarLabels, type RadarLabelsProps } from "./radar-labels";
// Ring chart components
export { Ring, type RingLineCap, type RingProps } from "./ring";
export { RingCenter, type RingCenterProps } from "./ring-center";
export { RingChart, type RingChartProps } from "./ring-chart";
export {
  defaultRingColors,
  type RingContextValue,
  type RingData,
  RingProvider,
  ringCssVars,
  useRing,
  useRingHover,
  useRingStable,
} from "./ring-context";
// Sankey chart components
export {
  SankeyChart,
  type SankeyChartProps,
  type SankeyContextValue,
  type SankeyData,
  SankeyLink,
  type SankeyLinkDatum,
  type SankeyLinkProps,
  type SankeyMode,
  SankeyNode,
  type SankeyNodeDatum,
  type SankeyNodeProps,
  SankeyProvider,
  SankeyThreadLinks,
  type SankeyThreadLinksProps,
  SankeyTooltip,
  type SankeyTooltipData,
  type SankeyTooltipProps,
  sankeyCssVars,
  useSankey,
} from "./sankey";
// Scatter chart components
export { Scatter, type ScatterProps } from "./scatter";
export { ScatterChart, type ScatterChartProps } from "./scatter-chart";
// Segment selection components
export {
  SegmentBackground,
  type SegmentBackgroundProps,
  SegmentLineFrom,
  type SegmentLineProps,
  SegmentLineTo,
  type SegmentLineVariant,
} from "./segment";
// Series bar (time-based columns for ComposedChart)
export { SeriesBar, type SeriesBarProps } from "./series-bar";
export { SeriesMarkers, type SeriesMarkersProps } from "./series-markers";
// Named theme roles for marks (#675)
export { CHART_TONES, type ChartTone, isChartTone, resolveChartTone } from "./chart-tone";
// Decoration series-pattern foundation (#164)
export {
  HAIRLINE_HATCH_OUTLINE_WIDTH,
  hairlineHatchId,
  isHatchableFill,
  isPaletteFill,
  makeHairlineHatch,
  makeSeriesPattern,
  seriesDashArray,
  seriesMarkerShape,
  seriesPattern,
  seriesPatternId,
  type HairlineHatchOptions,
  type SeriesFillStyle,
  type SeriesMarkerShape,
  type SeriesPatternDescriptor,
  type SeriesPatternKind,
} from "./series-pattern";
export {
  getSeriesMarkerVisualExtent,
  SeriesPointMarker,
  type SeriesPointMarkerProps,
  type SeriesPointMarkerStyle,
} from "./series-point-marker";
// Decoration detection hook (#164)
export { useHighDecoration, useHighDecorationOf } from "./use-high-decoration";
// Theme --radius → px resolver for SVG bar geometry (#165)
export { useResolvedRadius, useResolvedRadiusOf } from "./use-resolved-radius";
export { useStaticChartPreview } from "./static-chart-preview-context";
export {
  StaticChartPreviewProvider,
  type StaticChartPreviewProviderProps,
} from "./static-chart-preview-provider";
// Tooltip components
export {
  ChartTooltip,
  type ChartTooltipProps,
  ChartTooltipBox,
  type ChartTooltipBoxProps,
  ChartTooltipContent,
  type ChartTooltipContentProps,
  ChartTooltipDot,
  type ChartTooltipDotProps,
  ChartTooltipIndicator,
  type ChartTooltipIndicatorProps,
  DateTicker,
  type DateTickerProps,
  type IndicatorWidth,
  type TooltipRow,
  // Tooltip presets — RM-119
  type ChartTooltipVariant,
  useChartTooltipValueFormat,
  ChartTooltipInline,
  type ChartTooltipInlineProps,
  ChartTooltipTable,
  type ChartTooltipTableProps,
  useTooltipPin,
  type UseTooltipPinOptions,
  type TooltipPinControls,
} from "./tooltip";
export { useAnimatedYDomains } from "./use-animated-y-domains";
// Chart interaction hook
export { type ChartSelection, useChartInteraction } from "./use-chart-interaction";
export { PatternCircles, PatternHexagons, PatternLines, PatternWaves } from "./visx-pattern";
export { XAxis, type XAxisProps } from "./x-axis";
export { YAxis, type YAxisProps } from "./y-axis";
export { DEFAULT_Y_AXIS_ID, getPrimaryYScale, type YAxisOrientation } from "./y-axis-scales";
export {
  resolveYAxisTickCount,
  Y_AXIS_DEFAULT_TICK_COUNT,
  Y_AXIS_MAX_TICK_COUNT,
  Y_AXIS_MIN_TICK_COUNT,
} from "./y-axis-ticks";
// Non-temporal x-scale modes for the cartesian shell (#352).
export { type ChartXScaleType } from "./x-scale-mode";
export {
  computeYDomainsByAxis,
  isLoadingChromePhase,
  isYDomainTweenPhase,
  mergeYDomainRecords,
  niceYDomain,
  shouldTweenYDomain,
  type YDomain,
} from "./y-domain-utils";

// Editorial marks — RM-017
// The shared low-level drawing vocabulary (`packages/charts/src/marks/`): halo
// text, dashed leaders, peak rings, marginalia, hairline floors, quiet dots,
// countable unit stacks, rulers, seeded jitter, animation stagger and self-drawing
// paths. Re-exported here so the package barrel carries them alongside the
// composition primitives; see `../marks/index.ts` for the rules that hold
// across all of them.
export {
  CHART_STAGGER_BAR_MS,
  CHART_STAGGER_DOT_MS,
  DrawPath,
  type DrawPathProps,
  HairlineFloor,
  type HairlineFloorProps,
  type HairlineScale,
  HaloText,
  type HaloTextProps,
  Leader,
  type LeaderDash,
  type LeaderKind,
  type LeaderPoint,
  type LeaderProps,
  leaderPath,
  Marginalia,
  type MarginaliaProps,
  PeakRing,
  type PeakRingProps,
  type PeakRingShape,
  QUIET_DOT_SIZE,
  QuietDot,
  type QuietDotProps,
  Ruler,
  type RulerProps,
  seededRnd,
  stagger,
  UNIT_STACK_EMPHASIS,
  UnitStack,
  type UnitStackDirection,
  type UnitStackKind,
  type UnitStackProps,
} from "../marks";

// Bullet — RM-061
export {
  BulletChart,
  describeBulletChart,
  findBulletBand,
  resolveBulletDomain,
  type BulletBand,
  type BulletChartLabels,
  type BulletChartOrientation,
  type BulletChartProps,
  type BulletChartSize,
  type DescribeBulletChartInput,
  type ResolveBulletDomainInput,
} from "./bullet-chart";
// Dumbbell — RM-023
export {
  buildDumbbellRows,
  computeDumbbellDomain,
  DumbbellChart,
  type DumbbellBeadsConfig,
  type DumbbellChartProps,
  type DumbbellDeltaConfig,
  type DumbbellMarkerStyle,
  type DumbbellOrientation,
  type DumbbellRow,
  type DumbbellSortBy,
  type DumbbellValueAxisConfig,
  type DumbbellVariant,
  sortDumbbellRows,
  spaceSlopeLabels,
} from "./dumbbell-chart";
// Heatmap — RM-021
// The sub-parts (`HeatmapCell`, `HeatmapLegend`, `HeatmapTooltip`,
// `HeatmapProvider`) stay folder-internal on purpose: unlike a Sankey node, a
// heatmap cell is not independently composable — it reads a layout only
// `HeatmapChart` can build, so exporting it would publish a part that cannot be
// used on its own. The layout TYPES are exported, because a consumer's
// `highlight` predicate and `onDatapointClick` handler are written against them.
export {
  buildCalendarLayout,
  buildHeatmapBuckets,
  bucketIndexOf,
  CALENDAR_ROWS,
  type HeatmapBucket,
  type CalendarCellPosition,
  type CalendarLayout,
  type CalendarMonthTick,
  CONTINUOUS_MIN_OPACITY,
  continuousInk,
  DEFAULT_HEATMAP_STEPS,
  dotRadius,
  firstMondayOfMonth,
  type HeatmapCellDatum,
  HeatmapChart,
  type HeatmapChartProps,
  type HeatmapContextValue,
  heatmapDomain,
  type HeatmapEmptyValue,
  type HeatmapHighlight,
  type HeatmapHoverContextValue,
  type HeatmapInk,
  type HeatmapMargin,
  type HeatmapMode,
  type HeatmapPalette,
  heatmapSummary,
  type HeatmapSummaryFacts,
  type HeatmapVariant,
  isoWeekdayIndex,
  parseIsoDate,
  sampleContinuousInk,
  startOfIsoWeek,
  useHeatmap,
  useHeatmapHover,
} from "./heatmap";
// Unit — RM-024
// UnitChart — "one mark = one honest unit": waffle / phyllotaxis-field /
// tick-row layouts, lieflat's default replacement for pie charts.
export {
  UnitChart,
  type UnitChartDatum,
  type UnitChartLayout,
  type UnitChartMark,
  type UnitChartProps,
} from "./unit-chart";
export {
  buildUnitChartSummary,
  computeArithmetic,
  computeUnitCounts,
  type FieldCluster,
  type FieldLayout,
  type FieldLayoutOptions,
  GOLDEN_ANGLE_RAD,
  layoutField,
  layoutRows,
  layoutWaffle,
  type RowsLayout,
  type RowsLayoutOptions,
  type RowsLayoutRow,
  UNIT_CHART_GROUP_STAGGER_MS,
  UNIT_CHART_POSITION_STAGGER_MS,
  type UnitArithmetic,
  unitMarkDelayMs,
  type UnitMark,
  type UnitRect,
  type WaffleLayout,
  type WaffleLayoutOptions,
} from "./unit-layouts";
// Treemap — RM-025
export {
  computeTreemapLayout,
  TREEMAP_BAND_COLOR,
  TREEMAP_CATEGORICAL_GROUP_CAP,
  TREEMAP_MAX_LEAVES,
  TREEMAP_MONO_LEAF_COLOR,
  TREEMAP_TITLE_BAND_HEIGHT,
  TreemapChart,
  type TreemapChartProps,
  type TreemapGroupDatum,
  type TreemapLayoutOptions,
  type TreemapLayoutResult,
  type TreemapLeafDatum,
  type TreemapNode,
  type TreemapPalette,
  type TreemapRect,
  validateTreemapData,
} from "./treemap";
// Distribution — RM-026
// One container, one numeric scale, four marks: histogram / box / violin /
// strip of a record-level numeric variable, optionally by group. The pure
// statistics helpers ship alongside it so a caller's own table and the drawn
// box plot cannot disagree about a quartile. The per-kind mark components
// (`DistributionHistogram`, `DistributionBox`, …) stay INTERNAL — `kind` is the
// public seam, and four more container-shaped exports would be four more ways
// to build a distribution chart that does not share its scale.
// The container is re-exported from its OWN module, not through the folder
// barrel, so the manifest records `distribution-chart.tsx` as its module and
// `brand-ui docs DistributionChart` points a reader at the file that defines it.
export { DistributionChart } from "./distribution/distribution-chart";
export {
  binValues,
  blobPath,
  DEFAULT_WHISKER_MULTIPLIER,
  defaultBinCount,
  describeDistribution,
  fiveNumberSummary,
  groupRecords,
  integrateDensity,
  KDE_GRID_POINTS,
  KDE_TAPER,
  kde,
  kdeDensityAt,
  quantileSorted,
  silvermanBandwidth,
  type BinValuesOptions,
  type BlobPoint,
  type DistributionBin,
  type DistributionChartProps,
  type DistributionGroup,
  type DistributionKind,
  type DistributionOrientation,
  type DistributionReferenceLine,
  type DistributionRow,
  type FiveNumberSummary,
  type GroupedDistribution,
  type KdeOptions,
  type KdePoint,
  type KdeResult,
} from "./distribution";
// Highlight — #679
export type { ChartHighlightKey } from "./highlight-key";
// Waterfall — RM-022
export {
  WaterfallChart,
  type WaterfallCallout,
  type WaterfallChartProps,
  type WaterfallDatum,
  type WaterfallLabelsConfig,
  type WaterfallStep,
  type WaterfallStepFillStyle,
} from "./waterfall-chart";
export type {
  WaterfallDataFormat,
  WaterfallEndpointOptions,
  WaterfallSort,
} from "./waterfall-steps";
// Waterfall selection paint-back — RM-185: the datum type `ChartSelectionProps`/
// `ChartSelectionStatesResolver` is generic over, so a caller can name it.
export type { WaterfallRow } from "./waterfall-chart";

// Bump — RM-033
export {
  buildBumpMatrix,
  BumpChart,
  computeBumpDelta,
  deriveStripMaxEntities,
  deriveStripMaxPeriods,
  END_LABEL_MIN_GAP,
  limitBumpPeriods,
  limitBumpSeries,
  type BumpChartProps,
  type BumpMatrix,
  type BumpPoint,
  type BumpSeries,
  type BumpVariant,
} from "./bump-chart";

// ParallelCoordinates — RM-034
export {
  buildParallelAxes,
  buildParallelRows,
  computeRowPoints,
  nonHeroLineOpacity,
  orderRowsForRender,
  PARALLEL_COORDINATES_MAX_DIMENSIONS,
  PARALLEL_COORDINATES_MIN_DIMENSIONS,
  ParallelCoordinatesChart,
  resolveEntityLineStyle,
  resolveHeroEntity,
  resolveParallelDimensions,
  resolveParallelEntityColors,
  type ParallelCoordinatesAxis,
  type ParallelCoordinatesChartProps,
  type ParallelCoordinatesCurve,
  type ParallelCoordinatesDimension,
  type ParallelCoordinatesLineStyle,
  type ParallelCoordinatesRow,
} from "./parallel-coordinates";
// Tree — RM-035
export {
  defaultTreeDatapointLabel,
  TreeChart,
  type TreeChartLinkRenderProps,
  type TreeChartNodeRenderProps,
  type TreeChartProps,
  type TreeDatapointDatum,
  type TreeNode,
  type TreeOrientation,
  type TreePalette,
} from "./tree-chart";
// Network — RM-036
// Node-link graphs in three layouts (force / circular / arc). The container is
// re-exported from its OWN module so the manifest records `network-chart.tsx`
// as its module; the pure layout maths comes through the folder barrel. The
// marks and the provider stay INTERNAL — `layout` is the public seam.
export {
  defaultNetworkDatapointLabel,
  NetworkChart,
  type NetworkChartProps,
  type NetworkDatapointDatum,
} from "./network/network-chart";
export {
  arcLinkPath,
  arcPositions,
  circularLinkPath,
  circularPositions,
  circularRing,
  computeAdjacency,
  computeDegrees,
  computeForcePositions,
  computeNetworkLayout,
  danglingLinks,
  DEFAULT_CIRCULAR_CURVENESS,
  DEFAULT_FORCE_SEED,
  fitToBox,
  FORCE_ALPHA_MIN,
  FORCE_GRAVITY,
  FORCE_TICK_BUDGET,
  isLabelVisible,
  isLinkDimmed,
  isNodeDimmed,
  linkWidth,
  NETWORK_DEFAULT_MAX_NODES,
  NETWORK_DEFAULT_NODE_RADIUS,
  NETWORK_LABEL_GAP,
  NETWORK_MAX_LABEL_GUTTER_FRACTION,
  NETWORK_MAX_NODE_RADIUS,
  NETWORK_MIN_NODE_RADIUS,
  NETWORK_PADDING,
  networkSummary,
  nodeRadius,
  partitionBipartite,
  resolveLabelAnchor,
  resolveLitIds,
  resolveNodeWeight,
  seededRandomSource,
  solveAlphaDecay,
  type ArcLayoutOptions,
  type CircularLayoutOptions,
  type ForceLayoutNode,
  type ForceLayoutOptions,
  type NetworkEmphasis,
  type NetworkLayout,
  type NetworkLayoutOptions,
  type NetworkLayoutResult,
  type NetworkLinkDatum,
  type NetworkLinkLayout,
  type NetworkNodeDatum,
  type NetworkNodeLayout,
  type NetworkPoint,
  type NetworkSide,
} from "./network";

// CanvasLayer — RM-046
// The canvas mark path for ChartFrame: a drop-in sibling of the SVG marks for
// views past ~20k points (dotted chart, performance spectrum), with a bucketed
// spatial-grid hit test and a single-tab-stop virtual cursor for keyboard/AT.
export {
  CANVAS_LAYER_DEFAULT_MARGIN,
  CANVAS_LAYER_ENTER_MS,
  CANVAS_LAYER_HIT_RADIUS,
  CanvasLayer,
  type CanvasLayerProps,
  type CanvasLayerRect,
  canvasTokenColor,
  type ChartScales,
  createSpatialGrid,
  type SpatialGrid,
  useCanvasDraw,
  type UseCanvasDrawOptions,
  type UseCanvasDrawResult,
} from "./canvas-layer";

// DensityScatterChart — a point plot for 10⁵–10⁶ rows: WebGL dots, screen-space
// bins, zones on the axes, an intersection selection (range × range × lasso × zone).
export * from "./density-scatter";

// Value-set formatting (#250) — one notation across a whole label set (an
// axis' ticks, a bar set's value labels), so independent per-value
// compaction decisions can't mix "1K" beside "400" within one scale.
export { useChartValueSetFormatter } from "./chart-formatters";
export { valueFormatOptionsForSet } from "./value-format";

// Interactions/Density types — RM-072
export {
  CHART_DENSITY_SM_MAX_TICKS,
  type ChartDensity,
  type ChartInteractions,
  DEFAULT_CHART_INTERACTIONS,
  thinToDensity,
  useChartInteractionPolicy,
} from "./chart-config-context";
// Selection/Hover inputs — RM-073
export {
  type ChartSelectionCategory,
  type ChartSelectionPoint,
  type ChartSelectionProps,
  type ChartSelectionStatesResolver,
  SELECTION_EXCLUDED_OPACITY,
  type MarkSelectionPaint,
  markSelectionPaint,
  resolveMarkState,
  SELECTED_OUTLINE_WIDTH,
  type SelectionState,
} from "./chart-selection";
export {
  type ChartHoverCategory,
  type ChartHoverLinkProps,
  findChartCategoryIndex,
  sameChartCategory,
} from "./chart-hover-link";
// Responsive contract — RM-107
export {
  breakpointForWidth,
  CHART_BREAKPOINT_THRESHOLDS,
  CHART_BREAKPOINTS,
  type ChartBreakpoint,
  type ChartHostPlotHeight,
  type ChartPlotHeight,
  DEFAULT_CHART_PLOT_HEIGHT,
  isResponsiveByBreakpoint,
  resolveDensityForBreakpoint,
  resolveResponsive,
  type Responsive,
  type ResponsiveByBreakpoint,
  useChartBreakpoint,
  useResponsiveValue,
} from "./chart-breakpoint";
// Axes — RM-108
export { type AxisTitlePlacement } from "./axis-title";
export { type CategoryAxisFit } from "./category-axis-plan";
export { type GridMode } from "./grid";
export { type AxisTickCount } from "./tick-targets";
export { type XAxisOrientation } from "./x-axis";
export { type AxisLabelPlacement } from "./y-axis";
// Scatter depth — RM-115
export {
  DEFAULT_SCATTER_SIZE_RANGE,
  resolveColorBy,
  resolveScatterSizeRadius,
  resolveShapeBy,
  SCATTER_SHAPE_SOFT_CAP,
  scatterSizeDomainMax,
  type ScatterColorByConfig,
  type ScatterColorByResolution,
  type ScatterEncodingLegendItem,
  type ScatterShapeByConfig,
  type ScatterShapeByResolution,
} from "./scatter-encodings";
export {
  fitTrend,
  TrendLine,
  trendDirection,
  type TrendFit,
  type TrendLineProps,
  type TrendPoint,
} from "./trend-line";
export {
  CustomShapes,
  type CustomShapesProps,
  type ScatterShapeSpec,
  type ScatterShapeStyle,
} from "./custom-shapes";
export { type AxisDomain, type AxisDomainBound, type ValueScaleType } from "./y-axis-scales";
// Labels — RM-110
export {
  type LabelAnchorSide,
  type LabelBox,
  type LabelLayoutOptions,
  type LabelLayoutResult,
  type LabelPlacement,
  type LabelPlacementStatus,
  type LabelRect,
  layoutLabels,
} from "./labels/label-layout";
export {
  type ChartSeriesKeyItem,
  type ChartValueLabels,
  type SeriesLabelMode,
  useChartSeriesKey,
  type ValueLabelPlacement,
} from "./labels/use-chart-labels";
export { type ScatterLabels } from "./labels/point-labels";
export { SERIES_LABEL_INK_MIX, seriesLabelInk } from "./labels/series-label-ink";
export {
  type AutoSummaryKind,
  DEFAULT_DESCRIBE_SERIES_PHRASES,
  describeSeries,
  type DescribeSeriesItem,
  type DescribeSeriesNotable,
  type DescribeSeriesOptions,
  type DescribeSeriesPhrases,
} from "./chart-a11y";
export { type BarShowValues, type BarShowValuesSpec } from "./bar";
// Annotations — RM-111
export {
  ANNOTATION_ANCHORS,
  type AnnotationAnchor,
  type AnnotationAxis,
  type AnnotationColor,
  type AnnotationConnector,
  type AnnotationDisplay,
  AnnotationKey,
  type AnnotationKeyProps,
  type AnnotationPlanEntry,
  type AnnotationPosition,
  type AnnotationChangeHandler,
  type ChartEditingProps,
  type ChartPart,
  type ChartPartSelectHandler,
  type AnnotationScales,
  type AnnotationValue,
  annotationValueToDate,
  type ChartAnnotation,
  type ChartAnnotationOf,
  ChartAnnotations,
  type ChartAnnotationsLayer,
  type ChartAnnotationsProps,
  type ChartLineAnnotation,
  type ChartRangeAnnotation,
  type ChartRowAnnotation,
  type ChartSpecAnnotation,
  type ChartTextAnnotation,
  circledNumber,
  describeAnnotations,
  planAnnotations,
  resolveAnnotationInk,
  resolveAnnotationPosition,
  resolveAnnotationTextInk,
  useChartAnnotationsA11y,
  withAnnotationDescription,
} from "./annotations";

// Dual-axis — RM-121
export { type DualAxisAlign, type DualAxisOptions, type DualAxisZero } from "./y-axis-scales";
export { type ChartLegendSplitGroup } from "./chart-legend";

// Choropleth — RM-124
export {
  type ChoroplethLegendConfig,
  type ChoroplethLegendPosition,
  type ChoroplethScaleSpec,
  DEFAULT_CHOROPLETH_LEGEND_POSITION,
} from "./choropleth/choropleth-chart";
export { type ChoroplethOverlayConfig } from "./choropleth/choropleth-context";
export {
  type ChoroplethFitToData,
  type ChoroplethFitToDataOptions,
} from "./choropleth/fit-to-data";
export { type ChoroplethCorner, type ChoroplethInsetConfig } from "./choropleth/inset-map";
export { type ChoroplethPlaceLabelsConfig, MAX_PLACE_LABELS } from "./choropleth/place-labels";
export {
  type ChoroplethSymbolPoint,
  type ChoroplethSymbolsConfig,
  DEFAULT_SYMBOL_MAX_SIZE,
  symbolShrink,
} from "./choropleth/symbol-layer";
export {
  type ChoroplethZoomLabels,
  DEFAULT_CHOROPLETH_ZOOM_LABELS,
} from "./choropleth/zoom-controls";

// ── ADR 0040 (RM-136): analytics, navigator and selection-gesture contracts ──
// Each lane (RM-137…145) re-exports its runtime surface from its own index;
// the TYPE files land first so every lane builds against one contract.
export * from "./navigator";
export * from "./selection";
// RM-137: the analytics maths (re-exports `./analytics/types` too).
export * from "./analytics";
// RM-138 / RM-139: `analytics[]` — computed lines/bands and derived series.
export {
  type AnalyticExtent,
  analyticId,
  POOLED_KEY,
  pooledRows,
  resolveAnalytics,
  type ResolveAnalyticsContext,
  type ResolvedAnalyticMark,
  type ResolvedAnalytics,
  widenDomainForAnalytics,
} from "./analytics/resolve-analytics";
export {
  ANALYTIC_DASH,
  ANALYTIC_INK,
  ANALYTIC_MUTED_INK,
  deriveAllSeries,
  derivedExtent,
  type DerivedPoint,
  type DerivedSeries,
  type DerivedSeriesContext,
  derivedSeries,
  describeAnalytics,
  errorBarRange,
  horizonXValues,
} from "./analytics/derived-series";
export {
  type AnalyticsFormat,
  type AnalyticsTranslate,
  analyticLabelText,
  computationName,
  spreadName,
  trendModelName,
  windowName,
} from "./analytics/analytics-label";
export { type ChartAnalyticsContextValue, useChartAnalytics } from "./analytics/analytics-context";
export { AnalyticSeriesLayer } from "./analytics/analytic-series-layer";
export { type ErrorBarGeometry, ErrorBars, type ErrorBarsProps } from "./analytics/error-bars";
export {
  type ResolvedDistributionReferenceLine,
  resolveDistributionReferenceLines,
} from "./distribution/distribution-reference-line";
// Palette — RM-186: the one `resolveColorBy`'s option bag and result, so a caller of the
// public export can name what it passes and gets back.
export { type ResolveColorByOptions, type ResolvedColorBy } from "./chart-context";
// ChartEmptyState — RM-194: the shape of the `empty` prop every chart-state family takes
// (`empty={{ title, message, action }}`), so a caller can name what it passes.
export { type ChartEmptyState } from "./props/chart-state";
