/**
 * diffToProcessGraph — turn a `ProcessGraphDiff` (`/core`'s `diffGraphs`, RM-064) into the
 * ONE `ProcessGraph` `ProcessCompare`'s superimposed mode hands to a single `ProcessMap`,
 * plus a synthetic `ActivityColorScale` that paints by diff state instead of by identity,
 * for a host that draws its own view. `ProcessCompare` itself marks states through
 * `ProcessMap`'s `comparison` prop (see `diff-state.ts`), not through a colour scale.
 *
 * Pure, no React; lives beside `process-compare.tsx` rather than under `/core` because it is
 * presentation shaping, not a reusable process-mining derivation.
 */
import type {
  ActivityColor,
  ActivityColorLegendEntry,
  ActivityColorScale,
} from "../core/activity-color-scale";
import type { DiffEntry, DiffState, ProcessGraphDiff } from "../core/diff-graphs";
import type { ActivityStats, ProcessGraph, TransitionStats } from "../core/types";

/** Empty graph — the identity input for a side that has not discovered anything yet. */
export const EMPTY_PROCESS_GRAPH: ProcessGraph = {
  activities: [],
  transitions: [],
  startActivities: {},
  endActivities: {},
  totals: { cases: 0, events: 0, variants: 0 },
};

/**
 * The colour of each diff state: `common` is success, `aOnly` info, `bOnly` destructive. All
 * three are status fills, which keep 3:1 against the canvas in every theme; a chart series
 * colour does not (the first one is a pale lime in some themes), and these are thin lines.
 */
export const DIFF_STATE_TOKEN: Record<DiffState, string> = {
  common: "--success",
  aOnly: "--info",
  bOnly: "--destructive",
};

/** `b`'s stats when the element survives into `b` (common or bOnly); `a`'s otherwise. */
function representative<Stats>(entry: DiffEntry<Stats>): Stats {
  return (entry.b ?? entry.a) as Stats;
}

/**
 * The ONE `ProcessGraph` a superimposed `ProcessMap` renders: every activity/transition
 * either side ever saw, painted with whichever side's stats are the "current" reading (`b`
 * when present, `a` otherwise). `startActivities`/`endActivities` are recomputed from the
 * represented activities themselves, so they can never disagree with what `activities`
 * above actually carries. `totals` prefers `b`'s (the "current" period) and falls back to
 * `a`'s only when `b` measured nothing at all (e.g. a `b` side still loading).
 */
export function diffToProcessGraph(diff: ProcessGraphDiff): ProcessGraph {
  const activities: ActivityStats[] = diff.activities.map(representative);
  const transitions: TransitionStats[] = diff.transitions.map(representative);
  const totals =
    diff.totals.b.cases > 0 || diff.totals.b.events > 0 ? diff.totals.b : diff.totals.a;
  return {
    activities,
    transitions,
    startActivities: Object.fromEntries(
      activities
        .filter((activity) => activity.isStart)
        .map((activity) => [activity.id, activity.cases]),
    ),
    endActivities: Object.fromEntries(
      activities
        .filter((activity) => activity.isEnd)
        .map((activity) => [activity.id, activity.cases]),
    ),
    totals,
  };
}

/** Diff state per activity id, straight off {@link ProcessGraphDiff.activities}. */
export function diffStateByActivity(diff: ProcessGraphDiff): ReadonlyMap<string, DiffState> {
  return new Map(diff.activities.map((entry) => [entry.id, entry.state]));
}

/**
 * A synthetic `ActivityColorScale` that paints every activity by its DIFF STATE rather
 * than its identity. `colorFor` is the only method `ProcessMap` itself calls (see
 * `map-model.ts`'s `buildProcessMapModel`); `codeFor`/`labelFor`/`legend` exist only to
 * satisfy the shared interface.
 */
export function diffColorScale(diff: ProcessGraphDiff): ActivityColorScale {
  const states = diffStateByActivity(diff);
  const colorFor = (activityId: string): ActivityColor => ({
    token: DIFF_STATE_TOKEN[states.get(activityId) ?? "common"],
  });
  const legend: ActivityColorLegendEntry[] = diff.activities.map((entry) => ({
    activityId: entry.id,
    label: entry.id,
    code: entry.id.slice(0, 2).toUpperCase(),
    ...colorFor(entry.id),
  }));
  return {
    colorFor,
    codeFor: (activityId) => activityId.slice(0, 2).toUpperCase(),
    labelFor: (activityId) => activityId,
    legend,
  };
}
