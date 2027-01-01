/**
 * A stacked area is drawn on the axis the reader reads (#664).
 *
 * The stack used to get a private scale while the axis was sized from the
 * largest single series: a stack of 160 stood at the label 100. These tests
 * read each band's edge back through the chart's own value scale.
 */
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("./chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => children({ width: 560, height: 288 }),
}));

import { AutoChart } from "../auto-chart";
import { Area } from "./area";
import { AreaChart, type AreaChartProps } from "./area-chart";
import { type TooltipData, useChartHover, useChartStable } from "./chart-context";
import { Line } from "./line";
import { YAxis } from "./y-axis";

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

afterEach(cleanup);

type Row = Record<string, unknown>;
const month = (n: number) => new Date(2024, n, 1);
const data: Row[] = [
  { date: month(0), a: 10, b: 90, c: 30, target: 300 },
  { date: month(1), a: 20, b: 80, c: 40, target: 300 },
  { date: month(2), a: 30, b: 70, c: 50, target: 300 },
  { date: month(3), a: 40, b: 60, c: 60, target: 300 },
];
const FILLS = { a: "var(--chart-1)", b: "var(--chart-2)", c: "var(--chart-3)" } as const;
type Key = keyof typeof FILLS;
const KEYS = Object.keys(FILLS) as Key[];

type Scales = ReturnType<typeof useChartStable>["yScales"];
const probe: { scales: Scales; tooltip: TooltipData | null } = { scales: {}, tooltip: null };
function Probe() {
  probe.scales = useChartStable().yScales;
  probe.tooltip = useChartHover().tooltipData;
  return null;
}

function stack(props: Partial<AreaChartProps> = {}, axes: Partial<Record<Key, string>> = {}) {
  const { children, ...rest } = props;
  return (
    <AreaChart
      animationDuration={0}
      data={data}
      offset="none"
      xDataKey="date"
      yDomainTween={false}
      {...rest}
    >
      {KEYS.map((key) => (
        <Area curve="linear" dataKey={key} fill={FILLS[key]} key={key} yAxisId={axes[key]} />
      ))}
      {children}
      <Probe />
    </AreaChart>
  );
}

/** Band `key`'s top edge, one value per row, read off the axis `axisId`. */
function edge(container: HTMLElement, key: Key, axisId = "left"): number[] {
  const path = container.querySelector(`path[stroke="${FILLS[key]}"]`);
  const points = [...(path?.getAttribute("d") ?? "").matchAll(/[ML]([-\d.e]+),([-\d.e]+)/g)];
  return points.map((point) => probe.scales[axisId]?.invert(Number(point[2])) ?? Number.NaN);
}

/** Within a hundredth: path coordinates are rounded to three decimals. */
function expectEdges(actual: number[], expected: number[]) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i] as number, 2));
}

const domain = (axisId = "left") => probe.scales[axisId]?.domain() ?? [];

describe('AreaChart offset="none" stands on its own axis (#664)', () => {
  it("reads every upper edge off the axis with no range set", async () => {
    const { container } = render(stack());
    await waitFor(() => expect(edge(container, "a")).toHaveLength(4));
    expectEdges(edge(container, "a"), [10, 20, 30, 40]);
    expectEdges(edge(container, "b"), [100, 100, 100, 100]);
    expectEdges(edge(container, "c"), [130, 140, 150, 160]);
    expect(domain()[0]).toBe(0);
    expect(domain()[1]).toBeGreaterThanOrEqual(160);
    expect(domain()[1]).toBeLessThan(250);
  });

  it("keeps a target line beside the stack, not in it", async () => {
    const { container } = render(
      stack({ children: <Line curve="linear" dataKey="target" stroke="var(--chart-4)" /> }),
    );
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    expectEdges(edge(container, "c"), [130, 140, 150, 160]);
    expect(domain()[1]).toBeGreaterThanOrEqual(300);
    expect(domain()[1]).toBeLessThan(400);
  });

  it("follows the running sum below zero", async () => {
    const signed = data.map((row) => ({ ...row, c: -(row.b as number) - 50 }));
    const { container } = render(stack({ data: signed }));
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    expectEdges(edge(container, "b"), [100, 100, 100, 100]);
    expectEdges(edge(container, "c"), [-40, -30, -20, -10]);
    expect(domain()[0]).toBeLessThanOrEqual(-40);
  });

  it("lets a host domain win", async () => {
    const { container } = render(stack({ children: <YAxis domain={[0, 400]} /> }));
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    expect(domain()).toEqual([0, 400]);
    expectEdges(edge(container, "c"), [130, 140, 150, 160]);
  });

  it("ends every fill at the plot's bottom under a host axis above zero", async () => {
    const { container } = render(stack({ children: <YAxis domain={[90, 130]} /> }));
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    const bottom = Number(probe.scales.left?.range()[0]);
    const fills = [...container.querySelectorAll("path[fill]")].filter((path) =>
      (path.getAttribute("d") ?? "").endsWith("Z"),
    );
    expect(fills.length).toBeGreaterThanOrEqual(KEYS.length);
    for (const path of fills) {
      for (const point of (path.getAttribute("d") ?? "").matchAll(/,([-\d.e]+)/g)) {
        expect(Number(point[1])).toBeLessThanOrEqual(bottom);
      }
    }
  });

  it("leaves a target line out of the navigator shadow's totals", () => {
    // A target that moves: a constant one would only shift the shadow, not reshape it.
    const moving = data.map((row, i) => ({ ...row, target: [300, 100, 500, 50][i] }));
    const shadow = (children?: React.ReactNode) => {
      const { container, unmount } = render(
        stack({
          children,
          data: moving,
          defaultWindow: { kind: "time", start: month(0), end: month(2) },
        }),
      );
      const path = container.querySelector('[data-slot="chart-navigator-shadow"]');
      const d = path?.getAttribute("d");
      unmount();
      return d;
    };
    const alone = shadow();
    expect(alone).toBeTruthy();
    expect(shadow(<Line dataKey="target" stroke="var(--chart-4)" />)).toBe(alone);
  });

  it("stacks each axis by itself", async () => {
    const { container } = render(stack({}, { b: "right", c: "right" }));
    await waitFor(() => expect(edge(container, "c", "right")).toHaveLength(4));
    expectEdges(edge(container, "a"), [10, 20, 30, 40]);
    expectEdges(edge(container, "c", "right"), [120, 120, 120, 120]);
    expect(domain()[1]).toBeLessThan(60);
    expect(domain("right")[1]).toBeGreaterThanOrEqual(120);
  });

  it("restacks onto a tighter axis when a band is hidden, and follows new data", async () => {
    const { container, rerender } = render(stack({ legend: { interactive: "toggle" } }));
    const toggles = container.querySelectorAll(".legend-container button[aria-pressed]");
    fireEvent.click(toggles[1] as HTMLButtonElement);
    await waitFor(() => expectEdges(edge(container, "c"), [40, 60, 80, 100]));
    await waitFor(() => expect(domain()[1]).toBeLessThan(130));

    const tenfold = data.map((row) => ({ ...row, c: (row.c as number) * 10 }));
    rerender(stack({ data: tenfold, legend: { interactive: "toggle" } }));
    await waitFor(() => expectEdges(edge(container, "c"), [310, 420, 530, 640]));
    expect(domain()[1]).toBeGreaterThanOrEqual(640);
  });

  it("puts tooltip dots and keyboard targets on the band's edge", async () => {
    const { container } = render(stack({ onDatapointClick: () => {} }));
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    const plot = container.querySelector("svg g[style]") as SVGGElement;
    fireEvent.mouseMove(plot, { clientX: 519, clientY: 100 });
    await waitFor(() => expect(probe.tooltip).not.toBeNull());
    const { index, yPositions } = probe.tooltip as TooltipData;
    for (const key of KEYS) {
      expect(probe.scales.left?.invert(yPositions[key] as number)).toBeCloseTo(
        edge(container, key)[index] as number,
        3,
      );
    }

    // Targets are listed series by series; each is centred on its mark (margin 40).
    const targets = container.querySelectorAll<HTMLElement>(
      '[data-slot="chart-datapoint-layer-target"]',
    );
    expect(targets).toHaveLength(KEYS.length * data.length);
    const centres = [...targets].map(
      (el) => Number.parseFloat(el.style.top) + Number.parseFloat(el.style.height) / 2 - 40,
    );
    expectEdges(
      centres.map((y) => probe.scales.left?.invert(y) ?? Number.NaN),
      KEYS.flatMap((key) => edge(container, key)),
    );
  });

  it("puts point markers on the band's edge", async () => {
    const { container } = render(
      <AreaChart
        animationDuration={0}
        data={data}
        offset="none"
        xDataKey="date"
        yDomainTween={false}
      >
        <Area curve="linear" dataKey="a" fill={FILLS.a} />
        <Area curve="linear" dataKey="b" fill={FILLS.b} symbols={{ placement: "all" }} />
        <Probe />
      </AreaChart>,
    );
    const markers = () => [...container.querySelectorAll('g[transform*="scale("]')];
    await waitFor(() => expect(markers()).toHaveLength(4));
    for (const marker of markers()) {
      const y = /translate\([^,]+, ([-\d.]+)\)/.exec(marker.getAttribute("transform") ?? "")?.[1];
      expect(probe.scales.left?.invert(Number(y))).toBeCloseTo(100, 3);
    }
  });

  it("draws a stacked AutoChart spec on its axis, faceted or not", async () => {
    const spec = {
      type: "area" as const,
      x: "date",
      stacked: true,
      series: KEYS.map((key) => ({ key, color: FILLS[key] })),
      data: data.flatMap((row) => [
        { ...row, region: "North" },
        { ...row, region: "South" },
      ]),
      facet: { by: "region" },
    };
    const { container } = render(<AutoChart spec={spec} />);
    const tops = () =>
      [...container.querySelectorAll('[data-slot="y-axis"] span')].map((n) =>
        Number(n.textContent),
      );
    await waitFor(() => expect(Math.max(...tops())).toBeGreaterThanOrEqual(150));
    // No band leaves its panel: every y is inside the plot.
    for (const path of container.querySelectorAll(`path[stroke="${FILLS.c}"]`)) {
      for (const point of (path.getAttribute("d") ?? "").matchAll(/,(-?[\d.]+)/g)) {
        expect(Number(point[1])).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("the other offsets draw on the axis too (#664)", () => {
  it('"expand" runs the axis 0 to 1 and prints it as percent', async () => {
    const { container } = render(stack({ offset: "expand", children: <YAxis /> }));
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    expect(domain()).toEqual([0, 1]);
    expectEdges(edge(container, "a"), [10 / 130, 20 / 140, 30 / 150, 40 / 160]);
    expectEdges(edge(container, "c"), [1, 1, 1, 1]);
    const ticks = [...container.querySelectorAll('[data-slot="y-axis"] span')].map(
      (node) => node.textContent,
    );
    expect(ticks).toContain("100%");
  });

  it('"silhouette" centres the axis on zero, so half the total sits either side', async () => {
    const { container } = render(stack({ offset: "silhouette" }));
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    expectEdges(edge(container, "c"), [65, 70, 75, 80]);
    expect(domain()[0]).toBeLessThanOrEqual(-80);
    expect(domain()[1]).toBeGreaterThanOrEqual(80);
  });

  it('"wiggle" keeps a band as thick, on the axis, as its value', async () => {
    const { container } = render(stack({ offset: "wiggle" }));
    await waitFor(() => expect(edge(container, "c")).toHaveLength(4));
    const lower = edge(container, "b");
    expectEdges(
      edge(container, "c").map((top, i) => top - (lower[i] as number)),
      [30, 40, 50, 60],
    );
  });
});
