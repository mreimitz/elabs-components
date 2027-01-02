import { THEME_COLORS } from "@elabs-ai/components-tokens/drawn-colors";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { assertLabelChildrenContract, assertLabelsSpecContract } from "../../test/doubles";
import { ChartContractError } from "../../test/contract";
import { describeSeries } from "../chart-a11y";
import { SERIES_LABEL_INK_MIX, seriesLabelInk } from "./series-label-ink";
import { ChartConfigProvider } from "../chart-config-context";
import type { ChartBreakpoint } from "../chart-breakpoint";
import { Area } from "../area";
import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import { ComposedChart } from "../composed-chart";
import { Line } from "../line";
import { LineChart } from "../line-chart";
import { Scatter } from "../scatter";
import { ScatterChart } from "../scatter-chart";
import { SeriesBar } from "../series-bar";
import {
  collectLabelRequests,
  defaultSeriesLabel,
  hasDisplayName,
  pickNotableIndices,
  reserveChartLabels,
  resolveSeriesLabelMode,
} from "./use-chart-labels";

// The plot box jsdom cannot measure: 900 × 450 unless a test sets another width.
const box = vi.hoisted(() => ({ width: 900, height: 450 }));

vi.mock("../chart-parent-size", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- vi.mock factory is hoisted; lazy require avoids TDZ
  const React = require("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) => React.createElement(React.Fragment, null, children({ ...box })),
  };
});

// The real hook hands back one size object until the size changes; so does this.
const measured = vi.hoisted(() => ({ current: { width: 0, height: 0 } }));
vi.mock("../layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => {
    if (measured.current.width !== box.width || measured.current.height !== box.height) {
      measured.current = { ...box };
    }
    return [() => undefined, measured.current];
  },
}));

beforeAll(() => {
  // jsdom has no SVG geometry; the line's dash/pulse helpers only need numbers.
  const svgPath = SVGElement.prototype as unknown as {
    getTotalLength?: () => number;
    getPointAtLength?: () => { x: number; y: number };
  };
  svgPath.getTotalLength ??= () => 100;
  svgPath.getPointAtLength ??= () => ({ x: 0, y: 0 });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
});

const data = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((year, i) => ({
  date: new Date(year, 0, 1),
  ebikes: [0, 20, 45, 110, 160, 190, 214, 200, 205][i],
  cargo: [0, 10, 30, 80, 120, 171, 150, 140, 145][i],
  city: [0, 5, 8, 12, 18, 25, 30, 32, 35][i],
  road: [0, -5, -8, -10, -12, -15, -18, -20, -22][i],
}));

function at(breakpoint: ChartBreakpoint, children: ReactNode) {
  box.width = breakpoint === "narrow" ? 380 : 900;
  box.height = breakpoint === "narrow" ? 304 : 450;
  return render(
    <ChartConfigProvider value={{ breakpoint }}>
      <LineChart animationDuration={0} data={data}>
        {children}
      </LineChart>
    </ChartConfigProvider>,
  );
}

const responsiveEnd = { base: "end", narrow: "key" } as const;

const bikes = (
  <>
    <Line dataKey="ebikes" name="E-bikes" seriesLabel={responsiveEnd} />
    <Line dataKey="cargo" name="Cargo bikes" seriesLabel={responsiveEnd} />
    <Line dataKey="city" name="City bikes" seriesLabel={responsiveEnd} />
    <Line dataKey="road" name="Road bikes" seriesLabel={responsiveEnd} />
  </>
);

describe("label engine — series end labels", () => {
  it("paints one end label per series at wide and no key", () => {
    const { container } = at("wide", bikes);
    const labels = [...container.querySelectorAll('[data-slot="series-end-label"]')];
    expect(labels.map((l) => l.textContent)).toEqual([
      "E-bikes",
      "Cargo bikes",
      "City bikes",
      "Road bikes",
    ]);
    expect(container.querySelector('[data-slot="series-key"]')).toBeNull();
  });

  it("moves the names into a key row above the plot at narrow", () => {
    const { container } = at("narrow", bikes);
    expect(container.querySelectorAll('[data-slot="series-end-label"]')).toHaveLength(0);
    const items = [...container.querySelectorAll('[data-slot="series-key-item"]')];
    expect(items.map((i) => i.textContent)).toEqual([
      "E-bikes",
      "Cargo bikes",
      "City bikes",
      "Road bikes",
    ]);
  });

  it("paints label text in a contrast-safe mix of the series stroke; the leader keeps the stroke", () => {
    const { container } = at(
      "wide",
      <Line dataKey="ebikes" stroke="var(--chart-3)" seriesLabel="end" />,
    );
    const group = container.querySelector('[data-slot="series-end-labels"] [data-series="ebikes"]');
    expect(group?.querySelector("line")?.getAttribute("stroke")).toBe("var(--chart-3)");
    expect(group?.querySelector("text")?.getAttribute("fill")).toBe(
      `color-mix(in oklab, var(--chart-3) ${SERIES_LABEL_INK_MIX}%, var(--chart-label))`,
    );
    expect(seriesLabelInk("url(#g)")).toBe("var(--chart-label)");
    // The drawn proof of a website page knows this mix as a colour of the theme (#648).
    expect(THEME_COLORS["--chart-3 as a label"]).toBe(seriesLabelInk("var(--chart-3)"));
  });

  // Maintainer decision 7: the default applies only with two or more Line/Area
  // series, and only to a series whose name is set and differs from its dataKey.
  it("paints no end label by default for a single series, named or not", () => {
    for (const line of [
      <Line key="named" dataKey="ebikes" name="E-bikes" />,
      <Line key="bare" dataKey="ebikes" />,
    ]) {
      const { container, unmount } = at("wide", line);
      expect(container.querySelector('[data-slot="series-end-labels"]')).toBeNull();
      expect(container.querySelector('[data-slot="series-key"]')).toBeNull();
      expect(container.querySelector('[data-slot="chart-labels-unpainted"]')).toBeNull();
      unmount();
    }
  });

  it("labels every series by default when two or more have real names", () => {
    const { container } = at(
      "wide",
      <>
        <Line dataKey="ebikes" name="E-bikes" />
        <Line dataKey="cargo" name="Cargo bikes" />
      </>,
    );
    const labels = [...container.querySelectorAll('[data-slot="series-end-label"]')];
    expect(labels.map((l) => l.textContent)).toEqual(["E-bikes", "Cargo bikes"]);
    expect(container.querySelector('[data-slot="series-key"]')).toBeNull();
  });

  it("skips a series known only by its column name", () => {
    const { container } = at(
      "wide",
      <>
        <Line dataKey="ebikes" name="E-bikes" />
        <Line dataKey="cargo" />
        <Line dataKey="city" name="city" />
      </>,
    );
    const labels = [...container.querySelectorAll('[data-slot="series-end-label"]')];
    expect(labels.map((l) => l.textContent)).toEqual(["E-bikes"]);
  });

  it("lets an explicit seriesLabel win over the default", () => {
    const single = at("wide", <Line dataKey="ebikes" seriesLabel="end" />);
    const labels = [...single.container.querySelectorAll('[data-slot="series-end-label"]')];
    expect(labels.map((l) => l.textContent)).toEqual(["ebikes"]);
    single.unmount();
    const optOut = at(
      "wide",
      <>
        <Line dataKey="ebikes" name="E-bikes" seriesLabel="none" />
        <Line dataKey="cargo" name="Cargo bikes" />
      </>,
    );
    const kept = [...optOut.container.querySelectorAll('[data-slot="series-end-label"]')];
    expect(kept.map((l) => l.textContent)).toEqual(["Cargo bikes"]);
  });

  it('renders no labels with seriesLabel="none" (the opt-out)', () => {
    const { container } = at("wide", <Line dataKey="ebikes" seriesLabel="none" />);
    expect(container.querySelector('[data-slot="series-end-labels"]')).toBeNull();
    expect(container.querySelector('[data-slot="series-key"]')).toBeNull();
    expect(container.querySelector('[data-slot="chart-labels-unpainted"]')).toBeNull();
  });

  it("defaults to the key at narrow only when a ChartLegend is composed", () => {
    expect(defaultSeriesLabel(true)).toEqual({ base: "end", narrow: "key" });
    expect(defaultSeriesLabel(false)).toBe("end");
    const request = { seriesLabel: undefined, hasDisplayName: true };
    const legend = { hasLegend: true, seriesCount: 2 };
    const bare = { hasLegend: false, seriesCount: 2 };
    expect(resolveSeriesLabelMode(request, legend, "narrow")).toBe("key");
    expect(resolveSeriesLabelMode(request, legend, "wide")).toBe("end");
    expect(resolveSeriesLabelMode(request, bare, "narrow")).toBe("end");
    expect(resolveSeriesLabelMode(request, { ...bare, seriesCount: 1 }, "wide")).toBe("none");
    expect(resolveSeriesLabelMode({ ...request, hasDisplayName: false }, bare, "wide")).toBe(
      "none",
    );
    expect(hasDisplayName("E-bikes", "ebikes")).toBe(true);
    expect(hasDisplayName("ebikes", "ebikes")).toBe(false);
    expect(hasDisplayName(undefined, "ebikes")).toBe(false);
    expect(hasDisplayName("  ", "ebikes")).toBe(false);
  });

  it("moves end labels into the key when they would take over a third of the plot", () => {
    const series = [
      { dataKey: "a", name: "A very long series name", stroke: "x" },
      { dataKey: "b", name: "B", stroke: "y" },
    ].map((s) => ({
      ...s,
      yAxisId: undefined,
      seriesLabel: undefined,
      hasDisplayName: true,
      valueLabels: null,
    }));
    const measure = (text: string) => text.length * 6;
    const roomy = reserveChartLabels({ series, hasLegend: false }, "wide", measure, 40, 820);
    expect(roomy.endSeries.map((s) => s.dataKey)).toEqual(["a", "b"]);
    expect(roomy.keyItems).toEqual([]);
    const tight = reserveChartLabels({ series, hasLegend: false }, "narrow", measure, 40, 300);
    expect(tight.endSeries).toEqual([]);
    expect(tight.keyItems.map((k) => k.dataKey)).toEqual(["a", "b"]);
    expect(tight.right).toBe(0);
    expect(tight.top).toBeGreaterThan(0);
  });

  it("shortens a key name that is wider than the chart, and leaves the others alone", () => {
    const long = "Donaudampfschifffahrtsgesellschaftskapitänsmütze";
    const series = [
      { dataKey: "a", name: long, stroke: "x" },
      { dataKey: "b", name: "Hamburg", stroke: "y" },
    ].map((s) => ({
      ...s,
      yAxisId: undefined,
      seriesLabel: undefined,
      hasDisplayName: true,
      valueLabels: null,
    }));
    const measure = (text: string) => text.length * 6;
    const { keyItems, keyLayout } = reserveChartLabels(
      { series, hasLegend: false },
      "narrow",
      measure,
      0,
      200,
    );
    // The names other parts read stay whole; only the drawn row is cut.
    expect(keyItems.map((item) => item.name)).toEqual([long, "Hamburg"]);
    expect(keyLayout[0]?.name).toMatch(/^Donau.*…$/);
    expect(measure(keyLayout[0]?.name ?? "")).toBeLessThan(200);
    expect(keyLayout[1]?.name).toBe("Hamburg");
  });

  it("leaves a stacked AreaChart's bands to labelBands", () => {
    const children = (
      <>
        <Area dataKey="ebikes" />
        <Line dataKey="cargo" />
      </>
    );
    expect(collectLabelRequests(children).series.map((s) => s.dataKey)).toEqual([
      "ebikes",
      "cargo",
    ]);
    expect(
      collectLabelRequests(children, { skipAreas: true }).series.map((s) => s.dataKey),
    ).toEqual(["cargo"]);
  });

  // RM-196 (ADR 0042 A.7): `Area.labelPeaks` widens from `boolean` to Line's
  // `number | { count; minGap? }` shape, routed through the SAME
  // `resolveValueLabels` call as Line — a non-default `{ count, minGap }`
  // must produce a real request (differing from the null unset/boolean
  // renders) to prove the widened value actually reaches the shared engine.
  it("Area's widened labelPeaks reaches the shared value-label engine; `true` stays HairlineArea's own ring", () => {
    const withCount = collectLabelRequests(
      <Area dataKey="ebikes" labelPeaks={{ count: 2, minGap: 3 }} />,
    ).series[0];
    expect(withCount?.valueLabels).toMatchObject({ placement: "peaks", count: 2, minGap: 3 });

    // Area's own `true` (unlike Line, which has no boolean form) is filtered out
    // BEFORE `resolveValueLabels` — HairlineArea reads it straight off the raw
    // prop for its peak-sample ring, so no value-label request is generated.
    const withTrue = collectLabelRequests(<Area dataKey="ebikes" labelPeaks={true} />).series[0];
    expect(withTrue?.valueLabels).toBeNull();
    const unset = collectLabelRequests(<Area dataKey="ebikes" />).series[0];
    expect(unset?.valueLabels).toBeNull();
  });

  it("restates a dropped end label sr-only beside the svg", () => {
    // Four series end on the same value: two fit the nudge budget, two drop.
    box.width = 900;
    box.height = 450;
    const flat = data.map((d) => ({ ...d, a: 10, b: 10, c: 10, e: 10 }));
    const { container } = render(
      <LineChart animationDuration={0} data={flat}>
        <Line dataKey="a" name="North" />
        <Line dataKey="b" name="South" />
        <Line dataKey="c" name="East" />
        <Line dataKey="e" name="West" />
      </LineChart>,
    );
    const painted = container.querySelectorAll('[data-slot="series-end-label"]').length;
    const restated = container.querySelector('[data-slot="chart-labels-unpainted"]');
    expect(restated).not.toBeNull();
    expect(painted).toBeLessThan(4);
    expect(painted + Number(restated?.getAttribute("data-count"))).toBe(4);
    expect(restated?.closest("svg")).toBeNull();
  });
});

describe("label engine — end labels of a zoomed chart (#698)", () => {
  const WEEK = 7 * 86_400_000;
  const T0 = Date.UTC(2026, 0, 5);
  const weeks = Array.from({ length: 10 }, (_, i) => ({
    date: new Date(T0 + i * WEEK),
    a: [20, 24, 30, 26, 40, 90, 60, 55, 50, 45][i],
    b: [70, 66, 62, 60, 55, 20, 30, 35, 30, 25][i],
    gap: [5, 6, 7, 8, 9, null, 4, 3, 2, 1][i],
    ends: [50, 48, 47, 46, null, null, null, null, null, null][i],
    revenue: [200, 210, 260, 280, 300, 320, 340, 360, 350, 340][i],
  }));
  /** A window from the second row to `end` rows in. */
  const window = (end: number): [Date, Date] => [new Date(T0 + WEEK), new Date(T0 + end * WEEK)];

  /** The height of a drawn path at `x`, read back from its own `d`. */
  function drawnY(d: string, x: number): number {
    const tokens = d.match(/[MLC]|-?[\d.]+(?:e-?\d+)?/g) ?? [];
    let command = "";
    let from = { x: Number.NaN, y: Number.NaN };
    for (let i = 0; i < tokens.length; ) {
      if (/[MLC]/.test(tokens[i] as string)) command = tokens[i++] as string;
      const count = command === "C" ? 6 : 2;
      const n = tokens.slice(i, i + count).map(Number) as number[];
      i += count;
      const to = { x: n[count - 2] as number, y: n[count - 1] as number };
      if (command !== "M" && from.x <= x && x <= to.x) {
        const [x1, y1, x2, y2] = command === "C" ? n : [from.x, from.y, to.x, to.y];
        for (let t = 0; t <= 1; t += 1e-4) {
          const at = (p0: number, p1 = 0, p2 = 0, p3 = 0) =>
            (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3;
          if (at(from.x, x1, x2, to.x) >= x) return at(from.y, y1, y2, to.y);
        }
        return to.y;
      }
      from = to;
    }
    return Number.NaN;
  }

  function read(container: HTMLElement) {
    const clip = container.querySelector("clipPath > rect");
    const svg = container.querySelector("svg") as SVGElement;
    const label = (key: string) => {
      const group = container.querySelector(
        `[data-slot="series-end-labels"] [data-series="${key}"]`,
      );
      const num = (selector: string, name: string) =>
        Number(group?.querySelector(selector)?.getAttribute(name));
      return {
        anchorX: num("line", "x1") - 1,
        anchorY: num("line", "y1"),
        x: num("text", "x"),
      };
    };
    return {
      label,
      paths: [...svg.querySelectorAll("path.visx-linepath")].map((p) => p.getAttribute("d") ?? ""),
      edge: Number(clip?.getAttribute("width")) + Number(clip?.getAttribute("x")),
      clipped: [...svg.querySelectorAll("path.visx-linepath")].every(
        (p) => p.closest("g[clip-path]") !== null,
      ),
    };
  }

  function zoomed(children: ReactNode, end: number, props: object = {}) {
    box.width = 900;
    box.height = 450;
    return render(
      <LineChart animationDuration={0} data={weeks} xDomain={window(end)} {...props}>
        {children}
      </LineChart>,
    );
  }

  const two = (
    <>
      <Line dataKey="a" name="Alpha" />
      <Line dataKey="b" name="Beta" />
    </>
  );

  it("names a series at the plot edge, at the height its curve is drawn there", () => {
    const { container } = zoomed(two, 4.5);
    const { label, paths, edge, clipped } = read(container);
    expect(clipped).toBe(true);
    for (const [i, key] of ["a", "b"].entries()) {
      const { anchorX, anchorY, x } = label(key);
      expect(anchorX).toBeCloseTo(edge);
      expect(x).toBeGreaterThan(edge);
      expect(Math.abs(anchorY - drawnY(paths[i] as string, edge))).toBeLessThan(0.5);
    }
  });

  it("does the same on a right-hand axis, with a step curve and on an area", () => {
    const { container } = zoomed(
      <>
        <Line dataKey="revenue" name="Revenue" yAxisId="right" />
        <Line curve="step-after" dataKey="a" name="Alpha" />
        <Area dataKey="b" name="Beta" />
      </>,
      4.5,
    );
    const { label, paths, edge } = read(container);
    expect(Math.abs(label("revenue").anchorY - drawnY(paths[0] as string, edge))).toBeLessThan(0.5);
    // A step holds the last value to the edge.
    expect(Math.abs(label("a").anchorY - drawnY(paths[1] as string, edge))).toBeLessThan(0.5);
    expect(Math.abs(label("b").anchorY - drawnY(paths[2] as string, edge))).toBeLessThan(0.5);
  });

  it("keeps the name at the last point of a series with a gap or its end there", () => {
    const children = (
      <>
        <Line dataKey="a" name="Alpha" />
        <Line dataKey="gap" name="Gappy" />
        <Line dataKey="ends" name="Ended" />
      </>
    );
    const { container, unmount } = zoomed(children, 4.5);
    const { label, edge } = read(container);
    const rowX = (row: number) => (edge * (row - 1)) / 3.5;
    expect(label("gap").anchorX).toBeCloseTo(rowX(4));
    expect(label("ends").anchorX).toBeCloseTo(rowX(3));
    unmount();
    // Drawn across the gap, the series does reach the edge.
    const connected = read(zoomed(children, 4.5, { nulls: "connect" }).container);
    expect(connected.label("gap").anchorX).toBeCloseTo(edge);
  });

  it("names a line that left through the top at the plot's corner", () => {
    // Row 5 (90) is far above the axis of the rows shown (at most 66).
    const { label, edge } = read(zoomed(two, 4.99).container);
    expect(label("a").anchorX).toBeCloseTo(edge);
    expect(label("a").anchorY).toBe(0);
  });

  it("leaves a window that ends on a row, and a chart without one, as they were", () => {
    const onRow = read(zoomed(two, 4).container);
    const row4 = (path: string) => drawnY(path, onRow.edge);
    expect(onRow.label("a").anchorX).toBeCloseTo(onRow.edge);
    expect(onRow.label("a").anchorY).toBeCloseTo(row4(onRow.paths[0] as string), 1);

    const whole = render(
      <LineChart animationDuration={0} data={weeks}>
        {two}
      </LineChart>,
    ).container;
    expect(whole.querySelector("clipPath")).toBeNull();
    const end = (read(whole).paths[0] as string)
      .split(/[A-Z,]/)
      .slice(-2)
      .map(Number);
    expect(read(whole).label("a").anchorX).toBeCloseTo(end[0] as number, 1);
    expect(read(whole).label("a").anchorY).toBeCloseTo(end[1] as number, 1);
  });

  it("keeps value labels on real data points", () => {
    const { container } = zoomed(
      <Line dataKey="a" name="Alpha" seriesLabel="end" valueLabels={{ placement: "last" }} />,
      4.5,
    );
    const { edge, label } = read(container);
    const value = container.querySelector('[data-slot="line-value-labels"]');
    expect(value?.textContent).toBe("40");
    const rowX = (edge * 3) / 3.5;
    const valueX = Number(value?.querySelector("text")?.getAttribute("x"));
    expect(Math.abs(valueX - rowX)).toBeLessThan(0.5);
    expect(label("a").anchorX).toBeCloseTo(edge);
  });

  it("clips a line beside bars at the plot edge, before its name", () => {
    const chart = (end?: number) =>
      render(
        <ComposedChart
          animationDuration={0}
          data={weeks}
          defaultWindow={
            end ? { kind: "time", start: window(end)[0], end: window(end)[1] } : undefined
          }
        >
          <SeriesBar dataKey="b" />
          <Line dataKey="a" name="Alpha" seriesLabel="end" />
        </ComposedChart>,
      );
    box.width = 900;
    box.height = 450;
    const { label, paths, edge } = read(chart(4.5).container);
    expect(label("a").anchorX).toBeCloseTo(edge);
    expect(Math.abs(label("a").anchorY - drawnY(paths[0] as string, edge))).toBeLessThan(0.5);
  });
});

describe("label engine — value labels", () => {
  it("labels the peak of each series through the format engine", () => {
    const format = { decimals: 0, sign: "always", suffix: " %", abbreviate: false } as const;
    const { container } = at(
      "narrow",
      <>
        <Line
          dataKey="ebikes"
          name="E-bikes"
          seriesLabel={responsiveEnd}
          valueLabels={{ placement: "peaks", count: 1, format }}
        />
        <Line
          dataKey="cargo"
          name="Cargo bikes"
          seriesLabel={responsiveEnd}
          valueLabels={{ placement: "peaks", count: 1, format }}
        />
      </>,
    );
    const texts = [...container.querySelectorAll('[data-slot="line-value-labels"] text')].map(
      (t) => t.textContent,
    );
    expect(texts).toEqual(["+214 %", "+171 %"]);
  });

  it("keeps labelPeaks={3} working unchanged (alias)", () => {
    const { container } = at("wide", <Line dataKey="ebikes" labelPeaks={3} />);
    const group = container.querySelector('[data-slot="line-peak-labels"]');
    expect(group).not.toBeNull();
    // spacedTopK(…, 3, 6): 214 (2023) wins; 2017 is ≥ 6 samples away. Exact integers.
    const texts = [...(group as Element).querySelectorAll("text")].map((t) => t.textContent);
    expect(texts).toEqual(["0", "214"]);
    expect((group as Element).querySelectorAll("circle").length).toBeGreaterThan(0);
  });

  it('paints labelPeaks={3} into the published "line-peak-labels" group', () => {
    box.width = 900;
    box.height = 450;
    // Three peaks seven samples apart, so the default six-sample gap keeps all three.
    const peaks: Record<number, number> = { 2: 50, 9: 60, 16: 70 };
    const spaced = Array.from({ length: 20 }, (_, i) => ({
      date: new Date(2020, i, 1),
      v: peaks[i] ?? 10,
    }));
    const { container } = render(
      <LineChart animationDuration={0} data={spaced}>
        <Line dataKey="v" labelPeaks={3} />
      </LineChart>,
    );
    const groups = container.querySelectorAll('[data-slot="line-peak-labels"]');
    expect(groups).toHaveLength(1);
    const group = groups[0] as Element;
    expect(group.getAttribute("aria-hidden")).toBe("true");
    const texts = [...group.querySelectorAll("text")].map((t) => t.textContent);
    expect(texts.sort()).toEqual(["50", "60", "70"]);
    expect(container.querySelector('[data-slot="line-value-labels"]')).toBeNull();
  });

  it("picks first / last / all / peaks", () => {
    const values = [3, Number.NaN, 9, 1, 7, 9];
    expect(pickNotableIndices(values, { placement: "first", count: 1, minGap: 1 })).toEqual([0]);
    expect(pickNotableIndices(values, { placement: "last", count: 1, minGap: 1 })).toEqual([5]);
    expect(pickNotableIndices(values, { placement: "all", count: 1, minGap: 1 })).toEqual([
      0, 2, 3, 4, 5,
    ]);
    expect(pickNotableIndices(values, { placement: "peaks", count: 2, minGap: 2 })).toEqual([2, 5]);
  });
});

describe("label engine — scatter point labels", () => {
  // 30 points on a 6 × 5 grid; every label is 8 characters.
  const points = Array.from({ length: 30 }, (_, i) => ({
    x: (i % 6) * 10,
    y: Math.floor(i / 6) * 10 + (i % 6),
    label: `School ${String(i).padStart(2, "0")}`,
  }));

  function scatterAt(width: number) {
    box.width = width;
    box.height = Math.round(width * 0.6);
    return render(
      <ScatterChart animationDuration={0} data={points} xDataKey="x" xScale="linear">
        <Scatter dataKey="y" labels={{ key: "label" }} />
      </ScatterChart>,
    );
  }

  it("culls by width and restates every dropped label sr-only", () => {
    const [narrow, wide] = [380, 900].map((width) => {
      const { container, unmount } = scatterAt(width);
      const painted = container.querySelectorAll('[data-slot="scatter-point-label"]').length;
      const restated = container.querySelector('[data-slot="chart-labels-unpainted"]');
      const dropped = Number(restated?.getAttribute("data-count") ?? 0);
      expect(restated?.closest("svg") ?? null).toBeNull();
      unmount();
      return { painted, dropped };
    });
    if (!narrow || !wide) throw new Error("two widths rendered");
    for (const { painted, dropped } of [narrow, wide]) expect(painted + dropped).toBe(30);
    expect(narrow.painted).toBeLessThan(wide.painted);
    expect(narrow.dropped).toBeGreaterThan(0);
  });
});

describe("label engine — describeSeries auto summary", () => {
  it("words a scatter's top point as a position, not a period", () => {
    const rows = [
      { debt: 9000, rate: 4 },
      { debt: 27109, rate: 19 },
    ];
    const summary = describeSeries(rows, [{ dataKey: "rate", name: "Default rate" }], undefined, {
      kind: "scatter",
      xKey: "debt",
      formatX: (x) => String(x),
      formatValue: (v) => String(v),
    });
    expect(summary).toBe("Scatter chart, 1 series, 2 points; highest Default rate: 19 at 27109");
  });

  it("describes a labelled chart that has no accessibleDescription", () => {
    box.width = 900;
    box.height = 450;
    const { container } = render(
      <LineChart accessibleLabel="Bike sales index" animationDuration={0} data={data}>
        {bikes}
      </LineChart>,
    );
    const figure = container.querySelector("[aria-describedby]");
    const id = figure?.getAttribute("aria-describedby") ?? "";
    const text = container.ownerDocument.getElementById(id)?.textContent ?? "";
    expect(text).toContain("Line chart, 4 series over 2017–2025");
    expect(text).toContain("E-bikes");
  });

  it("keeps a caller's accessibleDescription and stays silent without a label", () => {
    const withDescription = render(
      <LineChart
        accessibleDescription="Written by hand."
        accessibleLabel="Bike sales index"
        animationDuration={0}
        data={data}
      >
        {bikes}
      </LineChart>,
    );
    const id =
      withDescription.container
        .querySelector("[aria-describedby]")
        ?.getAttribute("aria-describedby") ?? "";
    expect(withDescription.container.ownerDocument.getElementById(id)?.textContent).toBe(
      "Written by hand.",
    );
    withDescription.unmount();
    const unlabelled = render(
      <LineChart animationDuration={0} data={data}>
        {bikes}
      </LineChart>,
    );
    expect(unlabelled.container.querySelector("[aria-describedby]")).toBeNull();
  });
});

describe("label engine — Bar labels object", () => {
  const bars = [
    { month: "Jan", value: 1000 },
    { month: "Feb", value: 8 },
  ];

  it('"auto" puts a label inside a bar long enough to hold it, outside otherwise', () => {
    box.width = 600;
    box.height = 300;
    const { container } = render(
      <BarChart data={bars} xDataKey="month">
        <Bar animate={false} dataKey="value" fill="var(--chart-1)" labels={{ placement: "auto" }} />
      </BarChart>,
    );
    const rects = [...container.querySelectorAll("rect[fill='var(--chart-1)']")];
    const labels = [...container.querySelectorAll(".text-chart-value")];
    expect(labels).toHaveLength(2);
    const top = (el: Element | undefined, attr: string) => Number(el?.getAttribute(attr));
    // Tall bar: label below the bar's top edge (inside). Short bar: above it (outside).
    expect(top(labels[0], "y")).toBeGreaterThan(top(rects[0], "y"));
    expect(top(labels[1], "y")).toBeLessThan(top(rects[1], "y"));
  });

  it('visibility "hover" prints nothing until a bar is hovered', () => {
    const { container } = render(
      <BarChart data={bars} xDataKey="month">
        <Bar
          animate={false}
          dataKey="value"
          fill="var(--chart-1)"
          labels={{ placement: "outside", visibility: "hover" }}
        />
      </BarChart>,
    );
    expect(container.querySelectorAll(".text-chart-value")).toHaveLength(0);
  });
});

describe("label engine — test double contract", () => {
  it("names an unknown label mode instead of painting nothing", () => {
    expect(() =>
      assertLabelChildrenContract(
        <Line dataKey="a" seriesLabel={{ base: "end", narrow: "keys" } as never} />,
      ),
    ).toThrow(ChartContractError);
    expect(() =>
      assertLabelChildrenContract(<Line dataKey="a" valueLabels={{ placement: "top" } as never} />),
    ).toThrow(ChartContractError);
    expect(() => assertLabelChildrenContract(<Scatter dataKey="y" labels={{} as never} />)).toThrow(
      ChartContractError,
    );
    expect(() =>
      assertLabelChildrenContract(<Bar dataKey="v" labels={{ placement: "middle" } as never} />),
    ).toThrow(ChartContractError);
    expect(() => assertLabelsSpecContract({ series: "end", colour: "red" })).toThrow(
      ChartContractError,
    );
  });

  it("accepts every documented label shape", () => {
    expect(() =>
      assertLabelChildrenContract(
        <>
          <Line dataKey="a" seriesLabel={{ base: "end", narrow: "key" }} />
          <Line dataKey="b" seriesLabel="none" valueLabels={{ placement: "peaks", count: 2 }} />
          <Scatter dataKey="y" labels={{ key: "name", mode: "all" }} />
          <Bar dataKey="v" labels={{ placement: "auto", visibility: "hover" }} />
        </>,
      ),
    ).not.toThrow();
    expect(() =>
      assertLabelsSpecContract({
        series: { base: "end", narrow: "key" },
        values: { placement: "last" },
        points: { key: "name", mode: "auto", priorityKey: "size" },
      }),
    ).not.toThrow();
  });
});
