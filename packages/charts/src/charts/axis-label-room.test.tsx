/**
 * The margin makes room for wide value-axis labels, and only then (#514).
 * jsdom has no canvas, so `useTextMeasurerOf` answers with its per-character estimate.
 */
import { act, cleanup, render } from "@testing-library/react";
import { cloneElement, Profiler, type ReactElement, type ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const size = vi.hoisted(() => ({ width: 600, height: 300 }));
vi.mock("./chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (box: { width: number; height: number }) => ReactNode;
  }) => children({ ...size }),
}));
// The strip, showing only the insets it was handed.
vi.mock("./navigator/chart-navigator", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./navigator/chart-navigator")>()),
  ChartNavigator: ({ inset }: { inset?: { start?: number; end?: number } }) => (
    <i data-testid="strip">{`${inset?.start}/${inset?.end}`}</i>
  ),
}));
vi.mock("./layout-size", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./layout-size")>()),
  useLayoutMeasure: () => [() => {}, { ...size }],
}));

import { Area } from "./area";
import { AreaChart } from "./area-chart";
import { MAX_VALUE_AXIS_EXTENT, withAxisLabelRoom } from "./axis-label-room";
import { Bar } from "./bar";
import { BarChart } from "./bar-chart";
import { Candlestick } from "./candlestick";
import { CandlestickChart } from "./candlestick-chart";
import { type Margin, useChartStable } from "./chart-context";
import { resolveCartesianMargin } from "./chart-margin";
import { ComposedChart } from "./composed-chart";
import { Line } from "./line";
import { LineChart } from "./line-chart";
import type { NavigatorWindow } from "./navigator/types";
import { Scatter } from "./scatter";
import { ScatterChart } from "./scatter-chart";
import { StaticChartPreviewProvider } from "./static-chart-preview-provider";
import { YAxis } from "./y-axis";

const ROWS = Array.from({ length: 6 }, (_, i) => ({
  date: new Date(2024, 0, i + 1),
  name: `Item ${i}`,
  n: i,
  value: 10 + i * 10,
  other: 20 + i * 5,
  open: 20 + i,
  high: 40 + i,
  low: 10 + i,
  close: 30 + i,
}));

/** "1234 km/h"-long labels: wider than the 40px default, narrower than the cap. */
const wide = (value: number) => `${value} km per h`;
const huge = (value: number) => `${value} kilometres per hour, on average`;
const DEFAULT: Margin = { top: 40, right: 40, bottom: 40, left: 40 };

const margins: Margin[] = [];
const latest = () => margins[margins.length - 1] as Margin;
function Probe() {
  margins.push(useChartStable().margin);
  return null;
}

beforeAll(() => {
  Object.assign(SVGElement.prototype, {
    getTotalLength: () => 100,
    getPointAtLength: () => ({ x: 0, y: 0 }),
  });
});
beforeEach(() => {
  margins.length = 0;
  size.width = 600;
  size.height = 300;
});
afterEach(cleanup);

type Chart = (children: ReactNode, margin?: number | Partial<Margin>) => ReactElement;
const line: Chart = (children, margin) => (
  <LineChart animationDuration={0} data={ROWS} margin={margin}>
    <Line dataKey="value" />
    {children}
    <Probe />
  </LineChart>
);
const CHARTS: Record<string, Chart> = {
  line,
  area: (children, margin) => (
    <AreaChart animationDuration={0} data={ROWS} margin={margin}>
      <Area dataKey="value" />
      {children}
      <Probe />
    </AreaChart>
  ),
  composed: (children, margin) => (
    <ComposedChart animationDuration={0} data={ROWS} margin={margin}>
      <Line dataKey="value" />
      {children}
      <Probe />
    </ComposedChart>
  ),
  bar: (children, margin) => (
    <BarChart animationDuration={0} data={ROWS} margin={margin} xDataKey="name">
      <Bar dataKey="value" />
      {children}
      <Probe />
    </BarChart>
  ),
  scatter: (children, margin) => (
    <ScatterChart animationDuration={0} data={ROWS} margin={margin} xDataKey="date">
      <Scatter dataKey="value" />
      {children}
      <Probe />
    </ScatterChart>
  ),
  candlestick: (children, margin) => (
    <CandlestickChart animationDuration={0} data={ROWS} margin={margin}>
      <Candlestick />
      {children}
      <Probe />
    </CandlestickChart>
  ),
};

describe.each(Object.entries(CHARTS))("%s chart", (_name, chart) => {
  it("keeps its margin when the labels fit", () => {
    render(chart(<YAxis />));
    expect(new Set(margins.map((margin) => JSON.stringify(margin)))).toEqual(
      new Set([JSON.stringify(latest())]),
    );
    expect(latest()).toMatchObject(DEFAULT);
  });

  it("widens the left margin, and no other side, for a wide left axis", () => {
    render(chart(<YAxis formatValue={wide} />));
    expect(latest().left).toBeGreaterThan(40);
    expect(latest().left).toBeLessThanOrEqual(MAX_VALUE_AXIS_EXTENT);
    expect({ ...latest(), left: 40 }).toEqual(DEFAULT);
    // Settled before any child rendered: no narrow first frame.
    expect(margins[0]).toEqual(latest());
  });

  it("widens the right margin for a wide right axis", () => {
    render(chart(<YAxis formatValue={wide} position="right" />));
    expect(latest().right).toBeGreaterThan(40);
    expect({ ...latest(), right: 40 }).toEqual(DEFAULT);
  });

  it("reads the side from the deprecated `orientation`, and `position` over it", () => {
    render(chart(<YAxis formatValue={wide} orientation="right" />));
    expect(latest().right).toBeGreaterThan(40);
    expect(latest().left).toBe(40);
    cleanup();
    render(chart(<YAxis formatValue={wide} orientation="right" position="left" />));
    expect(latest().left).toBeGreaterThan(40);
    expect(latest().right).toBe(40);
  });

  it("leaves the caller's margin alone", () => {
    render(chart(<YAxis formatValue={wide} />, { left: 24 }));
    expect(latest()).toMatchObject({ ...DEFAULT, left: 24 });
    cleanup();
    render(chart(<YAxis formatValue={wide} position="right" />, { right: 12 }));
    expect(latest()).toMatchObject({ ...DEFAULT, right: 12 });
    cleanup();
    render(chart(<YAxis formatValue={wide} />, 30));
    expect(latest()).toMatchObject({ top: 30, right: 30, bottom: 30, left: 30 });
  });

  it("stops at the cap", () => {
    render(chart(<YAxis formatValue={huge} />));
    expect(latest().left).toBe(MAX_VALUE_AXIS_EXTENT);
  });
});

describe("the room", () => {
  it("still grows a side when only another side was set", () => {
    render(line(<YAxis formatValue={wide} />, { top: 8 }));
    expect(latest()).toMatchObject({ top: 8, right: 40 });
    expect(latest().left).toBeGreaterThan(40);
  });

  it("takes at most a third of a narrow chart, and never less than the margin", () => {
    size.width = 240;
    render(line(<YAxis formatValue={huge} />));
    expect(latest().left).toBe(80);
    const base = resolveCartesianMargin(undefined);
    expect(withAxisLabelRoom(base, { left: 300, right: 0 }, 90)).toBe(base);
  });

  it("ignores labels inside the plot, and counts an axis in a fragment", () => {
    render(line(<YAxis formatValue={wide} labelPlacement="inside" />));
    expect(latest()).toMatchObject(DEFAULT);
    cleanup();
    render(
      line(
        <>
          <YAxis formatValue={wide} />
        </>,
      ),
    );
    expect(latest().left).toBeGreaterThan(40);
  });

  it("measures the unit, on the one tick that carries it", () => {
    render(line(<YAxis unit="kilometres" />));
    expect(latest().left).toBeGreaterThan(40);
  });

  it("gives each axis of a two-axis chart its own side", () => {
    render(
      <ComposedChart animationDuration={0} data={ROWS}>
        <Line dataKey="value" />
        <Line dataKey="other" yAxisId="right" />
        <YAxis />
        <YAxis formatValue={wide} position="right" yAxisId="right" />
        <Probe />
      </ComposedChart>,
    );
    expect(latest().left).toBe(40);
    expect(latest().right).toBeGreaterThan(40);
  });

  it("comes to rest, through a re-render, a resize and back", () => {
    let commits = 0;
    const chart = (format: (value: number) => string) => (
      <Profiler id="chart" onRender={() => (commits += 1)}>
        {line(<YAxis formatValue={format} />)}
      </Profiler>
    );
    const view = render(chart(wide));
    const settled = latest();
    for (const [width, height] of [
      [500, 300],
      [500, 180],
      [600, 300],
    ] as const) {
      size.width = width;
      size.height = height;
      margins.length = 0;
      commits = 0;
      view.rerender(chart(wide));
      expect(new Set(margins.map((margin) => margin.left)).size).toBe(1);
      expect(commits).toBeLessThan(10);
    }
    expect(latest()).toEqual(settled);
    // And it gives the room back once the labels are short again.
    view.rerender(chart(String));
    expect(latest()).toMatchObject(DEFAULT);
  });

  it.each(["line", "bar", "candlestick"])("is followed by the navigator strip (%s)", (name) => {
    const defaultWindow: NavigatorWindow =
      name === "bar"
        ? { kind: "index", start: 0, end: 4 }
        : { kind: "time", start: ROWS[0]!.date, end: ROWS[4]!.date };
    const stripInsets = (format: (value: number) => string) => {
      const chart = (CHARTS[name] as Chart)(<YAxis formatValue={format} />);
      const { getByTestId } = render(
        cloneElement(chart as ReactElement<{ defaultWindow?: NavigatorWindow }>, { defaultWindow }),
      );
      const insets = getByTestId("strip").textContent;
      cleanup();
      return insets;
    };
    expect(stripInsets(String)).toBe("40/40");
    const insets = stripInsets(wide);
    expect(latest().left).toBeGreaterThan(40);
    expect(insets).toBe(`${latest().left}/40`);
  });
});

describe("server rendering", () => {
  it.each(Object.keys(CHARTS))(
    "%s: the HTML has the room, and hydrates without a mismatch",
    (name) => {
      const tree = (
        <StaticChartPreviewProvider width={600}>
          {(CHARTS[name] as Chart)(<YAxis formatValue={wide} />)}
        </StaticChartPreviewProvider>
      );
      const html = renderToString(tree);
      expect(latest().left).toBeGreaterThan(40);

      const complaints = vi.spyOn(console, "error").mockImplementation(() => {});
      const host = document.createElement("div");
      host.innerHTML = html;
      document.body.appendChild(host);
      let root: ReturnType<typeof hydrateRoot> | undefined;
      act(() => {
        root = hydrateRoot(host, tree);
      });
      expect(latest().left).toBeGreaterThan(40);
      expect(complaints).not.toHaveBeenCalled();
      complaints.mockRestore();
      act(() => root?.unmount());
      host.remove();
    },
  );
});
