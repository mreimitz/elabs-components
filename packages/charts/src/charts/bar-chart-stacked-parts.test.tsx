/**
 * Plain `stacked` bars (issue 665): every part stands on the one before it and
 * is as long as its value, lying or standing, with or without a negative value,
 * with or without labels. A label stands in the middle of its own part.
 */
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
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

import { Bar, type BarProps } from "./bar";
import { BarChart, type BarChartProps } from "./bar-chart";
import { type TooltipData, useChart, useChartHover, useYScale } from "./chart-context";
import { YAxis } from "./y-axis";

afterEach(cleanup);

const KEYS = ["a", "b", "c"] as const;
type Key = (typeof KEYS)[number];
type Row = { name: string } & Record<Key, number>;
const FILLS: Record<Key, string> = {
  a: "var(--chart-1)",
  b: "var(--chart-2)",
  c: "var(--chart-3)",
};
const POSITIVE: Row[] = [
  { name: "North", a: 40, b: 25, c: 35 },
  { name: "South", a: 30, b: 40, c: 20 },
];
const WITH_NEGATIVE: Row[] = [
  { name: "North", a: 40, b: -12, c: 35 },
  { name: "South", a: 30, b: 40, c: 20 },
];

const probe: {
  scale: (value: number) => number;
  scaleOf: (axis: string, value: number) => number;
  innerWidth: number;
  innerHeight: number;
  tooltip: TooltipData | null;
} = {
  scale: () => Number.NaN,
  scaleOf: () => Number.NaN,
  innerWidth: 0,
  innerHeight: 0,
  tooltip: null,
};

function Probe() {
  const { orientation, yScale, yScales, innerWidth, innerHeight } = useChart();
  const perAxis = useYScale();
  const scale = orientation === "horizontal" ? yScale : perAxis;
  probe.scale = (value) => scale(value) ?? Number.NaN;
  probe.scaleOf = (axis, value) => (yScales[axis] ?? yScale)(value) ?? Number.NaN;
  probe.innerWidth = innerWidth;
  probe.innerHeight = innerHeight;
  probe.tooltip = useChartHover().tooltipData;
  return null;
}

function renderStack(
  data: Row[],
  props: Partial<Omit<BarChartProps, "children" | "data">> = {},
  barProps: Partial<BarProps> | ((key: Key) => Partial<BarProps>) = {},
  axis?: ReactNode,
) {
  return render(
    <BarChart data={data} stacked xDataKey="name" {...props}>
      {axis}
      {KEYS.map((key) => (
        <Bar
          animate={false}
          dataKey={key}
          fill={FILLS[key]}
          key={key}
          lineCap={4}
          {...(typeof barProps === "function" ? barProps(key) : barProps)}
        />
      ))}
      <Probe />
    </BarChart>,
  );
}

const num = (el: Element, attr: string) => Number(el.getAttribute(attr));

function partOf(container: HTMLElement, key: Key, row: number): Element {
  const rect = container.querySelectorAll(`rect[fill="${FILLS[key]}"]`)[row];
  if (!rect) throw new Error(`no part ${key} in row ${row}`);
  return rect;
}

/** The label drawn with a part: the two share a `<g>`; an unlabelled part sits in the series group. */
function labelOf(rect: Element): Element | null {
  const group = rect.parentElement;
  return group?.classList.length === 0 ? group.querySelector("text") : null;
}

/** A part's two ends along the value axis, in plot pixels (`lo` < `hi`). */
function spanOf(rect: Element, horizontal: boolean) {
  const start = num(rect, horizontal ? "x" : "y");
  return { lo: start, hi: start + num(rect, horizontal ? "width" : "height") };
}

const cases = (["vertical", "horizontal"] as const).flatMap((orientation) =>
  [
    { values: "all positive", data: POSITIVE },
    { values: "one of them -12", data: WITH_NEGATIVE },
  ].flatMap((set) => [false, true].map((labels) => ({ orientation, labels, ...set }))),
);

describe("BarChart plain stack: each part stands on the one before (issue 665)", () => {
  it.each(cases)("$orientation, $values, labels: $labels", ({ orientation, data, labels }) => {
    const horizontal = orientation === "horizontal";
    const { container } = renderStack(data, { orientation }, { labels });
    const plot = horizontal ? probe.innerWidth : probe.innerHeight;

    data.forEach((row, i) => {
      let up = 0;
      let down = 0;
      for (const key of KEYS) {
        const value = row[key];
        const from = value < 0 ? down : up;
        const to = from + value;
        if (value < 0) down = to;
        else up = to;

        const span = spanOf(partOf(container, key, i), horizontal);
        const ends = [probe.scale(from), probe.scale(to)];
        // Within half a pixel of the one shared zero line's own stack.
        expect(Math.abs(span.lo - Math.min(...ends))).toBeLessThan(0.5);
        expect(Math.abs(span.hi - Math.max(...ends))).toBeLessThan(0.5);
        const length = Math.abs(probe.scale(value) - probe.scale(0));
        expect(Math.abs(span.hi - span.lo - length)).toBeLessThan(1);
        expect(span.lo).toBeGreaterThanOrEqual(-0.5);
        expect(span.hi).toBeLessThanOrEqual(plot + 0.5);

        if (labels) {
          const rect = partOf(container, key, i);
          const text = labelOf(rect);
          // A part shorter than 24 px along the value axis stays unlabelled.
          if (length < 24) {
            expect(text === null).toBe(true);
          } else {
            const at = num(text as Element, horizontal ? "x" : "y");
            expect(Math.abs(at - (span.lo + span.hi) / 2)).toBeLessThan(1);
          }
        }
      }
    });
  });

  it("an ordinary standing stack keeps its look: only the last series is rounded", () => {
    const { container } = renderStack(POSITIVE);
    for (const row of [0, 1]) {
      expect(KEYS.map((key) => num(partOf(container, key, row), "rx"))).toEqual([0, 0, 4]);
    }
  });

  it("an ordinary standing stack with a gap keeps every part rounded", () => {
    const { container } = renderStack(POSITIVE, { stackGap: 4 });
    expect(KEYS.map((key) => num(partOf(container, key, 0), "rx"))).toEqual([4, 4, 4]);
  });

  it("an ordered or totalled stack keeps its square parts", () => {
    const { container, unmount } = renderStack(POSITIVE, { stackOrder: "asc" });
    expect(KEYS.map((key) => num(partOf(container, key, 0), "rx"))).toEqual([0, 0, 0]);
    unmount();
    const totals = renderStack(POSITIVE, { showTotals: true });
    expect(KEYS.map((key) => num(partOf(totals.container, key, 0), "rx"))).toEqual([0, 0, 0]);
  });

  it("one unusable value draws nothing and leaves the other parts in place", () => {
    const { container } = renderStack([
      { name: "North", a: 40, b: Number.NaN, c: 35 },
      { name: "South", a: 30, b: Number.POSITIVE_INFINITY, c: 20 },
    ]);
    expect(container.querySelectorAll(`rect[fill="${FILLS.b}"]`).length).toBe(0);
    const c = spanOf(partOf(container, "c", 0), false);
    expect(c.hi).toBeCloseTo(probe.scale(40), 6);
    expect(c.lo).toBeCloseTo(probe.scale(75), 6);
    expect(c.lo).toBeGreaterThan(0);
  });

  it("the tooltip dot of a negative part sits on its outer end", async () => {
    const { container } = renderStack(WITH_NEGATIVE, { animationDuration: 0 });
    const layer = container.querySelector('g[style*="cursor"]') as SVGGElement;
    await waitFor(() => {
      fireEvent.mouseMove(layer, { clientX: 100, clientY: 100 });
      expect(probe.tooltip).not.toBeNull();
    });
    const y = probe.tooltip?.yPositions ?? {};
    expect(y.a).toBeCloseTo(probe.scale(40), 6);
    expect(y.b).toBeCloseTo(probe.scale(-12), 6);
    expect(y.c).toBeCloseTo(probe.scale(75), 6);
  });

  it("the keyboard target of a lying part covers that part", () => {
    const { container } = renderStack(POSITIVE, {
      onDatapointClick: () => undefined,
      orientation: "horizontal",
    });
    const targets = [...container.querySelectorAll<HTMLElement>("button")];
    expect(targets).toHaveLength(6);
    const widths = targets.map((el) => Number.parseFloat(el.style.width)).sort((x, y) => x - y);
    const drawn = [0, 1]
      .flatMap((row) => KEYS.map((key) => num(partOf(container, key, row), "width")))
      .sort((x, y) => x - y);
    widths.forEach((width, i) => expect(width).toBeCloseTo(drawn[i] as number, 3));
  });

  it("a stack that sits wholly on the right axis is drawn on that axis", () => {
    const { container } = renderStack(
      POSITIVE,
      {},
      { yAxisId: "right" },
      <YAxis domain={[0, 200]} position="right" yAxisId="right" />,
    );
    const top = spanOf(partOf(container, "c", 0), false).lo;
    expect(top).toBeCloseTo(probe.scaleOf("right", 100), 6);
    expect(top).toBeGreaterThan(probe.innerHeight * 0.4);
  });

  it("a stack whose series name two axes is still one stack, on one scale", () => {
    const { container } = renderStack(POSITIVE, {}, (key) =>
      key === "c" ? { yAxisId: "right" } : {},
    );
    const [a, b, c] = KEYS.map((key) => spanOf(partOf(container, key, 0), false));
    expect(b?.hi).toBeCloseTo(a?.lo as number, 6);
    expect(c?.hi).toBeCloseTo(b?.lo as number, 6);
    expect(c?.lo).toBeGreaterThanOrEqual(0);
  });

  it("the rungs of a stacked `unit` bar start at the part, not at the zero line", () => {
    const { container } = renderStack(POSITIVE, {}, { unit: 5 });
    const stacks = [...container.querySelectorAll('[data-slot="unit-stack"]')];
    // Series by series, two rows each: a = [0, 40], b = [40, 65], c = [65, 100] in row 0.
    const ends = [
      [0, 40],
      [40, 65],
      [65, 100],
    ] as const;
    ends.forEach(([from, to], series) => {
      const rungs = [
        ...(stacks[series * 2] as Element).querySelectorAll('[data-slot="unit-stack-unit"]'),
      ].map((rung) => num(rung, "y1"));
      expect(rungs).toHaveLength((to - from) / 5);
      // The first rung is one unit in from the part's start, the last on its end.
      expect(Math.max(...rungs)).toBeCloseTo(probe.scale(from + 5), 3);
      expect(Math.min(...rungs)).toBeCloseTo(probe.scale(to), 3);
    });
  });
});
