/**
 * #678 / #694: a stored window of whole days means the same days wherever it is read. Each zone
 * gets its own copy of the module: the `Intl` formatters it caches keep the zone they were made
 * in.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChartSpec, ChartSpecWindow } from "./chart-spec";
import type * as ChartSpecViewModule from "./chart-spec-view";

const startZone = process.env.TZ;
afterAll(() => {
  process.env.TZ = startZone;
});

const HOUR = 3_600_000;
const WINDOW: ChartSpecWindow = { kind: "time", from: "2026-03-05", to: "2026-03-20" };
const rows = Array.from({ length: 31 }, (_, i) => ({
  on: `2026-03-${String(i + 1).padStart(2, "0")}`,
  v: i,
}));
const spec: ChartSpec = { type: "line", x: "on", series: ["v"], data: rows };

// Both sides of midnight UTC, and a clock change on 8 March inside the window.
describe.each(["UTC", "America/Los_Angeles", "Pacific/Auckland", "Pacific/Kiritimati"])(
  "in %s",
  (zone) => {
    let kit: typeof ChartSpecViewModule;
    beforeEach(async () => {
      process.env.TZ = zone;
      vi.resetModules();
      kit = await import("./chart-spec-view");
    });

    it("a date without a time is that day, in the chart and in the text", () => {
      const window = kit.toNavigatorWindow(WINDOW, { dateOnly: true });
      if (window?.kind !== "time") throw new Error("not a time window");
      expect([window.start.getDate(), window.start.getHours()]).toEqual([5, 0]);
      expect([window.end.getDate(), window.end.getHours()]).toEqual([20, 0]);
      const input = { type: "line", spec, seriesKeys: ["v"], rows, locale: "en-US" } as const;
      expect(kit.describeViewRange(window, input)).toEqual({
        start: "Mar 5, 2026",
        end: "Mar 20, 2026",
      });
    });

    it("goes out as the nearest day, and comes back as the same text", () => {
      const window = kit.toNavigatorWindow(WINDOW, { dateOnly: true });
      if (window?.kind !== "time") throw new Error("not a time window");
      expect(kit.toSpecWindow(window, { dateOnly: true }, [])).toEqual(WINDOW);
      const near = {
        kind: "time" as const,
        start: new Date(window.start.getTime() - 9 * HOUR),
        end: new Date(window.end.getTime() + 9 * HOUR),
      };
      expect(kit.toSpecWindow(near, { dateOnly: true }, [])).toEqual(WINDOW);
    });

    // #676: 8 March is the day the clocks change in New York.
    it.each([
      ["America/New_York", "2026-03-08", "2026-03-08T05:00:00.000Z"],
      ["America/New_York", "2026-03-09", "2026-03-09T04:00:00.000Z"],
      ["Asia/Kolkata", "2026-03-08", "2026-03-07T18:30:00.000Z"],
    ])("in a chart that prints %s, %s starts at midnight there", (timeZone, day, instant) => {
      const stored: ChartSpecWindow = { kind: "time", from: day, to: "2026-03-20" };
      const window = kit.toNavigatorWindow(stored, { timeZone });
      if (window?.kind !== "time") throw new Error("not a time window");
      expect(window.start.toISOString()).toBe(instant);
      expect(kit.toSpecWindow(window, { timeZone }, [stored])).toEqual(stored);
    });

    it("data with a time of day goes out as instants, two edges on one day too", () => {
      const start = new Date("2026-03-05T06:00:00.000Z");
      const end = new Date("2026-03-05T07:00:00.000Z");
      const instants = { kind: "time", from: start.toISOString(), to: end.toISOString() };
      for (const dateOnly of [true, false]) {
        expect(kit.toSpecWindow({ kind: "time", start, end }, { dateOnly }, [])).toEqual(instants);
      }
    });

    const read = (from: string, to: string, how = {}) => {
      const window = kit.toNavigatorWindow({ kind: "time", from, to }, how);
      if (window?.kind !== "time") throw new Error("not a time window");
      return window;
    };
    const lastMoment = (y: number, m: number, d: number) => new Date(y, m, d + 1).getTime() - 1;

    // 10 March 2024 has 23 hours in Los Angeles.
    it.each<[string, string, [number, number, number], [number, number, number]]>([
      ["2024-03-03", "2024-03-05", [2024, 2, 3], [2024, 2, 5]],
      ["2024-03-10", "2024-03-10", [2024, 2, 10], [2024, 2, 10]],
      ["2024-01", "2024-02", [2024, 0, 1], [2024, 1, 29]],
      ["2024", "2024", [2024, 0, 1], [2024, 11, 31]],
      // Reversed edges swap their names, so the later day is still whole.
      ["2024-03-05", "2024-03-03", [2024, 2, 3], [2024, 2, 5]],
      // Not reversed: the rest of that month.
      ["2024-03-15", "2024-03", [2024, 2, 15], [2024, 2, 31]],
    ])("%s to %s holds all of the last day, month or year", (from, to, first, last) => {
      const window = read(from, to);
      expect(window.start).toEqual(new Date(...first));
      expect(window.end.getTime()).toBe(lastMoment(...last));
      // Data of whole days ends at the last day named.
      expect(read(from, to, { dateOnly: true }).end).toEqual(new Date(...last));
    });

    it("an end with a time is that moment", () => {
      expect(read("2024-03-03", "2024-03-05T00:00:00Z").end.toISOString()).toBe(
        "2024-03-05T00:00:00.000Z",
      );
    });

    it.each([
      ["America/Los_Angeles", "2024-03-10T08:00:00.000Z", "2024-03-11T06:59:59.999Z"],
      ["Pacific/Auckland", "2024-03-09T11:00:00.000Z", "2024-03-10T10:59:59.999Z"],
    ])("a day in a chart that prints %s is the whole day there", (timeZone, start, end) => {
      const window = read("2024-03-10", "2024-03-10", { timeZone });
      expect([window.start.toISOString(), window.end.toISOString()]).toEqual([start, end]);
    });

    it("each edge keeps its own text, also one that comes back", () => {
      const stored = { kind: "time", from: "2024-03-05", to: "2024-03-05" } as const;
      const window = read(stored.from, stored.to);
      expect(kit.toSpecWindow(window, {}, [stored])).toEqual(stored);
      const zoomed = { ...window, start: new Date(window.start.getTime() + 5 * HOUR) };
      const report = kit.toSpecWindow(zoomed, {}, [stored]);
      expect(report).toEqual({ ...stored, from: zoomed.start.toISOString() });
      expect(kit.toSpecWindow(window, {}, [report, stored])).toEqual(stored);
      // The end of a day is not the start of it.
      const atStart = { kind: "time" as const, start: new Date(0), end: window.start };
      expect(kit.toSpecWindow(atStart, {}, [stored])).toMatchObject({
        to: window.start.toISOString(),
      });
    });

    it("names an end by its day, and an end at midnight by its time", () => {
      const hours = Array.from({ length: 200 }, (_, i) => ({
        on: new Date(2024, 2, 1, i).toISOString(),
        v: i,
      }));
      const text = (from: string, to: string) =>
        kit.describeViewRange(read(from, to), {
          type: "line",
          spec: { ...spec, data: hours },
          seriesKeys: ["v"],
          rows: hours,
          locale: "en-US",
        });
      expect(text("2024-03-03", "2024-03-05")).toEqual({
        start: "Mar 3, 2024",
        end: "Mar 5, 2024",
      });
      expect(text("2024-03-05", "2024-03-05")).toEqual({
        start: "Mar 5, 2024",
        end: "Mar 5, 2024",
      });
      const midnight = new Date(2024, 2, 5).toISOString();
      expect(text("2024-03-03", midnight)?.end).toMatch(/^Mar 5, 2024, 12:00\sAM$/);
      // Cut to the data inside the day that was asked for, it is still that day.
      const last = new Date(2024, 2, 1, 199);
      const lastDay = `2024-03-0${last.getDate()}`;
      expect(text("2024-03-03", lastDay)?.end).toBe(`Mar ${last.getDate()}, 2024`);
    });
  },
);
