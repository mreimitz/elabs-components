/**
 * compare-model — the presentation-shaping helpers `ProcessCompare`/`CompareKpiStrip` read
 * from, kept out of `process-compare.tsx` so the render function stays about layout, not
 * derivation (RM-064).
 */
import { asNormalizedLog } from "../core/event-log";
import { durationStats } from "../core/duration-stats";
import type { DiffState, ProcessGraphDiff } from "../core/diff-graphs";
import type { EventLog, ProcessGraph } from "../core/types";
import {
  activityMetricValue,
  processEdgeDenominators,
  transitionMetricValue,
  type ProcessMetricSpec,
} from "../process-map/map-model";
import type { ProcessMapComparison, ProcessMapComparisonEntry } from "./diff-state";

/** One side's raw input — a discovered graph, an event log, or (loading) neither. */
export interface CompareSideInput {
  graph?: ProcessGraph;
  log?: EventLog;
}

/** The two numbers {@link CompareKpiStrip} reads for one side. */
export interface CompareSideKpis {
  cases: number;
  /** Median case throughput, ms. Omitted when the side has no `log` to derive it from. */
  medianThroughput?: number;
}

/**
 * Cases and median throughput for one side, mirroring `useProcessExplorer`'s own `kpis`
 * derivation (`cases`/`medianThroughput` from a normalized log's per-case durations).
 * `medianThroughput` needs case-level duration samples that a bare `ProcessGraph` does not
 * carry (only per-activity/per-transition aggregates do) — so it is only derivable when the
 * caller also handed this side a `log`; a `graph`-only side reports cases alone.
 */
export function resolveCompareKpis(side: CompareSideInput): CompareSideKpis {
  if (side.log) {
    const normalized = asNormalizedLog(side.log);
    const medianThroughput = durationStats(normalized.cases.map((kase) => kase.duration)).median;
    return { cases: normalized.totals.cases, medianThroughput };
  }
  return { cases: side.graph?.totals.cases ?? 0 };
}

/** `to` relative to `from` as a signed fraction. `undefined` when there is nothing to divide by. */
function relativeChange(from: number, to: number): number | undefined {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return undefined;
  if (from === to) return 0;
  return from > 0 ? to / from - 1 : undefined;
}

/**
 * What the superimposed `ProcessMap` marks: every element's state and, where both sides have
 * it, its change. `diffGraphs`' own `delta`/`ratio` always count occurrences; the change here
 * is measured in the metric the map prints, so the percentage belongs to the number beside it.
 */
export function buildMapComparison(
  diff: ProcessGraphDiff,
  a: { label: string; graph: ProcessGraph },
  b: { label: string; graph: ProcessGraph },
  metric: ProcessMetricSpec,
): ProcessMapComparison {
  const aEdges = processEdgeDenominators(a.graph.transitions);
  const bEdges = processEdgeDenominators(b.graph.transitions);
  const entry = (state: DiffState, change: number | undefined): ProcessMapComparisonEntry =>
    change === undefined ? { state } : { state, change };
  return {
    aLabel: a.label,
    bLabel: b.label,
    activities: new Map(
      diff.activities.map(({ id, state, a: before, b: after }) => [
        id,
        entry(
          state,
          before && after
            ? relativeChange(
                activityMetricValue(before, metric.node, a.graph.totals),
                activityMetricValue(after, metric.node, b.graph.totals),
              )
            : undefined,
        ),
      ]),
    ),
    transitions: new Map(
      diff.transitions.map(({ id, state, a: before, b: after }) => [
        id,
        entry(
          state,
          before && after
            ? relativeChange(
                transitionMetricValue(before, metric.edge, a.graph.totals, aEdges),
                transitionMetricValue(after, metric.edge, b.graph.totals, bEdges),
              )
            : undefined,
        ),
      ]),
    ),
  };
}
