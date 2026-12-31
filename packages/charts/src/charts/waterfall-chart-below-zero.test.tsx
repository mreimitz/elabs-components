/**
 * A waterfall whose running total drops below zero (issue 666): every bar stays
 * inside the plot, so none runs over the step names under (or beside) it.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// ChartParentSize uses ResizeObserver + real DOM measurement which jsdom lacks.
vi.mock("./chart-parent-size", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- vi.mock factory is hoisted; lazy require avoids TDZ
  const React = require("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) => React.createElement("div", null, children({ width: 560, height: 288 })),
  };
});

import { computeWaterfallRows, WaterfallChart, type WaterfallDatum } from "./waterfall-chart";
import { computeWaterfallZoomDomain } from "./waterfall-steps";

afterEach(cleanup);

/** The default BarChart margin leaves this plot inside the mocked 560 × 288 box. */
const PLOT = { width: 480, height: 208 };

/** Every x/y a path visits: `M x y`, `H x`, `V y`, `A … x y`. */
function pathBox(d: string) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [, command, args] of d.matchAll(/([MHVA])([^MHVAZ]*)/g)) {
    const n = (args as string)
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (command === "H") xs.push(n[0] as number);
    else if (command === "V") ys.push(n[0] as number);
    else {
      xs.push(n[n.length - 2] as number);
      ys.push(n[n.length - 1] as number);
    }
  }
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

const boxes = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="waterfall-chart-step"]')].map((el) =>
    pathBox(el.getAttribute("d") ?? ""),
  );

const fixtures: { name: string; data: WaterfallDatum[]; sort?: "decreasesFirst" }[] = [
  {
    name: "a first step below zero",
    data: [
      { label: "Airport", value: -40 },
      { label: "Harbour", value: 100 },
      { kind: "total", label: "Total", value: 60 },
    ],
  },
  {
    name: "decreases sorted first",
    data: [
      { label: "Harbour", value: 100 },
      { label: "Airport", value: -40 },
      { label: "Old Town", value: 60 },
      { kind: "total", label: "Total", value: 120 },
    ],
    sort: "decreasesFirst",
  },
  {
    name: "a total that ends below zero",
    data: [
      { label: "Harbour", value: 30 },
      { label: "Airport", value: -100 },
      { kind: "total", label: "Total", value: -70 },
    ],
  },
];

describe("WaterfallChart below zero (issue 666)", () => {
  it.each(
    fixtures.flatMap((fixture) =>
      (["vertical", "horizontal"] as const).map((orientation) => ({ ...fixture, orientation })),
    ),
  )("$orientation, $name: every bar stays in the plot", ({ data, sort, orientation }) => {
    const { container } = render(
      <WaterfallChart
        data={data}
        margin={{ left: 40, right: 40, top: 40, bottom: 40 }}
        orientation={orientation}
        sort={sort}
      />,
    );
    const steps = boxes(container);
    expect(steps).toHaveLength(data.length);
    for (const box of steps) {
      if (orientation === "vertical") {
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(PLOT.height);
        expect(box.bottom - box.top).toBeGreaterThan(10);
      } else {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(PLOT.width);
        expect(box.right - box.left).toBeGreaterThan(10);
      }
    }
  });

  it("zoomToDifferences keeps an all-negative bridge the right way up, steps inside", () => {
    const { domain, zoomed } = computeWaterfallZoomDomain(
      computeWaterfallRows([
        { kind: "total", label: "Start", value: -1000 },
        { label: "Up", value: 20 },
        { label: "Down", value: -50 },
        { kind: "total", label: "End", value: -1030 },
      ]),
    );
    expect(zoomed).toBe(true);
    expect(domain[0]).toBeLessThan(-1030);
    expect(domain[1]).toBeGreaterThan(-980);
    expect(domain[1]).toBeLessThan(0);
  });

  it("zoomToDifferences on a bridge below zero that does not zoom still draws inside the plot", () => {
    const { container } = render(
      <WaterfallChart data={fixtures[2]?.data ?? []} zoomToDifferences />,
    );
    for (const box of boxes(container)) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(PLOT.height);
    }
  });
});
