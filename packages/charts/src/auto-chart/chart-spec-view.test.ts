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
describe.each(["UTC", "America/Los_Angeles", "Pacific/Kiritimati"])("in %s", (zone) => {
  let kit: typeof ChartSpecViewModule;
  beforeEach(async () => {
    process.env.TZ = zone;
    vi.resetModules();
    kit = await import("./chart-spec-view");
  });

  it("a date without a time is that day, in the chart and in the text", () => {
    const window = kit.toNavigatorWindow(WINDOW);
    if (window?.kind !== "time") throw new Error("not a time window");
    expect([window.start.getDate(), window.start.getHours()]).toEqual([5, 0]);
    expect([window.end.getDate(), window.end.getHours()]).toEqual([20, 0]);
    const input = { type: "line", spec, seriesKeys: ["v"], rows, locale: "en-US" } as const;
    expect(kit.describeViewRange(WINDOW, input)).toEqual({
      start: "Mar 5, 2026",
      end: "Mar 20, 2026",
    });
  });

  it("goes out as the nearest day, and comes back as the same text", () => {
    const window = kit.toNavigatorWindow(WINDOW);
    if (window?.kind !== "time") throw new Error("not a time window");
    expect(kit.toSpecWindow(window, true, undefined)).toEqual(WINDOW);
    const near = {
      kind: "time" as const,
      start: new Date(window.start.getTime() - 9 * HOUR),
      end: new Date(window.end.getTime() + 9 * HOUR),
    };
    expect(kit.toSpecWindow(near, true, undefined)).toEqual(WINDOW);
  });

  // #676: 8 March is the day the clocks change in New York.
  it.each([
    ["America/New_York", "2026-03-08", "2026-03-08T05:00:00.000Z"],
    ["America/New_York", "2026-03-09", "2026-03-09T04:00:00.000Z"],
    ["Asia/Kolkata", "2026-03-08", "2026-03-07T18:30:00.000Z"],
  ])("in a chart that prints %s, %s starts at midnight there", (timeZone, day, instant) => {
    const stored: ChartSpecWindow = { kind: "time", from: day, to: "2026-03-20" };
    const window = kit.toNavigatorWindow(stored, timeZone);
    if (window?.kind !== "time") throw new Error("not a time window");
    expect(window.start.toISOString()).toBe(instant);
    expect(kit.toSpecWindow(window, false, stored, timeZone)).toEqual(stored);
  });

  it("data with a time of day goes out as instants, two edges on one day too", () => {
    const start = new Date("2026-03-05T06:00:00.000Z");
    const end = new Date("2026-03-05T07:00:00.000Z");
    const instants = { kind: "time", from: start.toISOString(), to: end.toISOString() };
    for (const dateOnly of [true, false]) {
      expect(kit.toSpecWindow({ kind: "time", start, end }, dateOnly, undefined)).toEqual(instants);
    }
  });
});
