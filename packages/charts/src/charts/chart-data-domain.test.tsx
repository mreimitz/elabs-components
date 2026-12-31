/**
 * The value axis follows the data (#672).
 *
 * The drawn y-domain lives in state so it can tween. It used to move only on a
 * phase change, a legend toggle or an opted-in brush, so new `data` on a mounted
 * line or area chart was drawn off the plot against the old axis.
 */
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const motionState = vi.hoisted(() => ({ reduced: false }));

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
    painted = [];
    const { rerender } = render(chart(rows(1, 10)));
    await waitFor(() => covers(10));

    painted = [];
    rerender(chart(rows(100, 1000)));
    await waitFor(() => covers(1000));
    expect(painted.some((d) => (d.left?.[1] ?? 0) > 20 && (d.left?.[1] ?? 0) < 1000)).toBe(true);

    rerender(chart(rows(1, 10)));
    await waitFor(() => covers(10));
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
