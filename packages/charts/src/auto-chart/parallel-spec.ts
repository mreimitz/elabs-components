/**
 * parallel-spec.ts — what is wrong with a `"parallel"` spec (#681).
 *
 * `validateChartSpec` and `AutoChart` both ask {@link parallelSpecIssue}, so
 * the validator never refuses a spec the chart draws, or the other way round.
 *
 * Pure: no React, no chart engine (`../test/contract.ts` depends on that).
 */
import type { SpecIssue } from "@elabs-ai/components-ui/definition";

import {
  dimensionValue,
  PARALLEL_COORDINATES_MAX_DIMENSIONS as MAX_AXES,
  PARALLEL_COORDINATES_MIN_DIMENSIONS as MIN_AXES,
} from "../charts/parallel-coordinates/dimension-value";
import type { ChartSpec } from "./chart-spec";

/** The problem that stops a parallel spec from being drawn, or `null`. */
export function parallelSpecIssue(spec: ChartSpec): SpecIssue | null {
  // Any JSON may name the type: a spec with a `hierarchy` can have no `series` at all.
  const count = Array.isArray(spec.series) ? spec.series.length : 0;
  if (count >= MIN_AXES) return null;
  return {
    path: "series",
    code: "too-few-series",
    message: `a "parallel" spec needs at least ${MIN_AXES} series — got ${count}`,
  };
}

/** What a parallel spec draws less of than its author may expect: axes, lines, whole rows. */
export function parallelSpecWarnings(spec: ChartSpec): SpecIssue[] {
  const warnings: SpecIssue[] = [];
  const warn = (path: string, code: string, message: string) =>
    warnings.push({ path, code, message, severity: "warning" });

  if (spec.series.length > MAX_AXES) {
    warn(
      "series",
      "too-many-series",
      `a "parallel" spec draws its first ${MAX_AXES} series — got ${spec.series.length}`,
    );
  }

  const keys = spec.series
    .slice(0, MAX_AXES)
    .map((entry) => (typeof entry === "string" ? entry : entry.key));
  let broken = 0;
  let blank = 0;
  let first = "";
  for (const [i, row] of (spec.data ?? []).entries()) {
    const missing = keys.filter((key) => dimensionValue(row?.[key]) === undefined);
    if (missing.length === 0) continue;
    if (missing.length === keys.length) blank += 1;
    else {
      broken += 1;
      first ||= `data[${i}].${missing[0]}`;
    }
  }
  const total = spec.data?.length ?? 0;
  if (broken > 0) {
    warn(
      "data",
      "missing-value",
      `${broken} of ${total} rows have no number on some axis (first: ${first}) — their line breaks there`,
    );
  }
  if (blank > 0) {
    warn(
      "data",
      "row-not-drawn",
      `${blank} of ${total} rows have no number on any axis and are not drawn`,
    );
  }
  return warnings;
}
