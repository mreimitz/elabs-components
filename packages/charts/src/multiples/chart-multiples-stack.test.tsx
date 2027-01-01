/**
 * Stacked areas in panels (#664). A panel's axis is pinned by the grid, and the
 * bands are drawn on it, so the grid has to fit the stack the chart draws.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../charts/chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => children({ width: 400, height: 280 }),
}));

import { Area, AreaChart, YAxis } from "../charts";
import type { AreaStackOffset } from "../charts/area-stacked";
import { ChartConfigProvider, useChartFacetScope } from "../charts/chart-config-context";
import { useChartStable } from "../charts/chart-context";
import { ChartMultiples } from "./chart-multiples";

beforeAll(() => {
  // jsdom measures no SVG path.
  Object.assign(SVGElement.prototype, {
    getTotalLength: () => 100,
    getPointAtLength: () => ({ x: 0, y: 0 }),
  });
});

afterEach(cleanup);

/** Panels whose stacks reach 80 and 160; no single series passes 90. */
const STACK_KEYS = ["a", "b", "c"] as const;
const STACK_ROWS = [
  { region: "North", month: new Date(2024, 0, 1), a: 10, b: 90, c: 30, plan: 300 },
  { region: "North", month: new Date(2024, 1, 1), a: 40, b: 60, c: 60, plan: 300 },
  { region: "South", month: new Date(2024, 0, 1), a: 5, b: 45, c: 15, plan: 300 },
  { region: "South", month: new Date(2024, 1, 1), a: 20, b: 30, c: 30, plan: 300 },
];

describe("ChartMultiples of stacked areas (#664)", () => {
  const domains: Record<string, number[]> = {};
  let plotHeight = 0;
  function PanelDomain() {
    const panel = useChartFacetScope()?.panelKey ?? "";
    const { innerHeight, yScales } = useChartStable();
    domains[panel] = yScales.left?.domain() ?? [];
    plotHeight = innerHeight;
    return null;
  }

  function renderStacks(
    offset: AreaStackOffset,
    props: Partial<Parameters<typeof ChartMultiples>[0]> = {},
  ) {
    for (const key of Object.keys(domains)) delete domains[key];
    return render(
      <ChartConfigProvider value={{ breakpoint: "wide" }}>
        <ChartMultiples
          by="region"
          columns={2}
          data={STACK_ROWS}
          dataKeys={[...STACK_KEYS]}
          xDataKey="month"
          {...props}
        >
          {(panel) => (
            <AreaChart animationDuration={0} data={panel.data} offset={offset} xDataKey="month">
              {STACK_KEYS.map((key, i) => (
                <Area curve="linear" dataKey={key} fill={`var(--chart-${i + 1})`} key={key} />
              ))}
              <YAxis />
              <PanelDomain />
            </AreaChart>
          )}
        </ChartMultiples>
      </ChartConfigProvider>,
    );
  }

  /** The bands' reach on the axis, over every panel. */
  const REACH = { none: [0, 160], expand: [0, 1], silhouette: [-80, 80] } as const;

  it.each(["none", "expand", "silhouette"] as const)(
    "%s: one shared axis covers every panel's stack",
    (offset) => {
      renderStacks(offset);
      const [low, high] = REACH[offset];
      expect(domains.North).toEqual(domains.South);
      expect(domains.North?.[0]).toBeLessThanOrEqual(low);
      expect(domains.North?.[1]).toBeGreaterThanOrEqual(high);
      // ... and fits it: not the axis of the raw values.
      expect((domains.North?.[1] ?? 0) - (domains.North?.[0] ?? 0)).toBeLessThanOrEqual(
        (high - low) * 1.5,
      );
    },
  );

  it.each(["none", "expand", "silhouette", "wiggle"] as const)(
    "%s: no band leaves its panel",
    (offset) => {
      const { container } = renderStacks(offset);
      const crests = [...container.querySelectorAll("path[stroke^='var(--chart-']")];
      expect(crests).toHaveLength(STACK_KEYS.length * 2);
      for (const crest of crests) {
        for (const point of (crest.getAttribute("d") ?? "").matchAll(/,(-?[\d.]+)/g)) {
          expect(Number(point[1])).toBeGreaterThanOrEqual(-0.001);
          expect(Number(point[1])).toBeLessThanOrEqual(plotHeight + 0.001);
        }
      }
    },
  );

  it("fits each panel's own stack with independent, rounded scales", () => {
    renderStacks("none", { scales: { y: "independent", rangeRounding: true } });
    expect(domains.North?.[1]).toBeGreaterThanOrEqual(160);
    expect(domains.South?.[1]).toBeGreaterThanOrEqual(80);
    expect(domains.South?.[1]).toBeLessThan(160);
  });

  it("keeps a pinned end, and a baseline beside the stack", () => {
    renderStacks("none", { baseline: { series: "plan" } });
    expect(domains.North?.[1]).toBeGreaterThanOrEqual(300);
    cleanup();
    renderStacks("none", { scales: { yDomain: [0, 500] } });
    expect(domains.North).toEqual([0, 500]);
  });

  it("prints a 0 to 100% axis for expand", () => {
    const { container } = renderStacks("expand");
    const ticks = [...container.querySelectorAll('[data-slot="y-axis"] span')].map(
      (node) => node.textContent,
    );
    expect(ticks).toContain("100%");
    expect(ticks).toContain("0%");
  });
});
