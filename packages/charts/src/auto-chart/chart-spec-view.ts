/**
 * chart-spec-view.ts — reads and writes `ChartSpec.view` (#678).
 *
 * The stored window is plain JSON; the charts take a `NavigatorWindow`. This module converts
 * between the two and names the range a window shows. Pure: no React. `use-chart-spec-view.ts`
 * holds the state.
 */

import { arrangeBarGroups, isBarGroupHeaderRow } from "../charts/bar-group-rows";
import { type BarSort, orderBarRows } from "../charts/bar-stacking";
import type { ChartDateOptions } from "../charts/chart-locale-tag";
import {
  hasTimeOfDay,
  isDateOnly,
  isInvalidDate,
  parseDateValue,
  toLocalIsoDay,
} from "../charts/chart-x-value-utils";
import { getDateFormat } from "../charts/intl-cache";
import {
  indexWindowToTimeWindow,
  type NumericWindow,
  toNumericWindow,
  windowInExtent,
} from "../charts/navigator/navigator-window";
import type { NavigatorWindow } from "../charts/navigator/types";
import { resolveXScaleType } from "../charts/x-scale-mode";
import type { ChartSpec, ChartSpecWindow, ChartType } from "./chart-spec";

/** Chart types whose x axis can show a part of the data. */
export const VIEW_TYPES: ReadonlySet<ChartType> = new Set([
  "line",
  "area",
  "stream",
  "bar",
  "diverging-bar",
  "dual-axis",
]);

/** The view types drawn as bars over categories: they take a window of rows only. */
const VIEW_BAR_TYPES: ReadonlySet<ChartType> = new Set(["bar", "diverging-bar"]);

const HALF_DAY_MS = 43_200_000;
const DAY_MS = 86_400_000;

/** The clock on the wall in `timeZone` at `time`, as if it were UTC. */
function wallClock(time: number, timeZone: string): number {
  const parts = getDateFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(time);
  const at = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(at("year"), at("month") - 1, at("day"), at("hour"), at("minute"), at("second"));
}

/**
 * The moment a stored edge stands for. A date without a time starts where the chart's days
 * start: at midnight in its `timeZone`, or the reader's own when it has none.
 */
function edgeDate(text: string, timeZone: string | undefined): Date {
  const local = parseDateValue(text);
  if (!timeZone || !isDateOnly(text) || isInvalidDate(local)) return local;
  const day = Date.UTC(local.getFullYear(), local.getMonth(), local.getDate());
  const shifted = (time: number) => day - (wallClock(time, timeZone) - time);
  // Twice: the clocks may change between UTC midnight and the zone's.
  return new Date(shifted(shifted(day)));
}

const startsDay = (time: number, timeZone: string | undefined) =>
  timeZone ? wallClock(time, timeZone) % DAY_MS === 0 : !hasTimeOfDay(time);

/** A stored window as the charts take it; `null` when there is none or it cannot be read. */
export function toNavigatorWindow(
  window: ChartSpecWindow | undefined,
  timeZone?: string,
): NavigatorWindow | null {
  if (window?.kind === "time") {
    if (typeof window.from !== "string" || typeof window.to !== "string") return null;
    const start = edgeDate(window.from, timeZone);
    const end = edgeDate(window.to, timeZone);
    return isInvalidDate(start) || isInvalidDate(end) ? null : { kind: "time", start, end };
  }
  if (window?.kind === "index" && Number.isFinite(window.start) && Number.isFinite(window.end)) {
    return { kind: "index", start: window.start, end: window.end };
  }
  return null;
}

/** Two stored windows are the same one exactly when their keys are equal. */
export function windowKey(window: ChartSpecWindow | null | undefined): string {
  if (window?.kind === "time") return `time|${window.from}|${window.to}`;
  if (window?.kind === "index") return `index|${window.start}|${window.end}`;
  return "";
}

/**
 * A window the reader moved to, ready to store. In data of whole days (`dateOnly`) an edge goes
 * to the nearest day and is written as one, so it means that day in every time zone. An edge of
 * `stored` the reader left alone keeps its text.
 */
export function toSpecWindow(
  window: NavigatorWindow,
  dateOnly: boolean,
  stored: ChartSpecWindow | undefined,
  timeZone?: string,
): ChartSpecWindow {
  if (window.kind === "index") return { kind: "index", start: window.start, end: window.end };
  const known = stored?.kind === "time" ? [stored.from, stored.to] : [];
  const edge = (date: Date, wholeDay: boolean) =>
    known.find((text) => edgeDate(text, timeZone).getTime() === date.getTime()) ??
    (wholeDay ? toLocalIsoDay(date.getTime() + HALF_DAY_MS) : date.toISOString());
  const from = edge(window.start, dateOnly);
  const to = edge(window.end, dateOnly);
  return from === to
    ? { kind: "time", from: edge(window.start, false), to: edge(window.end, false) }
    : { kind: "time", from, to };
}

/** Whether `type` draws `rows` on a time axis; otherwise a window counts rows. */
export function xAxisIsTime(type: ChartType, x: string, rows: Record<string, unknown>[]): boolean {
  return (
    !VIEW_BAR_TYPES.has(type) &&
    resolveXScaleType({ data: rows, xDataKey: x, xScaleType: undefined }).type === "time"
  );
}

/** What a window shows, by name. */
export interface ViewRange {
  start: string;
  end: string;
}

/**
 * The first and the last x value inside `window`, as text; `null` when the chart shows
 * everything because the window is unset or fits nothing. `rows` are one chart's rows (one
 * panel's, in a facet); they are put in the order a bar chart draws them.
 */
export function describeViewRange(
  window: ChartSpecWindow | undefined,
  {
    type,
    spec,
    seriesKeys,
    rows,
    locale,
    dateOptions,
  }: {
    type: ChartType;
    spec: ChartSpec;
    seriesKeys: readonly string[];
    rows: Record<string, unknown>[];
    locale: string;
    /** The time zone and calendar the chart prints in. */
    dateOptions?: ChartDateOptions;
  },
): ViewRange | null {
  const given = toNavigatorWindow(window, dateOptions?.timeZone);
  if (!given || rows.length === 0) return null;
  const { x } = spec;
  const dates = (span: NumericWindow, options = dateOptions): ViewRange => {
    const format = getDateFormat(
      locale,
      {
        year: "numeric",
        month: "short",
        day: "numeric",
        ...(startsDay(span.start, options?.timeZone) && startsDay(span.end, options?.timeZone)
          ? {}
          : { hour: "numeric", minute: "2-digit" }),
      },
      options,
    );
    return { start: format.format(span.start), end: format.format(span.end) };
  };

  if (xAxisIsTime(type, x, rows)) {
    const times = rows.map((row) => parseDateValue(row[x]).getTime());
    if (!times.every(Number.isFinite)) return null;
    if (given.kind === "index") {
      const span = windowInExtent(given, [0, rows.length]);
      return span && dates(indexWindowToTimeWindow(span, times));
    }
    // A forecast draws past the last row.
    const last = spec.analytics?.length ? Number.POSITIVE_INFINITY : (times.at(-1) as number);
    const span = windowInExtent(toNumericWindow(given), [times[0] as number, last]);
    return span && dates(span);
  }

  if (given.kind !== "index") return null;
  const drawn = VIEW_BAR_TYPES.has(type) ? drawnBarRows(spec, seriesKeys, rows) : rows;
  const span = windowInExtent(given, [0, drawn.length]);
  const named = span
    ? drawn
        .slice(Math.round(span.start), Math.round(span.end))
        .filter((row) => !isBarGroupHeaderRow(row))
    : [];
  if (named.length === 0) return null;
  const label = (row: Record<string, unknown> | undefined) => {
    const raw = row?.[x];
    if (!isDateOnly(raw) || raw.length < 10) return String(raw ?? "");
    const day = parseDateValue(raw).getTime();
    // A day named without a time is the same one everywhere.
    return dates({ start: day, end: day }, { ...dateOptions, timeZone: undefined }).start;
  };
  return { start: label(named[0]), end: label(named.at(-1)) };
}

/** The rows in the order `BarChart` draws them (its own `sort` and `groupBy` steps). */
function drawnBarRows(
  spec: ChartSpec,
  seriesKeys: readonly string[],
  rows: Record<string, unknown>[],
): Record<string, unknown>[] {
  const ordered = orderBarRows(rows, {
    sort: spec.sort as BarSort | undefined,
    keys: seriesKeys,
    stacked: Boolean(spec.stacked),
  }) as Record<string, unknown>[];
  return spec.groupBy
    ? arrangeBarGroups(ordered, spec.groupBy, spec.x, spec.orientation === "horizontal")
    : ordered;
}
