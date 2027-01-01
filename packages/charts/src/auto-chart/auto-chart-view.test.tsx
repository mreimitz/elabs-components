/**
 * `ChartSpec.view` and `AutoChart onViewChange` (#678): a stored window and highlight, moving
 * between two of them on a mounted chart, and the round trip of what a reader zoomed to.
 */
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const motionState = vi.hoisted(() => ({ reduced: false }));

interface HeldTween {
  stopped: boolean;
  frame: (progress: number) => void;
  finish: () => void;
}
/** Every 0-to-1 tween stands still until the test drives it. */
const tweens = vi.hoisted(() => ({ held: [] as HeldTween[] }));

vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  type Options = { onUpdate?: (value: number) => void; onComplete?: () => void };
  const animate = (from: unknown, to: unknown, options?: Options) => {
    if (from !== 0 || to !== 1) {
      return (actual.animate as (...args: unknown[]) => unknown)(from, to, options);
    }
    const tween: HeldTween = {
      stopped: false,
      frame: (progress) => {
        if (!tween.stopped) options?.onUpdate?.(progress);
      },
      finish: () => {
        if (tween.stopped) return;
        options?.onUpdate?.(1);
        options?.onComplete?.();
      },
    };
    tweens.held.push(tween);
    return { stop: () => (tween.stopped = true) };
  };
  return { ...actual, animate };
});

vi.mock("@elabs-ai/components-tokens", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useReducedMotion: () => motionState.reduced,
}));

vi.mock("../charts/chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => ReactNode;
  }) => children({ width: 560, height: 288 }),
}));

type Scales = {
  x: [number, number];
  y: [number, number];
  bars: string[] | undefined;
  panel: string;
};
/** What each chart last handed to its marks. */
const painted = vi.hoisted(() => ({ all: [] as unknown[] }));
vi.mock("../charts/chart-context", async (importOriginal) => {
  const actual = await importOriginal<typeof ChartContextModule>();
  return {
    ...actual,
    ChartProvider: (props: Parameters<typeof actual.ChartProvider>[0]) => {
      const { xScale, yScale, barScale, lines } = props.value as never as {
        xScale: { domain: () => Date[] };
        yScale: { domain: () => [number, number] };
        barScale?: { domain: () => string[] };
        lines: { dataKey: string }[];
      };
      painted.all.push({
        // A bar chart's own x scale is unused and starts at the clock.
        x: barScale ? undefined : xScale.domain().map(Number),
        y: yScale.domain(),
        bars: barScale?.domain(),
        panel: lines.map((line) => line.dataKey).join(),
      });
      return <actual.ChartProvider {...props} />;
    },
  };
});

import { StaticChartPreviewProvider } from "../charts";
import type * as ChartContextModule from "../charts/chart-context";
import { AutoChart } from "./auto-chart";
import type { ChartSpec, ChartSpecView } from "./chart-spec";

beforeAll(() => {
  Object.assign(SVGElement.prototype, {
    getTotalLength: () => 100,
    getPointAtLength: () => ({ x: 0, y: 0 }),
  });
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
});
// jsdom has no PointerEvent: a MouseEvent with the fields a drag reads.
beforeAll(() => {
  globalThis.PointerEvent ??= class extends MouseEvent {
    pointerId: number;
    pointerType: string;
    isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "";
      this.isPrimary = init.isPrimary ?? false;
    }
  } as unknown as typeof PointerEvent;
});
beforeEach(() => {
  painted.all = [];
  tweens.held = [];
});
afterEach(() => {
  cleanup();
  motionState.reduced = false;
});

const shown = () => painted.all.at(-1) as Scales;
const local = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};
const range = (from: string, to: string) => [local(from), local(to)];

/** 40 days from 2024-01-01, the peak outside the windows used below. */
const days = Array.from({ length: 40 }, (_, i) => {
  const date = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
  return { date, a: i === 35 ? 1000 : 10 + i, b: 20 + i };
});
const regions = Array.from({ length: 12 }, (_, i) => ({ region: `R${i}`, a: 10 + i, b: 5 }));

const LINE: ChartSpec = { type: "line", title: "T", data: days, x: "date", series: ["a", "b"] };
const AREA: ChartSpec = { ...LINE, type: "area" };
const COMPOSED: ChartSpec = {
  ...LINE,
  type: "dual-axis",
  series: [
    { key: "a", mark: "column" },
    { key: "b", mark: "line", axis: "right" },
  ],
};
const BAR: ChartSpec = {
  type: "bar",
  title: "T",
  data: regions,
  x: "region",
  series: ["a", "b"],
};
const WINDOW: ChartSpecView = { window: { kind: "time", from: "2024-01-05", to: "2024-01-20" } };
const LATER: ChartSpecView = { window: { kind: "time", from: "2024-01-15", to: "2024-01-30" } };
const ROWS: ChartSpecView = { window: { kind: "index", start: 2, end: 7 } };

const TIME_SPECS = [
  ["line", LINE],
  ["area", AREA],
  ["dual-axis", COMPOSED],
] as const;

const figure = (root: ParentNode) => root.querySelector('[role="figure"]') as HTMLElement;
const description = (root: ParentNode) => {
  const id = figure(root).getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? "") : "";
};
const statuses = (root: ParentNode) =>
  [...root.querySelectorAll('[role="status"], [aria-live="polite"]')]
    .map((el) => el.textContent ?? "")
    .filter(Boolean);
const finishAll = () => act(() => tweens.held.forEach((tween) => tween.finish()));

describe("a stored window", () => {
  it.each(TIME_SPECS)("%s shows only the time range, on the axis of all rows", (_t, spec) => {
    render(<AutoChart spec={{ ...spec, view: WINDOW }} />);
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
    expect(shown().y[1]).toBeGreaterThanOrEqual(1000);
    expect(tweens.held).toHaveLength(0);
  });

  it("a range narrower than a hand zoom may go is not widened", () => {
    const view: ChartSpecView = { window: { kind: "time", from: "2024-01-05", to: "2024-01-07" } };
    render(<AutoChart spec={{ ...LINE, view }} />);
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-07"));
  });

  it("time with a clock time is read as that instant", () => {
    const window = {
      kind: "time",
      from: "2024-01-05T06:00:00Z",
      to: "2024-01-20T18:00:00Z",
    } as const;
    render(<AutoChart spec={{ ...LINE, view: { window } }} />);
    expect(shown().x).toEqual([Date.parse(window.from), Date.parse(window.to)]);
  });

  it.each(["vertical", "horizontal"] as const)("%s bars show the rows it names", (orientation) => {
    render(<AutoChart spec={{ ...BAR, orientation, view: ROWS }} />);
    expect(shown().bars).toEqual(["R2", "R3", "R4", "R5", "R6"]);
  });

  it("one bar is a window too", () => {
    render(<AutoChart spec={{ ...BAR, view: { window: { kind: "index", start: 3, end: 4 } } }} />);
    expect(shown().bars).toEqual(["R3"]);
  });

  it("an index window works on a time axis and on a line over categories", () => {
    render(<AutoChart spec={{ ...LINE, view: ROWS }} />);
    expect(shown().x).toEqual(range("2024-01-03", "2024-01-07"));
    cleanup();
    render(<AutoChart spec={{ ...BAR, type: "line", view: ROWS }} />);
    expect(shown().x).toEqual([2, 6]);
  });

  it("a part outside the data is cut off; reversed edges are swapped", () => {
    const window = { kind: "time", from: "2024-01-10", to: "2023-01-01" } as const;
    render(<AutoChart spec={{ ...LINE, view: { window } }} />);
    expect(shown().x).toEqual(range("2024-01-01", "2024-01-10"));
    cleanup();
    render(<AutoChart spec={{ ...BAR, view: { window: { kind: "index", start: 20, end: 9 } } }} />);
    expect(shown().bars).toEqual(["R9", "R10", "R11"]);
  });

  const all = range("2024-01-01", "2024-02-09");
  it.each([
    ["wholly outside", LINE, { kind: "time", from: "2030-01-01", to: "2031-01-01" }],
    ["empty", LINE, { kind: "time", from: "2024-01-05", to: "2024-01-05" }],
    ["unreadable", LINE, { kind: "time", from: "soon", to: "later" }],
    ["not even text", LINE, { kind: "time", from: 5 } as never],
    ["rows outside", BAR, { kind: "index", start: 50, end: 60 }],
    ["no rows", BAR, { kind: "index", start: 4, end: 4 }],
    ["time on bars", BAR, { kind: "time", from: "2024-01-05", to: "2024-01-20" }],
    [
      "time on a line over categories",
      { ...BAR, type: "line" },
      { kind: "time", from: "2024-01-05", to: "2024-01-20" },
    ],
  ] as [string, ChartSpec, NonNullable<ChartSpecView["window"]>][])(
    "a window that fits nothing shows the whole chart: %s",
    (_name, spec, window) => {
      render(<AutoChart spec={{ ...spec, view: { window } }} />);
      if (spec === LINE) expect(shown().x).toEqual(all);
      else if (spec === BAR) expect(shown().bars).toHaveLength(12);
      else expect(shown().x).toEqual([0, 11]);
    },
  );

  it("an index window keeps its row numbers when the data changes", () => {
    const view = ROWS;
    const { rerender } = render(<AutoChart spec={{ ...BAR, view }} />);
    rerender(<AutoChart spec={{ ...BAR, data: regions.slice(0, 5), view }} />);
    expect(shown().bars).toEqual(["R2", "R3", "R4"]);
    rerender(<AutoChart spec={{ ...BAR, view }} />);
    expect(shown().bars).toHaveLength(5);
    expect(tweens.held).toHaveLength(0);
  });

  it("does not grow a navigator strip on a chart that can be zoomed by hand", () => {
    const { container, rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    expect(container.querySelector('[data-slot="chart-navigator"]')).toBeNull();
    // Horizontal bars have no zoom gesture, so the strip is the reader's way out.
    rerender(<AutoChart spec={{ ...BAR, orientation: "horizontal", view: ROWS }} />);
    expect(container.querySelector('[data-slot="chart-navigator"]')).not.toBeNull();
  });
});

describe("facets and still charts", () => {
  const long = days.flatMap((row, i) => [
    { date: row.date, a: row.a, region: "N" },
    ...(i < 30 ? [{ date: row.date, a: row.b, region: "S" }] : []),
  ]);
  const FACETED: ChartSpec = { ...LINE, data: long, series: ["a"], facet: { by: "region" } };

  it("every panel of a faceted line shows the window", () => {
    render(<AutoChart spec={{ ...FACETED, view: WINDOW }} />);
    const last = painted.all.slice(-2) as Scales[];
    expect(last.map((panel) => panel.x)).toEqual([
      range("2024-01-05", "2024-01-20"),
      range("2024-01-05", "2024-01-20"),
    ]);
  });

  it("a still render draws the window, with no controls", () => {
    for (const spec of [
      { ...LINE, view: WINDOW },
      { ...BAR, view: ROWS },
      { ...BAR, orientation: "horizontal" as const, view: ROWS },
    ]) {
      painted.all = [];
      const html = renderToStaticMarkup(
        <StaticChartPreviewProvider width={640}>
          <AutoChart spec={spec} />
        </StaticChartPreviewProvider>,
      );
      if (spec.type === "line") expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
      else expect(shown().bars).toHaveLength(5);
      expect(html).not.toContain("chart-zoom-controls");
      expect(html).not.toContain("chart-navigator");
    }
  });
});

describe("view.highlight", () => {
  const dimmed = (root: ParentNode) => root.querySelectorAll('[data-dimmed="true"]').length;

  it("dims the other series", () => {
    const { container } = render(
      <AutoChart spec={{ ...LINE, view: { highlight: { series: ["a"] } } }} />,
    );
    expect(dimmed(container)).toBe(1);
  });

  it("replaces `highlight`, also when it is empty; a view without one leaves it", () => {
    const spec: ChartSpec = { ...LINE, highlight: { series: ["b"] } };
    const { container, rerender } = render(
      <AutoChart spec={{ ...spec, view: { highlight: { series: ["a"] } } }} />,
    );
    expect(description(container)).toContain("Highlighted: a.");
    rerender(<AutoChart spec={{ ...spec, view: { highlight: {} } }} />);
    expect(dimmed(container)).toBe(0);
    rerender(<AutoChart spec={{ ...spec, view: WINDOW }} />);
    expect(description(container)).toContain("Highlighted: b.");
  });
});

describe("changing the view on a mounted chart", () => {
  it.each(TIME_SPECS)("%s moves from the old window to the new one", (_type, spec) => {
    const { container, rerender } = render(<AutoChart spec={{ ...spec, view: WINDOW }} />);
    const root = figure(container);
    const svg = container.querySelector("svg");
    rerender(<AutoChart spec={{ ...spec, view: LATER }} />);
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
    expect(tweens.held).toHaveLength(1);
    act(() => tweens.held[0]?.frame(0.5));
    expect(shown().x).toEqual(range("2024-01-10", "2024-01-25"));
    finishAll();
    expect(shown().x).toEqual(range("2024-01-15", "2024-01-30"));
    expect(figure(container)).toBe(root);
    expect(container.querySelector("svg")).toBe(svg);
    const axis = shown().y;
    cleanup();
    render(<AutoChart spec={{ ...spec, view: LATER }} />);
    expect(shown().y).toEqual(axis);
  });

  it.each([
    ["bar", BAR],
    ["line over categories", { ...BAR, type: "line" } as ChartSpec],
  ])("%s: from everything to a window and back, without a remount", (_name, spec) => {
    const { container, rerender } = render(<AutoChart spec={spec} />);
    const svg = container.querySelector("svg");
    const before = [shown().x, shown().bars];
    rerender(<AutoChart spec={{ ...spec, view: ROWS }} />);
    finishAll();
    if (spec.type === "bar") expect(shown().bars).toHaveLength(5);
    else expect(shown().x).toEqual([2, 6]);
    rerender(<AutoChart spec={spec} />);
    expect(tweens.held).toHaveLength(2);
    finishAll();
    if (spec.type === "bar") expect(shown().bars).toEqual(before[1]);
    else expect(shown().x).toEqual(before[0]);
    expect(container.querySelector("svg")).toBe(svg);
  });

  it("a change in the middle of a move goes on from there and ends at the newest view", () => {
    const { rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    rerender(<AutoChart spec={{ ...LINE, view: LATER }} />);
    act(() => tweens.held[0]?.frame(0.5));
    rerender(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    expect(tweens.held[0]?.stopped).toBe(true);
    expect(shown().x).toEqual(range("2024-01-10", "2024-01-25"));
    finishAll();
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
  });

  it("snaps under reduced motion", () => {
    motionState.reduced = true;
    const { rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    rerender(<AutoChart spec={{ ...LINE, view: LATER }} />);
    expect(tweens.held).toHaveLength(0);
    expect(shown().x).toEqual(range("2024-01-15", "2024-01-30"));
  });

  it("an equal view in a new object does nothing", () => {
    const { container, rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    rerender(<AutoChart spec={{ ...LINE, view: JSON.parse(JSON.stringify(WINDOW)) }} />);
    expect(tweens.held).toHaveLength(0);
    expect(statuses(container)).toEqual([]);
  });

  it("is announced once, and the description says what is in focus", () => {
    const { container, rerender } = render(<AutoChart spec={LINE} />);
    expect(container.querySelector('[data-slot="auto-chart-view-status"]')).toBeNull();
    const view: ChartSpecView = { ...WINDOW, highlight: { series: ["b"] } };
    rerender(<AutoChart spec={{ ...LINE, view }} />);
    const text = "Showing Jan 5, 2024 to Jan 20, 2024. Highlighted: b.";
    expect(statuses(container)).toEqual([text]);
    finishAll();
    expect(statuses(container)).toEqual([text]);
    expect(description(container)).toContain(text);
    rerender(<AutoChart spec={LINE} />);
    expect(statuses(container)).toEqual(["Showing all data."]);
    expect(description(container)).not.toContain("Showing");
  });

  it("a spec the chart cannot draw shows the fallback, view or not", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const spec = { ...BAR, sort: null as never, view: ROWS };
    const { container } = render(<AutoChart spec={spec} />);
    expect(container.textContent).toContain("Unable to display this chart");
    quiet.mockRestore();
  });

  it("bars and a dual-axis chart name their range too", () => {
    const { container, rerender } = render(<AutoChart spec={{ ...BAR, view: ROWS }} />);
    expect(description(container)).toContain("Showing R2 to R6.");
    // Rows are counted as drawn.
    rerender(<AutoChart spec={{ ...BAR, sort: "desc", view: ROWS }} />);
    expect(shown().bars).toEqual(["R9", "R8", "R7", "R6", "R5"]);
    expect(description(container)).toContain("Showing R9 to R5.");
    rerender(<AutoChart spec={{ ...COMPOSED, view: WINDOW }} />);
    expect(description(container)).toContain("Showing Jan 5, 2024 to Jan 20, 2024.");
  });
});

describe("onViewChange", () => {
  const press = (root: ParentNode, key: string) => fireEvent.keyDown(figure(root), { key });
  /** The picture, without the ids React numbers per mount and the zoom's live region. */
  const picture = (root: ParentNode) =>
    (root.querySelector("svg")?.outerHTML ?? "").replace(/[\w-]*_r_\w+_[\w-]*/g, "id");

  function Host({ spec, log }: { spec: ChartSpec; log: (view: ChartSpecView) => void }) {
    const [stored, setStored] = useState(JSON.stringify(spec));
    return (
      <AutoChart
        spec={JSON.parse(stored)}
        onViewChange={(view) => {
          log(view);
          setStored(JSON.stringify({ ...spec, view }));
        }}
      />
    );
  }

  it.each([...TIME_SPECS, ["bar", BAR], ["line over categories", { ...BAR, type: "line" }]] as [
    string,
    ChartSpec,
  ][])("%s: a hand zoom comes back as the same picture", async (_name, spec) => {
    const log = vi.fn();
    const { container } = render(<Host spec={spec} log={log} />);
    press(container, "+");
    press(container, "+");
    expect(log).toHaveBeenCalledTimes(2);
    expect(tweens.held).toHaveLength(0);
    const live = shown();
    const view = JSON.parse(JSON.stringify(log.mock.lastCall?.[0])) as ChartSpecView;
    const again = render(<AutoChart spec={{ ...spec, view }} />);
    expect(shown()).toEqual(live);
    // Bars grow in on a clock of their own.
    await waitFor(() => expect(picture(again.container)).toBe(picture(container)), {
      timeout: 4000,
    });
  });

  it("a wheel pinch reports once, when it ends", () => {
    vi.useFakeTimers();
    const log = vi.fn();
    const { container } = render(<Host spec={LINE} log={log} />);
    vi.spyOn(figure(container), "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 560,
    } as DOMRect);
    act(() => {
      fireEvent.wheel(figure(container), { ctrlKey: true, deltaY: -60, clientX: 280 });
    });
    act(() => {
      fireEvent.wheel(figure(container), { ctrlKey: true, deltaY: -60, clientX: 280 });
    });
    // The frame that draws the gesture, well before the wheel counts as quiet.
    act(() => void vi.advanceTimersByTime(20));
    const moved = shown().x;
    expect(moved[1] - moved[0]).toBeLessThan(39 * 86_400_000);
    expect(log).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(log).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("days stay days, and an edge nobody moved keeps its text", () => {
    const log = vi.fn();
    const { container } = render(<Host spec={{ ...LINE, view: WINDOW }} log={log} />);
    press(container, "+");
    const day = expect.stringMatching(/^2024-01-\d\d$/);
    expect(log.mock.lastCall?.[0]).toEqual({ window: { kind: "time", from: day, to: day } });
    cleanup();
    log.mockClear();
    const timed = days.map((row) => ({ ...row, date: `${row.date}T06:30:00Z` }));
    const second = render(<Host spec={{ ...LINE, data: timed }} log={log} />);
    press(second.container, "+");
    expect(log.mock.lastCall?.[0].window.from).toMatch(/^2024-01-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it("zooming out to everything reports a view without a window, and keeps the highlight", () => {
    const log = vi.fn();
    const view: ChartSpecView = { ...WINDOW, highlight: { series: ["a"] } };
    const { container } = render(<Host spec={{ ...LINE, view }} log={log} />);
    press(container, "0");
    expect(log.mock.calls).toEqual([[{ highlight: { series: ["a"] } }]]);
    press(container, "0");
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("is not called for a move the host caused", () => {
    const onViewChange = vi.fn();
    const { rerender } = render(
      <AutoChart spec={{ ...LINE, view: WINDOW }} onViewChange={onViewChange} />,
    );
    rerender(<AutoChart spec={{ ...LINE, view: LATER }} onViewChange={onViewChange} />);
    finishAll();
    rerender(<AutoChart spec={LINE} onViewChange={onViewChange} />);
    finishAll();
    expect(onViewChange).not.toHaveBeenCalled();
  });

  it("a host that stores nothing keeps its view", () => {
    const onViewChange = vi.fn();
    const { container } = render(
      <AutoChart spec={{ ...LINE, view: WINDOW }} onViewChange={onViewChange} />,
    );
    press(container, "+");
    expect(onViewChange).toHaveBeenCalledTimes(1);
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
  });

  it("zooming in and out again reports the stored days, not moments (hourly data)", () => {
    const hours = Array.from({ length: 24 * 8 }, (_, i) => ({
      date: new Date(2024, 2, 1, i).toISOString(),
      a: i,
    }));
    const log = vi.fn();
    const view: ChartSpecView = { window: { kind: "time", from: "2024-03-03", to: "2024-03-05" } };
    const { container } = render(
      <Host spec={{ ...LINE, data: hours, series: ["a"], view }} log={log} />,
    );
    const whole = shown().x;
    expect(whole).toEqual([local("2024-03-03"), local("2024-03-06") - 1]);
    press(container, "+");
    press(container, "+");
    press(container, "-");
    press(container, "-");
    expect(log.mock.lastCall?.[0]).toEqual(view);
    expect(shown().x).toEqual(whole);
  });

  it("one day of hourly data shows that day; months of daily data show all their days", () => {
    const hours = Array.from({ length: 24 * 8 }, (_, i) => ({
      date: new Date(2024, 2, 1, i).toISOString(),
      a: i,
    }));
    const window = (from: string, to: string): ChartSpecView => ({
      window: { kind: "time", from, to },
    });
    const day = window("2024-03-05", "2024-03-05");
    const one = render(<AutoChart spec={{ ...LINE, data: hours, series: ["a"], view: day }} />);
    expect(shown().x).toEqual([local("2024-03-05"), local("2024-03-06") - 1]);
    expect(description(one.container)).toContain("Showing Mar 5, 2024.");
    const year = Array.from({ length: 366 }, (_, i) => ({
      date: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10),
      a: i,
    }));
    const months = window("2024-02", "2024-03");
    const two = render(<AutoChart spec={{ ...LINE, data: year, series: ["a"], view: months }} />);
    expect(shown().x).toEqual(range("2024-02-01", "2024-03-31"));
    expect(description(two.container)).toContain("Showing Feb 1, 2024 to Mar 31, 2024.");
  });

  it("a host move takes away the text of the reader's last zoom", () => {
    const { container, rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    press(container, "+");
    expect(statuses(container)).toHaveLength(1);
    rerender(<AutoChart spec={{ ...LINE, view: LATER }} />);
    expect(statuses(container)).toEqual(["Showing Jan 15, 2024 to Jan 30, 2024."]);
    finishAll();
    press(container, "+");
    expect(statuses(container)).toHaveLength(1);
    expect(statuses(container)[0]).not.toContain("Jan 30");
  });

  const pinch = (root: ParentNode) =>
    act(() => {
      fireEvent.wheel(figure(root), { ctrlKey: true, deltaY: -60, clientX: 280 });
      vi.advanceTimersByTime(20);
    });
  const withRect = (root: ParentNode) =>
    vi
      .spyOn(figure(root), "getBoundingClientRect")
      .mockReturnValue({ left: 0, width: 560 } as DOMRect);

  it("a host change in the middle of a gesture moves the chart there", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    withRect(container);
    pinch(container);
    expect(shown().x).not.toEqual(range("2024-01-05", "2024-01-20"));
    rerender(<AutoChart spec={{ ...LINE, view: LATER }} />);
    finishAll();
    expect(shown().x).toEqual(range("2024-01-15", "2024-01-30"));
    vi.useRealTimers();
  });

  it("a gesture stops a running move", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    withRect(container);
    rerender(<AutoChart spec={{ ...LINE, view: LATER }} />);
    const move = tweens.held[0] as HeldTween;
    act(() => move.frame(0.5));
    pinch(container);
    const mine = shown().x;
    expect(move.stopped).toBe(true);
    act(() => move.frame(0.9));
    expect(shown().x).toEqual(mine);
    vi.useRealTimers();
  });

  it("without it the view is a start: the reader moves on, and a new view still wins", () => {
    const { container, rerender } = render(<AutoChart spec={{ ...LINE, view: WINDOW }} />);
    press(container, "-");
    const mine = shown().x;
    expect(mine).not.toEqual(range("2024-01-05", "2024-01-20"));
    rerender(<AutoChart spec={{ ...LINE, view: { ...WINDOW } }} />);
    expect(shown().x).toEqual(mine);
    rerender(<AutoChart spec={{ ...LINE, view: LATER }} />);
    expect(shown().x).toEqual(mine);
    finishAll();
    expect(shown().x).toEqual(range("2024-01-15", "2024-01-30"));
  });

  it("a step back to a view the reader once zoomed to is a move again", () => {
    const log = vi.fn();
    const props = { onViewChange: log };
    const { container, rerender } = render(<AutoChart {...props} spec={LINE} />);
    press(container, "+");
    const mine = log.mock.lastCall?.[0] as ChartSpecView;
    rerender(<AutoChart {...props} spec={{ ...LINE, view: mine }} />);
    expect(tweens.held).toHaveLength(0);
    rerender(<AutoChart {...props} spec={{ ...LINE, view: WINDOW }} />);
    finishAll();
    rerender(<AutoChart {...props} spec={{ ...LINE, view: mine }} />);
    expect(tweens.held).toHaveLength(2);
  });
});

describe("with the other spec options", () => {
  const said = (container: HTMLElement) => statuses(container).join("|");
  const cells = ["Q1", "Q2", "Q3"].flatMap((quarter, i) =>
    ["West", "East"].map((region, k) => ({ quarter, region, sales: i * 2 + k })),
  );
  const HEATMAP: ChartSpec = {
    type: "heatmap",
    title: "T",
    data: cells,
    x: "quarter",
    y2: "region",
    series: ["sales"],
  };
  const WATERFALL: ChartSpec = {
    type: "waterfall",
    title: "T",
    x: "item",
    series: ["amount"],
    data: [
      { item: "Opening", amount: 100 },
      { item: "Sales", amount: 40 },
      { item: "Costs", amount: -30 },
    ],
  };
  const PANELS: ChartSpec = { ...HEATMAP, type: "pie", y2: undefined, facet: { by: "region" } };

  // #679: these have no window, but marks that can be set apart.
  it.each<[string, ChartSpec, ChartSpecView["highlight"], string]>([
    ["heatmap cell", HEATMAP, { rows: ["West"], categories: ["Q2"] }, "Highlighted: West in Q2."],
    ["waterfall step", WATERFALL, { categories: ["Costs"] }, "Highlighted: Costs."],
    ["pie panel", PANELS, { panels: ["West"] }, "Highlighted: West."],
  ])(
    "a %s: the view draws what `highlight` draws, and is announced",
    (_n, spec, highlight, text) => {
      // Ids count up across renders.
      const picture = (root: HTMLElement) =>
        root
          .querySelector("figure, [role=figure], [data-slot=chart-multiples]")
          ?.innerHTML.replace(/_r_[0-9a-z]+_/g, "id");
      const own = render(<AutoChart spec={{ ...spec, highlight }} />);
      const wanted = picture(own.container);
      expect(wanted).toBeTruthy();
      own.unmount();
      const plain = render(<AutoChart spec={spec} />);
      expect(picture(plain.container)).not.toBe(wanted);
      plain.unmount();

      const { container, rerender } = render(<AutoChart spec={{ ...spec, view: { highlight } }} />);
      expect(picture(container)).toBe(wanted);
      expect(said(container)).toBe("");
      rerender(<AutoChart spec={{ ...spec, view: { highlight: {} } }} />);
      expect(said(container)).toBe("Showing all data.");
      rerender(<AutoChart spec={{ ...spec, view: { highlight } }} />);
      expect(said(container)).toBe(text);
    },
  );

  it("a window on a chart without one changes nothing and is not announced", () => {
    const { container, rerender } = render(<AutoChart spec={{ ...WATERFALL, view: {} }} />);
    rerender(<AutoChart spec={{ ...WATERFALL, view: ROWS }} />);
    expect(said(container)).toBe("");
    expect(container.textContent).toContain("Costs");
  });

  const long = days.flatMap((row) => [
    { date: row.date, a: row.a, region: "N" },
    { date: row.date, a: row.b, region: "S" },
  ]);

  it("a window and a highlighted panel go together in a facet", () => {
    const spec: ChartSpec = { ...LINE, data: long, series: ["a"], facet: { by: "region" } };
    const { container, rerender } = render(<AutoChart spec={spec} />);
    rerender(<AutoChart spec={{ ...spec, view: { ...WINDOW, highlight: { panels: ["N"] } } }} />);
    expect(said(container)).toBe("Showing Jan 5, 2024 to Jan 20, 2024. Highlighted: N.");
    finishAll();
    const last = painted.all.slice(-2) as Scales[];
    expect(last.map((panel) => panel.x)).toEqual([
      range("2024-01-05", "2024-01-20"),
      range("2024-01-05", "2024-01-20"),
    ]);
  });

  it("a panel per series is announced by the name of its series", () => {
    const spec: ChartSpec = {
      ...LINE,
      series: [
        { key: "a", label: "Online" },
        { key: "b", label: "Shop" },
      ],
      facet: { by: { series: true } },
    };
    const { container, rerender } = render(<AutoChart spec={spec} />);
    rerender(<AutoChart spec={{ ...spec, view: { highlight: { panels: ["b"] } } }} />);
    expect(said(container)).toBe("Showing all data. Highlighted: Shop.");
  });

  it.each(["line", "area"] as const)("a shaded %s keeps its target on the axis", (type) => {
    // #680: the target lies above every value, and the peak outside the window.
    const spec: ChartSpec = {
      ...LINE,
      type,
      fillBetween: [{ series: "a", to: 4000, label: "Budget" }],
    };
    render(<AutoChart spec={spec} />);
    const whole = shown().y;
    expect(whole[1]).toBeGreaterThanOrEqual(4000);
    cleanup();
    const { container } = render(<AutoChart spec={{ ...spec, view: WINDOW }} />);
    expect(shown()).toMatchObject({ x: range("2024-01-05", "2024-01-20"), y: whole });
    expect(container.querySelectorAll('[data-slot^="area-band-"]').length).toBeGreaterThan(0);
    expect(description(container)).toMatch(/Budget.* is below\. Showing Jan 5, 2024 to/);
  });

  // #676: what the chart prints decides what the window says, and where its days start.
  describe("in the chart's locale and time zone", () => {
    const hours = Array.from({ length: 96 }, (_, i) => ({
      date: new Date(Date.UTC(2024, 0, 1, i)).toISOString(),
      a: i,
    }));
    const ZONED: ChartSpec = {
      ...LINE,
      data: hours,
      series: ["a"],
      locale: "de-DE",
      dateFormat: { day: "numeric", month: "short", timeZone: "America/New_York" },
      view: { window: { kind: "time", from: "2024-01-02", to: "2024-01-03" } },
    };
    // Both days in full: 2 January 00:00 to 3 January 24:00 in New York.
    const midnights = [Date.UTC(2024, 0, 2, 5), Date.UTC(2024, 0, 4, 5) - 1];

    it("a day starts at midnight in the zone, and is printed as that day", () => {
      const { container } = render(<AutoChart spec={ZONED} />);
      expect(shown().x).toEqual(midnights);
      expect(description(container)).toContain("Showing 2. Jan. 2024 to 3. Jan. 2024.");
    });

    it("days without a time ignore the zone", () => {
      const spec = { ...ZONED, data: days, view: WINDOW };
      const { container } = render(<AutoChart spec={spec} />);
      expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
      expect(description(container)).toContain("Showing 5. Jan. 2024 to 20. Jan. 2024.");
    });

    it("a zoom by hand comes back as the same picture", () => {
      const onViewChange = vi.fn<(view: ChartSpecView) => void>();
      const { container, unmount } = render(<AutoChart spec={ZONED} onViewChange={onViewChange} />);
      fireEvent.keyDown(figure(container), { key: "+" });
      const view = JSON.parse(JSON.stringify(onViewChange.mock.calls[0]?.[0])) as ChartSpecView;
      const { from, to } = view.window as { from: string; to: string };
      const reported = [Date.parse(from), Date.parse(to)] as const;
      expect(reported[0]).toBeGreaterThan(midnights[0] as number);
      expect(reported[1]).toBeLessThan(midnights[1] as number);
      unmount();
      render(<AutoChart spec={{ ...ZONED, view }} />);
      expect(shown().x).toEqual(reported);
    });
  });
});

// #673: what an editor does with the chart leaves the reader's view alone, and the other way round.
describe("moving a note and selecting a part in a chart with a window", () => {
  const spec: ChartSpec = {
    ...LINE,
    view: WINDOW,
    annotations: [{ id: "launch", kind: "line", x: "2024-01-10", label: "Launch" }],
  };
  const setup = () => {
    const calls = { onViewChange: vi.fn(), onAnnotationChange: vi.fn(), onPartSelect: vi.fn() };
    const chart = (next: ChartSpec) => <AutoChart spec={next} {...calls} />;
    const { container, rerender } = render(chart(spec));
    const part = (selector: string) => container.querySelector(selector) as HTMLElement;
    return {
      ...calls,
      container,
      show: (view: ChartSpecView) => rerender(chart({ ...spec, view })),
      note: () => part('[data-annotation-id="launch"]'),
      xAxis: () =>
        [...container.querySelectorAll<HTMLElement>("button")].find((button) =>
          /select x axis/i.test(button.getAttribute("aria-label") ?? ""),
        ) as HTMLElement,
    };
  };
  const plotWidth = (note: HTMLElement) =>
    Number.parseFloat((note.parentElement as HTMLElement).style.width);
  const at = (x: number, pointerType: string) => ({
    button: 0,
    clientX: x,
    clientY: 50,
    pointerId: 1,
    pointerType,
    isPrimary: true,
  });

  it.each(["mouse", "touch"])("a %s drag moves the note by the days drawn, not the view", (by) => {
    const { note, onViewChange, onAnnotationChange } = setup();
    // The window is 15 days wide.
    const threeDays = (plotWidth(note()) / 15) * 3;
    expect(threeDays).toBeGreaterThan(0);
    fireEvent.pointerDown(note(), at(100, by));
    fireEvent.pointerMove(note(), at(100 + threeDays / 2, by));
    fireEvent.pointerMove(note(), at(100 + threeDays, by));
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
    fireEvent.pointerUp(note(), at(100 + threeDays, by));
    fireEvent.click(note(), { detail: 1 });
    expect(onAnnotationChange.mock.calls).toEqual([["launch", { x: "2024-01-13" }]]);
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
    expect(onViewChange).not.toHaveBeenCalled();
  });

  it("selecting a part reports the part and no view, and the keys of a part do not zoom", () => {
    const { note, xAxis, onViewChange, onPartSelect } = setup();
    fireEvent.click(xAxis());
    fireEvent.click(note());
    expect(onPartSelect.mock.calls).toEqual([
      [{ kind: "axis", key: "x" }],
      [{ kind: "annotation", key: "launch" }],
    ]);
    for (const part of [xAxis(), note()]) {
      for (const key of ["+", "-", "0"]) fireEvent.keyDown(part, { key });
    }
    expect(onViewChange).not.toHaveBeenCalled();
    expect(shown().x).toEqual(range("2024-01-05", "2024-01-20"));
  });

  it("the selected part keeps the focus while the view moves, and is not selected again", () => {
    const { xAxis, show, onPartSelect, onViewChange } = setup();
    const button = xAxis();
    button.focus();
    fireEvent.click(button);
    show(LATER);
    act(() => tweens.held.forEach((tween) => tween.frame(0.5)));
    expect(document.activeElement).toBe(button);
    finishAll();
    expect(shown().x).toEqual(range("2024-01-15", "2024-01-30"));
    expect(xAxis()).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(onPartSelect).toHaveBeenCalledTimes(1);
    expect(onViewChange).not.toHaveBeenCalled();
  });

  it("a note held with the keys while the view moves is placed on its day", () => {
    const { note, show, onAnnotationChange } = setup();
    const handle = note();
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    show({ window: { kind: "time", from: "2024-01-08", to: "2024-01-25" } });
    finishAll();
    expect(note()).toBe(handle);
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(onAnnotationChange.mock.calls).toEqual([["launch", { x: "2024-01-12" }]]);
  });

  it("a note outside the window has no handle, and gets it back with the view", () => {
    const { note, show } = setup();
    show(LATER);
    finishAll();
    expect(note()).toBeNull();
    show(WINDOW);
    finishAll();
    expect(note()).not.toBeNull();
  });
});
