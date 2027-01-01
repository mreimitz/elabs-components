"use client";

/**
 * structured-chart-loader.tsx — loads the sankey, network and tree charts when
 * the first such spec is drawn (#681), so an app whose specs are all flat never
 * downloads their layout engines.
 *
 * A small store instead of `React.lazy`: `lazy` keeps a failed import for good,
 * and here the next chart that mounts tries again.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import { cn, Skeleton } from "@elabs-ai/components-ui";

import { ChartFallback } from "../charts/chart-fallback";
import {
  ChartPlotRoot,
  DEFAULT_CHART_PLOT_HEIGHT,
  resolvePlotBoxStyle,
  useChartFramePlotHeight,
  useChartHostPlotHeight,
  useInsideChartFrame,
  warnChartOnce,
} from "../charts/chart-breakpoint";
import { ChartLoadingLabel } from "../charts/chart-loading-label";
import { useChartTranslate } from "../charts/chart-messages";
import { useStaticChartWidth } from "../charts/static-chart-preview-context";
import type { StructuredChartProps } from "./structured-chart";

type StructuredChartModule = typeof import("./structured-chart");
type LoadState = "loading" | "failed" | StructuredChartModule;

let state: LoadState = "loading";
let pending: Promise<void> | undefined;
const listeners = new Set<() => void>();

function settle(next: LoadState): void {
  state = next;
  for (const listener of listeners) listener();
}

/**
 * Loads the code `AutoChart` needs for `sankey`, `network` and `tree` specs, which it
 * otherwise fetches when the first one is drawn. Never rejects: on failure the charts
 * show their fallback, and the next one tries again.
 *
 * WHEN TO USE. Await it before `react-dom/server` renders such a spec inside
 * `StaticChartPreviewProvider` with a `width`, in a script that renders right after it
 * starts: without it the HTML holds the loading box. In a browser, call it to fetch the
 * code ahead of a screen you know is next.
 */
export function preloadStructuredCharts(): Promise<void> {
  if (typeof state === "object") return Promise.resolve();
  if (pending) return pending;
  if (state === "failed") settle("loading");
  pending = import("./structured-chart").then(
    (module) => {
      pending = undefined;
      settle(module);
    },
    (error: unknown) => {
      pending = undefined;
      settle("failed");
      warnChartOnce(
        "AutoChart.structured-import",
        `[AutoChart] could not load the sankey, network and tree charts: ${String(error)}`,
      );
    },
  );
  return pending;
}

// A server pays nothing for the code and cannot wait for it during a render, so it
// fetches it at once.
if (typeof window === "undefined") void preloadStructuredCharts();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void preloadStructuredCharts();
  return () => listeners.delete(listener);
}

/** The size each chart takes with no `plotHeight`, so the box does not move when it arrives. */
const RESERVED_PLOT_HEIGHT = {
  sankey: DEFAULT_CHART_PLOT_HEIGHT,
  network: "16 / 9",
  tree: DEFAULT_CHART_PLOT_HEIGHT,
} as const;

/** Draws a sound structured spec: its box at once, its chart as soon as the code is here. */
export function LoadedStructuredChart(props: StructuredChartProps): ReactNode {
  const { spec, plotHeight } = props;
  const neverHydrates = useStaticChartWidth()?.fixed ?? false;
  const loaded = useSyncExternalStore<LoadState>(
    subscribe,
    () => state,
    // Server HTML that hydrates shows the box: the browser may not have the code yet.
    // A still chart with a fixed width never hydrates, so it is drawn (#647).
    () => (neverHydrates ? state : "loading"),
  );
  const t = useChartTranslate();
  const insideFrame = useInsideChartFrame();
  const framePlotHeight = useChartFramePlotHeight();
  const hostPlotHeight = useChartHostPlotHeight();
  if (typeof loaded === "object") return <loaded.StructuredChart {...props} />;

  const plotBox = { plotHeight, defaultPlotHeight: RESERVED_PLOT_HEIGHT[spec.type] };
  if (loaded === "failed") {
    return (
      <ChartFallback
        className="w-full"
        kind="unsupported"
        style={resolvePlotBoxStyle({ ...plotBox, framePlotHeight, hostPlotHeight }, "wide")}
      />
    );
  }
  // A tree with no `plotHeight` never registers with its frame, loading or not.
  const framedTree = spec.type === "tree" && plotHeight === undefined && insideFrame;
  return (
    <ChartPlotRoot
      className={cn("relative w-full", framedTree && "h-full")}
      data-slot="structured-chart-loading"
      plotBox={framedTree ? undefined : plotBox}
    >
      <Skeleton className="absolute inset-0 size-full" />
      <ChartLoadingLabel text={t("charts.chart.loading")} />
    </ChartPlotRoot>
  );
}
