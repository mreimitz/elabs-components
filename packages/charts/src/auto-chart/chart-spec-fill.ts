/**
 * chart-spec-fill.ts — reads `ChartSpec.fillBetween` (#680).
 *
 * Decides which shadings a chart, or one facet panel, really draws; `AreaBand` draws them.
 *
 * Pure: no React. The validator reads the applicability set too.
 */

import {
  type ChartTone,
  isChartTone,
  isNegativeTone,
  resolveChartTone,
} from "../charts/chart-tone";
import type { SeriesFillStyle } from "../charts/series-pattern";
import type { ChartSpec, ChartType } from "./chart-spec";

/** Chart types that shade between a series and a target. A stacked `area` does not. */
export const FILL_BETWEEN_TYPES: ReadonlySet<ChartType> = new Set(["line", "area"]);

/** The tones of the two sides when an entry names none. */
export const DEFAULT_FILL_TONES = {
  above: "positive",
  below: "negative",
} as const satisfies Record<string, ChartTone>;

/** One shading a chart draws. */
export interface SpecFill {
  /** Names the pair; a spec that shades the same pair twice draws the first entry. */
  id: string;
  seriesKey: string;
  seriesLabel: string;
  /** The other edge: a fixed value, or a second series. */
  target: { value: number; label?: string } | { seriesKey: string; label: string };
  above: { color: string; style: SeriesFillStyle };
  below: { color: string; style: SeriesFillStyle };
  /** `false` when the samples leave nothing to shade: one point, or all of them on the target. */
  hasArea: boolean;
}

const toneOf = (value: unknown, fallback: ChartTone): ChartTone =>
  isChartTone(value) ? value : fallback;

/**
 * The series a moving average stands in for (`analytics: [{ kind: "window", replace: true }]`).
 * They are not drawn, so there is nothing to shade. Without `of` the average reads the first
 * series of its chart, which in a panel per series is every one.
 */
export function replacedSeriesKeys(spec: ChartSpec, seriesKeys: readonly string[]): Set<string> {
  const analytics: unknown = spec.analytics;
  const replaced = new Set<string>();
  if (!Array.isArray(analytics)) return replaced;
  const isPanelPerSeries = typeof spec.facet?.by === "object";
  for (const analytic of analytics) {
    if (analytic?.kind !== "window" || analytic.replace !== true) continue;
    const isNamed = Boolean(analytic.of) && analytic.of !== "all";
    const keys = isNamed ? [analytic.of] : isPanelPerSeries ? seriesKeys : seriesKeys.slice(0, 1);
    for (const key of keys) replaced.add(key);
  }
  return replaced;
}

/** Do the samples of the two edges enclose anything? */
function enclosesArea(
  rows: readonly Record<string, unknown>[],
  seriesKey: string,
  target: SpecFill["target"],
  nulls: ChartSpec["nulls"],
): boolean {
  const offsets = rows.map((row) => {
    const high = row?.[seriesKey];
    const low = "value" in target ? target.value : row?.[target.seriesKey];
    return typeof high === "number" && typeof low === "number" ? high - low : undefined;
  });
  // Only a gap keeps two samples apart; the other modes draw across a missing one.
  const isGap = (nulls ?? "gap") === "gap";
  const samples = isGap ? offsets : offsets.filter((offset) => offset !== undefined);
  if (!isGap && samples.length < offsets.length) return offsets.length > 1;
  return samples.some((offset, i) => {
    const next = samples[i + 1];
    return offset !== undefined && next !== undefined && (offset !== 0 || next !== 0);
  });
}

/**
 * The entries of `fillBetween` this chart draws. An entry that is malformed, that names a
 * series the chart does not draw (or that a moving average replaces), or whose target the axis cannot show draws nothing — the
 * validator says so.
 */
export function resolveSpecFills(
  spec: ChartSpec,
  type: ChartType,
  /** The series this chart (or panel) draws. */
  series: readonly { key: string; label: string }[],
  rows: readonly Record<string, unknown>[],
): SpecFill[] {
  const entries: unknown = spec.fillBetween;
  if (!Array.isArray(entries) || !FILL_BETWEEN_TYPES.has(type)) return [];
  if (type === "area" && spec.stacked) return [];
  const labelOf = new Map(series.map(({ key, label }) => [key, label]));
  const replaced = replacedSeriesKeys(
    spec,
    series.map(({ key }) => key),
  );
  const isDrawn = (key: string) =>
    !replaced.has(key) &&
    rows.some((row) => typeof row?.[key] === "number" && Number.isFinite(row[key]));

  const drawn = new Set<string>();
  return entries.flatMap((entry): SpecFill[] => {
    if (typeof entry !== "object" || entry === null) return [];
    const { series: seriesKey, to, above, below, label } = entry as Record<string, unknown>;
    if (typeof seriesKey !== "string" || !isDrawn(seriesKey)) return [];
    const seriesLabel = labelOf.get(seriesKey);
    if (seriesLabel === undefined) return [];

    const ownLabel = typeof label === "string" && label !== "" ? label : undefined;
    let target: SpecFill["target"];
    if (typeof to === "number") {
      if (!Number.isFinite(to) || (to <= 0 && spec.axes?.y?.scale === "log")) return [];
      target = { value: to, label: ownLabel };
    } else {
      const otherKey = (to as { series?: unknown } | null | undefined)?.series;
      if (typeof otherKey !== "string" || otherKey === seriesKey || !isDrawn(otherKey)) return [];
      const otherLabel = labelOf.get(otherKey);
      if (otherLabel === undefined) return [];
      target = { seriesKey: otherKey, label: ownLabel ?? otherLabel };
    }

    const id = `${seriesKey}→${"value" in target ? target.value : `series:${target.seriesKey}`}`;
    if (drawn.has(id)) return [];
    drawn.add(id);

    const aboveTone = toneOf(above, DEFAULT_FILL_TONES.above);
    const belowTone = toneOf(below, DEFAULT_FILL_TONES.below);
    // Exactly one side is hatched, so the two read apart without colour (WCAG 1.4.1): the one
    // that is the loss, else the lower one.
    const hatchAbove = isNegativeTone(aboveTone) && !isNegativeTone(belowTone);
    return [
      {
        id,
        seriesKey,
        seriesLabel,
        target,
        above: { color: resolveChartTone(aboveTone), style: hatchAbove ? "hatch" : "solid" },
        below: { color: resolveChartTone(belowTone), style: hatchAbove ? "solid" : "hatch" },
        hasArea: enclosesArea(rows, seriesKey, target, spec.nulls),
      },
    ];
  });
}

/** Every fixed target, by the series that is shaded to it: what a shared facet axis must hold. */
export function fillTargetsBySeries(fills: readonly SpecFill[]): Record<string, number[]> {
  const targets: Record<string, number[]> = {};
  for (const { seriesKey, target } of fills) {
    if ("value" in target) (targets[seriesKey] ??= []).push(target.value);
  }
  return targets;
}
