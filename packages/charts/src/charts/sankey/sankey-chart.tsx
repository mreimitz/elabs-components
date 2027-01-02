"use client";

import { localPoint } from "@visx/event";
import { ChartParentSize } from "../chart-parent-size";
import { useStaticChartPreview } from "../static-chart-preview-context";
import { sankey, sankeyCenter, sankeyLinkHorizontal } from "@visx/sankey";
import type { Transition } from "motion/react";
import {
  forwardRef,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { SankeyLink } from "d3-sankey";
import { cn, Skeleton, StatePanel } from "@elabs-ai/components-ui";
import { DEFAULT_ANIMATION_DURATION_MS } from "../animation";
import {
  ChartA11yLabel,
  type ChartA11yProps,
  useChartA11yContainerProps,
  useChartAutoSummary,
} from "../chart-a11y";
import {
  ChartDatapointLayer,
  AutoChartDatapointProvider,
  useChartDatapointsEnabled,
} from "../chart-datapoint-layer";
import type { ChartDatapointClickHandler } from "../chart-datapoint";
import { type ChartSelectionPoint, resolveMarkState, useChartSelection } from "../chart-selection";
import { ChartLoadingLabel } from "../chart-loading-label";
import { DEFAULT_CHART_STATUS, type ChartStatus } from "../chart-phase";
import type { ChartEmptyState } from "../props/chart-state";
import { type ChartPalette, ChartPaletteProvider } from "../chart-context";
import { useResolvedChartProps } from "../use-resolved-chart-props";
import { SANKEY_CHART } from "../../definitions/sankey-chart.definition";
import {
  type Margin,
  type SankeyLinkDatum,
  type SankeyMode,
  type SankeyNodeDatum,
  SankeyProvider,
  type SankeyTooltipData,
} from "./sankey-context";
import { defaultSankeyMargin, isCompactSankey, NAME_WIDTH_SCALE } from "./sankey-label-room";
import { deriveAggregateLinksForThreads } from "./sankey-threads";
import { useTextMeasurerOf } from "../use-text-measurer";
import {
  ChartPlotRoot,
  type ChartPlotHeight,
  DEFAULT_CHART_PLOT_HEIGHT,
  type Responsive,
  warnChartOnceFor,
} from "../chart-breakpoint";
import { useChartLocale } from "../chart-locale";
import { useChartTranslate } from "../chart-messages";
import type { ChartMessages } from "../props/messages";
import { ChartMessagesScope } from "../chart-messages";

export interface SankeyData {
  nodes: SankeyNodeDatum[];
  links: SankeyLinkDatum[];
}

export interface SankeyChartProps {
  /**
   * messages group (RM-187): this chart's own words, keyed by the ui
   * catalogue's `charts.*` message keys. A key set here wins over the
   * `LocaleProvider`; every other key reads the catalogue as before.
   */
  messages?: ChartMessages;
  /** Sankey data with nodes and links */
  data: SankeyData;
  /**
   * Chart margins. Default: 180 px left and right for the labels; below 768 px
   * only what the names need, at most a quarter of the width per side.
   */
  margin?: Partial<Margin>;
  /** Animation duration in milliseconds. Default: 1100 */
  animationDuration?: number;
  /** Motion enter transition (spring or cubic-bezier tween). */
  enterTransition?: Transition;
  /** Signature of motion URL state — triggers enter replay when it changes. */
  revealSignature?: string;
  /** Aspect ratio as "width / height". Default: "2 / 1" */
  aspectRatio?: string;
  /**
   * The plot's own height (ADR 0039): px, or `{ aspect }` (width ÷ height),
   * optionally per breakpoint. Wins over `aspectRatio`, which stays an alias.
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  /** Node width in pixels. Default: 16 */
  nodeWidth?: number;
  /** Node padding in pixels. Default: 24 */
  nodePadding?: number;
  /** Additional class name for the container */
  className?: string;
  /** Child components (SankeyNode, SankeyLink, SankeyTooltip) */
  children: ReactNode;
  /** Controlled hovered node index (e.g. from ChartLegend). */
  hoveredIndex?: number | null;
  /**
   * Controlled hovered node index.
   *
   * @deprecated Since 6.0.0, use `hoveredIndex`. Removed in 7.0.0.
   */
  hoveredNodeIndex?: number | null;
  /** Called when node hover changes from the chart surface. */
  onHoverChange?: (index: number | null) => void;
  /**
   * Called when node hover changes from the chart surface.
   *
   * @deprecated Since 6.0.0, use `onHoverChange`. Removed in 7.0.0.
   */
  onNodeHoverChange?: (index: number | null) => void;
  /**
   * Rendering mode (RM-037). `"aggregate"` (default) is today's behavior —
   * one edge per node pair via `d3-sankey`, rendered with `SankeyLink`.
   * `"threads"` additionally accepts a `path: string[]` (ordered node names)
   * on each `data.links` record and renders one polyline per record via
   * `SankeyThreadLinks` — node positions come from the SAME aggregate
   * layout, so switching modes never moves a node. Omitting `mode` (or
   * passing `"aggregate"`) is byte-identical to pre-RM-037 output.
   */
  mode?: SankeyMode;
  /**
   * Accessible name for the chart region. Combine with a generated
   * description (RM-184): setting this with no `accessibleDescription` gets
   * an auto summary — `"Sankey diagram, 5 nodes, 8 links"` — the counts an
   * `aria-hidden` Sankey body withholds, the same shared seam `LineChart`,
   * `AreaChart`, `BarChart`, `ScatterChart` and `PieChart` already use.
   */
  accessibleLabel?: ChartA11yProps["accessibleLabel"];
  /** Supplemental description read by AT. Overrides the generated summary above. */
  accessibleDescription?: ChartA11yProps["accessibleDescription"];
  /** Show the loading skeleton until the data is ready (ADR 0042 §9). Default `"ready"`. */
  status?: ChartStatus;
  /** Title and message shown when there is nothing to plot. */
  empty?: ChartEmptyState;
}

/**
 * Floor on a node rect's body height (px) below which it stops reading as a
 * shape (#276). `resolveEffectiveNodePadding` guarantees every node in the
 * tallest column keeps at least this many pixels.
 */
const MIN_NODE_HEIGHT = 4;

/**
 * Floor `resolveEffectiveNodePadding` keeps whenever the column can afford it:
 * a 1px gap is the least that still separates two rects.
 */
const MIN_NODE_PADDING = 1;

/**
 * Share of `innerHeight` the node BODIES keep when a column is so dense that
 * even {@link MIN_NODE_PADDING} between every pair is unaffordable — the
 * degradation path below the 1px floor. Gaps get the rest.
 */
const MIN_BODY_SHARE = 0.5;

/** Stable empty array — `SankeyContextValue.threads` in aggregate mode. */
const EMPTY_THREADS: SankeyLinkDatum[] = [];

/**
 * Clamp `requestedPadding` (px) so the tallest column — `maxColumnNodes` nodes
 * sharing `innerHeight` px — keeps a positive body budget: d3-sankey scales
 * node height by `(innerHeight - (n-1) * padding) / totalValue`, and a padding
 * that eats the whole extent (#276's 24px against a 40-node, 350px column)
 * drives that numerator to <= 0, collapsing every rect in the column to 0px.
 *
 * Pure `Math.min` against the caller's value: a graph whose padding already
 * fits (the affordable budget is >= requested) gets back the SAME number, so
 * `SankeyChart`'s aggregate-mode byte-identical guarantee holds — see
 * `sankey-chart.tsx:295-305` (the `mode !== "threads"` no-op branch this
 * feeds).
 */
export function resolveEffectiveNodePadding(
  innerHeight: number,
  maxColumnNodes: number,
  requestedPadding: number,
): number {
  const columns = Math.max(maxColumnNodes, 1);
  const gaps = Math.max(columns - 1, 1);
  const affordable = (innerHeight - columns * MIN_NODE_HEIGHT) / gaps;
  if (affordable >= MIN_NODE_PADDING) {
    return Math.min(requestedPadding, affordable);
  }
  // Below the floor the column cannot give every node MIN_NODE_HEIGHT at ANY
  // padding, so holding the floor at 1px is not a safety net — it is the bug:
  // 100 nodes in a 70px extent leave d3-sankey the numerator `70 - 99 * 1`,
  // which is negative and collapses every rect to 0px, the exact #276 failure
  // this clamp exists to prevent. Sub-pixel (down to 0) padding is the honest
  // degradation: the bodies keep MIN_BODY_SHARE of the extent, so the rects
  // stay positive and proportional even when they are thinner than the floor.
  const degraded = Math.max((innerHeight * (1 - MIN_BODY_SHARE)) / gaps, 0);
  return Math.max(0, Math.min(requestedPadding, degraded));
}

/**
 * How many nodes share the busiest RENDERED column of a laid-out graph.
 *
 * Grouped by `x0`, not by `depth`. `sankeyCenter` places a node with no
 * incoming links one column BEFORE its earliest target, so a shortcut source
 * lands in a column it shares with nodes of another depth — on the
 * `P/Q/M1-3/X1-3/Y` graph in the unit test the busiest depth bucket holds 3
 * nodes while the busiest drawn column holds 4. Counting by depth therefore
 * under-counts the column {@link resolveEffectiveNodePadding} has to fit, and
 * the padding it returns can still leave that column infeasible. d3-sankey
 * derives `x0` from the aligned layer, giving every node in a column the
 * identical double; `layer` itself is absent from `@types/d3-sankey`, and
 * `x0` is what the layout actually draws with.
 */
export function maxColumnNodeCount(nodes: readonly { x0?: number | undefined }[]): number {
  const counts = new Map<number, number>();
  for (const node of nodes) {
    const column = Math.round((node.x0 ?? 0) * 1000);
    counts.set(column, (counts.get(column) ?? 0) + 1);
  }
  return counts.size === 0 ? 1 : Math.max(...counts.values());
}

// ─── Warn-once (dev only) ────────────────────────────────────────────────

function warnNodePaddingReduced(
  instanceKey: object,
  requested: number,
  effective: number,
  maxColumnNodes: number,
): void {
  warnChartOnceFor(
    instanceKey,
    "sankey-node-padding",
    `[SankeyChart] nodePadding={${requested}} does not fit ${maxColumnNodes} nodes in the ` +
      `tallest column — reduced to ${effective.toFixed(2)}px so every node rect keeps a ` +
      "positive height. Increase the chart's height, reduce the node count in a single " +
      "column, or pass a smaller nodePadding to silence this warning.",
  );
}

interface SankeyChartInnerProps {
  data: SankeyData;
  width: number;
  height: number;
  marginProp: Partial<Margin> | undefined;
  animationDuration: number;
  enterTransition?: Transition;
  revealSignature?: string;
  nodeWidth: number;
  nodePadding: number;
  children: ReactNode;
  hoveredNodeIndexProp?: number | null;
  onNodeHoverChange?: (index: number | null) => void;
  mode: SankeyMode;
}

function SankeyChartInner(props: SankeyChartInnerProps) {
  const { width, height } = props;

  if (width < 10 || height < 10) {
    return null;
  }

  return <SankeyChartCore {...props} />;
}

const SankeyChartCore = memo(function SankeyChartCore({
  data,
  width,
  height,
  marginProp,
  animationDuration,
  enterTransition,
  revealSignature = "",
  nodeWidth,
  nodePadding,
  children,
  hoveredNodeIndexProp,
  onNodeHoverChange,
  mode,
}: SankeyChartInnerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const still = useStaticChartPreview();
  const [isLoaded, setIsLoaded] = useState(still);
  const [revealEpoch, setRevealEpoch] = useState(0);
  const [internalHoveredNodeIndex, setInternalHoveredNodeIndex] = useState<number | null>(null);
  const isNodeHoverControlled = hoveredNodeIndexProp !== undefined;
  const hoveredNodeIndex = isNodeHoverControlled ? hoveredNodeIndexProp : internalHoveredNodeIndex;
  const setHoveredNodeIndex = useCallback(
    (index: number | null) => {
      if (isNodeHoverControlled) {
        onNodeHoverChange?.(index);
      } else {
        setInternalHoveredNodeIndex(index);
      }
    },
    [isNodeHoverControlled, onNodeHoverChange],
  );
  const [hoveredLinkIndex, setHoveredLinkIndex] = useState<number | null>(null);
  const [tooltipData, setTooltipData] = useState<SankeyTooltipData | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  // Threads mode (RM-037). Unused in aggregate mode — never read there, and
  // clearing it costs nothing, so it needs no mode-gating of its own.
  const [pinnedLinkIndex, setPinnedLinkIndex] = useState<number | null>(null);

  const { measure } = useTextMeasurerOf(containerRef);
  const margin = useMemo(() => {
    const names = data.nodes.map((node) => node.name);
    const measureName = (name: string) => measure(name) * NAME_WIDTH_SCALE;
    return { ...defaultSankeyMargin(width, names, measureName), ...marginProp };
  }, [data.nodes, marginProp, measure, width]);
  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);

  // revealSignature replays enter.
  useEffect(() => {
    if (still) {
      setIsLoaded(true);
      return;
    }
    setRevealEpoch((n) => n + 1);
    setIsLoaded(false);
    const timeout = setTimeout(() => {
      setIsLoaded(true);
    }, animationDuration);
    return () => clearTimeout(timeout);
  }, [animationDuration, revealSignature, still]);

  // Threads mode (RM-037): the LAYOUT still runs on an aggregate hop-count of
  // every thread, so node x0/x1/y0/y1 are identical to what a plain aggregate
  // graph over the same routes would produce ("both modes share positions").
  // `layoutLinks` is `data.links` itself (same reference, no re-derivation)
  // whenever `mode !== "threads"` — this is the byte-identical-in-aggregate-mode
  // guarantee: `graph` below runs the EXACT same clone/generate steps as before.
  const layoutLinks = useMemo(() => {
    if (mode !== "threads") {
      return data.links;
    }
    return deriveAggregateLinksForThreads(data.nodes, data.links);
  }, [data.nodes, data.links, mode]);

  // Learn column occupancy (#276): d3-sankey assigns `node.depth` from the
  // graph topology alone, never from `nodePadding` — so a throwaway layout
  // pass with the CALLER's own padding tells us the widest column before we
  // decide whether that padding is even feasible for this graph's height.
  const maxColumnNodes = useMemo(() => {
    const probeGenerator = sankey<SankeyNodeDatum, SankeyLinkDatum>()
      .nodeWidth(nodeWidth)
      .nodePadding(nodePadding)
      .nodeAlign(sankeyCenter)
      .extent([
        [0, 0],
        [innerWidth, innerHeight],
      ]);
    const clonedData = {
      nodes: data.nodes.map((node) => ({ ...node })),
      links: layoutLinks.map((link) => ({ ...link })),
    };
    return maxColumnNodeCount(probeGenerator(clonedData).nodes);
  }, [data.nodes, layoutLinks, nodeWidth, nodePadding, innerWidth, innerHeight]);

  const effectiveNodePadding = useMemo(
    () => resolveEffectiveNodePadding(innerHeight, maxColumnNodes, nodePadding),
    [innerHeight, maxColumnNodes, nodePadding],
  );

  // Dev-only: the caller learns their nodePadding got reduced instead of the
  // chart silently rendering 0px node rects.
  const instanceKeyRef = useRef({});
  if (effectiveNodePadding < nodePadding) {
    warnNodePaddingReduced(
      instanceKeyRef.current,
      nodePadding,
      effectiveNodePadding,
      maxColumnNodes,
    );
  }

  const sankeyGenerator = useMemo(() => {
    return sankey<SankeyNodeDatum, SankeyLinkDatum>()
      .nodeWidth(nodeWidth)
      .nodePadding(effectiveNodePadding)
      .nodeAlign(sankeyCenter)
      .extent([
        [0, 0],
        [innerWidth, innerHeight],
      ]);
  }, [innerWidth, innerHeight, nodeWidth, effectiveNodePadding]);

  const graph = useMemo(() => {
    const clonedData = {
      nodes: data.nodes.map((node) => ({ ...node })),
      links: layoutLinks.map((link) => ({ ...link })),
    };
    return sankeyGenerator(clonedData);
  }, [data.nodes, layoutLinks, sankeyGenerator]);

  const createPath = useCallback((link: SankeyLink<SankeyNodeDatum, SankeyLinkDatum>) => {
    try {
      const pathGenerator = sankeyLinkHorizontal<SankeyNodeDatum, SankeyLinkDatum>();
      return pathGenerator(link) || "";
    } catch {
      return "";
    }
  }, []);

  const handleMouseMove = useCallback((event: React.MouseEvent) => {
    const point = localPoint(event);
    if (point) {
      setMousePos({ x: point.x, y: point.y });
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    setHoveredNodeIndex(null);
    setHoveredLinkIndex(null);
    setTooltipData(null);
    setMousePos(null);
    // Pin persists across mouse-out (RM-037 acceptance) — deliberately not
    // cleared here.
  }, [setHoveredNodeIndex]);

  // Threads mode (RM-037): a click that lands on empty chart space (i.e. not
  // stopped by a thread's own hit-twin, which calls stopPropagation) releases
  // the pin. Harmless no-op in aggregate mode (pinnedLinkIndex is unused there).
  const handleBackgroundClick = useCallback(() => {
    setPinnedLinkIndex(null);
  }, []);

  // Threads mode (RM-037): Escape releases the pin from anywhere in the chart,
  // including a focused ChartDatapointLayer target.
  const handleKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      setPinnedLinkIndex(null);
    }
  }, []);

  // Threads mode (RM-037): the keyboard activation path (#349) for a
  // ChartDatapointLayer target — Enter/Space on a focused thread toggles the
  // SAME pin state the pointer hit-twin toggles directly.
  const handleThreadActivate: ChartDatapointClickHandler = useCallback((point) => {
    setPinnedLinkIndex((prev) => (prev === point.index ? null : point.index));
  }, []);

  // The target was registered with `category` = its full route string and
  // `value` = its numeric value, so the shared default ("<category>: <value>")
  // already reads as a route + value. This override only adds the one thing
  // the target payload can't carry — CURRENT pin state, which lives here.
  const { formatNumber } = useChartLocale();
  const t = useChartTranslate();
  const selection = useChartSelection();
  const threadDatapointLabel = useCallback(
    (point: ChartSelectionPoint & { index: number; value?: unknown }) => {
      const category = point.category == null ? "" : String(point.category);
      const value =
        typeof point.value === "number"
          ? formatNumber(point.value, { maximumFractionDigits: 6 })
          : String(point.value ?? "");
      const label = t("charts.datapoint.labelNoSeries", { category, value });
      // The layer adds "selected" itself to a thread the selection input selects.
      return pinnedLinkIndex === point.index && resolveMarkState(selection, point) !== "selected"
        ? t("charts.datapoint.selected", { label })
        : label;
    },
    [formatNumber, pinnedLinkIndex, selection, t],
  );

  const threads = mode === "threads" ? data.links : EMPTY_THREADS;

  const contextValue = {
    graph,
    nodes: graph.nodes,
    links: graph.links,
    width,
    height,
    innerWidth,
    innerHeight,
    margin,
    hoveredNodeIndex,
    hoveredLinkIndex,
    setHoveredNodeIndex,
    setHoveredLinkIndex,
    tooltipData,
    setTooltipData,
    containerRef,
    isLoaded,
    animationDuration,
    enterTransition,
    revealEpoch,
    mousePos,
    createPath,
    mode,
    threads,
    pinnedLinkIndex,
    setPinnedLinkIndex,
  };

  const svg = (
    <svg
      aria-hidden="true"
      height={height}
      onClick={mode === "threads" ? handleBackgroundClick : undefined}
      onMouseLeave={handleMouseLeave}
      onMouseMove={handleMouseMove}
      width={width}
    >
      <g transform={`translate(${margin.left},${margin.top})`}>{children}</g>
    </svg>
  );

  // Below the wide tier a label may be shortened or left out, so the names are
  // also given in full, as text (#690).
  const names = isCompactSankey(width) ? (
    <ul className="sr-only" data-slot="sankey-node-names">
      {graph.nodes.map((node) => (
        <li key={node.index}>{node.name}</li>
      ))}
    </ul>
  ) : null;

  // Aggregate mode (default): no provider, no datapoint layer, no extra div,
  // no keydown handler.
  if (mode !== "threads") {
    return (
      <SankeyProvider value={contextValue}>
        <div className="relative h-full w-full" ref={containerRef}>
          {svg}
          {names}
        </div>
      </SankeyProvider>
    );
  }

  return (
    <SankeyProvider value={contextValue}>
      <AutoChartDatapointProvider
        datapointLabel={threadDatapointLabel}
        onDatapointClick={handleThreadActivate}
      >
        <SankeyThreadsBody
          containerRef={containerRef}
          names={names}
          onKeyDown={handleKeyDown}
          svg={svg}
        />
      </AutoChartDatapointProvider>
    </SankeyProvider>
  );
});

/**
 * The `mode="threads"` DOM shell: the `<svg>` plus a positioned SIBLING
 * `ChartDatapointLayer` for the keyboard path (#349's rule — nothing
 * focusable ever lives inside the `aria-hidden` `<svg>`). Split out so the
 * `if (mode !== "threads")` branch above stays a one-for-one match of the
 * pre-RM-037 JSX.
 */
function SankeyThreadsBody({
  containerRef,
  svg,
  names,
  onKeyDown,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  svg: ReactNode;
  names: ReactNode;
  onKeyDown: (event: React.KeyboardEvent) => void;
}) {
  const tChart = useChartTranslate();
  const datapointsEnabled = useChartDatapointsEnabled();
  return (
    <div className="relative h-full w-full" onKeyDown={onKeyDown} ref={containerRef}>
      {svg}
      {names}
      {datapointsEnabled ? <ChartDatapointLayer label={tChart("charts.sankey.threads")} /> : null}
    </div>
  );
}

// Unwrapped implementation; the public docblock sits on `SankeyChart` below (RM-187).
const SankeyChartUnscoped = forwardRef<HTMLDivElement, SankeyChartProps>(
  function SankeyChart(props, ref) {
    const tChart = useChartTranslate();
    const {
      data,
      margin: marginProp,
      animationDuration = DEFAULT_ANIMATION_DURATION_MS,
      enterTransition,
      revealSignature,
      aspectRatio,
      plotHeight,
      nodeWidth = 16,
      nodePadding = 24,
      className = "",
      children,
      hoveredIndex,
      onHoverChange,
      mode = "aggregate",
      accessibleLabel,
      accessibleDescription,
      status = DEFAULT_CHART_STATUS,
      empty,
      palette,
    } = useResolvedChartProps(SANKEY_CHART, props);
    // Labels (RM-184): the shared seam — an author-set accessibleLabel with no
    // description gets a generated one, exactly as Line/Area/Bar/Scatter/Pie do.
    const description = useChartAutoSummary("sankey", {
      accessibleLabel,
      accessibleDescription,
      data: [],
      graph: { nodes: data.nodes.length, links: data.links.length },
    });
    const {
      role,
      "aria-label": ariaLabel,
      "aria-describedby": ariaDescribedby,
      tabIndex,
      descId,
    } = useChartA11yContainerProps(accessibleLabel, description);
    // Empty is a STATE of the chart region (ADR 0042 §4 chart-state), read from
    // the raw `data.nodes`, so it is true before any layout runs.
    // `status: "loading"` wins over an empty result.
    const isEmpty = status !== "loading" && data.nodes.length === 0;
    // Read as locals, never inline in the JSX below: a literal default inside
    // a `title={…}`/`aria-label={…}` expression trips the `microcopy` gate
    // (ADR 0017), which cannot see a fallback already resolved up here.
    const emptyTitle = empty?.title ?? tChart("charts.chart.emptyTitle");
    const emptyMessage = empty?.message ?? tChart("charts.chart.emptyMessage");

    return (
      <ChartPlotRoot
        plotBox={{ aspectRatio, plotHeight, defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT }}
        aria-describedby={ariaDescribedby}
        aria-label={ariaLabel}
        ref={ref}
        className={cn("relative w-full", className)}
        role={role}
        tabIndex={tabIndex}
      >
        <ChartA11yLabel descId={descId} description={description} />
        {status === "loading" ? (
          <>
            <Skeleton className="absolute inset-0 size-full" />
            <ChartLoadingLabel text={tChart("charts.chart.loading")} />
          </>
        ) : isEmpty ? (
          <div
            aria-live="polite"
            className="size-full"
            data-slot="sankey-chart-empty"
            role="status"
          >
            <StatePanel
              actions={empty?.action}
              className="size-full gap-1 overflow-hidden py-2"
              description={emptyMessage}
              kind="empty"
              title={emptyTitle}
            />
          </div>
        ) : (
          <ChartParentSize>
            {({ width, height }) => (
              <ChartPaletteProvider value={palette}>
                <SankeyChartInner
                  animationDuration={animationDuration}
                  data={data}
                  enterTransition={enterTransition}
                  height={height}
                  hoveredNodeIndexProp={hoveredIndex}
                  marginProp={marginProp}
                  mode={mode}
                  nodePadding={nodePadding}
                  nodeWidth={nodeWidth}
                  onNodeHoverChange={onHoverChange}
                  revealSignature={revealSignature}
                  width={width}
                >
                  {children}
                </SankeyChartInner>
              </ChartPaletteProvider>
            )}
          </ChartParentSize>
        )}
      </ChartPlotRoot>
    );
  },
);

// RM-187: scopes this chart's `messages` overrides (the `messages` group) to
// its subtree — see `chart-messages.tsx`. Renders no DOM of its own.
/**
 * @dataShape a weighted flow between named nodes, source to target
 * @avoidWhen the nodes have no real flow between them — use a network chart
 */
export const SankeyChart = forwardRef<HTMLDivElement, SankeyChartProps>(function SankeyChart(
  { messages, ...props },
  ref,
) {
  return (
    <ChartMessagesScope messages={messages}>
      <SankeyChartUnscoped {...props} ref={ref} />
    </ChartMessagesScope>
  );
});

SankeyChart.displayName = "SankeyChart";

export default SankeyChart;

// Palette — RM-186
export interface SankeyChartProps {
  /**
   * Colour ramp for the nodes (RM-186): five colours through
   * `resolvePalette`, cycled; links and threads follow their source node. A
   * `SankeyNode` `fill` / `getNodeColor` still wins. Unset: `--chart-1` …
   * `--chart-5`, as before.
   */
  palette?: ChartPalette;
}
