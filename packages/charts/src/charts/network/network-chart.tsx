"use client";

/**
 * NetworkChart (RM-036) — a node-link graph in three layouts, one contract.
 *
 * Closes the seven network cards of the lieflat catalogue (G6, G11, B1, B2, L5,
 * L12, L6) with a single container: `layout="circular"` for a ring, `"force"`
 * for a settled cloud, `"arc"` for a bipartite colonnade. `@elabs-ai/components-flow`
 * is deliberately NOT reused — it is an author-built React Flow canvas, not a
 * data-driven graph, and charts must not import a sibling package.
 *
 * ## Three decisions worth knowing before changing this file
 *
 * 1. **Nothing ticks.** The force layout is solved synchronously, to a fixed
 *    tick budget, before React sees a coordinate — see `layouts/force.ts`. There
 *    is no simulation lifecycle to leak, no timer to make a test flaky, and
 *    nothing that moves under `prefers-reduced-motion`.
 * 2. **The keyboard path is outside the `<svg>`.** The chart body is
 *    `aria-hidden`, so datapoint targets are real `<button>`s in
 *    `ChartDatapointLayer`, a `pointer-events: none` positioned sibling — one
 *    tab stop, arrows to traverse, every hit box padded to 24×24. A `tabIndex`
 *    on a `<circle>` would be the axe `aria-hidden-focus` violation.
 * 3. **Emphasis is CSS, driven by one piece of state.** Pointer events are
 *    delegated from the SVG root, the provider holds a single `activeId`, and
 *    the blur is an `opacity-[…]` class on each `<g>`. No node owns state, and
 *    no per-frame style object is built.
 */

import {
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  forwardRef,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn, mergeRefs, Skeleton, StatePanel } from "@elabs-ai/components-ui";
import { ChartA11yLabel, type ChartA11yProps, useChartA11yContainerProps } from "../chart-a11y";
import { warnChartOnce } from "../chart-breakpoint";
import { useChartInteractionPolicy } from "../chart-config-context";
import type { ChartPalette } from "../chart-context";
import type { ChartDatapoint, ChartInteractionProps } from "../chart-datapoint";
import { ChartLoadingLabel } from "../chart-loading-label";
import { DEFAULT_CHART_STATUS, type ChartStatus } from "../chart-phase";
import type { ChartEmptyState } from "../props/chart-state";
import { useResolvedChartProps } from "../use-resolved-chart-props";
import { NETWORK_CHART } from "../../definitions/network-chart.definition";
import {
  AutoChartDatapointProvider,
  ChartDatapointLayer,
  type ChartDatapointProvider,
  type ChartDatapointTarget,
  padDatapointRect,
  useChartDatapointsEnabled,
  useRegisterDatapointTargets,
} from "../chart-datapoint-layer";
import { useChartValueFormatter } from "../chart-formatters";
import { ChartTooltipBox } from "../tooltip/tooltip-box";
import { ChartTooltipContent, type TooltipRow } from "../tooltip/tooltip-content";
import { useTextMeasurerOf } from "../use-text-measurer";
import type { ChartValueFormat } from "../value-format";
import { NetworkChartProvider, type NetworkEmphasis } from "./network-context";
import {
  computeNetworkLayout,
  danglingLinks,
  NETWORK_DEFAULT_MAX_NODES,
  networkSummary,
  resolveLitIds,
} from "./network-layout";
import { NetworkLinks } from "./network-link";
import { NetworkNodes } from "./network-node";
import type {
  NetworkLayout,
  NetworkLinkDatum,
  NetworkNodeDatum,
  NetworkNodeLayout,
  NetworkPoint,
} from "./network-types";
import {
  ChartPlotRoot,
  type ChartPlotHeight,
  type Responsive,
  useStaticPlotSize,
} from "../chart-breakpoint";
import { useLayoutMeasure } from "../layout-size";

export type {
  NetworkLayout,
  NetworkLinkDatum,
  NetworkLinkLayout,
  NetworkNodeDatum,
  NetworkNodeLayout,
} from "./network-types";
import { useChartLocale } from "../chart-locale";
import { useChartTranslate } from "../chart-messages";
import type { ChartMessages } from "../props/messages";
import { ChartMessagesScope } from "../chart-messages";

/** The datum a `NetworkChart` datapoint carries into `onDatapointClick`. */
export interface NetworkDatapointDatum extends NetworkNodeDatum {
  /** Number of incident links. */
  degree: number;
  /** The number that sized the node: `value ?? degree`. */
  weight: number;
}

export interface NetworkChartProps extends ChartInteractionProps<NetworkDatapointDatum> {
  /**
   * messages group (RM-187): this chart's own words, keyed by the ui
   * catalogue's `charts.*` message keys. A key set here wins over the
   * `LocaleProvider`; every other key reads the catalogue as before.
   */
  messages?: ChartMessages;
  /** The graph's nodes. `id` is the identity `links` reference. */
  nodes: NetworkNodeDatum[];
  /** The graph's edges. An endpoint naming an unknown node is dropped (dev warning). */
  links: NetworkLinkDatum[];
  /**
   * - `"force"` — a settled force-directed cloud (G11, B2).
   * - `"circular"` — one ring, chords bundled toward the centre (G6, B1).
   * - `"arc"` — bipartite ownership: two columns, hairline béziers (L12).
   */
  layout: NetworkLayout;
  /**
   * `"value"` (default) — AREA is proportional to the node's weight, i.e. radius
   * ∝ √weight. A number pins every node to that radius.
   *
   * "Weight" is the node's own `value`, or its DEGREE when it has none — which
   * is what gives a colonnade "hub radius ∝ link count" for free.
   */
  nodeSize?: "value" | number;
  /**
   * Draw a node's label only when its weight reaches this (lieflat B1's rule for
   * a 60-node ring). Omit to label every node — right for ≤ ~15 nodes, unreadable
   * above it.
   */
  labelThreshold?: number;
  /**
   * `"adjacency"` (default) — hovering or focusing a node keeps it and its
   * neighbours lit and blurs the rest. `"none"` disables it.
   */
  emphasis?: NetworkEmphasis;
  /**
   * `force` only: let the pointer pull a node out of place. It springs back to
   * its settled position on release — the layout is the answer, the drag is a
   * way to look under a cluster. Ignored (with a dev warning) on the other two
   * layouts, which have no free positions to give.
   */
  draggable?: boolean;
  /**
   * Colour family. Default: `"categorical"` at or under six groups, `"mono"`
   * above — past six, a hue per group names nothing.
   */
  palette?: ChartPalette;
  /** Dev-warning threshold on node count. Default 200. NOT a cap. */
  maxNodes?: number;
  /** `force` only: changes the starting cloud, and so which arrangement is found. */
  seed?: number;
  /** How node values render in the tooltip. Default `"compact"`. */
  valueFormat?: ChartValueFormat;
  className?: string;
  style?: CSSProperties;
  /** Aspect ratio as "width / height". Default `"16 / 9"`. */
  aspectRatio?: string;
  /**
   * The plot's own height (ADR 0039): px, or `{ aspect }` (width ÷ height),
   * optionally per breakpoint. Wins over `aspectRatio`, which stays an alias.
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  /**
   * Accessible name for the chart region. Defaults to the auto summary —
   * `"Network, 60 nodes, 140 links, 5 groups"` — because the counts are exactly
   * what an `aria-hidden` SVG withholds.
   */
  accessibleLabel?: ChartA11yProps["accessibleLabel"];
  /** Supplemental description read by AT. */
  accessibleDescription?: ChartA11yProps["accessibleDescription"];
  /** Show the loading skeleton until the data is ready (ADR 0042 §9). Default `"ready"`. */
  status?: ChartStatus;
  /** Title and message shown when there is nothing to plot. */
  empty?: ChartEmptyState;
}

interface TooltipState {
  node: NetworkNodeLayout;
  x: number;
  y: number;
}

const ZERO_OFFSET: NetworkPoint = { x: 0, y: 0 };
const EMPTY_TARGETS: ChartDatapointTarget[] = [];

function warnOnce(message: string): void {
  warnChartOnce(message, message);
}

/**
 * The default accessible name of a node's keyboard target.
 *
 * Degree is in the NAME, not only in the visual tooltip: "reach every node and
 * read its degree" has to hold for a screen-reader user too, and a tooltip they
 * never see does not deliver it.
 */
export function defaultNetworkDatapointLabel(
  point: Omit<ChartDatapoint<NetworkDatapointDatum>, "source">,
  /** Prints the node's value. Default: plain JavaScript text; the chart passes its locale's. */
  formatValue: (value: number) => string = String,
): string {
  const datum = point.datum;
  const parts = [datum.label ?? datum.id];
  if (datum.group !== undefined) parts.push(datum.group);
  if (typeof datum.value === "number" && Number.isFinite(datum.value)) {
    parts.push(`value ${formatValue(datum.value)}`);
  }
  parts.push(`${datum.degree} ${datum.degree === 1 ? "link" : "links"}`);
  return parts.join(", ");
}

const NetworkChartBody = forwardRef<HTMLDivElement, NetworkChartProps>(function NetworkChartBody(
  {
    nodes,
    links,
    layout,
    nodeSize = "value",
    labelThreshold,
    emphasis = "adjacency",
    draggable = false,
    palette,
    maxNodes = NETWORK_DEFAULT_MAX_NODES,
    seed,
    valueFormat = "compact",
    className,
    style,
    aspectRatio,
    plotHeight,
    accessibleLabel,
    accessibleDescription,
    status = DEFAULT_CHART_STATUS,
    empty,
    onDatapointClick: _onDatapointClick,
    copyValueOnActivate: _copyValueOnActivate,
    datapointLabel: _datapointLabel,
    maxInteractiveDatapoints: _maxInteractiveDatapoints,
  }: NetworkChartProps,
  forwardedRef,
) {
  const tChart = useChartTranslate();
  const internalRef = useRef<HTMLDivElement | null>(null);
  const staticSize = useStaticPlotSize({ aspectRatio, plotHeight, defaultPlotHeight: "16 / 9" });
  const [measureRef, measuredBox] = useLayoutMeasure({ staticSize });
  const ref = useMemo(
    () => mergeRefs(internalRef, measureRef, forwardedRef),
    [forwardedRef, measureRef],
  );

  // ── Dev diagnostics ───────────────────────────────────────────────────────
  useEffect(() => {
    if (nodes.length > maxNodes) {
      warnOnce(
        `[brand-ui/charts] NetworkChart has ${nodes.length} nodes, past the ${maxNodes}-node ` +
          "readability threshold. Every node still renders and stays keyboard-reachable; " +
          "consider aggregating satellites into their hub, or raise maxNodes deliberately.",
      );
    }
    const dangling = danglingLinks(nodes, links);
    if (dangling.length > 0) {
      warnOnce(
        `[brand-ui/charts] NetworkChart dropped ${dangling.length} link(s) whose endpoints name ` +
          `no node — first: "${dangling[0]?.source}" to "${dangling[0]?.target}".`,
      );
    }
    if (draggable && layout !== "force") {
      warnOnce(
        `[brand-ui/charts] NetworkChart draggable is ignored on layout="${layout}" — only the ` +
          "force layout has free positions to pull a node out of.",
      );
    }
  }, [draggable, layout, links, maxNodes, nodes]);

  // ── Measurement ───────────────────────────────────────────────────────────
  // The one chart measurement path (RM-189): `useLayoutMeasure` on the node the
  // ref callback hands it. The last non-zero box is kept, as before — a root that
  // collapses to 0 (a hidden tab) holds its layout instead of redrawing at 0.
  const [size, setSize] = useState({ w: 0, h: 0 });
  if (
    measuredBox.width > 0 &&
    measuredBox.height > 0 &&
    (measuredBox.width !== size.w || measuredBox.height !== size.h)
  ) {
    setSize({ w: measuredBox.width, h: measuredBox.height });
  }

  // `arc`'s label gutter (#277): the px width of a label, in the label's actual
  // font, so the layout can reserve real room for it instead of a node-radius
  // guess. Harmless to compute for `circular`/`force` too — `measureLabel` is
  // only READ for `layout === "arc"`.
  //
  // The probe carries `text-chart-source` because that is what `NetworkNode`
  // paints a label in — NOT the measurer's default `text-meta` rung. The two
  // share a size but not their tracking (0.08em against 0.01em), and the
  // measurer's own canvas path now adds the resolved letter-spacing, so the
  // gutter and the ellipsised prefixes are computed from the width that is
  // actually painted rather than a systematically narrower one.
  const { measure: measureLabel } = useTextMeasurerOf(internalRef, {
    className: "text-chart-source",
  });

  // ── Layout (pure, synchronous, memoised on data identity + size) ──────────
  const resolved = useMemo(
    () =>
      computeNetworkLayout(nodes, links, {
        width: size.w,
        height: size.h,
        layout,
        nodeSize,
        palette,
        paletteExplicit: palette !== undefined,
        seed,
        measureLabel,
        labelThreshold,
      }),
    [nodes, links, size.w, size.h, layout, nodeSize, palette, seed, measureLabel, labelThreshold],
  );

  // ── Emphasis + tooltip (ONE piece of state; the blur itself is CSS) ───────
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const litIds = useMemo(
    () => resolveLitIds(activeId, emphasis, resolved.adjacency),
    [activeId, emphasis, resolved.adjacency],
  );
  const nodeById = useMemo(
    () => new Map(resolved.nodes.map((node) => [node.id, node])),
    [resolved.nodes],
  );

  const activate = useCallback(
    (id: string | null) => {
      setActiveId(id);
      const node = id === null ? undefined : nodeById.get(id);
      setTooltip(node ? { node, x: node.x, y: node.y } : null);
    },
    [nodeById],
  );

  const nodeIdFromEvent = useCallback((target: EventTarget | null): string | null => {
    if (!(target instanceof Element)) return null;
    return target.closest("[data-network-node-id]")?.getAttribute("data-network-node-id") ?? null;
  }, []);

  // ── Drag (force only) ─────────────────────────────────────────────────────
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<NetworkPoint>(ZERO_OFFSET);
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  // RM-167: dragging a node is direct manipulation — the host's `active` layer.
  const { active: activeLayer } = useChartInteractionPolicy();
  const dragEnabled = draggable && layout === "force" && activeLayer;

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragEnabled) return;
      const id = nodeIdFromEvent(event.target);
      if (!id) return;
      dragOrigin.current = { x: event.clientX, y: event.clientY };
      setDragId(id);
      setDragOffset(ZERO_OFFSET);
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    [dragEnabled, nodeIdFromEvent],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      // The viewBox is 1:1 with the container box, so a client-space delta IS a
      // user-space delta — no `getBoundingClientRect` per pointer move.
      if (dragId && dragOrigin.current) {
        setDragOffset({
          x: event.clientX - dragOrigin.current.x,
          y: event.clientY - dragOrigin.current.y,
        });
        return;
      }
      const id = nodeIdFromEvent(event.target);
      if (id !== activeId) activate(id);
    },
    [activate, activeId, dragId, nodeIdFromEvent],
  );

  const endDrag = useCallback(() => {
    if (!dragId) return;
    dragOrigin.current = null;
    // Clearing the offset IS the spring-back: the node's `<g>` carries a
    // `transition-[opacity,transform]` class, so the browser animates it home
    // (and `motion-reduce:transition-none` snaps it home instead).
    setDragId(null);
    setDragOffset(ZERO_OFFSET);
  }, [dragId]);

  const handlePointerLeave = useCallback(() => {
    endDrag();
    activate(null);
  }, [activate, endDrag]);

  // ── Keyboard emphasis ─────────────────────────────────────────────────────
  // `ChartDatapointLayer`'s buttons are DOM descendants of this container and
  // carry `data-target-id` (its documented stable seam), and focus events
  // bubble — so keyboard focus lights the same neighbourhood and raises the same
  // tooltip the pointer does, with no second code path.
  const handleFocus = useCallback(
    (event: ReactFocusEvent<HTMLDivElement>) => {
      const id = (event.target as HTMLElement).dataset?.targetId;
      if (id && nodeById.has(id)) activate(id);
    },
    [activate, nodeById],
  );
  const handleBlur = useCallback(
    (event: ReactFocusEvent<HTMLDivElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      activate(null);
    },
    [activate],
  );

  // ── Keyboard targets ──────────────────────────────────────────────────────
  const datapointsEnabled = useChartDatapointsEnabled();
  const targets = useMemo<ChartDatapointTarget[]>(() => {
    if (!datapointsEnabled || resolved.nodes.length === 0) return EMPTY_TARGETS;
    return resolved.nodes.map((node) => ({
      id: node.id,
      index: node.index,
      // One arrow-key row: keyboard order IS layout order (RM-036's rule), so
      // Left/Right walks the graph in the order it was drawn.
      seriesIndex: 0,
      datum: {
        id: node.id,
        label: node.label,
        value: node.value,
        group: node.group,
        degree: node.degree,
        weight: node.weight,
      },
      value: node.value,
      category: node.label ?? node.id,
      rect: padDatapointRect({
        x: node.x - node.r,
        y: node.y - node.r,
        width: node.r * 2,
        height: node.r * 2,
      }),
    }));
  }, [datapointsEnabled, resolved.nodes]);
  useRegisterDatapointTargets("nodes", targets);

  // ── Chrome ────────────────────────────────────────────────────────────────
  const summary = useMemo(
    () =>
      networkSummary(resolved.nodes.length, resolved.links.length, resolved.groups.length, tChart),
    [resolved.groups.length, resolved.links.length, resolved.nodes.length, tChart],
  );
  const {
    role,
    "aria-label": ariaLabel,
    "aria-describedby": ariaDescribedby,
    tabIndex,
    descId,
  } = useChartA11yContainerProps(accessibleLabel ?? summary, accessibleDescription);

  const formatValue = useChartValueFormatter(valueFormat);

  const contextValue = useMemo(
    () => ({
      layout: resolved,
      emphasis,
      activeId,
      litIds,
      labelThreshold,
      dragId,
      dragOffset,
    }),
    [activeId, dragId, dragOffset, emphasis, labelThreshold, litIds, resolved],
  );

  const tooltipRows: TooltipRow[] = tooltip
    ? [
        ...(Number.isFinite(tooltip.node.value)
          ? [
              {
                color: tooltip.node.color,
                label: "Value",
                value: formatValue(tooltip.node.value as number),
              },
            ]
          : []),
        { color: tooltip.node.color, label: "Degree", value: String(tooltip.node.degree) },
        ...(tooltip.node.group === undefined
          ? []
          : [{ color: tooltip.node.color, label: "Group", value: tooltip.node.group }]),
      ]
    : [];
  // Empty is a STATE of the chart region (ADR 0042 §4 chart-state): read from
  // the raw `nodes` prop, so it is true before the first measured frame too.
  // `status: "loading"` wins over an empty result.
  const isEmpty = status !== "loading" && nodes.length === 0;
  // Read as locals, never inline in the JSX below: a literal default inside a
  // `title={…}`/`aria-label={…}` expression trips the `microcopy` gate (ADR
  // 0017), which cannot see a fallback already resolved up here.
  const emptyTitle = empty?.title ?? tChart("charts.chart.emptyTitle");
  const emptyMessage = empty?.message ?? tChart("charts.chart.emptyMessage");

  // The hovered node's disc where it is painted (a dragged node carries its offset).
  const tooltipOffset = tooltip && dragId === tooltip.node.id ? dragOffset : ZERO_OFFSET;
  const tooltipAvoid = tooltip
    ? {
        x: tooltip.node.x + tooltipOffset.x - tooltip.node.r,
        y: tooltip.node.y + tooltipOffset.y - tooltip.node.r,
        width: tooltip.node.r * 2,
        height: tooltip.node.r * 2,
      }
    : null;

  return (
    <ChartPlotRoot
      plotBox={{ aspectRatio, plotHeight, defaultPlotHeight: "16 / 9" }}
      aria-describedby={ariaDescribedby}
      aria-label={ariaLabel}
      className={cn("relative w-full select-none", className)}
      data-slot="network-chart"
      onBlur={handleBlur}
      onFocus={handleFocus}
      ref={ref}
      role={role}
      style={{ ...style }}
      tabIndex={tabIndex}
    >
      <ChartA11yLabel descId={descId} description={accessibleDescription} />
      {status === "loading" ? (
        <>
          <Skeleton className="absolute inset-0 size-full" />
          <ChartLoadingLabel text={tChart("charts.chart.loading")} />
        </>
      ) : isEmpty ? (
        <div aria-live="polite" className="size-full" data-slot="network-chart-empty" role="status">
          <StatePanel
            actions={empty?.action}
            className="size-full gap-1 overflow-hidden py-2"
            description={emptyMessage}
            kind="empty"
            title={emptyTitle}
          />
        </div>
      ) : (
        size.w > 0 &&
        size.h > 0 && (
          <NetworkChartProvider {...contextValue}>
            <svg
              aria-hidden="true"
              className={cn("absolute inset-0 h-full w-full", dragEnabled && "cursor-grab")}
              data-slot="network-chart-body"
              height={size.h}
              onPointerDown={handlePointerDown}
              onPointerLeave={handlePointerLeave}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              role="presentation"
              viewBox={`0 0 ${size.w} ${size.h}`}
              width={size.w}
            >
              <NetworkLinks />
              <NetworkNodes />
            </svg>

            {tooltip && (
              <ChartTooltipBox
                avoid={tooltipAvoid}
                containerHeight={size.h}
                containerRef={internalRef}
                containerWidth={size.w}
                visible
                x={tooltip.x}
                y={tooltip.y}
              >
                <ChartTooltipContent
                  rows={tooltipRows}
                  title={tooltip.node.label ?? tooltip.node.id}
                />
              </ChartTooltipBox>
            )}

            <ChartDatapointLayer />
          </NetworkChartProvider>
        )
      )}
    </ChartPlotRoot>
  );
});

// The unwrapped body, still carrying its own destructuring defaults. Exported ONLY for
// `definitions.test.ts`'s "defaults reality" suite (wave-3 review) — never re-exported from
// the package barrel; consumers render `NetworkChart`.
export { NetworkChartBody };

// Unwrapped implementation; the public docblock sits on `NetworkChart` below (RM-187).
const NetworkChartUnscoped = forwardRef<HTMLDivElement, NetworkChartProps>(
  function NetworkChart(props, ref) {
    const resolved = useResolvedChartProps(NETWORK_CHART, props);
    const { copyValueOnActivate, datapointLabel, maxInteractiveDatapoints, onDatapointClick } =
      resolved;
    const { formatNumber } = useChartLocale();
    const defaultLabel = useCallback(
      (point: Omit<ChartDatapoint<NetworkDatapointDatum>, "source">) =>
        defaultNetworkDatapointLabel(point, (value) =>
          formatNumber(value, { maximumFractionDigits: 6 }),
        ),
      [formatNumber],
    );
    return (
      <AutoChartDatapointProvider
        copyValueOnActivate={copyValueOnActivate}
        datapointLabel={(datapointLabel ?? defaultLabel) as unknown as ChartDatapointProviderLabel}
        maxInteractiveDatapoints={maxInteractiveDatapoints}
        onDatapointClick={onDatapointClick as unknown as ChartDatapointProviderHandler}
      >
        <NetworkChartBody {...resolved} ref={ref} />
      </AutoChartDatapointProvider>
    );
  },
);

// RM-187: scopes this chart's `messages` overrides (the `messages` group) to
// its subtree — see `chart-messages.tsx`. Renders no DOM of its own.
/**
 * `NetworkChart` — a node-link graph in three layouts (RM-036).
 *
 * Token-driven, theme-safe, deterministic and keyboard-operable. See the module
 * header for the three decisions that shape it: the force layout is SOLVED, not
 * animated; the keyboard path lives outside the `aria-hidden` SVG; adjacency
 * emphasis is a CSS class driven by one piece of state.
 *
 * The container follows the package's `role="figure"` a11y convention
 * (`chart-a11y.tsx`) rather than a bare `role="img"`, so a reader can still
 * reach the datapoint targets inside it; the summary string RM-036 asks for
 * (`"Network, 60 nodes, 140 links, 5 groups"`) is the default accessible name.
 *
 * @dataShape arbitrary node and edge relationships with no hierarchy
 * @avoidWhen the relationship really is a hierarchy — use a tree chart or a treemap
 */
export const NetworkChart = forwardRef<HTMLDivElement, NetworkChartProps>(function NetworkChart(
  { messages, ...props },
  ref,
) {
  return (
    <ChartMessagesScope messages={messages}>
      <NetworkChartUnscoped {...props} ref={ref} />
    </ChartMessagesScope>
  );
});

/**
 * The provider's props are typed against the DEFAULT datum
 * (`Record<string, unknown>`), while this family's payload is a
 * `NetworkDatapointDatum` — a strictly NARROWER object, which makes the handler
 * position contravariant and the two directions non-overlapping to `tsc`. The
 * casts through `unknown` are that one variance step, named here rather than
 * hidden at the call site: the runtime shape is exactly what `targets` above
 * builds, so the narrowing is sound.
 */
type ChartDatapointProviderLabel = React.ComponentProps<
  typeof ChartDatapointProvider
>["datapointLabel"];
type ChartDatapointProviderHandler = React.ComponentProps<
  typeof ChartDatapointProvider
>["onDatapointClick"];

NetworkChart.displayName = "NetworkChart";

export default NetworkChart;
