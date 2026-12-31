/**
 * Chart options a stored `ChartSpec` can now carry (#679): waterfall totals by column, one row,
 * step or cell set apart, and the waterfall and heatmap options. Each is compared with the
 * hand-composed chart, mark by mark.
 */
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../charts/chart-parent-size", async () => {
  const React = await import("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) => React.createElement("div", null, children({ width: 560, height: 288 })),
  };
});

import { WaterfallChart } from "../charts";
import { AutoChart } from "./auto-chart";
import type { ChartSpec } from "./chart-spec";
import { explainChartType } from "./infer-chart-type";

beforeAll(() => {
  if (!("getTotalLength" in Element.prototype)) {
    // @ts-expect-error jsdom has no SVG geometry
    Element.prototype.getTotalLength = () => 0;
  }
});
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function draw(node: ReactNode) {
  const { container } = render(<>{node}</>);
  act(() => {
    vi.advanceTimersByTime(1500);
  });
  return container;
}

/** Everything inside the plot, without the ids that differ per instance. */
function plot(root: HTMLElement, slot: string) {
  const node = root.querySelector(`[data-slot="${slot}"]`);
  if (!node) throw new Error(`no ${slot} was drawn`);
  return node.innerHTML
    .replace(/url\(#[^)]*\)/g, "url(#id)")
    .replace(/ (id|clip-path|aria-describedby)="[^"]*"/g, "");
}

const TOTAL_FILL = "var(--chart-foreground)";
const stepFills = (root: HTMLElement) =>
  [...root.querySelectorAll('[data-slot="waterfall-chart-step"]')].map((el) =>
    el.getAttribute("fill"),
  );

const cash = [
  { item: "Opening", amount: 100, role: "total" },
  { item: "Sales", amount: 40, role: "step" },
  { item: "Costs", amount: -30, role: null },
  { item: "Kassenbestand", amount: 110, role: "total" },
];
const bridge = (extra: Partial<ChartSpec> = {}): ChartSpec => ({
  type: "waterfall",
  data: cash,
  x: "item",
  series: ["amount"],
  ...extra,
});

describe("ChartSpec.kindKey", () => {
  it("draws a row marked as a total as a total, whatever it is called", () => {
    const auto = draw(<AutoChart spec={bridge({ kindKey: "role" })} />);
    expect(stepFills(auto)).toEqual([TOTAL_FILL, "var(--chart-1)", "var(--chart-2)", TOTAL_FILL]);
    const bars = plot(auto, "waterfall-chart-bars");
    cleanup();
    const hand = draw(
      <WaterfallChart
        copyValueOnActivate
        data={cash.map((row) => ({
          label: row.item,
          value: row.amount,
          kind: row.role === "total" ? "total" : "step",
        }))}
      />,
    );
    expect(bars).toBe(plot(hand, "waterfall-chart-bars"));
  });

  it("replaces the guess from the label", () => {
    const data = [
      { item: "Net sales", amount: 40, role: "step" },
      { item: "Closing", amount: 40, role: "subtotal" },
    ];
    const auto = draw(<AutoChart spec={bridge({ data, kindKey: "role" })} />);
    expect(stepFills(auto)).toEqual(["var(--chart-1)", TOTAL_FILL]);
  });

  it("keeps the guess from the label without the field", () => {
    const data = [
      { item: "Opening", amount: 100, role: "total" },
      { item: "Net", amount: 100, role: "step" },
    ];
    expect(stepFills(draw(<AutoChart spec={bridge({ data })} />))).toEqual([
      "var(--chart-1)",
      TOTAL_FILL,
    ]);
  });

  it("lets inference recognise a bridge, and never reads the column as an axis", () => {
    expect(explainChartType(bridge({ type: undefined, kindKey: "role" })).type).toBe("waterfall");
    const steps = cash.map((row) => ({ ...row, amount: 1, role: "step" }));
    expect(
      explainChartType(bridge({ type: undefined, data: steps, kindKey: "role" })).type,
    ).not.toBe("waterfall");
  });
});
