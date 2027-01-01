"use client";

/**
 * The responsive chart contract (ADR 0039, RM-107).
 *
 * - Three container tiers, measured on the chart's OWN width, never the
 *   viewport: `narrow` (< 480 px), `medium` (< 768 px), `wide`.
 * - `Responsive<T>`: one value, or `{ base, medium?, narrow? }` — desktop-first,
 *   an override applies at its tier and every narrower tier that sets nothing.
 * - `plotHeight`: the height of the drawing (the `<svg>` box) only; title,
 *   legend, notes and source row stack around it.
 * - Fonts never scale. At `narrow` a host density of `md`/`lg` becomes `sm`
 *   (legend + value axis hidden, 4-tick ceiling) unless the host's density is
 *   a `Responsive` value with an explicit `narrow` entry.
 */

import { cn, mergeRefs } from "@elabs-ai/components-ui";
import { warnOnce } from "@elabs-ai/components-ui/definition";
import {
  type CSSProperties,
  type ForwardedRef,
  type HTMLAttributes,
  type ReactNode,
  createContext,
  createElement,
  forwardRef,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  type ChartConfigValue,
  type ChartDensity,
  ChartConfigValueProvider,
  useChartConfig,
} from "./chart-config-context";
import type { LayoutSize, StaticLayoutSize } from "./layout-size";
import {
  isCaptureWindow,
  useStaticChartWidth,
  useStaticFirstRender,
} from "./static-chart-preview-context";
import {
  isResponsiveByBreakpoint,
  resolveResponsive,
  type ChartPlotHeight,
  type Responsive,
} from "./responsive";

// ── Tiers ────────────────────────────────────────────────────────────────────

/** A chart container's width tier (ADR 0039). */
export type ChartBreakpoint = "narrow" | "medium" | "wide";

/** Every tier, narrowest first. */
export const CHART_BREAKPOINTS: readonly ChartBreakpoint[] = ["narrow", "medium", "wide"];

/**
 * A width (CSS px) below `narrow` is narrow; below `medium` is medium; anything
 * else is wide. A boundary belongs to the wider tier (480 → medium, 768 → wide).
 */
export const CHART_BREAKPOINT_THRESHOLDS = { narrow: 480, medium: 768 } as const;

/**
 * The tier for a measured container width. A width that is `0` or not finite
 * means "not measured yet" (server render, first measure pass, `display:none`)
 * and resolves to `wide`, so a first paint matches the pre-ADR-0039 layout.
 */
export function breakpointForWidth(width: number): ChartBreakpoint {
  if (!Number.isFinite(width) || width <= 0) return "wide";
  if (width < CHART_BREAKPOINT_THRESHOLDS.narrow) return "narrow";
  if (width < CHART_BREAKPOINT_THRESHOLDS.medium) return "medium";
  return "wide";
}

// ── Responsive<T> ────────────────────────────────────────────────────────────
// Moved to `./responsive` (RM-173) — a pure leaf, so a chart prop group can
// resolve a `Responsive` value without pulling React into the definition
// layer. Re-exported here so every existing import keeps working.

export {
  isResponsiveByBreakpoint,
  resolveResponsive,
  type Responsive,
  type ResponsiveByBreakpoint,
} from "./responsive";

// ── Density coupling ─────────────────────────────────────────────────────────

/**
 * The density a scope at `breakpoint` applies. At `narrow`, `md`/`lg` become
 * `sm` (legend and value axis hidden, ≤ 4 ticks) — unless the host density is a
 * `Responsive` value with an explicit `narrow` entry, the per-chart escape
 * hatch. A wider tier never raises a host `xs`/`sm`.
 */
export function resolveDensityForBreakpoint(
  density: Responsive<ChartDensity>,
  breakpoint: ChartBreakpoint,
): ChartDensity {
  const resolved = resolveResponsive(density, breakpoint);
  if (breakpoint !== "narrow") return resolved;
  if (isResponsiveByBreakpoint(density) && density.narrow !== undefined) return resolved;
  return resolved === "md" || resolved === "lg" ? "sm" : resolved;
}

// ── Scope + hooks ────────────────────────────────────────────────────────────

const ChartBreakpointContext = createContext<ChartBreakpoint | null>(null);

/**
 * The tier of the nearest chart container (or `ChartFrame`); else the host-
 * forced `ChartConfigProvider value={{ breakpoint }}`; else `wide`.
 */
export function useChartBreakpoint(): ChartBreakpoint {
  const scoped = useContext(ChartBreakpointContext);
  const { breakpoint } = useChartConfig();
  return scoped ?? breakpoint ?? "wide";
}

/** `resolveResponsive(value, useChartBreakpoint())`. */
export function useResponsiveValue<T>(value: Responsive<T>): T {
  return resolveResponsive(value, useChartBreakpoint());
}

export interface ChartBreakpointScopeProps {
  breakpoint: ChartBreakpoint;
  children?: ReactNode;
}

/**
 * Publishes `breakpoint` to everything inside and applies the narrow density
 * coupling to the chart config, so existing density readers (axes, legends)
 * follow without change. Internal — rendered by containers and `ChartFrame`.
 */
export function ChartBreakpointScope({ breakpoint, children }: ChartBreakpointScopeProps) {
  const config = useChartConfig();
  const density = resolveDensityForBreakpoint(
    config.densityByBreakpoint ?? config.density,
    breakpoint,
  );
  const value = useMemo<ChartConfigValue>(
    () => (density === config.density ? config : { ...config, density }),
    [config, density],
  );
  return createElement(
    ChartBreakpointContext.Provider,
    { value: breakpoint },
    createElement(ChartConfigValueProvider, { value }, children),
  );
}

/**
 * Measures `ref`'s element with a `ResizeObserver` and returns its tier (the
 * host-forced tier wins). Re-renders only when the TIER changes.
 */
export function useMeasuredChartBreakpoint<E extends Element = HTMLDivElement>(
  forwardedRef?: ForwardedRef<E>,
): { ref: (node: E | null) => void; breakpoint: ChartBreakpoint } {
  const { breakpoint: forced } = useChartConfig();
  const [node, setNode] = useState<E | null>(null);
  // Still mode (#647): the tier of the width the chart draws at, until (or instead of) measuring.
  const still = useStaticChartWidth();
  const isStill = still !== null;
  const [measured, setMeasured] = useState<ChartBreakpoint>(() =>
    breakpointForWidth(still?.width ?? 0),
  );

  const ref = useCallback(
    (next: E | null) => {
      setNode(next);
      // Resolve the tier in the SAME commit that hands us the node (wave-3 review F2): waiting
      // for the layout effect below costs one extra render, and in between a child that
      // measures its node on attach (`useLayoutMeasure`) lays out at the "wide" placeholder tier
      // — a navigator strip mounts 40 px thick, then CSS-transitions to its narrow 32 px. Same
      // read as the effect's
      // first `update`, so this only moves that result one render earlier; it never differs.
      if (next) {
        const width = next.getBoundingClientRect().width;
        const tier = breakpointForWidth(width);
        setMeasured((prev) => (prev === tier ? prev : tier));
      }
      mergeRefs(forwardedRef)(next);
    },
    [forwardedRef],
  );

  useLayoutEffect(() => {
    if (!node) return undefined;
    const update = (width: number) => {
      if (isStill && isCaptureWindow()) return;
      const next = breakpointForWidth(width);
      setMeasured((prev) => (prev === next ? prev : next));
    };
    update(node.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) update(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, isStill]);

  const fixed = still?.fixed ? breakpointForWidth(still.width) : undefined;
  return { ref, breakpoint: forced ?? fixed ?? measured };
}

// ── Plot height ──────────────────────────────────────────────────────────────
// `ChartPlotHeight` / `DEFAULT_CHART_PLOT_HEIGHT` moved to `./responsive`
// (RM-173) too, for the same reason. Re-exported here.

export { DEFAULT_CHART_PLOT_HEIGHT, type ChartPlotHeight } from "./responsive";

/** What an enclosing `ChartFrame` hands its chart: a plot height, or "fill the body". */
export type ChartFramePlotHeight = Responsive<ChartPlotHeight> | "fill";

/**
 * A plot height a HOST forces on every chart inside it, through
 * `ChartConfigProvider value={{ plotHeight }}` — an expand view, a
 * presentation pane, a fixed-size export. Px, `{ aspect }`, or `"fill"`: the
 * plot takes the full height of its parent where that height is definite (an
 * expand dialog's view pane) and keeps its own size where it is not.
 * ADR 0039 §3 rung 0: it beats the chart's own `plotHeight`/`aspectRatio`;
 * only a fixed `size` (pie, ring, radar) still wins.
 */
export type ChartHostPlotHeight = ChartPlotHeight | "fill";

const ChartFramePlotHeightContext = createContext<ChartFramePlotHeight | undefined>(undefined);

/**
 * Internal: lets a chart that sizes its own plot box tell the enclosing frame
 * so. Returns the unregister function. A frame with no registered chart (plain
 * children, a canvas plot, a table) keeps a bounded body box, as before 0039.
 */
type RegisterFramePlotConsumer = () => () => void;
const ChartFramePlotConsumerContext = createContext<RegisterFramePlotConsumer | undefined>(
  undefined,
);

/** Internal: `ChartFrame` → its chart (ADR 0039 §3, precedence rung 4). */
export function ChartFramePlotHeightProvider({
  value,
  onPlotConsumer,
  children,
}: {
  value: ChartFramePlotHeight | undefined;
  onPlotConsumer?: RegisterFramePlotConsumer;
  children?: ReactNode;
}) {
  // A nested provider that only re-scopes the height (a `ChartMultiples` panel) keeps the
  // enclosing frame's registration, so the frame still learns its charts size themselves.
  const outerPlotConsumer = useContext(ChartFramePlotConsumerContext);
  return createElement(
    ChartFramePlotHeightContext.Provider,
    { value },
    createElement(
      ChartFramePlotConsumerContext.Provider,
      { value: onPlotConsumer ?? outerPlotConsumer },
      children,
    ),
  );
}

/**
 * Internal: the plot height the chart's surroundings hand it — the host's
 * forced value (rung 0) over the enclosing frame's (rung 4). `"fill"` inside a
 * fill-host tile or a host that fills (an expand view).
 */
export function useChartFramePlotHeight(): ChartFramePlotHeight | undefined {
  const frame = useContext(ChartFramePlotHeightContext);
  return useChartConfig().plotHeight ?? frame;
}

/** Internal: the plot height a host forces (rung 0), if any. */
export function useChartHostPlotHeight(): ChartHostPlotHeight | undefined {
  return useChartConfig().plotHeight;
}

/**
 * Internal (not exported from the package barrel): whether the chart sits inside a
 * `ChartFrame` — i.e. a frame that would size its body around a registering plot box. A chart
 * whose ready state never registers (TreeChart's natural size) reads this so its loading state
 * does not register either: registering only while loading would drop the frame's bounded body
 * for the skeleton and restore it on ready, changing the frame's height at the handoff.
 */
export function useInsideChartFrame(): boolean {
  return useContext(ChartFramePlotConsumerContext) !== undefined;
}

/** Register with the enclosing frame while `active` (a plot box that sizes itself). */
function useRegisterFramePlotConsumer(active: boolean): void {
  const register = useContext(ChartFramePlotConsumerContext);
  useLayoutEffect(() => {
    if (!active || !register) return undefined;
    const unregister = register();
    return () => unregister();
  }, [active, register]);
}

/**
 * Dev-only `console.warn`, once per `key` per page load — a thin wrapper over
 * the ui base's `warnOnce` (RM-170), which keeps ONE module-level set shared
 * by every caller (ui, flow, charts). The key is namespaced under `charts:`
 * so it can never collide with a flow or ui one; today's per-key dedupe and
 * every existing `"[Component] …"` message prefix are unchanged. Tests that
 * need a fresh warned set use `resetWarnOnce` from
 * `@elabs-ai/components-ui/definition`, or `vi.resetModules()` for a truly
 * fresh module graph.
 */
export function warnChartOnce(key: string, message: string): void {
  warnOnce(`charts:${key}`, message);
}

const chartInstanceWarnings = new WeakMap<object, Set<string>>();

/**
 * Dev-only `console.warn`, once per `(instance, key)` — for a warning scoped to ONE chart
 * instance rather than the whole page load (`warnChartOnce`'s scope): unmount and remount
 * the same chart (a new `instance`) and it warns again; re-render it and it does not.
 * `instance` is any object stable for the component's lifetime (a `useRef({})`, a DOM node);
 * entries are dropped once `instance` is garbage collected, so nothing leaks.
 */
export function warnChartOnceFor(instance: object, key: string, message: string): void {
  if (process.env.NODE_ENV === "production") {
    return;
  }
  let seen = chartInstanceWarnings.get(instance);
  if (!seen) {
    seen = new Set();
    chartInstanceWarnings.set(instance, seen);
  }
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  console.warn(message);
}

/** Internal: a plot height the plot box would honour, else `undefined` (warned once). */
export function validPlotHeight(value: unknown): ChartPlotHeight | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "object" && value !== null && "aspect" in value) {
    const aspect = (value as { aspect: unknown }).aspect;
    if (typeof aspect === "number" && Number.isFinite(aspect) && aspect > 0) {
      return { aspect };
    }
  }
  warnChartOnce(
    `plotHeight:${JSON.stringify(value)}`,
    `[charts] Ignored plotHeight ${JSON.stringify(value)}: use a positive px number or { aspect: <positive number> }.`,
  );
  return undefined;
}

function plotHeightStyle(value: ChartPlotHeight): CSSProperties {
  return typeof value === "number" ? { height: value } : { aspectRatio: `${value.aspect} / 1` };
}

/**
 * `{ ...a, ...b }` treats an explicitly-`undefined`-valued key in `b` as "set
 * to nothing", NOT "unset" — it still shadows `a`'s own value for that key
 * (RM-183 review round 2, G1: a caller building
 * `{ height: condition ? x : undefined }` and spreading it last erased an
 * already-resolved `height`/`minHeight` from `boxStyle` this way, collapsing
 * `UnitChart`'s waffle/field plot to its bare content floor no matter what
 * `plotHeight` asked for). Strips those keys instead of forwarding them, so a
 * caller's conditional style object only ever ADDS to the resolved box, never
 * blanks a rung that already spoke.
 */
export function definedStyle(style: CSSProperties | undefined): CSSProperties {
  if (!style) return {};
  const out: CSSProperties = {};
  for (const key of Object.keys(style) as (keyof CSSProperties)[]) {
    const value = style[key];
    if (value !== undefined) (out as Record<string, unknown>)[key] = value;
  }
  return out;
}

export interface ChartPlotBoxInput {
  /** The container's `plotHeight` prop. */
  plotHeight?: Responsive<ChartPlotHeight>;
  /**
   * The container's `aspectRatio` prop AS PASSED (no default). A CSS ratio is
   * kept verbatim; `"auto"`/`""` means "no height of my own".
   */
  aspectRatio?: string;
  /** The family default: a plot height, or a CSS ratio string kept verbatim. */
  defaultPlotHeight: Responsive<ChartPlotHeight> | string;
}

/**
 * The plot box's height style (ADR 0039 §3), first rung that speaks wins:
 * the host's forced plot height → own `plotHeight` → own `aspectRatio`
 * (`"auto"` defers) → the enclosing frame's plot height or fill → the family
 * default. Returns `{}` for `"auto"` outside a frame: the caller's CSS sizes
 * the box.
 */
export function resolvePlotBoxStyle(
  input: ChartPlotBoxInput & {
    framePlotHeight?: ChartFramePlotHeight;
    hostPlotHeight?: ChartHostPlotHeight;
  },
  breakpoint: ChartBreakpoint,
): CSSProperties {
  const host = input.hostPlotHeight;
  if (host === "fill") return fillHostStyle(resolveOwnPlotBoxStyle(input, breakpoint));
  const forced = host === undefined ? undefined : validPlotHeight(host);
  if (forced !== undefined) return plotHeightStyle(forced);
  return resolveOwnPlotBoxStyle(input, breakpoint);
}

/**
 * A filling host's plot box: the parent's full height where that height is
 * definite. Where it is not, `height: 100%` computes to `auto` and the chart's
 * own size takes over — a px floor, or its ratio (with `width: 100%`, so a
 * definite height never narrows the box through the ratio) — never a 0 px plot.
 */
function fillHostStyle(own: CSSProperties): CSSProperties {
  if (typeof own.height === "number") return { height: "100%", minHeight: own.height };
  if (own.aspectRatio !== undefined) {
    return { width: "100%", height: "100%", aspectRatio: own.aspectRatio };
  }
  return { height: "100%" };
}

/** Rungs 2–5: the chart's own size, else the frame's, else the family default. */
function resolveOwnPlotBoxStyle(
  input: ChartPlotBoxInput & { framePlotHeight?: ChartFramePlotHeight },
  breakpoint: ChartBreakpoint,
): CSSProperties {
  const own =
    input.plotHeight === undefined
      ? undefined
      : validPlotHeight(resolveResponsive(input.plotHeight, breakpoint));
  if (own !== undefined) return plotHeightStyle(own);

  const ratio = input.aspectRatio?.trim();
  const deferred = input.aspectRatio !== undefined && (ratio === "" || ratio === "auto");
  if (input.aspectRatio !== undefined && !deferred) return { aspectRatio: ratio };

  const frame = input.framePlotHeight;
  if (frame === "fill") return { height: "100%" };
  if (frame !== undefined) {
    const fromFrame = validPlotHeight(resolveResponsive(frame, breakpoint));
    if (fromFrame !== undefined) return plotHeightStyle(fromFrame);
  }
  if (deferred) return {};

  const fallback = input.defaultPlotHeight;
  if (typeof fallback === "string") return { aspectRatio: fallback };
  return plotHeightStyle(resolveResponsive(fallback, breakpoint));
}

/** Width ÷ height of a CSS `aspect-ratio` value; `undefined` when it is not a plain ratio. */
function cssAspect(value: CSSProperties["aspectRatio"]): number | undefined {
  const match = /^([\d.]+)(?:\s*\/\s*([\d.]+))?$/.exec(String(value ?? "").trim());
  const aspect = match ? Number(match[1]) / Number(match[2] ?? 1) : Number.NaN;
  return Number.isFinite(aspect) && aspect > 0 ? aspect : undefined;
}

/**
 * The px height `resolvePlotBoxStyle` gives a box of `width`, for a chart that
 * must know it before layout (a `DumbbellChart` adding room for its group
 * headers). `undefined` when the parent or the caller's CSS decides: the
 * measured height is no substitute, since a chart that sets its own height
 * from it grows on every measurement.
 */
export function resolvePlotBoxHeight(
  input: Parameters<typeof resolvePlotBoxStyle>[0],
  breakpoint: ChartBreakpoint,
  width: number,
): number | undefined {
  const { height, aspectRatio } = resolvePlotBoxStyle(input, breakpoint);
  if (height !== undefined) return typeof height === "number" ? height : undefined;
  const aspect = cssAspect(aspectRatio);
  return aspect === undefined ? undefined : width / aspect;
}

// ── Still mode (#647) ────────────────────────────────────────────────────────

/** Internal: the plot size a still chart draws at, published by its plot box to `ChartParentSize`. */
export const StaticPlotSizeContext = createContext<StaticLayoutSize | null>(null);

/** The px height a resolved plot box style gives a box `width` wide; no height of its own → 2:1. */
function plotBoxHeightPx(style: CSSProperties, width: number): number {
  if (typeof style.height === "number") return style.height;
  const aspect = cssAspect(style.aspectRatio);
  if (aspect !== undefined) return width / aspect;
  return typeof style.minHeight === "number" ? style.minHeight : width / 2;
}

/** `box` less the px padding of `style` (one to four lengths, as `marginPaddingStyle` writes). */
function insideStaticPadding(box: LayoutSize, style: CSSProperties): LayoutSize {
  if (style.padding === undefined) return box;
  const [top = 0, right = top, bottom = top, left = right] = String(style.padding)
    .split(" ")
    .map((part) => parseFloat(part) || 0);
  return {
    width: Math.max(0, box.width - left - right),
    height: Math.max(0, box.height - top - bottom),
  };
}

function useStaticSizeOfStyle(style: CSSProperties | undefined): StaticLayoutSize | null {
  const still = useStaticChartWidth();
  const outer = useContext(StaticPlotSizeContext);
  const width =
    typeof style?.width === "number" ? style.width : (outer?.width ?? still?.width ?? 0);
  const size =
    still && style
      ? insideStaticPadding({ width, height: plotBoxHeightPx(style, width) }, style)
      : null;
  const fixed = still?.fixed ?? false;
  const w = size?.width;
  const h = size?.height;
  return useMemo(
    () => (w === undefined || h === undefined ? null : { width: w, height: h, fixed }),
    [w, h, fixed],
  );
}

/**
 * Internal: the size a chart that measures its OWN plot box draws at in still mode, for
 * `useLayoutMeasure({ staticSize })`. `null` outside still mode. Takes the same `plotBox`
 * the chart hands `ChartPlotRoot`.
 */
export function useStaticPlotSize(plotBox: ChartPlotBoxInput): StaticLayoutSize | null {
  const still = useStaticChartWidth();
  const { breakpoint: forced } = useChartConfig();
  const framePlotHeight = useContext(ChartFramePlotHeightContext);
  const hostPlotHeight = useChartHostPlotHeight();
  return useStaticSizeOfStyle(
    still
      ? resolvePlotBoxStyle(
          { ...plotBox, framePlotHeight, hostPlotHeight },
          forced ?? breakpointForWidth(still.width),
        )
      : undefined,
  );
}

/**
 * A plot root's own width style in still mode: the width its marks are drawn for, so the box
 * and the drawing agree. Released on mount unless the provider fixed the width; from then on
 * the drawing must not hold a shrink-to-fit parent (a grid track) at that first width.
 */
export function useStaticRootWidth(): CSSProperties | undefined {
  const still = useStaticChartWidth();
  const outer = useContext(StaticPlotSizeContext);
  const first = useStaticFirstRender();
  if (!still || outer) return undefined;
  return still.fixed || first ? { width: still.width } : { contain: "inline-size" };
}

export interface ChartPlotRootProps extends HTMLAttributes<HTMLDivElement> {
  /** Omit when the plot box is a descendant (`ChartPlotBox`) or data-derived. */
  plotBox?: ChartPlotBoxInput;
  /**
   * With no `plotBox`: take the full height of a fill-host frame (a dashboard
   * tile) so a descendant `ChartPlotBox` has a definite box to fill (heatmap).
   */
  fillsFrame?: boolean;
}

/**
 * A chart container's root `<div>` (internal): measures its own width, sets
 * `data-chart-breakpoint`, sizes itself by the resolved plot height (a caller
 * `style` still wins, as before) and provides the breakpoint scope inside.
 */
export const ChartPlotRoot = forwardRef<HTMLDivElement, ChartPlotRootProps>(function ChartPlotRoot(
  { plotBox, fillsFrame, style, children, ...props },
  forwardedRef,
) {
  const { ref, breakpoint } = useMeasuredChartBreakpoint<HTMLDivElement>(forwardedRef);
  const framePlotHeight = useContext(ChartFramePlotHeightContext);
  const hostPlotHeight = useChartHostPlotHeight();
  useRegisterFramePlotConsumer(plotBox !== undefined);
  const boxStyle = plotBox
    ? resolvePlotBoxStyle({ ...plotBox, framePlotHeight, hostPlotHeight }, breakpoint)
    : fillsFrame && (hostPlotHeight ?? framePlotHeight) === "fill"
      ? { height: "100%" }
      : undefined;
  const staticWidth = useStaticRootWidth();
  const staticSize = useStaticSizeOfStyle(
    plotBox ? { ...boxStyle, ...definedStyle(style) } : undefined,
  );
  return createElement(
    "div",
    {
      ...props,
      ref,
      // RM-127 (a-12): `useChartA11yContainerProps` makes a LABELLED chart
      // figure focusable (`tabIndex: 0`), and it was the one focus stop in a
      // chart drawing Chrome's default ring — `1px auto rgb(0, 95, 204)` —
      // while the zoom buttons right after it drew the house one. Every
      // container that goes through this root gets the house ring instead.
      className: props.tabIndex === 0 ? cn("focus-ring", props.className) : props.className,
      "data-chart-breakpoint": breakpoint,
      style: {
        ...boxStyle,
        ...definedStyle(style),
        ...(typeof style?.width === "number" ? undefined : staticWidth),
      },
    },
    createElement(
      ChartBreakpointScope,
      { breakpoint },
      staticSize
        ? createElement(StaticPlotSizeContext.Provider, { value: staticSize }, children)
        : children,
    ),
  );
});

/**
 * The plot box when it is a DESCENDANT of the container root (heatmap): sized
 * like `ChartPlotRoot`, at the tier the enclosing root measured. Internal.
 */
export const ChartPlotBox = forwardRef<
  HTMLDivElement,
  ChartPlotRootProps & { plotBox: ChartPlotBoxInput }
>(function ChartPlotBox({ plotBox, style, children, ...props }, ref) {
  const breakpoint = useChartBreakpoint();
  const framePlotHeight = useContext(ChartFramePlotHeightContext);
  const hostPlotHeight = useChartHostPlotHeight();
  useRegisterFramePlotConsumer(true);
  const boxStyle = resolvePlotBoxStyle({ ...plotBox, framePlotHeight, hostPlotHeight }, breakpoint);
  // In a fill-host tile this box is `height: 100%` of a flex column that also
  // holds the legend, so it must be allowed to shrink (only there, so the DOM
  // outside a tile is unchanged) — unless a filling host set a px floor.
  const fillShrink =
    (hostPlotHeight ?? framePlotHeight) === "fill" && boxStyle.minHeight === undefined
      ? { minHeight: 0 }
      : undefined;
  const staticSize = useStaticSizeOfStyle({ ...boxStyle, ...definedStyle(style) });
  return createElement(
    "div",
    {
      ...props,
      ref,
      style: { ...boxStyle, ...fillShrink, ...definedStyle(style) },
    },
    staticSize
      ? createElement(StaticPlotSizeContext.Provider, { value: staticSize }, children)
      : children,
  );
});
