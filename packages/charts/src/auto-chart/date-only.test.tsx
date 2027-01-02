/**
 * #694: a date without a time is that calendar day in every time zone. Each zone gets its
 * own copy of the package, because the `Intl` formatters it caches keep the zone they were
 * made in.
 */
import { fireEvent, render, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ChartSpec } from "./chart-spec";

const MONTHS = ["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01"];
const line = (xs: string[], type: ChartSpec["type"] = "line"): ChartSpec => ({
  type,
  title: "Deliveries",
  x: "on",
  xType: type === "scatter" ? "time" : undefined,
  series: type === "candlestick" ? ["open", "high", "low", "close"] : ["v"],
  data: xs.map((on, i) => ({ on, v: i + 1, open: 2, high: 5, low: 1, close: 3 + (i % 2) })),
});

const SPECS: Record<string, ChartSpec> = {
  "line, first of the month": line(MONTHS),
  "line, months": line(["2026-07", "2026-08", "2026-09", "2026-10"]),
  "line, years": line(["2022", "2023", "2024", "2025", "2026"]),
  "area, three days": line(["2026-07-01", "2026-07-02", "2026-07-03"], "area"),
  // The clocks change on 8 March in Los Angeles; 24 hours after midnight is 01:00 there.
  "line, two days around a clock change": line(["2026-03-08", "2026-03-09"]),
  scatter: line(MONTHS, "scatter"),
  candlestick: line(MONTHS, "candlestick"),
};
const TIME_OF_DAY = /\d:\d\d|\b[AP]M\b/;

type Kit = {
  auto: typeof import("./auto-chart");
  charts: typeof import("../charts");
  gantt: typeof import("../gantt");
  dates: typeof import("../charts/chart-x-value-utils");
  derived: typeof import("../charts/analytics/derived-series");
  range: typeof import("../charts/selection/range-select");
  handles: typeof import("../charts/navigator/navigator-handles");
  drag: typeof import("../gantt/gantt-drag");
  scale: typeof import("@visx/scale");
};

/** Every text a reader gets: what is printed and every accessible name. */
function readout(container: HTMLElement): string[] {
  const out: string[] = [];
  for (const node of container.querySelectorAll("*")) {
    if (node.closest("style, defs")) continue;
    for (const name of ["aria-label", "aria-valuetext"]) {
      if (node.hasAttribute(name)) out.push(`${name}=${node.getAttribute(name)}`);
    }
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
        out.push(child.textContent.trim());
      }
    }
  }
  return out;
}

const suiteZone = process.env.TZ;
const svg = SVGElement.prototype as unknown as { getTotalLength?: () => number };
beforeAll(() => {
  svg.getTotalLength = () => 100;
});
afterAll(() => {
  delete svg.getTotalLength;
  process.env.TZ = suiteZone;
  vi.resetModules();
});

const seen: Record<string, string[]> = {};
function sameInEveryZone(key: string, text: string[]) {
  seen[key] ??= text;
  expect(text).toEqual(seen[key]);
}

describe.each([
  ["America/Los_Angeles", 420],
  ["UTC", 0],
  ["Asia/Tokyo", -540],
])("date-only values in %s", (zone, offset) => {
  let kit: Kit;
  beforeAll(async () => {
    process.env.TZ = zone;
    vi.resetModules();
    kit = {
      auto: await import("./auto-chart"),
      charts: await import("../charts"),
      gantt: await import("../gantt"),
      dates: await import("../charts/chart-x-value-utils"),
      derived: await import("../charts/analytics/derived-series"),
      range: await import("../charts/selection/range-select"),
      handles: await import("../charts/navigator/navigator-handles"),
      drag: await import("../gantt/gantt-drag"),
      scale: await import("@visx/scale"),
    };
  }, 120_000);

  const draw = (spec: ChartSpec) => {
    const { StaticChartPreviewProvider } = kit.charts;
    const { AutoChart } = kit.auto;
    const view = render(
      <StaticChartPreviewProvider width={640}>
        <AutoChart spec={spec} onDatapointClick={() => {}} />
      </StaticChartPreviewProvider>,
    );
    return view.container;
  };

  it("runs in that zone", () => {
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(offset);
  });

  it.each(Object.keys(SPECS))("%s: the same text, with no time of day", (name) => {
    const text = readout(draw(SPECS[name] as ChartSpec));
    expect(text.length).toBeGreaterThan(0);
    expect(text.join(" | ")).not.toMatch(TIME_OF_DAY);
    sameInEveryZone(name, text);
  });

  it("names the day that was written", () => {
    const text = readout(draw(SPECS["line, first of the month"] as ChartSpec)).join(" | ");
    expect(text).toContain("Jul 1, 2026");
    expect(text).not.toContain("Jun");
  });

  it("a hovered day has no time", async () => {
    const container = draw(SPECS["area, three days"] as ChartSpec);
    fireEvent.mouseMove(container.querySelector("svg > g") as SVGGElement, {
      clientX: 320,
      clientY: 60,
    });
    const title = await waitFor(() => {
      const box = container.querySelector('[data-slot="chart-tooltip-box"]');
      expect(box).not.toBeNull();
      return box as HTMLElement;
    });
    expect(title.textContent).toMatch(/Jul \d/);
    expect(readout(document.body).join(" | ")).not.toMatch(TIME_OF_DAY);
    sameInEveryZone("hover", readout(document.body));
  });

  it("a Gantt says the same days", () => {
    const { Gantt } = kit.gantt;
    const { container } = render(
      <Gantt
        aria-label="Plan"
        tasks={[{ id: "a", name: "Build", start: "2026-07-01", end: "2026-07-10" }]}
      />,
    );
    const text = readout(container);
    expect(text.join(" | ")).toContain("Jul 1, 2026");
    sameInEveryZone("gantt", text);
  });

  it("parses a date-only string as the start of that local day, and nothing else", () => {
    const { hasTimeOfDay, parseDateValue } = kit.dates;
    const day = (value: string) => {
      const d = parseDateValue(value);
      return [d.getFullYear(), d.getMonth() + 1, d.getDate(), hasTimeOfDay(d)];
    };
    expect(day("2026-07-01")).toEqual([2026, 7, 1, false]);
    expect(day("2026-07")).toEqual([2026, 7, 1, false]);
    expect(day("2026")).toEqual([2026, 1, 1, false]);
    for (const value of [
      "2026-07-01T00:00:00Z",
      "2026-07-01T10:30",
      "2026-07-01T10:30:00+02:00",
      "Jul 1, 2026",
      1_782_864_000_000,
      "not a date",
    ]) {
      expect(parseDateValue(value).getTime()).toBe(new Date(value).getTime());
    }
    const date = new Date(1_782_864_000_000);
    expect(parseDateValue(date)).toBe(date);
  });

  it.each(["2026-03-06", "2026-10-30"])(
    "a daily forecast from %s neither repeats nor skips a day",
    (from) => {
      const { parseDateValue, toLocalIsoDay, shiftTime } = kit.dates;
      const first = parseDateValue(from).getTime();
      const xs = [0, 1].map((n) => toLocalIsoDay(shiftTime(first, n * 86_400_000)));
      const ahead = kit.derived.horizonXValues(xs, "time", 4) as Date[];
      const days = [...xs, ...ahead.map((d) => toLocalIsoDay(d.getTime()))];
      const start = Number(from.slice(-2));
      // Both months have 31 days.
      expect(days.map((d) => Number(d.slice(-2)))).toEqual(
        Array.from({ length: 6 }, (_, i) => ((start + i - 1) % 31) + 1),
      );
    },
  );

  it("a navigator handle and a Gantt bar move by one day across a clock change", () => {
    const { parseDateValue, toLocalIsoDay } = kit.dates;
    const at = (day: string) => parseDateValue(day).getTime();
    const day = 86_400_000;
    const extent: [number, number] = [at("2026-10-25"), at("2026-11-08")];
    const window = { start: at("2026-11-01"), end: extent[1] };
    const next = kit.handles.windowForKey("ArrowRight", false, "start", window, extent, day, day);
    expect(toLocalIsoDay(next?.start ?? 0)).toBe("2026-11-02");
    const moved = kit.drag.applyDragDelta("move", at("2026-11-01"), at("2026-11-03"), day, day);
    expect([moved.start, moved.end].map(toLocalIsoDay)).toEqual(["2026-11-02", "2026-11-04"]);
  });

  it("a range over date-only data moves by whole days and names no time", () => {
    const { parseDateValue } = kit.dates;
    const scale = kit.scale.scaleTime({
      domain: [parseDateValue("2026-10-31"), parseDateValue("2026-11-03")],
      range: [0, 600],
    });
    const model = kit.range.buildRangeAxisModel(
      { kind: "time", scale, dateOnly: true } as never,
      "x",
      600,
      { locale: "en-US", label: "Day" },
    );
    expect(model.step).toBe(86_400_000);
    expect(model.format(model.min)).toBe("Oct 31, 2026");
    // 20:00 on 1 November snaps to the next day, also when that day has 25 hours.
    const evening = scale(new Date(2026, 10, 1, 20)) ?? 0;
    expect(model.format(model.fromPixel(evening))).toBe("Nov 2, 2026");
  });

  // #676 lets a chart name a time zone. A date without a time has none to convert.
  describe.each(["Pacific/Pago_Pago", "America/New_York", "Pacific/Kiritimati"])(
    "with dateFormat.timeZone %s",
    (timeZone) => {
      const days = { day: "numeric", month: "short", year: "numeric" } as const;

      it.each(["line, first of the month", "area, three days", "scatter", "candlestick"])(
        "%s: the same text as without it",
        (name) => {
          const spec = SPECS[name] as ChartSpec;
          const text = readout(draw({ ...spec, dateFormat: { ...days, timeZone } }));
          expect(text.join(" | ")).toContain("Jul 1, 2026");
          expect(text.join(" | ")).not.toContain("Jun 30");
          expect(text).toEqual(readout(draw({ ...spec, dateFormat: days })));
        },
      );

      it("a hand-composed chart: the same text as without it", () => {
        const { ChartConfigProvider, Line, LineChart, StaticChartPreviewProvider, XAxis } =
          kit.charts;
        const drawLine = (zone?: string) =>
          readout(
            render(
              <StaticChartPreviewProvider width={640}>
                <ChartConfigProvider value={{ dateOptions: { timeZone: zone } }}>
                  <LineChart
                    accessibleLabel="Deliveries"
                    data={MONTHS.map((on, v) => ({ on, v }))}
                    onDatapointClick={() => {}}
                    xDataKey="on"
                  >
                    <Line dataKey="v" />
                    <XAxis dateFormat={{ ...days, timeZone: zone }} />
                  </LineChart>
                </ChartConfigProvider>
              </StaticChartPreviewProvider>,
            ).container,
          );
        const text = drawLine(timeZone);
        expect(text.join(" | ")).toContain("Jul 1, 2026");
        expect(text).toEqual(drawLine());
      });
    },
  );

  it("data with a time follows dateFormat.timeZone", () => {
    const spec = line(["2026-07-01T02:00:00Z", "2026-07-01T05:00:00Z", "2026-07-01T08:00:00Z"]);
    const dateFormat = { day: "numeric", month: "short", timeZone: "America/New_York" } as const;
    expect(readout(draw({ ...spec, dateFormat })).join(" | ")).toContain("Jun 30, 2026, 10:00 PM");
  });

  it("still names the time of data that has one", () => {
    const text = readout(
      draw(line(["2026-07-01T09:00", "2026-07-01T12:30", "2026-07-01T15:00"])),
    ).join(" | ");
    expect(text).toContain("Jul 1, 2026, 12:30 PM");
  });
});
