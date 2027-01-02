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
  isCalendarDay,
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

/** The first moment of a local `day` on the chart's clock: in its `timeZone`, else the reader's. */
function dayStart(day: Date, timeZone: string | undefined): number {
  if (!timeZone) return day.getTime();
  const wanted = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const shifted = (time: number) => wanted - (wallClock(time, timeZone) - time);
  // Twice: the clocks may change between UTC midnight and the zone's. Where they skip
  // midnight the second step lands on the day before, and the first was right.
  const once = shifted(wanted);
  const twice = shifted(once);
  return wallClock(twice, timeZone) < wanted ? once : twice;
}

function startsDay(time: number, timeZone: string | undefined): boolean {
  if (!timeZone) return !hasTimeOfDay(time);
  const wall = new Date(wallClock(time, timeZone));
  const day = new Date(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
  return dayStart(day, timeZone) === time;
}

/** How a chart reads the dates of a stored window. */
export interface ViewDates {
  /** Every x value of the data is a day without a time. */
  dateOnly?: boolean;
  /** The time zone the chart prints in, when it has one. */
  timeZone?: string;
}

/** How the edge of a time window starts: with its year. */
export const ISO_DATE_START = /^\d{4}(-|$)/;

/** Whether `text` is a date a window can start or end at; `2026-02-30` is none. */
export function isViewDate(text: unknown): text is string {
  if (typeof text !== "string" || !ISO_DATE_START.test(text)) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(text) && !isCalendarDay(text.slice(0, 10))) return false;
  return !isInvalidDate(parseDateValue(text));
}

/** The moment `text` stands for as the start of a window. */
function startTime(text: string, { timeZone }: ViewDates): number {
  const day = parseDateValue(text);
  return isDateOnly(text) ? dayStart(day, timeZone) : day.getTime();
}

/**
 * The moment `text` stands for as the end of a window. A date without a time is included in
 * full: it ends with the last moment of the day, month or year it names, or at the last day it
 * names where the data has whole days only.
 */
function endTime(text: string, { dateOnly, timeZone }: ViewDates): number {
  const day = parseDateValue(text);
  if (!isDateOnly(text)) return day.getTime();
  const [year, month] = [day.getFullYear(), day.getMonth()];
  const next = new Date(day);
  if (text.length === 4) next.setFullYear(year + 1, 0, 1);
  else if (text.length === 7) next.setFullYear(year, month + 1, 1);
  else next.setDate(day.getDate() + 1);
  if (dateOnly) return next.setDate(next.getDate() - 1);
  next.setHours(0, 0, 0, 0);
  return dayStart(next, timeZone) - 1;
}

/** A time window read, with the text of each edge; `null` when an edge is no date. */
function readTimeWindow(
  { from, to }: { from: string; to: string },
  dates: ViewDates,
): { start: number; end: number; from: string; to: string; reversed: boolean } | null {
  if (!isViewDate(from) || !isViewDate(to)) return null;
  const reversed = startTime(from, dates) > endTime(to, dates);
  const [first, last] = reversed ? [to, from] : [from, to];
  return {
    start: startTime(first, dates),
    end: endTime(last, dates),
    from: first,
    to: last,
    reversed,
  };
}

/** Whether the edges of `window` are the wrong way round; the chart swaps them. */
export function isReversed(window: ChartSpecWindow, dates: ViewDates): boolean {
  return window.kind === "index"
    ? window.start > window.end
    : readTimeWindow(window, dates)?.reversed === true;
}

/** A stored window as the charts take it; `null` when there is none or it cannot be read. */
export function toNavigatorWindow(
  window: ChartSpecWindow | undefined,
  dates: ViewDates = {},
): NavigatorWindow | null {
  if (window?.kind === "time") {
    const read = readTimeWindow(window, dates);
    return read && { kind: "time", start: new Date(read.start), end: new Date(read.end) };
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
 * to the nearest day and is written as one, so it means that day in every time zone. An edge
 * that is where one of the `known` windows has it keeps the text it has there.
 */
export function toSpecWindow(
  window: NavigatorWindow,
  dates: ViewDates,
  known: readonly (ChartSpecWindow | undefined)[],
): ChartSpecWindow {
  if (window.kind === "index") return { kind: "index", start: window.start, end: window.end };
  const texts = known.flatMap((stored) =>
    stored?.kind === "time" ? (readTimeWindow(stored, dates) ?? []) : [],
  );
  // Zooming in and out again rounds: one millisecond off is the same edge.
  const same = (time: number, date: Date) => Math.abs(time - date.getTime()) <= 1;
  const edge = (date: Date, text: string | undefined, wholeDay: boolean) =>
    text ?? (wholeDay ? toLocalIsoDay(date.getTime() + HALF_DAY_MS) : new Date(date).toISOString());
  const knownFrom = texts.find((read) => same(read.start, window.start))?.from;
  const knownTo = texts.find((read) => same(read.end, window.end))?.to;
  const write = (wholeDay: boolean) => ({
    kind: "time" as const,
    from: edge(window.start, knownFrom, wholeDay),
    to: edge(window.end, knownTo, wholeDay),
  });
  const days = write(dates.dateOnly === true);
  // Two edges that round to one day would hold a single point.
  return dates.dateOnly && days.from === days.to ? write(false) : days;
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
  window: NavigatorWindow | null,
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
  if (!window || rows.length === 0) return null;
  const { x } = spec;
  const print = (time: number, asDay: boolean, options = dateOptions) =>
    getDateFormat(
      locale,
      {
        year: "numeric",
        month: "short",
        day: "numeric",
        ...(asDay ? {} : { hour: "numeric", minute: "2-digit" }),
      },
      options,
    ).format(time);

  if (xAxisIsTime(type, x, rows)) {
    const times = rows.map((row) => parseDateValue(row[x]).getTime());
    if (!times.every(Number.isFinite)) return null;
    const timeZone = dateOptions?.timeZone;
    const isTimed = times.some((time) => !startsDay(time, timeZone));
    const dates = (span: NumericWindow, asked = span): ViewRange => {
      const sameDay = (a: number, b: number) => print(a, true) === print(b, true);
      // An edge is a whole day when it takes in all of that day; cut to data that begins or
      // ends inside the day asked for, it is still that day. An end AT midnight takes in none
      // of its day, so it says the time.
      const startsWhole =
        startsDay(span.start, timeZone) ||
        (startsDay(asked.start, timeZone) && sameDay(span.start, asked.start));
      const endsWhole =
        startsDay(span.end + 1, timeZone) ||
        (!isTimed && startsDay(span.end, timeZone)) ||
        (startsDay(asked.end + 1, timeZone) && sameDay(span.end, asked.end));
      return { start: print(span.start, startsWhole), end: print(span.end, endsWhole) };
    };
    if (window.kind === "index") {
      const span = windowInExtent(window, [0, rows.length]);
      return span && dates(indexWindowToTimeWindow(span, times));
    }
    // A forecast draws past the last row.
    const last = spec.analytics?.length ? Number.POSITIVE_INFINITY : (times.at(-1) as number);
    const asked = toNumericWindow(window);
    const span = windowInExtent(asked, [times[0] as number, last]);
    return span && dates(span, asked);
  }

  if (window.kind !== "index") return null;
  const drawn = VIEW_BAR_TYPES.has(type) ? drawnBarRows(spec, seriesKeys, rows) : rows;
  const span = windowInExtent(window, [0, drawn.length]);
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
    return print(day, true, { ...dateOptions, timeZone: undefined });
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
