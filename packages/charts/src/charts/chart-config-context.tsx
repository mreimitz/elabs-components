"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";
import {
  resolveResponsive,
  warnChartOnce,
  type ChartBreakpoint,
  type ChartHostPlotHeight,
  type Responsive,
} from "./chart-breakpoint";
import {
  type ChartDateOptions,
  chartDateFormatProblem,
  chartLocaleStatus,
} from "./chart-locale-tag";
import { DEFAULT_CHART_INTERACTIONS, type ChartInteractions } from "./chart-interactions";
import type { ChartGeoSets } from "./choropleth/geo-sets";
import type { ChartHoverCategory } from "./chart-hover-link"; // Facet scope — RM-120

export interface SpringConfig {
  stiffness: number;
  damping: number;
}

// `ChartInteractions` / `DEFAULT_CHART_INTERACTIONS` moved to
// `./chart-interactions` (RM-173) — a pure leaf, so a chart prop group can
// reference them without pulling React into the definition layer.
// Re-exported here so every existing import keeps working.
export { DEFAULT_CHART_INTERACTIONS, type ChartInteractions } from "./chart-interactions";

/**
 * How much chart furniture fits (RM-072). Families never measure text for
 * this — the host (a sheet tile) picks the tier from the cell size.
 *
 * - `xs` — no tick labels, no legend, no source row.
 * - `sm` — the category axis only, at most 4 ticks; legend hidden.
 * - `md` — today's furniture (default).
 * - `lg` — today's furniture, plus value labels where a family draws them.
 *
 * ADR 0039: inside a `narrow` chart container a host `md`/`lg` becomes `sm`,
 * unless the host density is a `Responsive` value with an explicit `narrow`.
 */
export type ChartDensity = "xs" | "sm" | "md" | "lg";

/** Tick ceiling for the one axis `density="sm"` keeps. */
export const CHART_DENSITY_SM_MAX_TICKS = 4;

/**
 * Keeps at most `CHART_DENSITY_SM_MAX_TICKS` evenly spaced entries (first and
 * last included) at `density="sm"`; returns `items` untouched otherwise.
 */
export function thinToDensity<T>(items: readonly T[], density: ChartDensity): T[] {
  const max = CHART_DENSITY_SM_MAX_TICKS;
  if (density !== "sm" || items.length <= max) {
    return items as T[];
  }
  const last = items.length - 1;
  return Array.from({ length: max }, (_, i) => items[Math.round((i * last) / (max - 1))] as T);
}

export interface ChartConfigValue {
  /** Crosshair indicator, tooltip dot, date pill. */
  tooltipSpring: SpringConfig;
  /** Floating tooltip panel. */
  tooltipBoxSpring: SpringConfig;
  /** Line/area hover-highlight band (x + width). */
  highlightSpring: SpringConfig;
  /**
   * ISO 4217 code used when a value is formatted as currency and the caller
   * (or `ChartSpec.currency`) names none. Deliberately NOT derived from the
   * locale — only the app knows which currency its numbers are in.
   */
  currency?: string;
  // Locale — #676
  /**
   * BCP 47 tag (`"de-AT"`) the charts inside print numbers and dates in. Unset: the ui
   * `LocaleProvider`'s locale.
   *
   * WHEN TO USE. For a chart that must read in another locale than the page around it —
   * a German report inside an English app. To localise the whole app, use `LocaleProvider`.
   * Only numbers and dates follow it: the words come from `LocaleProvider`'s messages. A tag
   * the runtime cannot use is ignored with a development warning. Nested providers inherit
   * it unless they set their own; a chart's own `locale` prop still wins.
   */
  locale?: string;
  /**
   * The time zone, calendar, digits and hour clock of every date the charts inside print:
   * ticks, tooltip, keyboard target names, summaries, a `ChartFrame`'s table.
   *
   * WHEN TO USE. When a date must be read in a fixed zone whatever the reader's own is:
   * `{ timeZone: "America/New_York" }` for a trading day. `XAxis dateFormat` reaches that
   * axis alone, so put the zone here. In a `ChartSpec`, `dateFormat` does both. A
   * chart ignores `timeZone` when any of its x values is a date without a time
   * (`"2026-07-01"`): that day is the same in every zone. Options `Intl` refuses are ignored
   * with a development warning; nested providers inherit them.
   */
  dateOptions?: ChartDateOptions;
  // Region sets — #682
  /**
   * Region boundary sets by name, for `ChartSpec.geo`:
   * `{ "at-districts": { load: () => import("./at.json"), key: "iso" } }`.
   *
   * WHEN TO USE. When stored charts draw a map this package does not bundle: the spec then
   * says `geo: "at-districts"` and stays small, and the boundaries load once a chart needs
   * them. For a single map, inline GeoJSON in the spec is simpler. A name used here wins
   * over a bundled one, so an app can put real borders behind `"us-states"`. Nested
   * providers add their sets to the outer ones.
   */
  geo?: ChartGeoSets;
  /** Resolved interaction switches (RM-072); every key is always present. */
  interactions: Required<ChartInteractions>;
  /** Furniture tier (RM-072). Default `"md"` — today's charts. */
  density: ChartDensity;
  /**
   * Forces the container breakpoint (ADR 0039) for every chart inside —
   * stories, fixed-width export, thumbnails, tests. Unset: each chart measures.
   */
  breakpoint?: ChartBreakpoint;
  /**
   * The host's density as given, possibly per breakpoint (ADR 0039); `density`
   * is its resolution for the current scope. Set by `ChartConfigProvider`.
   */
  densityByBreakpoint?: Responsive<ChartDensity>;
  /**
   * Forces the plot height of every chart inside, over each chart's own
   * `plotHeight`/`aspectRatio` (ADR 0039 §3 rung 0): px, `{ aspect }`, or
   * `"fill"` — the full height of a parent whose height is definite (an expand
   * view), the chart's own size where it is not. A fixed `size` (pie, ring,
   * radar) still wins. Nested providers inherit it unless they set their own.
   * Unset: each chart sizes itself.
   */
  plotHeight?: ChartHostPlotHeight;
}

export const DEFAULT_CHART_CONFIG: ChartConfigValue = {
  tooltipSpring: { stiffness: 300, damping: 30 },
  tooltipBoxSpring: { stiffness: 100, damping: 20 },
  highlightSpring: { stiffness: 180, damping: 28 },
  interactions: DEFAULT_CHART_INTERACTIONS,
  density: "md",
};

const ChartConfigContext = createContext<ChartConfigValue | null>(null);

export interface ChartConfigProviderProps {
  /**
   * Partial overrides. `interactions` may itself be partial — missing keys
   * keep their defaults (`edit: false`, the rest `true`).
   */
  value?: Partial<Omit<ChartConfigValue, "interactions" | "density" | "densityByBreakpoint">> & {
    interactions?: ChartInteractions;
    /**
     * Furniture tier, optionally per breakpoint. An explicit `narrow` entry
     * (`{ base: "md", narrow: "md" }`) keeps the legend and value axis on a
     * narrow chart — the per-chart escape hatch from the narrow → `sm` coupling.
     */
    density?: Responsive<ChartDensity>;
  };
  children: ReactNode;
}

/**
 * The locale charts use when `requested` is set inside a scope that has `outer`. A tag this
 * runtime cannot format with never replaces a working one.
 */
export function resolveChartLocale(
  requested: string | undefined,
  outer: string | undefined,
): string | undefined {
  if (requested === undefined) return outer;
  const status = chartLocaleStatus(requested);
  if (status === "ok") return requested;
  warnChartOnce(
    `locale:${String(requested)}`,
    `[charts] locale ${JSON.stringify(requested)} is ${
      status === "malformed" ? "not a BCP 47 tag" : "not supported by this runtime"
    }; the surrounding locale is used instead.`,
  );
  return outer;
}

function resolveDateOptions(
  requested: ChartDateOptions | undefined,
  outer: ChartDateOptions | undefined,
): ChartDateOptions | undefined {
  if (!requested) return outer;
  const problem = chartDateFormatProblem(requested);
  if (!problem) return requested;
  warnChartOnce(
    `dateOptions:${JSON.stringify(requested)}`,
    `[charts] dateOptions ${problem}; they are ignored.`,
  );
  return outer;
}

export function ChartConfigProvider({ value, children }: ChartConfigProviderProps) {
  // A host's forced plot height reaches through a story's or an app's own
  // provider (set for interactions, say) — an expand view must not be undone.
  const outer = useContext(ChartConfigContext);
  const outerPlotHeight = outer?.plotHeight;
  const outerLocale = outer?.locale;
  const outerDateOptions = outer?.dateOptions;
  const outerGeo = outer?.geo;
  const merged = useMemo<ChartConfigValue>(
    () => ({
      ...DEFAULT_CHART_CONFIG,
      ...value,
      interactions: { ...DEFAULT_CHART_INTERACTIONS, ...value?.interactions },
      // A per-breakpoint density resolves to its `base` (wide) outside a
      // container; the container's breakpoint scope re-resolves it.
      density: densityBase(value?.density ?? DEFAULT_CHART_CONFIG.density),
      densityByBreakpoint: value?.density ?? DEFAULT_CHART_CONFIG.density,
      plotHeight: value?.plotHeight ?? outerPlotHeight,
      locale: resolveChartLocale(value?.locale, outerLocale),
      dateOptions: resolveDateOptions(value?.dateOptions, outerDateOptions),
      geo: value?.geo && outerGeo ? { ...outerGeo, ...value.geo } : (value?.geo ?? outerGeo),
    }),
    [value, outerPlotHeight, outerLocale, outerDateOptions, outerGeo],
  );

  return <ChartConfigContext.Provider value={merged}>{children}</ChartConfigContext.Provider>;
}

function densityBase(density: Responsive<ChartDensity>): ChartDensity {
  // The wide tier resolves to `base`: the value outside any measured chart.
  return resolveResponsive(density, "wide");
}

/**
 * Internal: provides an already-resolved config (a breakpoint scope) without
 * re-merging, so the host's per-breakpoint density survives nested scopes.
 */
export function ChartConfigValueProvider({
  value,
  children,
}: {
  value: ChartConfigValue;
  children?: ReactNode;
}) {
  return <ChartConfigContext.Provider value={value}>{children}</ChartConfigContext.Provider>;
}

export function useChartConfig(): ChartConfigValue {
  return useContext(ChartConfigContext) ?? DEFAULT_CHART_CONFIG;
}

/**
 * The host's resolved interaction switches (RM-167): every key present,
 * `{ passive: true, active: true, select: true, edit: false }` outside a
 * provider. A gesture owner (hover readout, drag, wheel, pinch, keyboard zoom,
 * a selecting click) reads this and stands down when its layer is off.
 */
export function useChartInteractionPolicy(): Required<ChartInteractions> {
  return useChartConfig().interactions;
}

// Facet scope — RM-120

/**
 * What a `ChartMultiples` panel hands the chart inside it (RM-120). A chart
 * container reads it through {@link useChartFacetScope}; outside a panel it is
 * `null` and nothing changes. Every field is a DEFAULT — the child's own
 * explicit prop (`YAxis domain`, `hoverCategory`, …) always wins.
 */
export interface ChartFacetScopeValue {
  /** The panel's key (the facet value). */
  panelKey: string;
  /** 0-based grid position and grid size of the panel. */
  column: number;
  row: number;
  columns: number;
  rows: number;
  /** No panel below this one in its column (the bottom row of an incomplete grid included). */
  bottom: boolean;
  /** Shared y: only the outer column paints value-axis labels (first for a left axis, last for a right one). */
  sharedY: boolean;
  /** Shared x: only the bottom panel of each column paints category-axis labels. */
  sharedX: boolean;
  /** The primary value axis' domain for this panel (shared, or range-rounded). */
  yDomain?: [number, number];
  /** Explicit value ticks (range rounding): gridlines land on the same rows in every panel. */
  yTicks?: number[];
  /** The x extent every panel shares (time x only), when the panels' own extents differ. */
  xDomain?: [Date, Date];
  /** Shared numeric x: the raw `[min, max]` of every panel's x values (#695). */
  xExtent?: [number, number];
  /** Shared y: the raw `[min, max]` of every panel's values, for a scale `yDomain` cannot serve (log, #695). */
  yExtent?: [number, number];
  /**
   * The rows of every panel, in input order and whatever this width hides, so a colour, a
   * size, a shape or a category order is resolved once for the grid (#695).
   */
  panelRows?: ReadonlyArray<Record<string, unknown>[]>;
  /** Shared y: the raw `[min, max]` every panel's colour ramp covers, hidden panels included (#695). */
  colorExtent?: [number, number];
  /** Row key drawn as a muted baseline series behind the panel's own series. */
  baselineKey?: string;
  /** Stroke style of that baseline. Default `"solid"`. */
  baselineStyle?: "solid" | "dashed" | "dotted";
  /** Synced hover: the category hovered in ANY panel, `null` when none. Unset → not synced. */
  hoverCategory?: ChartHoverCategory;
  /** Reports this panel's hovered category (move → category, leave → `null`). */
  onHoverCategory?: (category: ChartHoverCategory) => void;
  /**
   * A stacked chart reports what its bands cover on the primary axis (`null`
   * when it unmounts), and the grid fits `yDomain` to that instead of to single
   * series (#664). Must be a stable function.
   */
  onStackExtent?: (panelKey: string, extent: readonly [number, number] | null) => void;
  /**
   * Still mode's first render only (#647): this panel's value scale, from what a
   * stacked chart says each panel's rows cover. Effects never run on a server, so
   * nothing can be reported there.
   */
  resolveStackScale?: (
    extentOf: (rows: Record<string, unknown>[]) => [number, number] | null,
  ) => { domain?: [number, number]; ticks?: number[] } | undefined;
  /** The widest margin any panel's value-axis labels need: every panel keeps it (#514). */
  axisLabelRoom?: { left: number; right: number };
  /**
   * A panel reports the margin its own labels need (`null` when it has no such need any
   * more). Must be a stable function.
   */
  onAxisLabelRoom?: (panelKey: string, room: { left: number; right: number } | null) => void;
}

const ChartFacetScopeContext = createContext<ChartFacetScopeValue | null>(null);

/** Internal: mounted by `ChartMultiples` around each panel's chart. */
export function ChartFacetScopeProvider({
  value,
  children,
}: {
  value: ChartFacetScopeValue;
  children?: ReactNode;
}) {
  return (
    <ChartFacetScopeContext.Provider value={value}>{children}</ChartFacetScopeContext.Provider>
  );
}

/** The enclosing `ChartMultiples` panel's scope, or `null` outside one. */
export function useChartFacetScope(): ChartFacetScopeValue | null {
  return useContext(ChartFacetScopeContext);
}
