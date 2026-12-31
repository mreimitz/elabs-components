/**
 * The value axis follows the data (#672).
 *
 * The drawn y-domain lives in state so it can tween. It used to move only on a
 * phase change, a legend toggle or an opted-in brush, so new `data` on a mounted
 * line or area chart was drawn off the plot against the old axis.
 */
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const motionState = vi.hoisted(() => ({ reduced: false }));

interface HeldTween {
  stopped: boolean;
  /** Paint the frame at `progress` (0 to 1). */
  frame: (progress: number) => void;
  finish: () => void;
}
/** While `held` is set, a domain tween stands still until the test drives it. */
const tweens = vi.hoisted(() => ({ held: null as HeldTween[] | null }));

vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  type Options = { onUpdate?: (value: number) => void; onComplete?: () => void };
  const animate = (from: unknown, to: unknown, options?: Options) => {
    if (!tweens.held || from !== 0 || to !== 1) {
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

vi.mock("./chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => children({ width: 560, height: 288 }),
}));

import { AutoChart } from "../auto-chart";
import { AreaChart } from "./area-chart";
import { useChartStable } from "./chart-context";
import type { ChartPhase } from "./chart-phase";
import { ComposedChart } from "./composed-chart";
import { LineChart } from "./line-chart";

beforeAll(() => {
  // jsdom has neither; the marks measure their own path.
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

afterEach(() => {
  cleanup();
  motionState.reduced = false;
  tweens.held = null;
});

type Row = Record<string, unknown>;

const day = (n: number) => new Date(2024, 0, n);
const rows = (...values: number[]): Row[] =>
  values.map((value, i) => ({ date: day(i + 1), value, other: 5 }));

/** Every domain the chart painted with, in order, per axis. */
let painted: Record<string, [number, number]>[] = [];
const domain = (axis = "left") => painted.at(-1)?.[axis] ?? [Number.NaN, Number.NaN];

function DomainProbe() {
  const { yScales } = useChartStable();
  painted.push(
    Object.fromEntries(
      Object.entries(yScales).map(([id, scale]) => [id, scale.domain() as [number, number]]),
    ),
  );
  return null;
}

/** `composed-chart.tsx` matches a series child by its `"Line"` display name. */
function FakeLine(_props: { dataKey: string; yAxisId?: string }) {
  return null;
}
FakeLine.displayName = "Line";

const FAMILIES = [
  ["LineChart", LineChart],
  ["AreaChart", AreaChart],
  ["ComposedChart", ComposedChart],
] as const;

const covers = (top: number) => {
  expect(domain()[0]).toBeLessThanOrEqual(0);
  expect(domain()[1]).toBeGreaterThanOrEqual(top);
  // ... and not by a mile: it is this data's axis, not a stale wider one.
  expect(domain()[1]).toBeLessThanOrEqual(top * 1.5);
};

describe.each(FAMILIES)("%s: the value axis follows new data (#672)", (_name, Chart) => {
  const chart = (data: Row[], props: Record<string, unknown> = {}) => (
    <Chart animationDuration={0} data={data} xDataKey="date" yDomainTweenDuration={40} {...props}>
      <FakeLine dataKey="value" />
      <DomainProbe />
    </Chart>
  );

  it("grows and shrinks, through values in between", async () => {
    const { rerender } = render(chart(rows(1, 10)));
    await waitFor(() => covers(10));

    const held: HeldTween[] = (tweens.held = []);
    rerender(chart(rows(100, 1000)));
    expect(held).toHaveLength(1);
    act(() => held[0]?.frame(0.5));
    expect(domain()[1]).toBeGreaterThan(20);
    expect(domain()[1]).toBeLessThan(1000);
    act(() => held[0]?.finish());
    covers(1000);

    rerender(chart(rows(1, 10)));
    expect(held).toHaveLength(2);
    act(() => held[1]?.finish());
    covers(10);
  });

  it("reaches negative values", async () => {
    const { rerender } = render(chart(rows(1, 10)));
    rerender(chart(rows(-500, 10)));
    await waitFor(() => expect(domain()[0]).toBeLessThanOrEqual(-500));
  });

  it("snaps under reduced motion", async () => {
    motionState.reduced = true;
    const { rerender } = render(chart(rows(1, 10), { yDomainTweenDuration: 5000 }));
    painted = [];
    rerender(chart(rows(100, 1000), { yDomainTweenDuration: 5000 }));
    covers(1000);
    expect(new Set(painted.map((d) => d.left?.[1])).size).toBeLessThanOrEqual(2);
  });
});

describe("the value axis follows new data in the harder cases (#672)", () => {
  it.each([
    ["LineChart", LineChart],
    ["AreaChart", AreaChart],
  ] as const)("%s: snaps with yDomainTween={false}", (_name, Chart) => {
    const chart = (data: Row[]) => (
      <Chart
        animationDuration={0}
        data={data}
        xDataKey="date"
        yDomainTween={false}
        yDomainTweenDuration={5000}
      >
        <FakeLine dataKey="value" />
        <DomainProbe />
      </Chart>
    );
    const { rerender } = render(chart(rows(1, 10)));
    rerender(chart(rows(100, 1000)));
    covers(1000);
  });

  it("does not replay the entrance", async () => {
    const phases: ChartPhase[] = [];
    // One identity: a new callback is told the current phase again.
    const report = (phase: ChartPhase) => {
      phases.push(phase);
    };
    const chart = (data: Row[]) => (
      <LineChart
        animationDuration={20}
        data={data}
        onPhaseChange={report}
        xDataKey="date"
        yDomainTweenDuration={20}
      >
        <FakeLine dataKey="value" />
        <DomainProbe />
      </LineChart>
    );
    const { rerender } = render(chart(rows(1, 10)));
    // Mount rests in "ready", then plays the entrance once.
    await waitFor(() => expect(phases.slice(-2)).toEqual(["revealing", "ready"]));
    phases.length = 0;
    rerender(chart(rows(100, 1000)));
    await waitFor(() => covers(1000));
    expect(phases).toEqual([]);
  });

  it("moves each of two axes on its own", async () => {
    const chart = (data: Row[]) => (
      <LineChart animationDuration={0} data={data} xDataKey="date" yDomainTweenDuration={20}>
        <FakeLine dataKey="value" yAxisId="left" />
        <FakeLine dataKey="other" yAxisId="right" />
        <DomainProbe />
      </LineChart>
    );
    const { rerender } = render(chart(rows(1, 10)));
    await waitFor(() => covers(10));
    const right = domain("right");
    rerender(chart(rows(100, 1000)));
    await waitFor(() => covers(1000));
    expect(domain("right")).toEqual(right);
  });

  it("fits the visible series when data changes while one is hidden, then all of them", async () => {
    const data = (scale: number): Row[] => [
      { date: day(1), a: 10 * scale, b: 100 * scale },
      { date: day(2), a: 20 * scale, b: 90 * scale },
    ];
    const chart = (scale: number) => (
      <LineChart
        animationDuration={0}
        data={data(scale)}
        legend={{ interactive: "toggle" }}
        xDataKey="date"
        yDomainTweenDuration={20}
      >
        <FakeLine dataKey="a" />
        <FakeLine dataKey="b" />
        <DomainProbe />
      </LineChart>
    );
    const { container, rerender } = render(chart(1));
    const toggle = container.querySelectorAll(
      ".legend-container button[aria-pressed]",
    )[1] as HTMLButtonElement;
    fireEvent.click(toggle);
    await waitFor(() => covers(20));
    rerender(chart(100));
    await waitFor(() => covers(2000));
    // A toggle and a data change on top of each other: the last target wins.
    fireEvent.click(toggle);
    rerender(chart(10));
    await waitFor(() => covers(1000));
    await new Promise((resolve) => setTimeout(resolve, 60));
    covers(1000);
  });

  it("finishes a running tween when an unrelated re-render lands in the middle", async () => {
    const chart = (data: Row[], xDomain: [Date, Date]) => (
      <LineChart
        animationDuration={0}
        data={data}
        xDataKey="date"
        xDomain={xDomain}
        yDomainTweenDuration={120}
      >
        <FakeLine dataKey="value" />
        <DomainProbe />
      </LineChart>
    );
    const big = rows(100, 1000, 100);
    const { rerender } = render(chart(rows(1, 10, 1), [day(1), day(3)]));
    rerender(chart(big, [day(1), day(3)]));
    await waitFor(() => expect(domain()[1]).toBeGreaterThan(15));
    rerender(chart(big, [day(1), day(2)]));
    await waitFor(() => covers(1000));
  });

  it("holds still under a pan, but not under new data in the same window", async () => {
    const chart = (data: Row[], xDomain: [Date, Date]) => (
      <LineChart
        animationDuration={0}
        data={data}
        xDataKey="date"
        xDomain={xDomain}
        yDomainTweenDuration={0}
      >
        <FakeLine dataKey="value" />
        <DomainProbe />
      </LineChart>
    );
    const { rerender } = render(chart(rows(10, 10, 80, 80), [day(3), day(4)]));
    await waitFor(() => covers(80));
    const before = domain();
    rerender(chart(rows(10, 10, 80, 80), [day(1), day(2)]));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(domain()).toEqual(before);

    rerender(chart(rows(10, 10, 800, 800), [day(3), day(4)]));
    await waitFor(() => covers(800));
  });

  describe("zoom", () => {
    const wide = rows(10, 12, 11, 10, 500, 900, 800, 700);
    const chart = (data: Row[], xDomain?: [Date, Date], props: Record<string, unknown> = {}) => (
      <LineChart
        animationDuration={0}
        data={data}
        xDataKey="date"
        xDomain={xDomain}
        yDomainTween={false}
        {...props}
      >
        <FakeLine dataKey="value" />
        <DomainProbe />
      </LineChart>
    );

    it("holds the axis through zoom, pan and reset", () => {
      const { rerender } = render(chart(wide));
      covers(900);
      const full = domain();
      for (const window of [[1, 4], [5, 8], [2, 3], undefined] as const) {
        rerender(chart(wide, window && [day(window[0]), day(window[1])]));
        expect(domain()).toEqual(full);
      }
    });

    it("keeps every row on the axis when data changes during a zoom", () => {
      const { rerender } = render(chart(wide));
      rerender(chart(wide, [day(1), day(4)]));
      const grown = wide.map((row) => ({ ...row, value: (row.value as number) * 10 }));
      rerender(chart(grown, [day(1), day(4)]));
      covers(9000);
      rerender(chart(grown, [day(5), day(8)]));
      covers(9000);
      rerender(chart(grown));
      covers(9000);
    });

    it("fits all rows once a window it started with is removed", () => {
      const { rerender } = render(chart(wide, [day(1), day(4)]));
      covers(12);
      rerender(chart(wide, [day(5), day(8)]));
      covers(12);
      rerender(chart(wide));
      covers(900);
    });

    it("follows a sliding window whose new rows leave the overall range alone", () => {
      const { rerender } = render(chart(rows(1000, 10, 10, 10), [day(2), day(4)]));
      covers(10);
      rerender(chart(rows(1000, 10, 10, 10, 500), [day(3), day(5)]));
      covers(500);
    });

    it("still follows the window when asked to", () => {
      const follow = { tweenYDomainOnXDomainChange: true };
      const { rerender } = render(chart(wide, undefined, follow));
      rerender(chart(wide, [day(1), day(4)], follow));
      covers(12);
      rerender(chart(wide, undefined, follow));
      covers(900);
    });

    it.each([
      ["LineChart", LineChart],
      ["AreaChart", AreaChart],
    ] as const)("%s: the + and 0 keys leave the axis alone", (_name, Chart) => {
      // The peak is the last row, so zooming in on the middle leaves it out.
      const lateSpike = rows(10, 12, 11, 10, 12, 11, 10, 900);
      const { container } = render(
        <Chart animationDuration={0} data={lateSpike} xDataKey="date" yDomainTween={false}>
          <FakeLine dataKey="value" />
          <DomainProbe />
        </Chart>,
      );
      const root = container.querySelector("[data-chart-breakpoint]") as HTMLElement;
      const full = domain();
      covers(900);
      for (const key of ["+", "+", "0"]) {
        fireEvent.keyDown(root, { key });
        expect(domain()).toEqual(full);
        // The zoom itself did happen: its controls show until the reset.
        expect(container.querySelector('[data-slot="chart-zoom-controls"]') !== null).toBe(
          key === "+",
        );
      }
    });
  });

  it("reaches ready while data keeps changing, then shows the latest", async () => {
    const phases: ChartPhase[] = [];
    const report = (phase: ChartPhase) => {
      phases.push(phase);
    };
    const chart = (status: "loading" | "ready", data: Row[]) => (
      <LineChart
        animationDuration={0}
        data={data}
        onPhaseChange={report}
        status={status}
        xDataKey="date"
      >
        <FakeLine dataKey="value" />
        <DomainProbe />
      </LineChart>
    );
    const { rerender } = render(chart("loading", []));
    const held: HeldTween[] = (tweens.held = []);
    rerender(chart("ready", rows(1, 1000)));
    expect(phases.at(-1)).toBe("gridTweenReady");
    for (const top of [2000, 3000, 4000]) {
      rerender(chart("ready", rows(1, top)));
    }
    // One clock: the updates neither stopped the phase's tween nor started another.
    expect(held.map((tween) => tween.stopped)).toEqual([false]);
    act(() => held[0]?.finish());
    expect(phases.at(-1)).toBe("ready");
    covers(4000);
  });

  it.each(["line", "area"] as const)("AutoChart: a %s spec gets new ticks", async (type) => {
    const spec = (data: Row[]) => ({
      type,
      x: "date",
      series: [{ key: "value" }],
      data,
    });
    const top = (container: HTMLElement) =>
      Math.max(
        ...[...container.querySelectorAll('[data-slot="y-axis"] span')].map((node) =>
          Number((node.textContent ?? "").replace(/,/g, "").replace("K", "000")),
        ),
      );
    const { container, rerender } = render(<AutoChart spec={spec(rows(1, 10))} />);
    await waitFor(() => expect(top(container)).toBeGreaterThanOrEqual(10));
    expect(top(container)).toBeLessThan(100);
    rerender(<AutoChart spec={spec(rows(100, 1000))} />);
    await waitFor(() => expect(top(container)).toBeGreaterThanOrEqual(1000), { timeout: 4000 });
  });
});
