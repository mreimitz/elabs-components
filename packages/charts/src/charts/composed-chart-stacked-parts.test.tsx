/**
 * `ComposedChart` bars below zero (issue 685): positive and negative parts stack
 * apart, every part starts and ends at its value, and the axis holds the whole
 * stack together with the lines beside it.
 */
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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

import { type TooltipData, useChart, useChartHover } from "./chart-context";
import { ComposedChart, type ComposedChartProps } from "./composed-chart";
import { Line } from "./line";
import { LineChart } from "./line-chart";
import { SeriesBar, type SeriesBarProps } from "./series-bar";
import { YAxis } from "./y-axis";

beforeAll(() => {
  // jsdom has no SVG geometry, which a `Line` measures itself with.
  Object.defineProperty(Element.prototype, "getTotalLength", {
    configurable: true,
    value: () => 0,
  });
});
afterEach(cleanup);

const KEYS = ["a", "b", "c"] as const;
type Key = (typeof KEYS)[number];
type Row = { month: string; net?: number | undefined } & Partial<Record<Key, unknown>>;
const FILLS: Record<Key, string> = {
  a: "var(--chart-1)",
  b: "var(--chart-2)",
  c: "var(--chart-3)",
};
const MIXED: Row[] = [
  { month: "Jan", a: 40, b: -12, c: 35 },
  { month: "Feb", a: 30, b: 40, c: 20 },
];
const ALL_NEGATIVE: Row[] = [
  { month: "Jan", a: -40, b: -12, c: -35 },
  { month: "Feb", a: -30, b: -40, c: -20 },
];

const probe: {
  scaleOf: (axis: string, value: number) => number;
  xOf: (row: number) => number;
  domain: number[];
  innerWidth: number;
  innerHeight: number;
  tooltip: TooltipData | null;
} = {
  scaleOf: () => Number.NaN,
  xOf: () => Number.NaN,
  domain: [],
  innerWidth: 0,
  innerHeight: 0,
  tooltip: null,
};
const scale = (value: number) => probe.scaleOf("left", value);

function Probe() {
  const { data, xAccessor, xScale, yScale, yScales, innerWidth, innerHeight } = useChart();
  probe.scaleOf = (axis, value) => (yScales[axis] ?? yScale)(value) ?? Number.NaN;
  probe.xOf = (row) => xScale(xAccessor(data[row] ?? {})) ?? Number.NaN;
  probe.domain = yScale.domain();
  probe.innerWidth = innerWidth;
  probe.innerHeight = innerHeight;
  probe.tooltip = useChartHover().tooltipData;
  return null;
}

function renderBars(
  data: Row[],
  props: Partial<Omit<ComposedChartProps, "children" | "data">> = {},
  extra?: ReactNode,
  barProps: Partial<SeriesBarProps> = {},
) {
  return render(
    <ComposedChart animationDuration={0} data={data} stacked xDataKey="month" {...props}>
      {KEYS.map((key) => (
        <SeriesBar
          animate={false}
          dataKey={key}
          fill={FILLS[key]}
          key={key}
          radius={4}
          {...barProps}
        />
      ))}
      {extra}
      <Probe />
    </ComposedChart>,
  );
}

const num = (el: Element, attr: string) => Number(el.getAttribute(attr));
const partsOf = (container: HTMLElement, key: Key) => [
  ...container.querySelectorAll(`rect[fill="${FILLS[key]}"]`),
];

/** Every part of every row, against the axis the chart drew. */
function expectPartsAtTheirValues(container: HTMLElement, data: Row[], axis = "left") {
  const drawn: Record<Key, number> = { a: 0, b: 0, c: 0 };
  const at = (value: number) => probe.scaleOf(axis, value);
  for (const row of data) {
    let up = 0;
    let down = 0;
    for (const key of KEYS) {
      const value = row[key];
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      const from = value < 0 ? down : up;
      const to = from + value;
      if (value < 0) down = to;
      else up = to;
      const rect = partsOf(container, key)[drawn[key]++];
      if (!rect) throw new Error(`no part ${key} in ${row.month}`);
      const top = num(rect, "y");
      const bottom = top + num(rect, "height");
      expect(num(rect, "height")).toBeGreaterThanOrEqual(0);
      expect(top).toBeCloseTo(Math.min(at(from), at(to)), 6);
      expect(bottom).toBeCloseTo(Math.max(at(from), at(to)), 6);
      expect(top).toBeGreaterThanOrEqual(-1e-6);
      expect(bottom).toBeLessThanOrEqual(probe.innerHeight + 1e-6);
    }
  }
  for (const key of KEYS) expect(partsOf(container, key)).toHaveLength(drawn[key]);
}

describe("ComposedChart stack below zero (issue 685)", () => {
  it.each<[string, Row[]]>([
    ["one negative part", MIXED],
    ["every part negative", ALL_NEGATIVE],
    [
      "zeros",
      [
        { month: "Jan", a: 0, b: -12, c: 0 },
        { month: "Feb", a: 30, b: 0, c: -20 },
      ],
    ],
    [
      "missing and unusable values",
      [
        { month: "Jan", a: 40, b: Number.NaN, c: -35 },
        { month: "Feb", a: "n/a", b: -40, c: 20 },
        { month: "Mar", a: null, b: 15, c: Number.POSITIVE_INFINITY },
        { month: "Apr" },
      ],
    ],
    [
      "one unusable value in a positive stack",
      [
        { month: "Jan", a: 40, b: Number.NaN, c: 35 },
        { month: "Feb", a: 30, b: 40, c: 20 },
      ],
    ],
  ])("%s: each part starts and ends at its value", (_, data) => {
    const { container } = renderBars(data);
    expectPartsAtTheirValues(container, data);
  });

  it("the axis of an all-negative stack ends at zero", () => {
    renderBars(ALL_NEGATIVE);
    expect(probe.domain[0]).toBeLessThanOrEqual(-90);
    expect(probe.domain[1]).toBe(0);
  });

  it("a stack on the right axis is held by that axis", () => {
    const { container } = renderBars(
      MIXED.map((row) => ({ ...row, net: 1 })),
      {},
      <Line animate={false} dataKey="net" />,
      { yAxisId: "right" },
    );
    expectPartsAtTheirValues(container, MIXED, "right");
  });

  it("two planned axes hold the stack, and share the row of zero", () => {
    const data = MIXED.map((row, i) => ({ ...row, net: i + 2 }));
    const { container } = renderBars(data, { yAxes: {} }, [
      <Line animate={false} dataKey="net" key="net" yAxisId="right" />,
      <YAxis key="left" />,
      <YAxis key="right" position="right" yAxisId="right" />,
    ]);
    expectPartsAtTheirValues(container, data);
    expect(probe.scaleOf("right", 0)).toBeCloseTo(scale(0), 6);
  });

  it.each([
    ["below the stack", -60],
    ["above the stack", 130],
  ])("a line %s fits the same axis", (_, net) => {
    const data = MIXED.map((row) => ({ ...row, net }));
    const { container } = renderBars(data, {}, <Line animate={false} dataKey="net" />);
    expectPartsAtTheirValues(container, data);
    expect(scale(net)).toBeGreaterThanOrEqual(0);
    expect(scale(net)).toBeLessThanOrEqual(probe.innerHeight);
  });

  it.each<[string, Row[]]>([
    ["mixed", MIXED],
    ["all positive", [{ month: "Jan", a: 40, b: 12, c: 35 }, MIXED[1] as Row]],
  ])("an explicit domain below zero keeps a %s stack at its values", (_, data) => {
    const { container } = renderBars(data, {}, <YAxis domain={[-50, 120]} />);
    expect(probe.domain).toEqual([-50, 120]);
    expectPartsAtTheirValues(container, data);
  });

  it("a percent stack counts a negative part as nothing and ends at 100 %", () => {
    const { container } = renderBars(MIXED, { stacked: "percent" }, <YAxis />);
    const [a, b, c] = KEYS.map((key) => partsOf(container, key)[0] as Element) as [
      Element,
      Element,
      Element,
    ];
    expect(num(a, "y")).toBeCloseTo(scale(40 / 75), 6);
    expect(num(b, "height")).toBe(0);
    expect(num(c, "y")).toBeCloseTo(0, 6);
    expect(num(c, "height")).toBeCloseTo(scale(0) - scale(35 / 75), 6);
  });

  it("a percent stack keeps its height beside a line on the right axis", () => {
    const data = MIXED.map((row) => ({ ...row, net: 300 }));
    renderBars(data, { stacked: "percent" });
    const alone = scale(1);
    cleanup();
    const { container } = renderBars(
      data,
      { stacked: "percent" },
      <Line animate={false} dataKey="net" yAxisId="right" />,
    );
    expect(scale(1)).toBeCloseTo(alone, 6);
    for (const el of partsOf(container, "c")) expect(num(el, "y")).toBeCloseTo(alone, 6);
    // The line keeps an axis of its own values.
    expect(probe.scaleOf("right", 300)).toBeGreaterThanOrEqual(0);
    expect(probe.scaleOf("right", 300)).toBeLessThan(probe.innerHeight / 2);
  });

  it("rounds the outer part on each side of zero, and only those", () => {
    const { container } = renderBars([
      { month: "Jan", a: 40, b: -12, c: 35 },
      { month: "Feb", a: 30, b: 40, c: -20 },
      { month: "Mar", a: 30, b: 40, c: 20 },
    ]);
    const radii = [0, 1, 2].map((row) =>
      KEYS.map((key) => num(partsOf(container, key)[row] as Element, "rx")),
    );
    expect(radii).toEqual([
      [0, 4, 4],
      [0, 4, 4],
      [0, 0, 4],
    ]);
  });

  it("cuts stackGap between parts only, never at zero or at the outer ends", () => {
    const { container } = renderBars([{ month: "Jan", a: -40, b: 30, c: -35 }, MIXED[1] as Row], {
      stackGap: 6,
    });
    const endsOf = (key: Key) => {
      const rect = partsOf(container, key)[0] as Element;
      return { top: num(rect, "y"), bottom: num(rect, "y") + num(rect, "height") };
    };
    const [a, b, c] = [endsOf("a"), endsOf("b"), endsOf("c")];
    expect(a.top).toBeCloseTo(scale(0), 6);
    expect(b.bottom).toBeCloseTo(scale(0), 6);
    expect(c.bottom).toBeCloseTo(scale(-75), 6);
    expect(c.top - a.bottom).toBeCloseTo(6, 6);
  });

  it("draws the zero line where the parts meet, and none on an all-positive chart", () => {
    const zeroLines = (container: HTMLElement) =>
      [...container.querySelectorAll('line[stroke="var(--chart-foreground-muted)"]')].map((line) =>
        num(line, "y1"),
      );
    const mixed = renderBars(MIXED);
    expect(zeroLines(mixed.container)).toEqual([scale(0)]);
    mixed.unmount();
    expect(zeroLines(renderBars([MIXED[1] as Row, MIXED[1] as Row]).container)).toEqual([]);
  });

  it("a negative part grows from the zero line, not from the floor of the plot", () => {
    const { container } = renderBars(MIXED, { animationDuration: 1000 }, null, { animate: true });
    const start = partsOf(container, "b")[0] as Element;
    // Motion holds the entrance state as `height="0px"` and a translate.
    expect(start.getAttribute("height")).toBe("0px");
    const y = /translateY\(([-\d.]+)px\)/.exec(start.getAttribute("style") ?? "")?.[1];
    expect(Number(y)).toBeCloseTo(scale(0), 3);
    expect(scale(0)).toBeLessThan(probe.innerHeight);
  });

  it("tooltip dots and keyboard targets sit on each part's outer end", async () => {
    const { container } = renderBars(MIXED, { onDatapointClick: () => undefined });
    const layer = container.querySelector('g[style*="cursor"]') as SVGGElement;
    await waitFor(() => {
      fireEvent.mouseMove(layer, { clientX: 60, clientY: 100 });
      expect(probe.tooltip).not.toBeNull();
    });
    const y = probe.tooltip?.yPositions ?? {};
    expect(y.a).toBeCloseTo(scale(40), 6);
    expect(y.b).toBeCloseTo(scale(-12), 6);
    expect(y.c).toBeCloseTo(scale(75), 6);

    const centres = [...container.querySelectorAll<HTMLElement>("button")].map(
      (el) => Number.parseFloat(el.style.top) + Number.parseFloat(el.style.height) / 2,
    );
    const rows: Array<[number, number, number]> = [
      [40, -12, 75],
      [30, 70, 90],
    ];
    const offset = (centres[0] as number) - scale(40);
    const expected = KEYS.flatMap((_, i) => rows.map((row) => scale(row[i] as number) + offset));
    expect(centres).toHaveLength(6);
    centres.forEach((centre, i) => expect(centre).toBeCloseTo(expected[i] as number, 3));
  });
});

describe("ComposedChart grouped bars below zero (issue 685)", () => {
  it.each([
    ["mixed", MIXED],
    ["all negative", ALL_NEGATIVE],
  ])("%s: each bar runs from the zero line to its value", (_, data) => {
    const { container } = renderBars(data, { stacked: false });
    for (const key of KEYS) {
      data.forEach((row, i) => {
        const rect = partsOf(container, key)[i] as Element;
        const ends = [scale(0), scale(row[key] as number)];
        expect(num(rect, "y")).toBeCloseTo(Math.min(...ends), 6);
        expect(num(rect, "y") + num(rect, "height")).toBeCloseTo(Math.max(...ends), 6);
        expect(num(rect, "y")).toBeGreaterThanOrEqual(-1e-6);
      });
    }
  });
});

describe("a bar's axis and zero (issue 685)", () => {
  const POSITIVE: Row[] = [
    { month: "Jan", a: 60, b: 12, c: 35 },
    { month: "Feb", a: 70, b: 40, c: 20 },
  ];
  /** Every bar's two ends, in plot pixels. */
  const ends = (container: HTMLElement) =>
    [...container.querySelectorAll("g.series-bar rect")].map((rect) => ({
      top: num(rect, "y"),
      bottom: num(rect, "y") + num(rect, "height"),
    }));

  describe.each(["left", "right"])("on the %s axis", (axis) => {
    it.each<[string, boolean, Row[], [number, number], [number, number]]>([
      ["grouped", false, POSITIVE, [50, 150], [0, 150]],
      ["stacked", true, POSITIVE, [50, 150], [0, 150]],
      ["all-negative grouped", false, ALL_NEGATIVE, [-100, -50], [-100, 0]],
      ["all-negative stacked", true, ALL_NEGATIVE, [-100, -50], [-100, 0]],
    ])("%s bars widen a domain that leaves zero out", (_, stacked, data, domain, drawn) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { container } = renderBars(
        data.map((row) => ({ ...row, net: 1 })),
        { stacked },
        [
          <Line animate={false} dataKey="net" key="net" />,
          <YAxis domain={domain} key="axis" yAxisId={axis} />,
        ],
        { yAxisId: axis },
      );
      warn.mockRestore();
      const zero = probe.scaleOf(axis, 0);
      expect(probe.scaleOf(axis, drawn[0])).toBeCloseTo(probe.innerHeight, 6);
      expect(probe.scaleOf(axis, drawn[1])).toBeCloseTo(0, 6);
      if (stacked) expectPartsAtTheirValues(container, data, axis);
      else for (const bar of ends(container)) expect([bar.top, bar.bottom]).toContain(zero);
    });
  });

  // The one host that can leave zero out: its axis is not read as a bar axis.
  it.each<[string, number, [number, number]]>([
    ["positive", 80, [50, 100]],
    ["negative", -80, [-100, -50]],
  ])("a %s bar in a LineChart stops at the edge of the plot", (_, value, domain) => {
    const data = [
      { month: "Jan", a: value, net: value },
      { month: "Feb", a: value, net: value },
    ];
    const { container } = render(
      <LineChart animationDuration={0} data={data} xDataKey="month">
        <Line animate={false} dataKey="net" />
        <SeriesBar animate={false} dataKey="a" />
        <YAxis domain={domain} />
        <Probe />
      </LineChart>,
    );
    expect(probe.domain).toEqual(domain);
    const edge = value > 0 ? probe.innerHeight : 0;
    const bars = ends(container);
    expect(bars).toHaveLength(2);
    for (const bar of bars) {
      expect(value > 0 ? bar.bottom : bar.top).toBeCloseTo(edge, 6);
      expect(value > 0 ? bar.top : bar.bottom).toBeCloseTo(scale(value), 6);
    }
  });

  it.each([
    ["grouped", false],
    ["stacked", true],
  ])("positive %s bars beside a negative line stand on the zero line", (_, stacked) => {
    const data = POSITIVE.map((row) => ({ ...row, net: -30 }));
    const { container } = renderBars(data, { stacked }, <Line animate={false} dataKey="net" />);
    if (stacked) expectPartsAtTheirValues(container, data);
    else for (const bar of ends(container)) expect(bar.bottom).toBeCloseTo(scale(0), 6);
  });
});

describe("the axis holds an all-positive stack and the lines beside it", () => {
  const POSITIVE: Row[] = [
    { month: "Jan", a: 60, b: 40, c: 35 },
    { month: "Feb", a: 70, b: 40, c: 20 },
  ];
  const withNet = (net: number) => POSITIVE.map((row) => ({ ...row, net }));

  it("a line on the right axis leaves the left axis the whole stack", () => {
    const { container } = renderBars(
      withNet(1),
      {},
      <Line animate={false} dataKey="net" yAxisId="right" />,
    );
    expectPartsAtTheirValues(container, POSITIVE);
    expect(probe.domain[0]).toBe(0);
  });

  it("a stack on the right axis is held by that axis", () => {
    const { container } = renderBars(withNet(1), {}, <Line animate={false} dataKey="net" />, {
      yAxisId: "right",
    });
    expectPartsAtTheirValues(container, POSITIVE, "right");
  });

  it("a line below zero fits the axis of the stack", () => {
    const { container } = renderBars(withNet(-30), {}, <Line animate={false} dataKey="net" />);
    expectPartsAtTheirValues(container, POSITIVE);
    expect(scale(-30)).toBeLessThanOrEqual(probe.innerHeight);
  });

  it("an axis that already holds the stack is left as it is", () => {
    // The largest part alone gives [0, 80], and no stack is taller than that.
    const data = [
      { month: "Jan", a: 70, b: 4, c: 4, net: 1 },
      { month: "Feb", a: 60, b: 5, c: 5, net: 2 },
    ];
    const { container } = renderBars(
      data,
      {},
      <Line animate={false} dataKey="net" yAxisId="right" />,
    );
    expect(probe.domain).toEqual([0, 80]);
    expectPartsAtTheirValues(container, data);
  });
});

describe("a stack in a scrolled or zoomed window", () => {
  // No two rows share a stack, so a part on another row's stack is off its value.
  const ROWS = Array.from({ length: 8 }, (_, i) => ({
    month: `m${i}`,
    date: new Date(2024, i, 1),
    a: i < 4 ? 100 - i : 10 + i,
    b: i % 2 ? 20 + i : -20 - i,
    c: 5 + i,
  }));
  const POSITIVE = ROWS.map((row) => ({ ...row, b: Math.abs(row.b) }));
  const indexWindow = (start: number, end: number) => ({ kind: "index" as const, start, end });

  it.each<[string, typeof ROWS]>([
    ["all-positive", POSITIVE],
    ["mixed", ROWS],
  ])("%s: the parts stay on their own row's stack while it scrolls", (_, rows) => {
    const chart = (start: number, end: number) => (
      <ComposedChart
        animationDuration={0}
        data={rows}
        scrollbar="bar"
        stacked
        window={indexWindow(start, end)}
        xDataKey="month"
        xScale="band"
        yDomainTweenDuration={0}
      >
        {KEYS.map((key) => (
          <SeriesBar animate={false} dataKey={key} fill={FILLS[key]} key={key} />
        ))}
        <Probe />
      </ComposedChart>
    );
    const { container, rerender } = render(chart(4, 8));
    expectPartsAtTheirValues(container, rows.slice(4, 8));
    rerender(chart(2, 6));
    expectPartsAtTheirValues(container, rows.slice(2, 6));
  });

  it("a zoomed time window keeps them too", () => {
    const { container } = renderBars(POSITIVE, {
      defaultWindow: { kind: "time", start: ROWS[4]!.date, end: ROWS[7]!.date },
      minSpan: 1,
      scrollbar: "bar",
      xDataKey: "date",
    });
    expectPartsAtTheirValues(container, POSITIVE.slice(4));
  });

  it.each([
    ["all-positive, with a line on the right axis", POSITIVE, 1, "right"],
    ["all-positive, beside a line below zero", POSITIVE, -30, "left"],
    ["mixed", ROWS, 1, "left"],
  ])("%s: the axis still holds taller stacks the window pans to", (_, rows, net, axis) => {
    const data = rows.map((row) => ({ ...row, net }));
    const chart = (start: number, end: number) => (
      <ComposedChart
        animationDuration={0}
        data={data}
        minSpan={1}
        scrollbar="bar"
        stacked
        window={{ kind: "time", start: data[start]!.date, end: data[end]!.date }}
      >
        {KEYS.map((key) => (
          <SeriesBar animate={false} dataKey={key} fill={FILLS[key]} key={key} />
        ))}
        <Line animate={false} dataKey="net" yAxisId={axis} />
        <Probe />
      </ComposedChart>
    );
    const { container, rerender } = render(chart(4, 7));
    expectPartsAtTheirValues(container, rows.slice(4));
    rerender(chart(0, 3));
    expectPartsAtTheirValues(container, rows.slice(0, 4));
  });

  it("a percent stack shows each row's own shares", () => {
    const { container } = renderBars(
      POSITIVE,
      {
        defaultWindow: indexWindow(4, 8),
        scrollbar: "bar",
        stacked: "percent",
        xScale: "band",
      },
      <YAxis />,
    );
    POSITIVE.slice(4).forEach((row, i) => {
      const total = row.a + row.b + row.c;
      expect(num(partsOf(container, "a")[i] as Element, "y")).toBeCloseTo(scale(row.a / total), 6);
      expect(num(partsOf(container, "c")[i] as Element, "y")).toBeCloseTo(0, 6);
    });
  });

  it("keyboard targets sit on the parts of the visible rows", () => {
    const { container } = renderBars(POSITIVE, {
      defaultWindow: indexWindow(4, 8),
      onDatapointClick: () => undefined,
      scrollbar: "bar",
      xScale: "band",
    });
    const centres = [
      ...container.querySelectorAll<HTMLElement>('[data-slot="chart-datapoint-layer-target"]'),
    ].map((el) => Number.parseFloat(el.style.top) + Number.parseFloat(el.style.height) / 2);
    expect(centres).toHaveLength(12);
    const visible = POSITIVE.slice(4);
    const offset = (centres[0] as number) - scale(visible[0]!.a);
    visible.forEach((row, i) =>
      expect(centres[4 + i]).toBeCloseTo(scale(row.a + row.b) + offset, 3),
    );
  });
});

describe("a series toggled off in the legend", () => {
  const DATA: Row[] = [
    { month: "Jan", a: 60, b: 40, c: 35, net: 300 },
    { month: "Feb", a: 70, b: 40, c: 20, net: 300 },
  ];
  const without = (...keys: Array<Key | "net">) =>
    DATA.map((row) => ({ ...row, ...Object.fromEntries(keys.map((key) => [key, undefined])) }));
  const entry = (container: HTMLElement, name: string) =>
    [...container.querySelectorAll("button[aria-pressed]")].find(
      (el) => el.textContent === name,
    ) as Element;
  const toggle = (container: HTMLElement, name: string) => fireEvent.click(entry(container, name));
  const props = {
    legend: { interactive: "toggle" },
    yDomainTweenDuration: 0,
  } satisfies Partial<ComposedChartProps>;

  it("leaves no gap in the stack, and the axis fits what is left", async () => {
    const { container } = renderBars(DATA, props, <Line animate={false} dataKey="net" />);
    toggle(container, "a");
    expectPartsAtTheirValues(container, without("a"));
    toggle(container, "net");
    expectPartsAtTheirValues(container, without("a"));
    await waitFor(() => expect(probe.domain).toEqual([0, 90]));
    toggle(container, "a");
    await waitFor(() => expectPartsAtTheirValues(container, without("net")));
  });

  it("rounds the part that is now outermost", () => {
    const { container } = renderBars(DATA, props);
    toggle(container, "c");
    expect(partsOf(container, "a").map((el) => num(el, "rx"))).toEqual([0, 0]);
    expect(partsOf(container, "b").map((el) => num(el, "rx"))).toEqual([4, 4]);
  });

  it("a percent stack still fills 100 %", () => {
    const { container } = renderBars(DATA, { ...props, stacked: "percent" }, <YAxis />);
    toggle(container, "c");
    for (const el of partsOf(container, "b")) expect(num(el, "y")).toBeCloseTo(0, 6);
  });

  it("hovering a legend entry keeps that series bright, not its neighbour", async () => {
    const { container } = renderBars(DATA, props, <Line animate={false} dataKey="net" />);
    const opacityOf = (key: Key) => num(partsOf(container, key)[0] as Element, "opacity");
    toggle(container, "a");
    fireEvent.mouseEnter(entry(container, "b"));
    await waitFor(() => expect([opacityOf("b"), opacityOf("c")]).toEqual([1, 0.3]));
    // A hidden series has nothing to bring forward, so nothing steps back.
    fireEvent.mouseEnter(entry(container, "a"));
    await waitFor(() => expect([opacityOf("b"), opacityOf("c")]).toEqual([1, 1]));
  });

  it("closes up a group of bars, which stays centred on its row", () => {
    const { container } = renderBars(DATA, { ...props, stacked: false });
    toggle(container, "a");
    const [b, c] = [partsOf(container, "b")[0], partsOf(container, "c")[0]] as [Element, Element];
    const end = num(c, "x") + num(c, "width");
    expect((num(b, "x") + end) / 2).toBeCloseTo(probe.xOf(0), 6);
  });

  it("with every bar off, the line beside them stays where it was across the plot", () => {
    const { container } = renderBars(DATA, props, <Line animate={false} dataKey="net" />);
    const before = probe.xOf(0);
    for (const key of KEYS) toggle(container, key);
    expect(container.querySelectorAll("g.series-bar rect")).toHaveLength(0);
    expect(probe.xOf(0)).toBeCloseTo(before, 6);
  });
});
