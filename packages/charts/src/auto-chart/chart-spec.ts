/**
 * chart-spec.ts — Serializable ChartSpec types for AutoChart.
 *
 * These are pure data types with no functions or React dependencies.
 * Shape is designed to match what an LLM tool-call emits: flat tabular rows
 * with explicit field names for x, series, and optional display hints.
 */

import type { Responsive } from "../charts/chart-breakpoint";
import type { ChartValueLabels, SeriesLabelMode } from "../charts/labels/use-chart-labels";
import type { ChartValueFormat } from "../charts/value-format";
import type { ChartSpecAnnotation } from "../charts/annotations/annotation-types";
import type {
  AnalyticBand,
  AnalyticErrorBars,
  AnalyticForecast,
  AnalyticLine,
  AnalyticTrend,
  AnalyticValue,
  AnalyticWindow,
} from "../charts/analytics/types";

/** An `AnalyticValue` a spec can carry: everything except a reducer function. */
export type ChartSpecAnalyticValue = Exclude<
  AnalyticValue,
  (rows: never, key: never) => number | null
>;

/**
 * The serialisable form of `ChartAnalytic` on `ChartSpec` (RM-138 / RM-139):
 * no `when` callback and no reducer-function values — everything else as the
 * container prop.
 */
export type ChartSpecAnalytic =
  | (Omit<AnalyticLine, "when" | "value"> & { value: ChartSpecAnalyticValue })
  | Omit<Extract<AnalyticBand, { spread: unknown }>, "when">
  | (Omit<AnalyticBand, "when" | "from" | "to" | "spread"> & {
      from: ChartSpecAnalyticValue;
      to: ChartSpecAnalyticValue;
      spread?: never;
    })
  | Omit<AnalyticTrend, "when">
  | Omit<AnalyticWindow, "when">
  | Omit<AnalyticForecast, "when">
  | Omit<AnalyticErrorBars, "when">;
import type { CurveAlias } from "../charts/curve-types";
import type { ChartSelectionConfirm, ChartSelectionGesture } from "../charts/selection/types";
import type { DateFormatPreset } from "../charts/date-format";
import type { SeriesSymbolsSpec } from "../charts/series-markers";
import type { NetworkLayout } from "../charts/network/network-types"; // #681
import type { NullsMode } from "../charts/time-series-chart-shell";
import type { TreemapNode } from "../charts/treemap/treemap-layout";
import type { SeriesMarkerShape } from "../charts/series-pattern";
import type { ChartTone } from "../charts/chart-tone";
import type { ScatterShapeSpec } from "../charts/custom-shapes";
import type { BarComparison, BarComparisonLabel, BarOverlay } from "../charts/bar-overlays";
import type { BarSort } from "../charts/bar-stacking";
import type { ChartColorBy, ChartPalette } from "../charts/chart-context";
import type { DumbbellSortBy } from "../charts/dumbbell-layout";
import type { ChartTooltipVariant } from "../charts/tooltip/chart-tooltip";
import type { ChartPlotHeight } from "../charts/chart-breakpoint"; // Facet — RM-120
import type { DualAxisOptions } from "../charts/y-axis-scales"; // Dual-axis — RM-121
import type { FacetSort } from "../multiples/facet-sort"; // Facet — RM-120
import type {
  WaterfallDataFormat,
  WaterfallEndpointOptions,
  WaterfallSort,
} from "../charts/waterfall-steps"; // RM-122
import type { WaterfallCallout, WaterfallLabelsConfig } from "../charts/waterfall-chart"; // #679
import type { ContainerLegendConfig } from "../charts/legend/use-container-legend";
// Choropleth — RM-124
import type { FeatureCollection, Geometry } from "geojson";
import type { ChoroplethScaleSpec } from "../charts/choropleth/choropleth-chart";
import type { ChoroplethFeatureProperties } from "../charts/choropleth/choropleth-context";
import type { ChoroplethPlaceLabelsConfig } from "../charts/choropleth/place-labels";
import type { ChoroplethSymbolsConfig } from "../charts/choropleth/symbol-layer";

/**
 * Every chart shape `AutoChart` can render from a spec (RM-038).
 *
 * The first seven are the original Core-7; the thirteen after them are the
 * wave-1/2 containers (`CandlestickChart`, `HeatmapChart`, `WaterfallChart`,
 * `DumbbellChart`, `UnitChart`, `TreemapChart`, `DistributionChart`,
 * `BumpChart`, plus the streamgraph and diverging-bar readings of `AreaChart`
 * and `BarChart`).
 *
 * These are the types a FLAT `{ data, x, series[] }` spec can describe. A
 * sankey, a network and a tree are made of connections, which that shape
 * cannot state without a guess, so each has a spec shape of its own (#681):
 * see {@link StructuredChartType} and {@link AnyChartSpec}. They are a separate
 * union on purpose — a `ChartType` always fits `ChartSpec.type`.
 *
 * `parallel` does fit the flat shape (`x` names the entity, each series is one
 * axis), but nothing in the rows tells it apart from a grouped bar chart, so
 * it is explicit only: inference never picks it.
 *
 * The runtime companion list is `CHART_TYPES` in `./infer-chart-type`; the two
 * are locked together by `chartTypeUnionMembers` in `auto-chart.test.tsx`, so
 * adding a member here without adding it there fails the suite.
 */
export type ChartType =
  | "line"
  | "area"
  | "bar"
  | "pie"
  | "scatter"
  | "radar"
  | "funnel"
  | "candlestick"
  | "heatmap"
  | "calendar"
  | "waterfall"
  | "dumbbell"
  | "unit"
  | "treemap"
  | "histogram"
  | "box"
  | "strip"
  | "bump"
  | "stream"
  | "diverging-bar"
  // Dual-axis — RM-121: explicit only, never inferred.
  | "dual-axis"
  // Choropleth — RM-124: explicit only, never inferred.
  | "choropleth"
  // Parallel coordinates — #681: explicit only, never inferred.
  | "parallel";

/**
 * A declared hint about what the rows MEAN, for the shapes structure alone
 * cannot separate (RM-038).
 *
 * - `"steps"` — the rows are a running sequence of deltas that add up to a
 *   total (a bridge/waterfall), not independent categories.
 * - `"records"` — one row is one OBSERVATION, not a pre-aggregated category;
 *   this is what turns a numeric column into a distribution rather than a
 *   series.
 * - `"ranking"` — long rows of `(period, entity, value)` whose interest is the
 *   ORDER of the entities per period, not the magnitudes.
 * - `"change"` — a two-measure category spec reads as a before/after MOVE
 *   (an arrow), not an independent pair of values — DumbbellChart — RM-116.
 */
export type ChartSpecKind = "steps" | "records" | "ranking" | "change";

/**
 * How loud the picture should be. `"analytical"` (the default) keeps the
 * conventional chart; `"editorial"` asks for the countable, one-mark-per-unit
 * reading where one exists (a waffle instead of a pie).
 */
export type ChartSpecEmphasis = "analytical" | "editorial";

/**
 * How a treemap spec colours its leaves (#306) — a DATA encoding, which is why
 * it lives on the spec surface when other presentation props do not.
 *
 * - `"mono"` (default) — colour encodes NOTHING: one neutral shade per leaf;
 *   groups read apart by their title band + gap alone.
 * - `"sequential"` — colour encodes each leaf's VALUE (a ramp that restates
 *   area).
 * - `"categorical"` — colour encodes the top-level GROUP (one hue per group,
 *   ≤ 4 groups, else mono). Hue is then a channel, so keep the group bands
 *   or labels as the non-colour one.
 */
export type ChartSpecPalette = Extract<ChartPalette, "mono" | "sequential" | "categorical">;

/**
 * How to format numeric values in labels and tooltips.
 *
 * The union now lives in `charts/value-format.ts` alongside the rule that reads
 * it, so the spec and the axis cannot drift apart; `ValueFormat` stays the
 * public name a spec author writes. This is a type-only re-export — the module
 * stays free of runtime code, as its header promises.
 */
export type ValueFormat = ChartValueFormat;

/** One data series (column) in the chart. */
export interface ChartSeriesSpec {
  /** Field name in each data row holding this series' value. */
  key: string;
  /** Legend / tooltip label. Defaults to `key` when omitted. */
  label?: string;
  // Series tone — #675
  /**
   * The series' colour, as a named theme role — see {@link ChartTone}. Unset: the theme's
   * series colours in order. Wins over `color`. `"negative"` also draws the series hatched
   * (bars), dashed (line, area, the outline of a radar) or as diamonds (scatter), and its
   * legend swatch the same way, because it differs from `"positive"` by hue alone.
   *
   * A hatch or a dash has a second meaning: a hatch is also a forecast or a plan
   * (`fillStyle`), a dash also an incomplete period. Say in the `label` which one it is.
   *
   * WHEN TO USE. Two cases: a series that must keep the same colour in every chart on the
   * page (`"series-3"`), or one whose meaning is a gain, a loss or neither (`"positive"`,
   * `"negative"`, `"neutral"`). Otherwise leave it out. There is no free colour: an app that
   * needs a brand colour defines a theme.
   */
  tone?: ChartTone;
  // Series fill style — #674
  /**
   * How a bar series is painted: `"solid"` (default) or `"hatch"` — an outlined hairline
   * hatch in the series' own colour. Honoured by `bar`, `diverging-bar` and the columns of a
   * `dual-axis` chart; ignored elsewhere. Mirrors `Bar fillStyle`.
   *
   * WHEN TO USE. For numbers of a different KIND beside solid ones: a forecast, a plan,
   * provisional data, last year. It reads without colour, so it survives a greyscale print.
   * Hatch at most one series, and say in its `label` what the hatch means: a `"negative"`
   * tone is hatched too, so beside one a reader cannot tell a plan from a loss.
   */
  fillStyle?: "solid" | "hatch";
  /**
   * Prefer `tone`. Honored ONLY when it is a `var(--chart-N)` CSS token reference
   * (e.g. `"var(--chart-2)"`). Raw hex, `rgb()`, `url(`, etc. are not painted — the
   * palette is used instead, and `validateChartSpec` reports the field.
   */
  color?: string;
  // Dual-axis — RM-121
  /** `type: "dual-axis"` only: the value axis this series reads against. Default `"left"`. */
  axis?: "left" | "right";
  /**
   * `type: "dual-axis"` only: how this series is drawn. Default `"line"`. At
   * least one series must be a line, and columns sit on the left axis.
   */
  mark?: "line" | "area" | "column";
}

/**
 * The serializable chart specification emitted by an LLM tool-call.
 * AutoChart reads this and picks + renders the correct chart container.
 */
/** `ChartSpec.selection` (RM-145): which gestures select, and how they commit. */
export interface ChartSpecSelection {
  /** `range` (axis), `rect`, `lasso`, `radial`. A toolbar offers them beside a pointer. */
  gestures: ChartSelectionGesture[];
  /** `"immediate"` (default): every gesture emits. `"explicit"`: ✓ / Enter / click-outside commits. */
  confirm?: ChartSelectionConfirm;
  /** The field the intents carry. Default: `x`. */
  field?: string;
}

// Highlight — #674
/**
 * The marks a chart sets apart (`ChartSpec.highlight`). Each list names one dimension; a mark
 * is highlighted when it is in EVERY list that is given. Always lists, also for a single
 * mark, so a stored view, a heatmap cell and one hero bar share this shape.
 */
export interface ChartSpecHighlight {
  /** Series keys (`series[].key`). */
  series?: string[];
  /** Values of the `x` field, compared as text. On a heatmap: its columns. */
  categories?: (string | number)[];
  /** Heatmap: rows of the grid, by the row column's value (`y2`), compared as text. */
  rows?: (string | number)[];
  /** With `facet`: whole panels, by the `by` value (or the series key of a series facet). */
  panels?: string[];
}

// Waterfall tones — #679
/** The theme role of each kind of waterfall step (`ChartSpec.stepTones`). */
export interface ChartSpecStepTones {
  /** A step up. */
  increase?: ChartTone;
  /** A step down. */
  decrease?: ChartTone;
  /** A total or subtotal. */
  total?: ChartTone;
}

// Fill to a target — #680
/**
 * One shading of `ChartSpec.fillBetween`: the area between a series and a target, in one tone
 * where the series runs above it and in another where it runs below. The tone changes exactly
 * where the drawn lines cross.
 */
export interface ChartSpecFillBetween {
  /** The series (`series[].key`) that is compared. */
  series: string;
  /** What it is compared with: a fixed value, or another series of this chart. */
  to: number | { series: string };
  /** Tone where the series is above the target. Default `"positive"`. */
  above?: ChartTone;
  /** Tone where the series is below the target. Default `"negative"`. */
  below?: ChartTone;
  /**
   * Names the target: "Budget", "Break-even". It is in the chart's accessible description, and
   * for a fixed value also on a dashed line across the plot.
   */
  label?: string;
}

// View — #678
/**
 * The part of the x axis a chart shows (`ChartSpecView.window`).
 *
 * - `"time"`, for a time axis: ISO dates, both inclusive. A date without a time ("2024-03-01")
 *   is that day in every time zone; in a chart with a `timeZone` it starts at midnight there.
 *   As the end it is included in full: `to: "2024-03-05"` ends with the last moment of that day,
 *   `"2024-02"` with the last day of February.
 * - `"index"`, for bars and other categories, and for a time axis too: row numbers from 0,
 *   `end` exclusive, counted in the order the chart draws its rows (after `sort` and `groupBy`).
 *
 * Reversed edges are swapped and a part outside the data is cut off. A window that fits
 * nothing (outside the data, empty, or time on categories) shows the whole chart.
 */
export type ChartSpecWindow =
  | { kind: "time"; from: string; to: string }
  | { kind: "index"; start: number; end: number };

/** What a chart is focused on (`ChartSpec.view`): plain JSON, so it can be stored. */
export interface ChartSpecView {
  /** The visible part of the x axis. Unset: all of it. */
  window?: ChartSpecWindow;
  /** The marks set apart. Replaces `ChartSpec.highlight` while set; `{}` highlights nothing. */
  highlight?: ChartSpecHighlight;
}

export interface ChartSpec {
  /**
   * The spec shape's version. Optional — an absent `version` reads as `1`,
   * today's only shape, so every spec written before this field existed keeps
   * validating and rendering unchanged. A version this build does not
   * recognise is reported by `validateChartSpec` as an issue, never a throw:
   * an older AutoChart in a newer spec's path should still draw what it can
   * rather than refuse the whole chart.
   */
  version?: 1;

  /**
   * Chart type. Optional — AutoChart infers the best type when omitted.
   * Explicit type ALWAYS wins over inference.
   */
  type?: ChartType;

  /** Flat tabular rows. Each row is one x-axis point (or one pie/funnel slice). */
  data: Record<string, unknown>[];

  /**
   * Field name in each row that carries the x-axis / category / slice-label value.
   * For pie/funnel: this is the slice label.
   * For scatter with a time x: this field should hold ISO date strings or Date objects.
   */
  x: string;

  /**
   * Hint about the x-axis value type. Drives date coercion and inference.
   * Omit to let AutoChart infer from data values.
   */
  xType?: "time" | "category" | "number";

  /**
   * Data series to render. Can be a string shorthand (treated as `{ key: string }`)
   * or a full `ChartSeriesSpec`.
   */
  series: Array<ChartSeriesSpec | string>;

  /**
   * A SECOND field, read differently by the two families that need one (RM-038):
   *
   * - dumbbell / slope — the "after" measure, when `series` carries only the
   *   "before" one. `{ x: "region", series: ["2024"], y2: "2025" }`.
   * - heatmap / calendar — the ROW key, when `x` is the column key. The value
   *   is still `series[0]`.
   *
   * One field rather than two because a spec never needs both readings at once:
   * a dumbbell has two measures and one category, a heatmap two categories and
   * one measure, and which it is falls out of whether `y2` names a numeric or a
   * categorical column.
   */
  y2?: string;

  /**
   * The grouping column for a distribution — `{ valueKey: series[0], group }`.
   * Present turns a single numeric column into one distribution per group
   * (`box`, or `strip` while the groups are still small enough to draw every
   * record).
   */
  group?: string;

  /** The hierarchy to render as a treemap. Present, it wins over `data`. */
  hierarchy?: TreemapNode;

  /**
   * Leaf colouring for a `"treemap"` spec. See {@link ChartSpecPalette}.
   * Honoured by the treemap only; omitted (or not one of the three values)
   * renders `"mono"`.
   */
  palette?: ChartSpecPalette;

  /** What the rows MEAN, where structure alone is ambiguous. See {@link ChartSpecKind}. */
  kind?: ChartSpecKind;

  /** How loud the picture should be. See {@link ChartSpecEmphasis}. */
  emphasis?: ChartSpecEmphasis;

  /**
   * Chart title — always the accessible label; visibly, either a heading
   * above the chart (bare, a tile with its own `headerSlot`, or a
   * `ChartFrame` with its own explicit `title` — which keeps both), or
   * handed up to fill a `ChartFrame`'s own header where the frame is the one
   * drawing it (a `chrome="card"`, or a `chrome="tile"` with no
   * `headerSlot`) — never both at once there.
   */
  title?: string;

  /** Supplemental description for screen readers (e.g. "Revenue 2024, 3 series"). */
  description?: string;

  /**
   * Stack bars/areas instead of grouping them. Bars also take `"percent"`
   * (each category normalised to 100 %) and `"diverging"` (Likert rows
   * centred on `divergingCenter`) — RM-113. Default: false
   *
   * WHEN TO USE. Stack only when the parts add up to a total a reader cares
   * about, and put the most important series FIRST — it owns the shared
   * baseline and is the only one readable by length. `"percent"` when the mix
   * is the story and the totals are not; `"diverging"` for Likert rows, which
   * centre on `divergingCenter` instead of on zero. Comparing subcategories
   * rather than totals? Leave it off and let the bars group.
   */
  stacked?: boolean | "percent" | "diverging";

  /**
   * How a `"line"`/`"area"`/`"stream"` chart draws a non-numeric sample
   * (RM-112). Applies to every series — the same container-level default
   * `LineChart`/`AreaChart nulls` read. Default: `"gap"` (a visible break,
   * never a silent zero).
   *
   * WHEN TO USE. Change it only when you KNOW what the hole means: `"zero"`
   * when a missing row really is a zero (no orders that day), `"connect"`
   * when the series is sampled irregularly and the segment between two
   * samples is honest. Leave the default when the gap is genuinely unknown —
   * a bridged line over missing data invents a trend nobody measured.
   */
  nulls?: NullsMode;

  /**
   * Curve interpolation for every series of a `"line"`/`"area"`/`"stream"`
   * chart (RM-112) — a named `@visx/curve` alias. Default: `"monotone"` —
   * unlike `"natural"`, it never overshoots past a flat run of equal values.
   *
   * WHEN TO USE. Almost never — the default is the honest one. `"linear"`
   * when the samples ARE the data and smoothing would be a claim (a poll, a
   * step count). Never `"natural"`/`"cardinal"`: they bulge past the real
   * maximum, so the picture shows a peak the data does not have.
   */
  curve?: CurveAlias;

  /**
   * Point markers for every series of a `"line"`/`"area"`/`"stream"` chart
   * (RM-112) — same shape and resolution rule as `Line`/`Area`'s own
   * `symbols` prop. Unset (default): no markers. `"choropleth"` (RM-124):
   * proportional symbols at region centroids — see {@link ChoroplethSymbolsConfig}.
   *
   * WHEN TO USE. Add markers when the x values are IRREGULAR, so a reader can
   * see where a real observation sits, or when there are so few points that
   * the line is mostly interpolation. Skip them on a regular monthly or daily
   * series — they add ink and say nothing new.
   */
  symbols?: SeriesSymbolsSpec | ChoroplethSymbolsConfig;

  /** Bar/funnel orientation. Default: "vertical" for bars. */
  orientation?: "vertical" | "horizontal";

  /** Render a donut hole in pie charts. Default: false */
  donut?: boolean;

  /**
   * `true`/`false` force-show/-hide the legend, unchanged. The config form
   * (`{ position, layout, interactive, values, title }`, RM-118 —
   * `ContainerLegendConfig` in `useContainerLegend`) picks placement, row/
   * stack layout and hover-dim vs. click-to-toggle on every container this
   * spec type maps to that wires `useContainerLegend` directly.
   *
   * `AutoChart` itself does not consume the config form yet (its own legend
   * still renders through the type-`"pie"`-vs-series branch ABOVE where
   * `useContainerLegend` — a hook — could safely be called without moving
   * `AutoChart`'s type resolution earlier than its loading/empty-data early
   * returns): an object here is currently read as "truthy → show", same as
   * `true`. Default depends on the family: `heatmap`/`calendar`/`choropleth`/
   * `unit` always draw their own in-container key and never read this field;
   * the six types with no legend group of their own (`candlestick`/
   * `waterfall`/`histogram`/`box`/`strip`/`bump`) fall back to a plain key
   * row, shown for 2+ series or an explicit `true`, hidden otherwise
   * (`candlestick`: only when asked, its columns are not colours it draws); every
   * other type follows its own container's legend (`useContainerLegend`).
   *
   * WHEN TO USE. Prefer direct labels (`labels.series`) and leave the legend
   * off — a legend costs the reader a round trip for every series. Turn it on
   * when the labels cannot fit (a crowded end, a phone), and use the config
   * form when the reader needs to isolate a series (`interactive`) or the
   * legend must state values (`values`). A faceted spec's one shared legend
   * leaves `values` blank for now: no single number per entry spans panels.
   */
  legend?: boolean | ContainerLegendConfig;

  /**
   * How to format numeric values in labels/tooltips. Default: `"compact"` —
   * a chart in a chat bubble or a dashboard tile has no room for
   * `50012102.632741`, and the exact value stays one click away. Pass
   * `"number"` to keep every digit in place.
   */
  valueFormat?: ValueFormat;

  /**
   * ISO 4217 code for `valueFormat: "currency"` (e.g. `"EUR"`). Falls back to
   * `ChartConfigProvider`'s `currency`, then `"USD"`. Never inferred from the
   * locale — the reader's language does not tell you what the money is.
   */
  currency?: string;

  // Axes — RM-108
  /**
   * Per-axis range, ticks, scale, title, grid and position (RM-108) — see
   * {@link AxisSpec}.
   *
   * WHEN TO USE. Reach for it to NAME the unit (`axes.y.title`), to pin a
   * domain two charts must share so they can be compared, or to thin a
   * crowded tick row (`axes.x.ticks`). Do not use it to crop a bar chart's
   * baseline — a bar axis always includes zero, and a lower bound above zero
   * is ignored on purpose.
   */
  axes?: { x?: AxisSpec; y?: AxisSpec; y2?: AxisSpec & DualAxisOptions };

  /**
   * How to format an x-axis Date tick (RM-109) — one rung of the
   * `date-format.ts` ladder (`"year"|"yearShort"|"month"|"day"|"weekday"|
   * "hour"|"minute"`). Default: the ladder picks a rung from the series'
   * own span and tick count (`dateFormatForSpan`) — a 36-hour series reads
   * hours, a decade-long one reads years. Ignored on a non-time x-scale
   * (category/linear), same as every other Date-shaped axis input.
   *
   * Or an `Intl.DateTimeFormat` options object, for a shape no preset has:
   * `{ day: "2-digit", month: "2-digit", year: "2-digit" }` reads `31.12.26` in
   * `de-DE` and `12/31/26` in `en-US`. The locale decides the order, so there is no
   * pattern syntax. The options shape the axis ticks; tooltip, target names, summary and a
   * `ChartFrame`'s table keep their fuller date, in the same `timeZone`, `calendar`,
   * `numberingSystem` and hour clock, so they always name the day the axis names.
   * `timeZone` is ignored when any x value is a date without a time (`"2026-07-01"`): that
   * day is the same in every zone.
   *
   * WHEN TO USE. Leave it out first: the ladder already fits the span. Name a preset
   * to hold the granularity still, and pass options only for a house style.
   */
  dateFormat?: DateFormatPreset | Intl.DateTimeFormatOptions;

  // Locale — #676
  /**
   * BCP 47 tag (`"de-AT"`, `"en-GB"`) this chart prints its numbers and dates in: axis
   * ticks, value labels, tooltip, legend values, accessible names and descriptions.
   * Default: the surrounding `ChartConfigProvider`'s `locale`, then the
   * `LocaleProvider`'s.
   *
   * WHEN TO USE. When the chart belongs to a document in another language than the app
   * around it (a German report in an English app). Leave it out otherwise, so the chart
   * follows the reader. It does not translate: title and labels print as written, and
   * built-in words come from `LocaleProvider`. It does not pick a currency either.
   */
  locale?: string;

  /**
   * Which spec fields a host's selection resolves against (RM-073). Defaults:
   * `category` → `x`, `series` → the series keys. Lets a dashboard map its
   * selection field to any chart without knowing the chart type.
   */
  fields?: { category?: string; series?: string };

  // Scatter depth — RM-115. Honoured by `"scatter"` only; ignored elsewhere.

  /**
   * Bubble size by a numeric column — `Scatter sizeKey`/`sizeRange`.
   *
   * WHEN TO USE. A THIRD measure that gives the two-axis story its weight
   * (population behind a rate, revenue behind a margin). Area, not radius,
   * carries the value, so keep the encoded differences well above 2× or the
   * dots all look the same size; give the reader the exact number in the
   * tooltip, never in the circle.
   */
  size?: { key: string; range?: [number, number] };

  /**
   * Shape points by a categorical column — `Scatter shapeBy`.
   *
   * WHEN TO USE. Whenever colour already carries a MEANING on the same
   * points: shape is the second, non-hue channel that keeps the chart
   * readable in greyscale and for a colourblind reader. Cap it at ~4
   * categories — past that the glyphs stop being tellable apart.
   */
  shapeBy?: { key: string; shapes?: SeriesMarkerShape[] };

  /**
   * A least-squares trend line across every series — `Scatter trend`.
   *
   * WHEN TO USE. When the CLAIM is the correlation, and only when the cloud
   * actually supports a line — a trend drawn through a shapeless scatter is
   * a statement the data does not make. `"log"` when the x axis spans orders
   * of magnitude.
   */
  trend?: "linear" | "log";

  /**
   * Custom lines/areas drawn in data space behind the marks — `CustomShapes
   * shapes`.
   *
   * WHEN TO USE. A reference region the reader must judge points AGAINST: a
   * target quadrant, a tolerance band, a break-even diagonal. Anything that
   * is a NOTE rather than a region belongs in `annotations`.
   */
  shapes?: ScatterShapeSpec[];

  // DumbbellChart — RM-116
  /** `type: "dumbbell"` only: `"dumbbell"` (default) | `"slope"` | `"arrow"` | `"dots"`, mirroring `DumbbellVariant`. */
  variant?: "dumbbell" | "slope" | "arrow" | "dots";
  /**
   * `type: "dumbbell"`, `variant: "dots"` only (#610): the numeric columns
   * drawn as one dot each on the shared value axis, in order — the first and
   * last are the ends of the optional range bar, any between are extra dots.
   * Mirrors `DumbbellChart`'s `valueKeys`, and is what lets AutoChart give a
   * dots dumbbell the shared legend (one entry per key, hover dims the
   * others). Unset: the two measures the spec already names (the first two
   * `series`, or `series[0]` and `y2`) — the same two dots as before.
   */
  valueKeys?: string[];
  /** `type: "dumbbell"` only: the delta label — absolute value or `%` change. Unset draws no delta label. */
  delta?: { show: boolean; mode: "absolute" | "percent" };

  // Pie/donut grouping, half preset — RM-114. Slice labels moved to
  // `labels.slices` (see `ChartLabelsSpec` below) so `ChartSpec` keeps one
  // `labels` object with a sub-key per mark family. Slice order shares the
  // one `sort` field below (see its docblock) rather than a `pieSort`.
  /**
   * Fold small `type: "pie"` slices into an "Other" slice. See
   * {@link ChartSpecPieGroupSmall}. Ignored elsewhere.
   *
   * WHEN TO USE. Whenever a share table has a long tail. A pie stops reading
   * as a comparison past ~5 wedges, so `{ max: 4 }` (four real slices plus
   * "Other") is the usual setting — and it is what lets INFERENCE choose a
   * pie at all for more than five rows: without a fold, a long tail falls
   * through to a bar chart.
   */
  groupSmall?: ChartSpecPieGroupSmall;
  /**
   * Render `type: "pie"` as a half-donut: a 180° arc (top half) with the
   * centre value slot under the arc instead of in the middle. Default:
   * false. Ignored elsewhere.
   *
   * WHEN TO USE. A wide, short slot — a dashboard tile or a KPI band — where
   * a full circle would waste the height. The half arc reads as a gauge, so
   * keep it for ONE proportion against a whole, not a five-way breakdown.
   */
  half?: boolean;

  // Labels — RM-110
  /**
   * Series end labels / key fallback, automatic value labels and scatter
   * point labels (RM-110) — see {@link ChartLabelsSpec}.
   *
   * WHEN TO USE. Direct labels first, a legend second: `labels.series:
   * "end"` names each line where the eye already is, and falls back to a key
   * when the ends collide. `labels.values` for the few numbers that carry
   * the finding (`"peaks"`, `"last"`) — never `"all"`, which turns the plot
   * into a table. `labels.points` when a handful of scatter dots deserve
   * names.
   */
  labels?: ChartLabelsSpec;
  // Annotations — RM-111
  /**
   * Text notes, ranges, reference lines and row notes in data units (RM-111)
   * — see {@link ChartSpecAnnotation}.
   *
   * WHEN TO USE. To say the thing the marks cannot: why the line dropped,
   * what the shaded period was, where the target sits. Keep each note to
   * about ten words and the set to about six — past that the plot becomes a
   * key. Anchor in DATA units, not pixels, so the note survives a resize; at
   * `narrow` each note becomes a numbered marker with a key row, and
   * `showAt` drops the ones that do not earn a phone.
   */
  annotations?: ChartSpecAnnotation[];
  // Analytics — RM-138 / RM-139
  /**
   * Statistical overlays computed from `data` (ADR 0040 §1) — see
   * {@link ChartSpecAnalytic}: `line` (`value: "mean" | "median" | "min" |
   * "max" | "sum" | number | { percentile } | { stddev }`), `band` (`from`/`to`
   * or `spread: { percentiles } | { stddev } | { ci }`), `trend` (`model:
   * linear | log | exp | pow | { poly } | { loess }`), `window` (`k`, `reduce`,
   * `replace`), `forecast` (`horizon`, `season`, `interval`) and `errorBars`
   * (`low`, `high` | `{ percent }`, `band`).
   *
   * WHEN TO USE. To answer "compared with what?" in the chart itself: an
   * average line, the 25–75 percentile band, a trend with its r², a 7-day
   * moving average replacing a noisy daily series, a short forecast with its
   * interval. One or two per chart; a statistic is commentary, not the data.
   */
  analytics?: ChartSpecAnalytic[];
  // Selection chrome — RM-145
  /**
   * Selection gestures on the chart (ADR 0040 §3–4) — see
   * {@link ChartSpecSelection}. Bar, line, area, scatter, heatmap and the
   * distribution families; the host receives intents through `AutoChart`'s
   * `onSelectionIntent` (nothing mounts without it).
   *
   * WHEN TO USE. When the chart is a filter for something else on the screen:
   * "a bar chart with range and lasso selection" → `{ gestures: ["range",
   * "lasso"] }`. `confirm: "explicit"` previews the selection until the reader
   * confirms it (✓ / Enter), for a host whose every selection is expensive.
   */
  selection?: ChartSpecSelection;

  // Highlight — #674
  /**
   * The mark or marks the chart is about: they keep their paint, the rest step back — see
   * {@link ChartSpecHighlight}. `{ categories: ["Q3"] }` sets one bar (or one group) apart,
   * `{ series: ["b"] }` one series, both together the one bar where they cross. `bar` and
   * `diverging-bar` read both lists; `line`, `area` and `stream` read `series`. A `waterfall`
   * step and a `dumbbell` row are `categories`. A `heatmap` reads `categories` (its columns)
   * and `rows`, and outlines instead of dimming, because its shade is the value: one list
   * outlines whole columns or rows, both together the cells where they cross. With `facet`,
   * `panels` sets whole panels apart. A name that is not in the data highlights nothing.
   *
   * WHEN TO USE. When the title makes a claim about one mark ("Q3 was the best quarter"):
   * highlight that mark and let the others be context. One or two marks, never half the
   * chart. It is a fixed emphasis, not a filter: for what a reader picked, use the host's
   * `selectionStates`, which wins while something is selected. The chart's accessible description names the highlighted marks when the
   * spec has a `title`; it does not say why they matter, so put the finding in the `title`.
   */
  highlight?: ChartSpecHighlight;

  // View — #678
  /**
   * What the chart is focused on: a visible `window` of the x axis and the `highlight`ed
   * marks, for one step of a walkthrough or a zoom a reader wants back. The window is honoured
   * by `line`, `area`, `stream`, `bar`, `diverging-bar` and `dual-axis`, also in every panel of
   * a `facet`; the highlight by every type that reads `highlight`.
   *
   * A changed `view` moves a mounted chart from the old window to the new one (at once under
   * reduced motion). The value axis keeps fitting ALL rows, so steps can be compared.
   *
   * With `AutoChart onViewChange` the view is CONTROLLED: the chart shows what the spec says,
   * and a reader's zoom is reported for the host to store. Without it the view is a start the
   * reader can change, until the spec's `view` changes again.
   *
   * With both `highlight` and `view.highlight`, the one in `view` is used: `highlight` belongs
   * to the chart, `view` to the moment. `view.highlight: {}` turns it off for one step.
   *
   * WHEN TO USE. To tell a story in steps over ONE chart ("focus on series B, 2024 to 2032"),
   * or to restore what a reader saw. To leave rows out for good, filter `data`.
   */
  view?: ChartSpecView;
  // Fill to a target — #680
  /**
   * `line` and `area` only: shades the area between a series and a target value, or between two
   * series, and says where the series is above and where it is below — see
   * {@link ChartSpecFillBetween}. `[{ series: "sales", to: 100, label: "Budget" }]`. The value
   * axis grows to include the target. One side is always hatched (the `"negative"` one, else
   * the lower one), so the two also read apart without colour.
   *
   * WHEN TO USE. When the distance to a target is the message: sales against a budget, a
   * temperature against its average, a margin around zero. If falling below is the good news
   * (cost, waiting time), swap the tones: `above: "negative", below: "positive"`. One shading
   * per chart reads best; for a plain threshold without shading use `annotations`. In an `area`
   * chart the shading replaces the wash under that series. A stacked area draws totals, not
   * single series, and ignores it; so does a series that a `window` analytic with `replace`
   * stands in for.
   */
  fillBetween?: ChartSpecFillBetween[];

  // BarChart — RM-113
  /** `stacked: "diverging"`: the series centred on the zero line (a Likert "Neutral"). */
  divergingCenter?: string;
  /**
   * One row/slice order field, narrowed per chart family in `auto-chart.tsx`
   * (orchestrator ruling — one `sort` on `ChartSpec`, never a `pieSort`/
   * `barSort` per family). Bar (RM-113): `"asc"`/`"desc"` by value (stack
   * total when stacked) or `{ by, dir }` — see {@link BarSort}. Dumbbell
   * (`type: "dumbbell"`, RM-116): its own `DumbbellSortBy` (`"start"|"end"|
   * "delta"|"deltaPercent"|"data"|"label"|"none"`, default `"none"` —
   * spreadsheet order). Pie/donut (RM-114): only the string literals
   * `"desc"` (largest first) or `"none"` (data order, the default — matches
   * `PieChart`'s own default, kept so an existing spec renders
   * byte-identical wedges) are honoured; any other value (an object form,
   * `"asc"`, a dumbbell literal) is ignored for pie. Waterfall (`type:
   * "waterfall"`, RM-122): its own `WaterfallSort` (`"data"|"increasesFirst"|
   * "decreasesFirst"`, default `"data"` — spreadsheet order, within each
   * subtotal group). The union covers every family; `auto-chart.tsx` narrows
   * before handing it to a component's own `sort`/`sortBy` prop.
   *
   * WHEN TO USE. Sort by the INTERESTING value, not alphabetically — a
   * reader scanning a bar chart reads the order as a ranking whether you
   * meant one or not. Keep the data order (`"none"`/`"data"`) only when the
   * rows already carry their own meaning: a time sequence, a survey's answer
   * order, a funnel's stages.
   */
  sort?: BarSort | DumbbellSortBy | WaterfallSort;
  /**
   * Gather rows by this column, with a header per group — `BarChart`
   * (RM-113) and `DumbbellChart` (RM-116) both read this; waterfall
   * (`type: "waterfall"`, RM-122): a subtotal after each group, mapped to
   * `WaterfallChart subtotalBy`.
   *
   * WHEN TO USE. When the categories fall into families the reader already
   * thinks in (models by class, stores by region) and comparing WITHIN a
   * family matters more than one global ranking. On a waterfall it is the
   * subtotal seam instead: a checkpoint bar after each group.
   *
   * NAMING. There is no `subtotalBy` field on `ChartSpec` — the waterfall's
   * subtotal seam was merged into this one `groupBy` (RM-122), because a
   * spec never needs both readings at once.
   */
  groupBy?: string;
  /**
   * Colour marks by another column (categorical ≤ 6 hues, or a sequential /
   * diverging ramp) — `"bar"`'s per-bar colour (RM-113) AND `"scatter"`'s
   * per-point colour (RM-115) both read this one field; the two families'
   * `ChartColorBy` shape is identical, so there is no need for a second.
   *
   * WHEN TO USE. Only when colour carries a FACT the position does not — a
   * category the reader groups by, a value a ramp restates. Cap categorical
   * hues at about six; past that, group the tail or switch to small
   * multiples. Colour that merely repeats the bar's own length is ink for
   * nothing, and a colour that carries meaning needs a second channel (a
   * label, a shape) to survive greyscale.
   */
  colorBy?: ChartColorBy;
  /**
   * Per-bar value markers and range spans (confidence intervals, targets).
   *
   * WHEN TO USE. To show UNCERTAINTY or a target on the same bar: a 90 % and
   * a 50 % span, a `value` tick for the average or the goal. Always `label`
   * what a range IS (a 95 % confidence interval and a standard deviation
   * look identical), and check the spans do not collapse into one another at
   * `narrow`.
   */
  overlays?: BarOverlay[];
  /**
   * A muted prior-period column behind each bar; `labels.comparison` picks
   * its grey label.
   *
   * WHEN TO USE. When "compared with what?" is the reader's next question —
   * last year, the plan, the peer group. It is the cheapest way to add the
   * context rule ("always add comparison context") without a second chart.
   * Set `labels.comparison: "difference"` when the DELTA is the story rather
   * than the two levels.
   */
  comparison?: BarComparison;
  // Frame chrome — RM-117
  /**
   * Italic notes under the chart when the AutoChart sits in a `ChartFrame`
   * (RM-117).
   *
   * WHEN TO USE. For the caveat a reader needs in order to trust the
   * picture: a definition, a break in the series, an excluded region. Not
   * for the finding — that is the `title`.
   */
  notes?: string;
  /**
   * "Chart: Author" at the start of an enclosing `ChartFrame`'s footer
   * (RM-117).
   *
   * WHEN TO USE. When the picture will travel — a screenshot in a deck, an
   * embed — and someone will need to know who made it. `kind` picks the
   * word: a chart, a map or a table.
   */
  byline?: { kind?: "chart" | "map" | "table"; author: string };
  /**
   * Attribution for an enclosing `ChartFrame`'s footer — text, or a named
   * link (RM-117).
   *
   * WHEN TO USE. Always, on anything a reader outside your team will see: a
   * chart with no source is an assertion. Use the `{ name, href }` form
   * whenever the source has a page worth opening.
   */
  source?: string | { name: string; href?: string };
  /**
   * Text alternative for the picture; the chart's description when
   * `description` is unset (RM-117).
   *
   * WHEN TO USE. When the shape of the data — the peak, the crossover, the
   * outlier — is the finding, and a screen-reader user would otherwise get
   * only the axis names. Say what the picture SHOWS, not that it is a chart.
   */
  altText?: string;

  // Tooltip presets — RM-119
  /**
   * `ChartTooltip`'s own preset, forwarded 1:1 to the `<ChartTooltip>`
   * `AutoChart` already renders for every line/area/scatter/bar family — see
   * {@link ChartSpecTooltip}. Unset keeps today's default box.
   *
   * WHEN TO USE. The tooltip is where the EXACT value lives once the axis
   * has been abbreviated, so set it whenever the chart compacts its numbers.
   * `focus: true` when several series overlap and the reader needs one of
   * them isolated on hover; `pin: true` when the facts are long enough to
   * read rather than glance at.
   */
  tooltip?: ChartSpecTooltip;

  // Facet — RM-120
  /**
   * Small multiples for `line`/`area`/`bar`/`pie`/`dumbbell`: one panel per `by` column
   * value, or per series with `{ series: true }` — see {@link FacetSpec}.
   *
   * WHEN TO USE. The moment a line chart turns into spaghetti — from about
   * six series up, `AutoChart` logs a hint saying so. Keep `scales.y:
   * "shared"` so the panels are comparable, and say so in the caption when
   * you switch to `"independent"`; `sort` the panels by the fact the reader
   * came for (`"end"`, `"delta"`), and use `baseline` to repeat the whole
   * behind each one.
   */
  facet?: FacetSpec;

  // WaterfallChart — RM-122
  /**
   * `type: "waterfall"` only: `"differences"` (default, signed deltas) or
   * `"runningTotals"` (every row's value is the running total at that row,
   * converted once). See `WaterfallChart dataFormat`.
   *
   * WHEN TO USE. Set `"runningTotals"` when your rows are BALANCES rather
   * than movements — an account statement, a cumulative headcount — so the
   * chart derives the steps instead of stacking the totals on top of each
   * other. Leave the default when each row is already a delta.
   */
  dataFormat?: WaterfallDataFormat;
  /** `type: "waterfall"` only: drops the zero baseline when a checkpoint
   * sits far above the steps' own swing, drawing totals as points instead of
   * bars. See `WaterfallChart zoomToDifferences`. Default `false`. */
  zoomToDifferences?: boolean;

  // Waterfall and heatmap options — #679
  /**
   * `type: "waterfall"` only: the column that says what each row is — `"step"` (a change),
   * `"total"` or `"subtotal"` (drawn from zero). An empty cell is a step. Without it, a row
   * whose `x` reads "total", "net", "gross" or "subtotal" is guessed to be a total.
   *
   * WHEN TO USE. Whenever the rows hold a total: the guess knows four English words, so
   * "Opening", "Closing" and any other language need this.
   */
  kindKey?: string;
  /**
   * `type: "waterfall"` only: the theme role each kind of step is painted in. A kind in the
   * `"negative"` tone is also hatched, so a loss reads apart without colour. Unset kinds keep
   * the chart's own colours.
   *
   * WHEN TO USE. `{ increase: "positive", decrease: "negative" }` when up is good and down is
   * bad. Leave it out when a step has no such meaning.
   */
  stepTones?: ChartSpecStepTones;
  /**
   * `type: "waterfall"` only: the dashed line that hands one step over to the next — `true` /
   * `"thin"` (default), `"thick"` or `false`.
   */
  connectors?: boolean | "thin" | "thick";
  /** `type: "waterfall"` only: rename the first column, or hide it with `show: false`. */
  start?: WaterfallEndpointOptions;
  /** `type: "waterfall"` only: rename the last column, or hide it with `show: false`. */
  end?: WaterfallEndpointOptions;
  /**
   * `type: "waterfall"` only: a short note above a step, tied to it by a line —
   * `[{ label: "Costs", note: "The main driver" }]`. `label` is the step's name in the data.
   * Not drawn on `orientation: "horizontal"`.
   *
   * WHEN TO USE. For the one or two steps that explain the result. One note per step. A screen
   * reader gets the notes after `description`, so do not repeat them there.
   */
  callouts?: WaterfallCallout[];
  /**
   * `type: "heatmap"` only: the columns, in the order they are drawn. A value that is not
   * listed is not drawn.
   *
   * WHEN TO USE. When the labels have an order of their own (weekdays, sizes) and the rows of
   * `data` do not arrive in it.
   */
  xOrder?: string[];
  /** `type: "heatmap"` only: `xOrder` for the rows of the grid. */
  yOrder?: string[];

  // Category scrolling — RM-141
  /**
   * `bar` / `diverging-bar` / `heatmap` / `calendar`, and `line` / `area` on a
   * category x: an overview strip that scrolls the categories. `"miniChart"`
   * (condensed overview + window), `"bar"` (a plain scrollbar), `"auto"` (the
   * strip appears only once the categories overflow `maxVisibleItems`) or
   * `"none"`. Default `"none"` — or `"auto"` when `maxVisibleItems` is set.
   */
  scrollbar?: "miniChart" | "bar" | "auto" | "none";
  /**
   * How many categories the plot shows at once; the rest scroll behind the
   * strip, and the value axis keeps the whole data's domain. Set it for more
   * than about 30 categories.
   */
  maxVisibleItems?: number;

  // Choropleth — RM-124
  /** Colour scale (`type: "choropleth"` only): `{ key?, type: "continuous" | "stepped", method?, steps?, domain?, palette? }` — see `colorScaleFor`. `key` defaults to the first series key. */
  scale?: ChoroplethScaleSpec;
  /**
   * `type: "choropleth"` only: the map. One of
   *
   * - `"world"`: countries, Natural Earth 1:110m. Region key `id`: the ISO 3166-1 NUMERIC
   *   code as three digits (`"040"`, not `"AT"` or `"AUT"`); also `name`.
   * - `"us-states-schematic"`: a square near each of the 50 states' positions, not their
   *   borders. Region key `id`: the two-letter postal code (`"CA"`); also `name`.
   * - `"us-states"`: the same schematic drawing, kept for stored charts. An app can register
   *   real boundaries under this name.
   * - a name the app registered through `ChartConfigProvider`'s `geo`;
   * - an inline GeoJSON `FeatureCollection`, exterior rings clockwise.
   *
   * WHEN TO USE. Name a set whenever one exists. Inline GeoJSON is for a one-off map: it
   * is repeated in every chart that is stored.
   */
  geo?: ChartSpecGeo;
  /**
   * `type: "choropleth"` only: joins a data row to a region — `row` names the row field,
   * `feature` the region property (`"id"`, `"name"`, …). Values are compared as text, case
   * and leading zeros included. A row that finds no region is left out of the map;
   * `AutoChart` reports it through `onUnmatchedRows` and a development warning, and rows
   * that name a region twice through `onDuplicateRows` (the last one is drawn).
   */
  match?: ChartSpecGeoMatch;
}

// Choropleth — RM-124
/** A choropleth's regions: inline GeoJSON, a bundled set, or a set registered by name. */
export type ChartSpecGeo =
  | FeatureCollection<Geometry, ChoroplethFeatureProperties>
  | "world"
  | "us-states-schematic"
  | "us-states"
  | (string & {});

/** How a choropleth row finds its region: `row[row] === feature.properties[feature]`. */
export interface ChartSpecGeoMatch {
  /** The field of a data row. */
  row: string;
  /** The region property. Default: the registered set's `key`, else `"id"`. */
  feature?: string;
}

/**
 * `ChartSpec.tooltip` (RM-119) — the serialisable subset of `ChartTooltip`'s
 * `variant` / `focus` / `pin` props.
 */
export interface ChartSpecTooltip {
  /** `ChartTooltip variant`. Default: `"rows"`. */
  variant?: ChartTooltipVariant;
  /**
   * `ChartTooltip focus` — registers "focus requested" on the shared
   * series-mode context standalone, so RM-112's per-series dim
   * (`SeriesHoverDim`) fires with no `focusOnHover` needed on the rendered
   * `LineChart`/`AreaChart` container.
   */
  focus?: boolean;
  /** `ChartTooltip pin`. Unset keeps the coarse-pointer-only default. */
  pin?: boolean;
}

// Pie/donut grouping, sort, half preset — RM-114

/** Which facts a pie/donut slice label states, in `label → value → percent` reading order. */
export type ChartSpecPieLabelField = "label" | "value" | "percent";

/**
 * Slice labels for `type: "pie"` (RM-114) — the serialisable subset of
 * `PieChartLabelsConfig` (`../charts/pie-chart.tsx`). Reached via
 * `ChartLabelsSpec.slices` below.
 */
export interface ChartSpecPieLabels {
  /** `"inside"`, `"outside"`, or `"none"`. Default: `"outside"` (`"none"` under 480px). */
  placement?: "inside" | "outside" | "none";
  /** Which facts to show. Required — no default reading. */
  show: ChartSpecPieLabelField[];
  /** Paint the label in the slice's own color instead of the neutral ink. Default: false. */
  matchColor?: boolean;
  /** Hide an inside label whose wedge sweeps under this angle (radians). Default: 0.2. */
  minAngle?: number;
}

/**
 * Fold small `type: "pie"` slices into one "Other" slice (RM-114) — the
 * serialisable subset of `PieGroupSmallOptions` (`../charts/pie-grouping.ts`).
 */
export interface ChartSpecPieGroupSmall {
  /** Fold a slice under this fraction (0–1) of the total. */
  threshold?: number;
  /** Cap the slice count, folding the smallest first. */
  max?: number;
  /** The folded slice's label. Default: "Other". */
  label?: string;
}

// Labels — RM-110
/**
 * The serialisable label-engine subset (RM-110). Every field is optional and
 * off by default, so a spec without `labels` renders exactly as before.
 */
export interface ChartLabelsSpec {
  /** line / area: where each series names itself — `"end"` | `"key"` | `"none"`, or `{ base, medium?, narrow? }`. */
  series?: Responsive<SeriesLabelMode>;
  /**
   * line / area / bar / diverging-bar: automatic value labels on every series — `{ placement: "first" | "last" | "all" | "peaks", count?, minGap?, outline?, matchColor?, format? }`.
   * A heatmap or calendar (#679) reads `placement: "all"` only, which prints every cell's value.
   * On bars (#674) `"first"` / `"last"` count in drawn order, `minGap` defaults to 1, `format`
   * defaults to the chart's `valueFormat`, and `outline` / `matchColor` are ignored.
   *
   * WHEN TO USE. On bars, `"all"` is right for up to about ten bars and replaces reading the
   * axis; past that label only the `"peaks"`.
   */
  values?: ChartValueLabels;
  /** scatter: point labels — `key` is the row field holding the text; `mode` `"auto"` (default) | `"all"`; `priorityKey` a numeric row field (higher survives). */
  points?: { key: string; mode?: "auto" | "all"; priorityKey?: string };

  // Pie slices — RM-114
  /** pie/donut: slice labels — see {@link ChartSpecPieLabels}. Ignored elsewhere. */
  slices?: ChartSpecPieLabels;

  // WaterfallChart — #679
  /**
   * waterfall: which steps print a value, and how — `{ totals: "all" | "totalsOnly",
   * differences?: "absolute" | "percent" | "none", placement?: "inside" | "outside",
   * matchColor? }`. Unset: every step prints its signed value.
   */
  steps?: WaterfallLabelsConfig;

  // BarChart — RM-113
  /** bar: the grey label on each `comparison` column — `"value"` | `"difference"` | `"none"` (default). */
  comparison?: BarComparisonLabel;

  // Choropleth — RM-124
  /** choropleth: region names — `{ key?, max? (≤ 30), priority?, collision? }`, laid out through the label solver and dropped at `narrow`. */
  places?: ChoroplethPlaceLabelsConfig;
}

// Axes — RM-108

/**
 * One axis of a cartesian `ChartSpec` (RM-108) — the serialisable subset of
 * the `XAxis`/`YAxis`/`Grid` props. Honoured by the line, area, bar,
 * scatter, candlestick and composed families; ignored elsewhere.
 *
 * `y2` is the right-hand value axis of a `type: "dual-axis"` spec (RM-121);
 * every other type ignores it. On `y2` only, `align` / `proportional` / `zero`
 * (`DualAxisOptions`, `ComposedChart yAxes`) say how the right axis relates
 * to the left one: shared tick rows, one growth factor, the zero rule.
 */
export interface AxisSpec {
  /**
   * `[lower, upper]` in data units; `"auto"` keeps the data-derived end. A
   * bar axis always includes 0 (a lower bound above 0 is ignored). On `x`,
   * only a numeric x (`xType: "number"`) honours it.
   */
  domain?: [number | "auto", number | "auto"];
  /** Exact tick values: numbers, or ISO date strings on a time `x`. */
  ticks?: Array<number | string>;
  /**
   * `"linear"` (default), `"log"` or `"sqrt"`. Value axes and a numeric x
   * only; bars are always linear, and `"log"` falls back to linear when the
   * data touches 0.
   */
  scale?: "linear" | "log" | "sqrt";
  /** Axis title — names the unit of every tick. */
  title?: string;
  /** `"outside"` (default, in the margin) or `"inside"` (in the plot). */
  titlePlacement?: "inside" | "outside";
  /**
   * The grid drawn from this axis' ticks: `"lines"` (default), `"ticks"`
   * (short marks at the axis only) or `"off"`. On `y` for vertical charts, on
   * `x` for horizontal bars.
   */
  gridMode?: "lines" | "ticks" | "off";
  /** `x`: `"bottom"` (default) or `"top"`. `y`: `"left"` (default) or `"right"`. */
  position?: "top" | "bottom" | "left" | "right";
}

// Facet — RM-120
/**
 * Small multiples (RM-120) — the serialisable subset of `ChartMultiples`,
 * honoured by `line`, `area`, `bar`, `pie` and `dumbbell` specs (ignored elsewhere; a
 * dumbbell splits by a column only, since a panel needs both its measures). The
 * value-domain pin is the existing `axes.y.domain`.
 *
 * Presets:
 * - **Split bars** — one panel per measure: `{ type: "bar", orientation:
 *   "horizontal", facet: { by: { series: true }, scales: { y: "independent" } } }`.
 * - **Multiple pies** — one pie per group: `{ type: "pie", facet: { by: "region" } }`.
 */
export interface FacetSpec {
  /** A column key (one panel per value), or `{ series: true }` (one panel per series). */
  by: string | { series: true };
  /** Panels per row, per breakpoint. Default `{ base: "auto", narrow: 1 }`. */
  columns?: Responsive<number | "auto">;
  /** `y: "shared"` (default) or `"independent"`; `rangeRounding` aligns independent gridlines. */
  scales?: { y?: "shared" | "independent"; rangeRounding?: boolean };
  /** Panel order: `"start" | "end" | "delta" | "deltaPercent" | "range" | "title" | "data"`. */
  sort?: FacetSort;
  /** A muted series behind every panel: a panel `key` (removed from the grid) or a row `series` key. */
  baseline?: { key: string } | { series: string };
  /** Each panel's plot height (px or `{ aspect }`), per breakpoint. Default 200. */
  panelHeight?: Responsive<ChartPlotHeight>;

  // Panel order, visibility and titles — #482
  /** The narrowest panel `columns: "auto"` packs to, in px. Default 240. */
  minPanelWidth?: number;
  /** Reverses `sort`. */
  reverse?: boolean;
  /** Hovering one panel marks the same category in the others (line and area). Default `true`. */
  syncHover?: boolean;
  /**
   * Shows a panel only at some widths, by panel key (the `by` value, or the series key):
   * `{ SRAM: { base: true, narrow: false } }` hides one on phones. A panel left out always shows.
   */
  showAt?: Record<string, Responsive<boolean>>;
  /**
   * The figure beside each panel's title. `"end"`, `"delta"` and `"deltaPercent"` read the
   * panel's first series and stay put; `"hovered"` (default) shows while a panel is hovered.
   * `format` defaults to `valueFormat`, with a sign on a delta, and to a signed percentage for
   * `"deltaPercent"`.
   */
  panelTitle?: {
    value?: "end" | "delta" | "deltaPercent" | "hovered";
    format?: ValueFormat;
  };
}

// Structured specs — #681

/**
 * The chart shapes made of connections rather than columns. Each has its own
 * member of {@link AnyChartSpec}, and always has to be named: `AutoChart` never
 * infers one, because a wrong guess would draw relationships nobody stated.
 */
export type StructuredChartType = "sankey" | "network" | "tree";

/** Every `type` an {@link AnyChartSpec} can name. */
export type AnyChartType = ChartType | StructuredChartType;

/** The title, text, attribution and `locale` fields every structured spec shares with {@link ChartSpec}. */
export type StructuredChartSpecBase = Pick<
  ChartSpec,
  "version" | "title" | "description" | "altText" | "notes" | "byline" | "source" | "locale"
>;

/** One node of a {@link SankeyChartSpec}. */
export interface SankeySpecNode {
  /** Unique in `nodes`; `links` refer to it. */
  id: string;
  /** The name drawn beside the node. Default: `id`. */
  label?: string;
}

/** One flow of a {@link SankeyChartSpec}. */
export interface SankeySpecLink {
  /** The `id` of the node the flow leaves. */
  source: string;
  /** The `id` of the node the flow enters. */
  target: string;
  /** How much flows, zero or more. Required: it is the width of the ribbon. */
  value: number;
}

/**
 * A weighted flow from stage to stage, drawn by `SankeyChart` (#681).
 *
 * WHEN TO USE. When the question is where a quantity goes and how much of it:
 * visits to checkout, budget to teams, energy to losses. The flow must run one
 * way — a loop has no left and right, and is reported as a problem. For plain
 * relationships use `"network"`; for one path through fixed stages `"funnel"`.
 * At most 200 nodes and 400 links; group or filter a larger flow first.
 */
export interface SankeyChartSpec extends StructuredChartSpecBase {
  type: "sankey";
  /** The stages. WHEN TO USE a `label`: whenever the id is not what a reader should see. */
  nodes: SankeySpecNode[];
  /** The flows. A flow that names a missing node is reported, never dropped quietly. */
  links: SankeySpecLink[];
  /**
   * How the node and tooltip values are written. Default `"compact"`.
   *
   * WHEN TO USE. When the flow is money (`"currency"`), or every digit matters
   * (`"number"`).
   */
  valueFormat?: ValueFormat;
  /** ISO 4217 code. WHEN TO USE: with `valueFormat: "currency"`. */
  currency?: string;
}

/** One node of a {@link NetworkChartSpec}. */
export interface NetworkSpecNode {
  /** Unique in `nodes`; `links` refer to it. */
  id: string;
  /** The name drawn beside the node. Default: `id`. */
  label?: string;
  /**
   * The node's weight, drawn as its area. Default: its number of links.
   *
   * WHEN TO USE. When size should say something other than "well connected".
   */
  value?: number;
  /**
   * The category the node belongs to.
   *
   * WHEN TO USE. When the nodes fall into a few kinds (at most six get their
   * own colour). With `layout: "arc"` exactly two groups become the two columns.
   */
  group?: string;
}

/** One connection of a {@link NetworkChartSpec}. */
export interface NetworkSpecLink {
  /** The `id` of one end. */
  source: string;
  /** The `id` of the other end. */
  target: string;
  /** The connection's weight, drawn as line width. WHEN TO USE: when ties differ in strength. */
  value?: number;
}

/**
 * Arbitrary relationships between named things, drawn by `NetworkChart` (#681).
 *
 * WHEN TO USE. When who is connected to whom is the question, and loops are
 * fine: services calling services, people sharing projects. For a reporting
 * line use `"tree"`; for quantities moving one way use `"sankey"`.
 */
export interface NetworkChartSpec extends StructuredChartSpecBase {
  type: "network";
  /**
   * The things: at most 100 with `layout: "force"`, 500 with `"circular"` or
   * `"arc"`. Past about 200 the names stop being readable in any layout.
   */
  nodes: NetworkSpecNode[];
  /**
   * The connections: at most 300 with `layout: "force"`, 1,000 with the others.
   * One that names a missing node is reported, never dropped quietly.
   */
  links: NetworkSpecLink[];
  /**
   * How the nodes are arranged. Default `"force"`.
   *
   * WHEN TO USE. `"force"` to find clusters, `"circular"` for a small dense
   * group where every pair matters, `"arc"` for two sides (owners and what
   * they own).
   */
  layout?: NetworkLayout;
  /** How node values are written in the tooltip. Default `"compact"`. WHEN TO USE: as on {@link ChartSpec}. */
  valueFormat?: ValueFormat;
}

/**
 * A hierarchy written as flat rows, one per node, drawn by `TreeChart` (#681).
 *
 * WHEN TO USE. When membership is the point — an org chart, a folder tree, a
 * breakdown of parts. A tree draws no sizes: when each branch has a value
 * worth comparing, use `"treemap"`.
 */
export interface TreeChartSpec extends StructuredChartSpecBase {
  type: "tree";
  /** One row per node, in the order siblings should appear. At most 1,000 rows, 200 levels deep. */
  data: Record<string, unknown>[];
  /** The column with each node's unique id (text or a number). */
  idKey: string;
  /**
   * The column naming each node's parent id. Exactly one row, the root, leaves
   * it empty.
   */
  parentKey: string;
  /**
   * The column with the name to draw. Default: `idKey`.
   *
   * WHEN TO USE. Whenever the ids are codes rather than names.
   */
  labelKey?: string;
}

/** A spec made of connections. See {@link StructuredChartType}. */
export type StructuredChartSpec = SankeyChartSpec | NetworkChartSpec | TreeChartSpec;

/**
 * Every spec `AutoChart` renders, told apart by `type`: the flat
 * {@link ChartSpec} (unchanged, `type` optional) or one of the structured
 * shapes, whose `type` is required.
 */
export type AnyChartSpec = ChartSpec | StructuredChartSpec;
