/**
 * validate-chart-spec-view.ts — checks `ChartSpec.view` (#678) for `validateChartSpec`.
 *
 * A window that cannot be read is refused. One that reads well but shows nothing is a warning:
 * `AutoChart` then draws the whole chart. The highlight inside the view is checked by the same
 * code as `ChartSpec.highlight`.
 */

import type { SpecIssue } from "@elabs-ai/components-ui/definition";
import { sharedDateOptions } from "../charts/chart-locale-tag";
import { splitFacetRows } from "../multiples/facet-layout";
import { dateOnlyX, isInvalidDate, parseDateValue } from "../charts/chart-x-value-utils";
import type { AnyChartType, ChartSpec, ChartSpecWindow, ChartType } from "./chart-spec";
import { isFacetApplied } from "./chart-spec-facet";
import { HIGHLIGHT_TYPES } from "./chart-spec-highlight";
import { describeViewRange, toNavigatorWindow, VIEW_TYPES, xAxisIsTime } from "./chart-spec-view";

const WINDOW_FIELDS = { time: ["from", "to"], index: ["start", "end"] } as const;

/** How the edge of a time window starts: with its year. Whether the day exists is read later. */
export const ISO_DATE_START = /^\d{4}(-|$)/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const error = (path: string, code: string, message: string): SpecIssue => ({ path, code, message });
const warning = (path: string, code: string, message: string): SpecIssue => ({
  ...error(path, code, message),
  severity: "warning",
});

/** The first defect in the SHAPE of `view` and its window. */
export function malformedView(view: unknown): SpecIssue | null {
  if (view === undefined) return null;
  if (!isObject(view)) {
    return error("view", "wrong-type", `"view" must be an object: { window?, highlight? }`);
  }
  const { window } = view;
  if (window === undefined) return null;
  if (!isObject(window)) {
    return error(
      "view.window",
      "wrong-type",
      `"view.window" must be { kind: "time", from, to } or { kind: "index", start, end }`,
    );
  }
  const { kind } = window;
  if (kind !== "time" && kind !== "index") {
    return error(
      "view.window.kind",
      "invalid-value",
      `"view.window.kind" must be time | index — got ${JSON.stringify(kind)}`,
    );
  }
  for (const field of WINDOW_FIELDS[kind]) {
    const value = window[field];
    const ok =
      kind === "index"
        ? Number.isInteger(value)
        : typeof value === "string" &&
          ISO_DATE_START.test(value) &&
          !isInvalidDate(parseDateValue(value));
    if (!ok) {
      return error(
        `view.window.${field}`,
        "invalid-value",
        `"view.window.${field}" must be ${kind === "index" ? "a whole row number" : 'an ISO date such as "2026-07-01"'} — got ${JSON.stringify(value)}`,
      );
    }
  }
  return null;
}

/** A well-formed `view` that has no effect, or another one than it says. */
export function viewWarnings(
  s: ChartSpec,
  type: ChartType,
  seriesKeys: readonly string[],
  rows: Record<string, unknown>[],
): SpecIssue[] {
  const { view } = s;
  if (!view) return [];
  const out: SpecIssue[] = [];
  const unknown = (path: string, fields: object, known: readonly string[]) => {
    for (const key of Object.keys(fields)) {
      if (known.includes(key)) continue;
      const names = known.map((name) => `"${name}"`).join(", ");
      out.push(
        warning(`${path}.${key}`, "unknown-field", `"${path}" has no "${key}": it reads ${names}`),
      );
    }
  };
  unknown("view", view, ["window", "highlight"]);
  const { window } = view;
  if (!window) return out;
  if (!VIEW_TYPES.has(type)) {
    const types = [...VIEW_TYPES].join("/");
    const message = `"view.window" is honoured by a ${types} spec only — a "${type}" ignores it`;
    return [...out, warning("view.window", "not-applicable", message)];
  }
  unknown("view.window", window, ["kind", ...WINDOW_FIELDS[window.kind]]);
  if (rows.length === 0) return out;
  // Every panel of a facet has its own rows; the window is fine when it fits one of them.
  const by = isFacetApplied(s.facet, type) ? s.facet.by : undefined;
  const charts = typeof by === "string" ? splitFacetRows(rows, by).map((g) => g.rows) : [rows];
  const misfits = charts.map((own) => windowMisfit(window, s, type, seriesKeys, own));
  const misfit = misfits.every(Boolean) ? misfits[0] : null;
  return misfit ? [...out, misfit] : out;
}

function windowMisfit(
  window: ChartSpecWindow,
  spec: ChartSpec,
  type: ChartType,
  seriesKeys: readonly string[],
  rows: Record<string, unknown>[],
): SpecIssue | null {
  if (window.kind === "time" && !xAxisIsTime(type, spec.x, rows)) {
    return warning(
      "view.window.kind",
      "not-applicable",
      `"${spec.x}" is not a time axis here, so a "time" window is ignored: use { kind: "index", start, end }`,
    );
  }
  // As the chart does: a day without a time has no time zone.
  const dateOptions =
    dateOnlyX(spec.data, spec.x) === "none" ? sharedDateOptions(spec.dateFormat) : undefined;
  const numeric = toNavigatorWindow(window, dateOptions?.timeZone);
  if (!numeric) return null;
  const [start, end] = [Number(numeric.start), Number(numeric.end)];
  if (start === end) {
    return warning("view.window", "empty", `"view.window" is empty, so the whole chart is shown`);
  }
  if (!describeViewRange(window, { type, spec, seriesKeys, rows, locale: "en", dateOptions })) {
    return warning(
      "view.window",
      "outside-data",
      `"view.window" holds none of the data, so the whole chart is shown`,
    );
  }
  return start > end
    ? warning(
        "view.window",
        "reversed",
        `"view.window" ends before it starts; the chart reads it the other way round`,
      )
    : null;
}

/** The one warning for a type that has neither a window nor a highlight. */
export function viewNotApplicable(type: AnyChartType): SpecIssue {
  const types = [...new Set([...VIEW_TYPES, ...HIGHLIGHT_TYPES])].join("/");
  return warning(
    "view",
    "not-applicable",
    `"view" is honoured by a ${types} spec only — a "${type}" ignores it`,
  );
}
