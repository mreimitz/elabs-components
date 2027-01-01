"use client";

/**
 * ProcessCompare — side-by-side or superimposed diff of two process maps (RM-064).
 *
 * ## What it is
 *
 * A composition, like every other view in this package: `side-by-side` renders two
 * `CompareSide` panels — each a plain `ProcessMap` — with ONE `AbstractionControls` above
 * both (fanned out to both maps, the same "lift state, drive two children" shape
 * `useProcessExplorer` already uses for a single map); `superimposed` renders a SINGLE
 * `ProcessMap` over the union of both graphs. Either way, `CompareKpiStrip` reads underneath
 * — cases and median throughput, A vs B, with a delta on B's tile.
 *
 * ## Superimposed: every mark is readable without colour
 *
 * The single map takes the comparison through `ProcessMap`'s `comparison` prop, the way a
 * replay result arrives through `conformance`. Activities AND transitions carry a glyph, an
 * outline or line body, `data-diff-state`, and the state's words in their accessible name and
 * in the table twin; an element both sides have also prints its change. `diff-state.ts` holds
 * the encoding and says why a transition never uses a dash for it.
 *
 * ## Side by side: the two maps move together
 *
 * Panning or zooming one map moves the other the same way (`syncViewports`, on by default).
 * `viewport-sync.ts` holds the rules.
 */
import { forwardRef, useId, useMemo, useState, type HTMLAttributes } from "react";
import { Table2 } from "lucide-react";
import { Label, Switch, useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import type { FlowLayoutDirection } from "@elabs-ai/components-flow";
import { abstractGraph, type AbstractionOptions } from "../core/abstract-graph";
import { diffGraphs } from "../core/diff-graphs";
import type { EventLog, ProcessGraph } from "../core/types";
import { AbstractionControls } from "../abstraction-controls/abstraction-controls";
import { ProcessMap, type ProcessMapProps } from "../process-map/process-map";
import { ProcessMapViewportContext } from "../process-map/process-map-viewport";
import { CompareKpiStrip } from "./compare-kpi-strip";
import { CompareSide } from "./compare-side";
import { buildMapComparison, resolveCompareKpis } from "./compare-model";
import { DiffLegend } from "./diff-legend";
import { diffToProcessGraph, EMPTY_PROCESS_GRAPH } from "./diff-to-graph";
import { createViewportSync } from "./viewport-sync";

/** One side of the comparison. */
export interface ProcessCompareSide {
  /** How this side is named in headers, the KPI strip and the diff legend/labels. */
  label: string;
  /** A discovered graph. `undefined` while this side is still loading. */
  graph: ProcessGraph | undefined;
  /** The raw log, for `CompareKpiStrip`'s median-throughput reading. Optional. */
  log?: EventLog;
}

export type ProcessCompareMode = "side-by-side" | "superimposed";

export interface ProcessCompareProps extends Omit<HTMLAttributes<HTMLDivElement>, "onSelect"> {
  a: ProcessCompareSide;
  b: ProcessCompareSide;
  /** @default "side-by-side" */
  mode?: ProcessCompareMode;
  metric: ProcessMapProps["metric"];
  /** Shared abstraction, synced across both sides (or the one superimposed map). */
  abstraction: AbstractionOptions;
  onAbstractionChange(next: Partial<AbstractionOptions>): void;
  /** @default "TB" */
  direction?: FlowLayoutDirection;
  /**
   * Side by side, panning or zooming one map moves the other the same way; "Fit view" fits
   * each map to its own content. No effect on a superimposed comparison. @default true
   */
  syncViewports?: boolean;
  /**
   * Forwarded to every map. `"elk"` keeps room for the label pills, so none sits on an
   * activity or on another pill; it needs the optional peer elkjs. @default "dagre"
   */
  layoutEngine?: ProcessMapProps["layoutEngine"];
  /** Neither side has a graph yet. Renders every map's own loading panel. @default false */
  loading?: boolean;
  /** Accessible name for the region. Defaults to the localized `process.compare.label`. */
  label?: string;
}

/** ProcessMap's own narrower abstraction shape — `AbstractionControls` needs the full options. */
function toMapAbstraction(
  abstraction: AbstractionOptions,
): Pick<AbstractionOptions, "activities" | "paths"> {
  return { activities: abstraction.activities, paths: abstraction.paths };
}

/**
 * Side-by-side or superimposed diff of two process maps.
 *
 * @example
 * ```tsx
 * <ProcessCompare
 *   a={{ label: "Before", graph: beforeGraph }}
 *   b={{ label: "After", graph: afterGraph }}
 *   metric={{ node: "absolute_case", edge: "absolute" }}
 *   abstraction={abstraction}
 *   onAbstractionChange={setAbstraction}
 * />
 * ```
 */
export const ProcessCompare = forwardRef<HTMLDivElement, ProcessCompareProps>(
  function ProcessCompare(
    {
      a,
      b,
      mode = "side-by-side",
      metric,
      abstraction,
      onAbstractionChange,
      direction = "TB",
      syncViewports = true,
      layoutEngine,
      loading = false,
      label,
      className,
      ...props
    },
    ref,
  ) {
    const { t } = useLocale();
    const tableViewId = useId();
    const [tableView, setTableView] = useState(false);
    const [viewportSync] = useState(createViewportSync);

    const mapAbstraction = useMemo(() => toMapAbstraction(abstraction), [abstraction]);

    // The union of both sides — read for the ONE shared `AbstractionControls` (both modes)
    // and, in superimposed mode, for the single map's own `graph` prop below. Computed
    // unconditionally: it is a cheap linear scan, and building it once keeps the "auto"
    // heuristic's reference graph and the superimposed render byte-identical rather than two
    // independently-maintained unions.
    const diff = useMemo(
      () => diffGraphs(a.graph ?? EMPTY_PROCESS_GRAPH, b.graph ?? EMPTY_PROCESS_GRAPH),
      [a.graph, b.graph],
    );
    const unionGraph = useMemo(() => diffToProcessGraph(diff), [diff]);
    const abstracted = useMemo(
      () => abstractGraph(unionGraph, abstraction),
      [unionGraph, abstraction],
    );

    const aKpis = useMemo(() => resolveCompareKpis(a), [a]);
    const bKpis = useMemo(() => resolveCompareKpis(b), [b]);

    const comparison = useMemo(
      () =>
        buildMapComparison(
          diff,
          { label: a.label, graph: a.graph ?? EMPTY_PROCESS_GRAPH },
          { label: b.label, graph: b.graph ?? EMPTY_PROCESS_GRAPH },
          metric,
        ),
      [diff, a.label, a.graph, b.label, b.graph, metric],
    );

    return (
      <div
        ref={ref}
        data-slot="process-compare"
        role="group"
        aria-label={label ?? t("process.compare.label")}
        className={cn("flex flex-col gap-4", className)}
        {...props}
      >
        <div
          data-slot="process-compare-toolbar"
          className="flex flex-wrap items-start justify-between gap-3"
        >
          <AbstractionControls
            abstraction={abstraction}
            onAbstractionChange={onAbstractionChange}
            graph={abstracted}
            hiddenCounts={abstracted.hidden}
          />
          <div className="flex items-center gap-2">
            <Switch id={tableViewId} checked={tableView} onCheckedChange={setTableView} />
            <Label htmlFor={tableViewId} className="inline-flex items-center gap-1.5 text-body">
              <Table2 aria-hidden="true" className="size-4" />
              {t("process.compare.tableView")}
            </Label>
          </div>
        </div>

        {mode === "superimposed" ? (
          <div data-slot="process-compare-superimposed" className="flex flex-col gap-3">
            <DiffLegend aLabel={a.label} bLabel={b.label} />
            {/* A definite height: the canvas fills its parent and collapses in an auto-height one. */}
            <div className={tableView ? undefined : "h-128"}>
              <ProcessMap
                graph={unionGraph}
                metric={metric}
                abstraction={mapAbstraction}
                direction={direction}
                comparison={comparison}
                layoutEngine={layoutEngine}
                showMiniMap={false}
                tableView={tableView}
                loading={loading}
                label={t("process.compare.superimposedMapLabel", {
                  aLabel: a.label,
                  bLabel: b.label,
                })}
                className="size-full"
              />
            </div>
          </div>
        ) : (
          <ProcessMapViewportContext value={syncViewports ? viewportSync : null}>
            {/* Measured on the comparison's own width: two maps in a narrow panel stack. */}
            <div className="@container">
              <div data-slot="process-compare-sides" className="grid gap-4 @2xl:grid-cols-2">
                <CompareSide
                  label={a.label}
                  map={{
                    graph: a.graph,
                    log: a.log,
                    metric,
                    abstraction: mapAbstraction,
                    direction,
                    layoutEngine,
                    // The overview would cover half of a pane this size.
                    showMiniMap: false,
                    tableView,
                    loading,
                    label: t("process.compare.mapLabel", { label: a.label }),
                  }}
                />
                <CompareSide
                  label={b.label}
                  map={{
                    graph: b.graph,
                    log: b.log,
                    metric,
                    abstraction: mapAbstraction,
                    direction,
                    layoutEngine,
                    // The overview would cover half of a pane this size.
                    showMiniMap: false,
                    tableView,
                    loading,
                    label: t("process.compare.mapLabel", { label: b.label }),
                  }}
                />
              </div>
            </div>
          </ProcessMapViewportContext>
        )}

        <CompareKpiStrip
          a={{ label: a.label, kpis: aKpis }}
          b={{ label: b.label, kpis: bKpis }}
          loading={loading}
        />
      </div>
    );
  },
);
