/**
 * AreaBand + Grid highlight-line smoke tests.
 *
 * Mounted via a real `LineChart` (no `Line` child — `Line` calls
 * `getTotalLength()` on an SVG path, an API jsdom does not implement; see
 * `line-chart.test.tsx`). `AreaBand` and `Grid`'s highlight lines never touch
 * that API, so they render for real here — unlike most of this package's
 * container tests, this is genuine markup assertion, not a mocked shell.
 *
 * Real render, animation, interaction and a11y are covered by the Storybook
 * story (Charts/LineChart "WithReferenceBand") in a real browser via
 * `pnpm --filter @elabs-ai/components-docs test-storybook`.
 */
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./chart-parent-size", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- vi.mock factory is hoisted; lazy require avoids TDZ
  const React = require("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) =>
      React.createElement(
        "div",
        { "data-testid": "parent-size" },
        children({ width: 560, height: 288 }),
      ),
  };
});

import { AreaBand } from "./area-band";
import { Grid } from "./grid";
import { Line } from "./line";
import { LineChart } from "./line-chart";
import { ReferenceLine } from "./reference-line";
import { YAxis } from "./y-axis";

const bandData = [
  { week: 1, lo: 90, hi: 110 },
  { week: 2, lo: 85, hi: 130 },
  { week: 3, lo: 80, hi: 150 },
];

afterEach(cleanup);

describe("AreaBand", () => {
  it("renders a fill path between lowKey and highKey", () => {
    const { container } = render(
      <LineChart data={bandData} xDataKey="week" xScale="linear">
        <AreaBand highKey="hi" lowKey="lo" />
      </LineChart>,
    );
    const path = container.querySelector('[data-slot="area-band"] path');
    expect(path).toBeInTheDocument();
    expect(path).toHaveAttribute("fill", "var(--chart-ring-background)");
  });

  it("uses a custom fill/opacity when given", () => {
    const { container } = render(
      <LineChart data={bandData} xDataKey="week" xScale="linear">
        <AreaBand fill="var(--chart-2)" fillOpacity={0.2} highKey="hi" lowKey="lo" />
      </LineChart>,
    );
    const path = container.querySelector('[data-slot="area-band"] path');
    expect(path).toHaveAttribute("fill", "var(--chart-2)");
    expect(path).toHaveAttribute("fill-opacity", "0.2");
  });
});

describe("AreaBand against a target (#680)", () => {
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

  type Values = (number | null)[];
  const rowsOf = (values: Values, plan?: Values) =>
    values.map((v, i) => ({ week: i + 1, v, plan: plan?.[i] }));

  function draw(data: Record<string, unknown>[], children: ReactNode) {
    const { container } = render(
      <LineChart data={data} xDataKey="week" xScale="linear">
        {children}
      </LineChart>,
    );
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    return container;
  }

  const side = (root: HTMLElement, name: "above" | "below") =>
    root.querySelector(`[data-slot="area-band-${name}"]`);
  const fillD = (root: HTMLElement, name: "above" | "below") =>
    side(root, name)?.querySelector("path")?.getAttribute("d") ?? "";
  const lineD = (root: HTMLElement) =>
    root.querySelector("path.visx-linepath")?.getAttribute("d") ?? "";
  /** The shape a side is cut to: the element its `clip-path` names. */
  const cut = (root: HTMLElement, name: "above" | "below") => {
    const id = side(root, name)
      ?.getAttribute("clip-path")
      ?.match(/url\(#(.+)\)/)?.[1];
    return root.querySelector(`clipPath[id="${id}"]`)?.firstElementChild ?? null;
  };
  const num = (el: Element | null | undefined, name: string) => Number(el?.getAttribute(name));
  const targetY = (root: HTMLElement) =>
    num(root.querySelector('[data-slot="chart-reference-line"] line'), "y1");
  const points = (d: string) =>
    [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

  // `LineChart` reads its direct children, so the parts are passed as an array, not wrapped.
  const parts = (target: number, curve: "linear" | "monotone" | "natural" | "step") => [
    <AreaBand
      curve={curve}
      fill="var(--chart-2)"
      from={target}
      highKey="v"
      key="band"
      negativeFill="var(--chart-5)"
    />,
    <Line curve={curve} dataKey="v" key="line" />,
    <ReferenceLine key="rule" value={target} />,
  ];

  it("changes side halfway between 5 and 15 for a target of 10", () => {
    const root = draw(rowsOf([5, 15]), parts(10, "linear"));
    const y = targetY(root);
    const [from, to] = points(lineD(root)) as [
      readonly [number, number],
      readonly [number, number],
    ];
    // Where the drawn line meets the edge both fills are cut at.
    const above = cut(root, "above");
    const below = cut(root, "below");
    expect(num(above, "y") + num(above, "height")).toBeCloseTo(y, 6);
    expect(num(below, "y")).toBeCloseTo(y, 6);
    const crossing = from[0] + ((from[1] - y) / (from[1] - to[1])) * (to[0] - from[0]);
    // Path data is rounded to 3 decimals, the scale is not.
    expect(crossing).toBeCloseTo((from[0] + to[0]) / 2, 2);
  });

  it.each(["linear", "monotone", "natural", "step"] as const)(
    "follows the drawn %s line and is cut exactly at the target",
    (curve) => {
      const root = draw(rowsOf([5, 15, 8, 22, 3]), parts(10, curve));
      expect(lineD(root)).not.toBe("");
      for (const name of ["above", "below"] as const) {
        expect(fillD(root, name).startsWith(lineD(root))).toBe(true);
      }
      expect(num(cut(root, "above"), "height")).toBeCloseTo(targetY(root), 6);
      expect(num(cut(root, "below"), "y")).toBeCloseTo(targetY(root), 6);
    },
  );

  it("draws one side only when the series never reaches the other", () => {
    const over = draw(rowsOf([12, 15, 11]), parts(10, "monotone"));
    expect(side(over, "above")).toBeInTheDocument();
    expect(side(over, "below")).not.toBeInTheDocument();
    cleanup();
    const under = draw(rowsOf([2, 5, 1]), parts(10, "monotone"));
    expect(side(under, "above")).not.toBeInTheDocument();
    expect(side(under, "below")).toBeInTheDocument();
  });

  it("shades nothing for values equal to the target, or for a single point", () => {
    const equal = draw(rowsOf([10, 10, 10]), parts(10, "monotone"));
    expect(equal.querySelector('[data-slot="area-band"] path')).not.toBeInTheDocument();
    cleanup();
    const single = draw(rowsOf([15]), parts(10, "monotone"));
    expect(single.querySelector('[data-slot="area-band"] path')).not.toBeInTheDocument();
    expect(single.innerHTML).not.toContain("NaN");
  });

  it("leaves a gap in the fill where the line has one", () => {
    const root = draw(rowsOf([12, 15, null, 14, 18]), parts(10, "linear"));
    const runs = (d: string) => d.split(/(?=M)/);
    const lineRuns = runs(lineD(root));
    const fillRuns = runs(fillD(root, "above"));
    expect(lineRuns).toHaveLength(2);
    expect(fillRuns).toHaveLength(2);
    lineRuns.forEach((run, i) => expect(fillRuns[i]?.startsWith(run)).toBe(true));
  });

  it("bridges a gap the line bridges", () => {
    const { container: root } = render(
      <LineChart data={rowsOf([12, 15, null, 14])} nulls="connect" xDataKey="week" xScale="linear">
        {parts(10, "linear")}
      </LineChart>,
    );
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(lineD(root)).not.toBe("");
    expect(fillD(root, "above").startsWith(lineD(root))).toBe(true);
  });

  it.each([
    ["above the data", [5, 15], 40],
    ["below zero", [5, 15], -20],
    ["of zero under losses", [-5, -15], 0],
  ])("keeps a target %s inside the value axis", (_name, values, target) => {
    const root = draw(rowsOf(values), parts(target, "linear"));
    // `ReferenceLine` draws only inside the plot.
    expect(targetY(root)).toBeGreaterThan(0);
    expect(side(root, target > 0 || values[0]! < 0 ? "below" : "above")).toBeInTheDocument();
  });

  it("keeps a positive target inside a log axis, and draws nothing for one a log axis cannot show", () => {
    const axis = <YAxis key="y" scale="log" />;
    const shown = draw(rowsOf([5, 15]), [...parts(400, "linear"), axis]);
    expect(targetY(shown)).toBeGreaterThan(0);
    expect(side(shown, "below")).toBeInTheDocument();
    cleanup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const refused = draw(rowsOf([5, 15]), [...parts(0, "linear"), axis]);
    expect(refused.querySelector('[data-slot="area-band"]')).not.toBeInTheDocument();
    expect(refused.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(warn.mock.calls.flat().join(" ")).toContain("[AreaBand]");
    warn.mockRestore();
  });

  it("keeps the target on the axis when it moves, and through a zoom", () => {
    const day = (n: number) => new Date(2026, 0, n);
    const data = [5, 15, 8, 6, 12].map((v, i) => ({ day: day(i + 1), v }));
    const chart = (target: number, xDomain?: [Date, Date]) => (
      <LineChart data={data} xDataKey="day" xDomain={xDomain} yDomainTween={false}>
        <AreaBand fill="var(--chart-1)" from={target} highKey="v" negativeFill="var(--chart-2)" />
        <ReferenceLine value={target} />
        <Line dataKey="v" />
      </LineChart>
    );
    const { container, rerender } = render(chart(40));
    const settle = () => act(() => void vi.advanceTimersByTime(2000));
    settle();
    // A reference line draws only inside the axis, so it shows the axis the reader sees.
    const ruleY = () =>
      Number(
        container.querySelector('[data-slot="chart-reference-line"] line')?.getAttribute("y1"),
      );
    const edgeY = () =>
      Number(container.querySelector('clipPath[id^="area-band-below"] rect')?.getAttribute("y"));
    const check = () => {
      expect(edgeY()).toBeGreaterThan(0);
      expect(edgeY()).toBeCloseTo(ruleY(), 3);
    };
    check();
    rerender(chart(900));
    settle();
    check();
    rerender(chart(900, [day(2), day(4)]));
    settle();
    check();
    rerender(chart(40, [day(2), day(4)]));
    settle();
    check();
  });

  it("hatches the lower side, so the two read apart without colour", () => {
    const root = draw(rowsOf([5, 15]), parts(10, "linear"));
    const paint = (name: "above" | "below") =>
      side(root, name)?.querySelector("path")?.getAttribute("fill");
    expect(paint("above")).toBe("var(--chart-2)");
    expect(paint("below")).toMatch(/^url\(#bp-hatch-/);
  });

  it("compares two series edge by edge", () => {
    const root = draw(rowsOf([5, 15, 9], [10, 8, 12]), [
      <AreaBand
        fill="var(--chart-2)"
        highKey="v"
        key="band"
        lowKey="plan"
        negativeFill="var(--chart-5)"
      />,
      <Line dataKey="v" key="v" />,
      <Line dataKey="plan" key="plan" />,
    ]);
    const [v, plan] = [...root.querySelectorAll("path.visx-linepath")].map(
      (path) => path.getAttribute("d") ?? "",
    );
    for (const name of ["above", "below"] as const) {
      expect(fillD(root, name).startsWith(v ?? "-")).toBe(true);
      expect(
        cut(root, name)
          ?.getAttribute("d")
          ?.startsWith(plan ?? "-"),
      ).toBe(true);
    }
  });

  it("no longer spikes a plain band to the top of the plot at a missing value", () => {
    const root = draw(
      [bandData[0]!, { week: 2, lo: null, hi: null }, bandData[2]!, { week: 4, lo: 80, hi: 140 }],
      <AreaBand highKey="hi" lowKey="lo" />,
    );
    const d = root.querySelector('[data-slot="area-band"] path')?.getAttribute("d") ?? "";
    expect(d.match(/M/g)).toHaveLength(2);
  });
});

describe("Grid highlightColumnValues / highlightRowLabel (#…)", () => {
  it("draws one vertical line per highlightColumnValues entry, with a label", () => {
    const { container } = render(
      <LineChart data={bandData} xDataKey="week" xScale="linear">
        <Grid
          highlightColumnLabel={(v) => (v === 2 ? "Today" : undefined)}
          highlightColumnValues={[2]}
        />
      </LineChart>,
    );
    const group = container.querySelector(".chart-grid-highlight-columns");
    expect(group?.querySelectorAll("line")).toHaveLength(1);
    expect(group?.textContent).toBe("Today");
  });

  it("draws a labelled horizontal reference line for highlightRowValues", () => {
    const { container } = render(
      <LineChart data={bandData} xDataKey="week" xScale="linear">
        <Grid
          highlightRowLabel={(v) => `Target ${v}`}
          highlightRowStrokeDasharray="2 3"
          highlightRowValues={[120]}
        />
      </LineChart>,
    );
    const group = container.querySelector(".chart-grid-highlight-rows");
    const line = group?.querySelector("line");
    expect(line).toHaveAttribute("stroke-dasharray", "2 3");
    expect(group?.textContent).toBe("Target 120");
  });

  it("omits the label when the callback returns undefined — no empty text node", () => {
    const { container } = render(
      <LineChart data={bandData} xDataKey="week" xScale="linear">
        <Grid highlightRowLabel={() => undefined} highlightRowValues={[120]} />
      </LineChart>,
    );
    const group = container.querySelector(".chart-grid-highlight-rows");
    expect(group?.querySelector("text")).not.toBeInTheDocument();
  });
});
