/**
 * auto-chart-locale.test.tsx — `ChartSpec.locale` / `ChartConfigProvider locale` and the
 * `Intl.DateTimeFormatOptions` form of `ChartSpec.dateFormat` (#676).
 *
 * The strongest check is the "every family" one: a chart whose SPEC names a locale must
 * render the same markup as the same chart under a `LocaleProvider` of that locale. A text
 * that ignores the chart's own locale (a tick, a value label, an accessible name, an
 * sr-only restatement) shows up as a difference, whichever family owns it.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const MEASURED_BOX = { width: 900, height: 420 };
vi.mock("../charts/chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => <div>{children(MEASURED_BOX)}</div>,
}));
vi.mock("../charts/layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

beforeAll(() => {
  class StubObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const globals = globalThis as unknown as Record<string, unknown>;
  globals.ResizeObserver ??= StubObserver;
  globals.IntersectionObserver ??= StubObserver;
  if (!("getTotalLength" in Element.prototype)) {
    // @ts-expect-error jsdom stub: getTotalLength is not in the TS lib for Element
    Element.prototype.getTotalLength = () => 0;
  }
});

import type { FeatureCollection, Geometry } from "geojson";
import { LocaleProvider } from "@elabs-ai/components-ui";
import { ChartFrame } from "../chart-frame/chart-frame";
import { resetWarnOnce } from "@elabs-ai/components-ui/definition";
import {
  ChartConfigProvider,
  ChartTooltip,
  defaultNetworkDatapointLabel,
  Grid,
  Line,
  LineChart,
  ParallelCoordinatesChart,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
} from "../charts";
import { ChartMessagesScope, useChartTranslate } from "../charts/chart-messages";
import { makeValueFmt } from "../charts/chart-formatters";
import { AutoChart } from "./auto-chart";
import { CHART_TYPES, STRUCTURED_CHART_TYPES } from "./infer-chart-type";
import type {
  AnyChartSpec,
  AnyChartType,
  ChartSpec,
  ChartType,
  StructuredChartSpec,
  StructuredChartType,
} from "./chart-spec";
import { preloadStructuredCharts } from "./structured-chart-loader";
import { validateChartSpec } from "./validate-chart-spec";

beforeEach(() => resetWarnOnce());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const months = [
  { month: "2024-03-01", sales: 1234.5, costs: 987.25 },
  { month: "2024-05-01", sales: 2345.5, costs: 1987.75 },
  { month: "2024-10-01", sales: 3456.5, costs: 2987.25 },
  { month: "2024-12-01", sales: 4567.5, costs: 3987.75 },
];

const lineSpec: ChartSpec = {
  type: "line",
  data: months,
  x: "month",
  series: [{ key: "sales", label: "Sales" }],
  valueFormat: "number",
  title: "Sales",
};

const square = (id: string, lon: number) => ({
  type: "Feature" as const,
  id,
  properties: { id, name: `Region ${id}` },
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [lon - 5, -5],
        [lon - 5, 5],
        [lon + 5, 5],
        [lon + 5, -5],
        [lon - 5, -5],
      ],
    ],
  },
});
const geo: FeatureCollection<Geometry, { id: string; name: string }> = {
  type: "FeatureCollection",
  features: [square("A", -20), square("B", 20)],
};

const category = [
  { team: "North", before: 1234.5, after: 2345.75 },
  { team: "South", before: 3456.5, after: 4567.25 },
  { team: "West", before: 12345.5, after: 23456.75 },
];
const samples = Array.from({ length: 40 }, (_, i) => ({
  cohort: i % 2 ? "A" : "B",
  ms: 1000.5 + ((i * 377) % 3000),
}));

/** One spec per type, every value with thousands AND decimals so a locale is visible. */
const SPECS: Record<ChartType, ChartSpec> = {
  line: lineSpec,
  area: {
    ...lineSpec,
    type: "area",
    series: ["sales", "costs"],
    fillBetween: [{ series: "sales", to: 2000.5, label: "Plan" }],
  },
  stream: { ...lineSpec, type: "stream", stacked: true, series: ["sales", "costs"] },
  bar: { type: "bar", data: category, x: "team", series: ["before", "after"] },
  "diverging-bar": {
    type: "diverging-bar",
    data: category.map((r, i) => ({ team: r.team, change: i % 2 ? -r.before : r.before })),
    x: "team",
    series: ["change"],
  },
  pie: { type: "pie", data: category, x: "team", series: ["before"], legend: { values: true } },
  scatter: {
    type: "scatter",
    data: category,
    x: "before",
    xType: "number",
    series: ["after"],
  },
  radar: { type: "radar", data: category, x: "team", series: ["before", "after"] },
  funnel: { type: "funnel", data: [...category].reverse(), x: "team", series: ["after"] },
  candlestick: {
    type: "candlestick",
    data: months.map((r) => ({
      month: r.month,
      open: r.costs,
      high: r.sales + 100,
      low: r.costs - 100,
      close: r.sales,
    })),
    x: "month",
    series: ["open", "high", "low", "close"],
  },
  heatmap: {
    type: "heatmap",
    data: category.flatMap((r) => [
      { team: r.team, half: "H1", hours: r.before },
      { team: r.team, half: "H2", hours: r.after },
    ]),
    x: "half",
    y2: "team",
    series: ["hours"],
    labels: { values: { placement: "all" } },
  },
  calendar: {
    type: "calendar",
    data: Array.from({ length: 80 }, (_, i) => ({
      day: new Date(Date.UTC(2024, 1, 1 + i)).toISOString().slice(0, 10),
      steps: 1000.5 + i * 37,
    })),
    x: "day",
    series: ["steps"],
  },
  waterfall: {
    type: "waterfall",
    data: category.map((r, i) => ({ team: r.team, change: i % 2 ? -r.before : r.before })),
    x: "team",
    series: ["change"],
    title: "Change",
    labels: { steps: { totals: "all", differences: "percent" } },
    callouts: [{ label: "South", note: "The main driver" }],
  },
  dumbbell: { type: "dumbbell", data: category, x: "team", series: ["before", "after"] },
  unit: {
    type: "unit",
    data: [
      { group: "Cycled", share: 1234.5 },
      { group: "Walked", share: 2345.5 },
    ],
    x: "group",
    series: ["share"],
  },
  treemap: {
    type: "treemap",
    data: [],
    x: "name",
    series: [],
    hierarchy: {
      name: "Spend",
      children: [
        { name: "Cloud", value: 1234.5 },
        { name: "Salaries", value: 23456.5 },
      ],
    },
  },
  histogram: { type: "histogram", data: samples, x: "ms", series: ["ms"] },
  box: { type: "box", data: samples, x: "cohort", series: ["ms"], group: "cohort" },
  strip: { type: "strip", data: samples, x: "cohort", series: ["ms"], group: "cohort" },
  bump: {
    type: "bump",
    data: [
      { quarter: "2024-03-01", team: "Alpha", rank: 1 },
      { quarter: "2024-03-01", team: "Beta", rank: 2 },
      { quarter: "2024-10-01", team: "Alpha", rank: 2 },
      { quarter: "2024-10-01", team: "Beta", rank: 1 },
    ],
    x: "quarter",
    y2: "team",
    series: ["rank"],
  },
  "dual-axis": {
    type: "dual-axis",
    data: months,
    x: "month",
    series: [
      { key: "sales", mark: "column" },
      { key: "costs", axis: "right" },
    ],
  },
  choropleth: {
    type: "choropleth",
    geo,
    match: { row: "code", feature: "id" },
    data: [
      { code: "A", hours: 1234.5 },
      { code: "B", hours: 23456.5 },
    ],
    x: "code",
    series: ["hours"],
    scale: { type: "stepped", steps: 2 },
  },
  parallel: {
    type: "parallel",
    data: category.map((r, i) => ({ ...r, load: 9876.5 + i * 1111.25 })),
    x: "team",
    series: ["before", "after", "load"],
    valueFormat: "number",
  },
};

/** The specs made of connections (#681); they have no x column, so only a `locale`. */
const STRUCTURED_SPECS: Record<StructuredChartType, StructuredChartSpec> = {
  sankey: {
    type: "sankey",
    nodes: [{ id: "visit", label: "Visit" }, { id: "cart", label: "Cart" }, { id: "paid" }],
    links: [
      { source: "visit", target: "cart", value: 2345.5 },
      { source: "cart", target: "paid", value: 1234.5 },
    ],
    valueFormat: "number",
  },
  network: {
    type: "network",
    nodes: [
      { id: "api", label: "API", value: 1234.5 },
      { id: "db", value: 2345.5 },
    ],
    links: [{ source: "api", target: "db", value: 12.5 }],
    layout: "circular",
    valueFormat: "number",
  },
  tree: {
    type: "tree",
    data: [
      { id: 1, parent: null, name: "Releases" },
      { id: 2, parent: 1, name: "2024-10-01" },
    ],
    idKey: "id",
    parentKey: "parent",
    labelKey: "name",
  },
};
const ALL_SPECS: Record<AnyChartType, AnyChartSpec> = { ...SPECS, ...STRUCTURED_SPECS };
const ALL_TYPES = [...CHART_TYPES, ...STRUCTURED_CHART_TYPES];

/** Small multiples (#482): the figure in every panel title, and a shading per panel. */
const twoRegions = ["North", "South"].flatMap((region, i) =>
  months.map((row) => ({ ...row, region, sales: row.sales * (i + 1) + i * 100 })),
);
const facetedLine = (value: "end" | "delta" | "deltaPercent"): ChartSpec => ({
  ...lineSpec,
  data: twoRegions,
  fillBetween: [{ series: "sales", to: 2000.5, label: "Plan" }],
  highlight: { panels: ["South"] },
  facet: { by: "region", panelTitle: { value } },
});
const FACET_SPECS: [string, ChartSpec][] = [
  ["line, end value per panel", facetedLine("end")],
  ["line, change per panel", facetedLine("delta")],
  ["line, percent change per panel", facetedLine("deltaPercent")],
  [
    "dumbbell per panel",
    {
      ...SPECS.dumbbell,
      data: ["H1", "H2"].flatMap((half) => category.map((row) => ({ ...row, half }))),
      facet: { by: "half" },
    },
  ],
];
const ALL_CASES: [string, AnyChartSpec][] = [
  ...ALL_TYPES.map((type): [string, AnyChartSpec] => [type, ALL_SPECS[type]]),
  ...FACET_SPECS,
];
beforeAll(preloadStructuredCharts);

/** Everything a reader or a screen reader gets, with React's generated ids levelled. */
function markup(node: Element | null | undefined): string {
  return (node?.outerHTML ?? "").replace(/_r_[a-z0-9]+_|«r[a-z0-9]+»|:r[a-z0-9]+:/gi, "ID");
}
const chartOf = (id: string) => screen.getByTestId(id);
const noop = () => undefined;

describe("ChartSpec.locale (#676)", () => {
  it.each(ALL_CASES)(
    '"%s": a spec locale prints exactly what a LocaleProvider of that locale prints',
    (_name, spec) => {
      const own = render(
        <AutoChart
          data-testid="own"
          onDatapointClick={noop}
          spec={{ ...spec, locale: "de-DE" } as AnyChartSpec}
        />,
      );
      const ownMarkup = markup(chartOf("own"));
      own.unmount();
      const provided = render(
        <LocaleProvider locale="de-DE">
          <AutoChart data-testid="provided" onDatapointClick={noop} spec={spec} />
        </LocaleProvider>,
      );
      const providedMarkup = markup(chartOf("provided")).replace("provided", "own");
      provided.unmount();
      expect(ownMarkup).toContain("own");
      expect(ownMarkup).toBe(providedMarkup);
    },
  );

  it("shows German months and numbers in the axis and accessible names under an English provider", () => {
    const { container } = render(
      <LocaleProvider locale="en-US">
        <AutoChart
          onDatapointClick={noop}
          spec={{ ...lineSpec, locale: "de-DE", dateFormat: "month" } as ChartSpec}
        />
      </LocaleProvider>,
    );
    expect(container.textContent).toMatch(/Mär|Mai|Okt|Dez/);
    expect(container.textContent).not.toMatch(/\bMay\b|\bOct\b|\bDec\b/);
    // Value axis: German grouping, never the English comma.
    expect(container.textContent).toMatch(/\d\.000/);
    expect(container.textContent).not.toMatch(/\d,000/);
    expect(screen.getByRole("button", { name: /1\.234,5/ })).toBeInTheDocument();
  });

  it("names the target of a shading in the chart's locale (#680)", () => {
    const { container } = render(
      <LocaleProvider locale="en-US">
        <AutoChart spec={{ ...SPECS.area, locale: "de-DE" }} />
      </LocaleProvider>,
    );
    expect(container).toHaveTextContent("The area between sales and Plan (2.000,5) is shaded");
  });

  const german = (spec: ChartSpec) =>
    render(
      <LocaleProvider locale="en-US">
        <AutoChart spec={{ ...spec, locale: "de-DE" }} />
      </LocaleProvider>,
    ).container;

  it.each([
    ["end", ["4.567,5", "9.235"]],
    ["delta", ["+3.333", "+6.666"]],
    ["deltaPercent", ["+270\u00a0%", "+259,5\u00a0%"]],
  ] as const)("prints the %s of a panel title in the chart's locale (#482)", (value, expected) => {
    const figures = german(facetedLine(value)).querySelectorAll(
      '[data-slot="chart-multiples-panel-value"]',
    );
    expect([...figures].map((el) => el.textContent)).toEqual(expected);
  });

  it("prints waterfall percentages and heatmap cells in the chart's locale (#679)", () => {
    const steps = german(SPECS.waterfall);
    expect(steps.textContent).toMatch(/−\d+(,\d+)?\s?%/);
    expect(steps).toHaveTextContent("South: The main driver");
    cleanup();
    expect(german(SPECS.heatmap).textContent).toMatch(/1234,5.*12\.345,5/);
  });

  it("keeps two charts on one page apart", () => {
    render(
      <>
        <AutoChart
          data-testid="de"
          onDatapointClick={noop}
          spec={{ ...lineSpec, locale: "de-DE" } as ChartSpec}
        />
        <AutoChart
          data-testid="en"
          onDatapointClick={noop}
          spec={{ ...lineSpec, locale: "en-GB" } as ChartSpec}
        />
      </>,
    );
    const names = (id: string) =>
      [...chartOf(id).querySelectorAll("button[aria-label], button")]
        .map((b) => b.getAttribute("aria-label") ?? b.textContent)
        .join("|");
    expect(names("de")).toContain("1.234,5");
    expect(names("de")).not.toContain("1,234.5");
    expect(names("en")).toContain("1,234.5");
    expect(names("en")).not.toContain("1.234,5");
  });

  it("draws the same as the hand-composed chart under ChartConfigProvider locale", () => {
    const rows = months.map((r) => ({ ...r, month: new Date(`${r.month}T00:00`) }));
    render(
      <>
        <AutoChart
          data-testid="auto"
          spec={{ ...lineSpec, title: undefined, locale: "de-DE" } as ChartSpec}
        />
        <ChartConfigProvider value={{ locale: "de-DE" }}>
          <div data-testid="hand">
            <LineChart data={rows} xDataKey="month">
              <Grid />
              <Line dataKey="sales" name="Sales" />
              <XAxis />
              <YAxis formatValue={makeValueFmt("de-DE", "number")} />
              <ChartTooltip />
            </LineChart>
          </div>
        </ChartConfigProvider>
      </>,
    );
    expect(chartOf("hand").textContent).not.toBe("");
    expect(chartOf("auto").textContent).toBe(chartOf("hand").textContent);
  });

  it("reaches the hover readout", async () => {
    const { container } = render(
      <AutoChart spec={{ ...lineSpec, locale: "de-DE" } as ChartSpec} />,
    );
    const plot = container.querySelector("svg > g") as SVGGElement;
    // The chart takes no hover until its entrance has finished, so keep moving until it does.
    const box = await waitFor(
      () => {
        fireEvent.mouseMove(plot, { clientX: 850, clientY: 120 });
        const found = document.querySelector('[data-slot="chart-tooltip-box"]');
        expect(found).not.toBeNull();
        return found as HTMLElement;
      },
      { timeout: 4000 },
    );
    expect(box.textContent).toContain("4.567,5");
    // The pill splits "1. Okt." at the space: the shared "1." once, then every row's month.
    expect(document.body.textContent).toContain("1.MärzMaiOkt.Dez.");
  });

  it("reaches an enclosing ChartFrame's table, and stays while the table shows", () => {
    render(
      <ChartFrame
        columns={[{ key: "month" }, { key: "sales" }]}
        data={months}
        features={["table"]}
        title="Sales"
      >
        <AutoChart spec={{ ...lineSpec, locale: "de-DE" } as ChartSpec} />
      </ChartFrame>,
    );
    act(() => void fireEvent.click(screen.getByRole("button", { name: /table/i })));
    expect(screen.getByRole("cell", { name: "1.234,5" })).toBeInTheDocument();
  });

  it("falls back to the surrounding locale for a tag Intl refuses, with one dev warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(noop);
    const { container } = render(
      <LocaleProvider locale="de-DE">
        <AutoChart
          onDatapointClick={noop}
          spec={{ ...lineSpec, locale: "not a locale" } as ChartSpec}
        />
      </LocaleProvider>,
    );
    expect(container.querySelector('[data-slot="chart-fallback"], [data-kind]')).toBeNull();
    expect(screen.getByRole("button", { name: /1\.234,5/ })).toBeInTheDocument();
    expect(warn.mock.calls.filter(([m]) => String(m).includes("not a locale"))).toHaveLength(1);
  });

  it("is inherited by a nested ChartConfigProvider that sets something else", () => {
    render(
      <ChartConfigProvider value={{ locale: "de-DE" }}>
        <ChartConfigProvider value={{ currency: "EUR" }}>
          <AutoChart onDatapointClick={noop} spec={lineSpec} />
        </ChartConfigProvider>
      </ChartConfigProvider>,
    );
    expect(screen.getByRole("button", { name: /1\.234,5/ })).toBeInTheDocument();
  });
});

describe("ChartSpec.dateFormat as Intl options (#676)", () => {
  const options = { year: "numeric", month: "long" } as const;

  it("formats the axis as Intl.DateTimeFormat does", () => {
    const { container } = render(
      <AutoChart spec={{ ...lineSpec, locale: "de-DE", dateFormat: options } as ChartSpec} />,
    );
    const fmt = new Intl.DateTimeFormat("de-DE", options);
    const possible = Array.from({ length: 12 }, (_, m) => fmt.format(new Date(2024, m, 1)));
    const shown = possible.filter((label) => container.textContent?.includes(label));
    expect(shown.length).toBeGreaterThan(1);
  });

  it("never crashes on options Intl refuses: the automatic labels stay", () => {
    vi.spyOn(console, "warn").mockImplementation(noop);
    const bad = render(
      <AutoChart
        data-testid="bad"
        spec={{ ...lineSpec, dateFormat: { month: "tiny" } } as unknown as ChartSpec}
      />,
    );
    const badMarkup = markup(chartOf("bad"));
    bad.unmount();
    render(<AutoChart data-testid="bad" spec={lineSpec} />);
    expect(badMarkup).toBe(markup(chartOf("bad")));
  });
});

/** Every text a reader or a screen reader gets, one entry per element. */
function texts(root: Element): string[] {
  const out: string[] = [];
  for (const el of [root, ...root.querySelectorAll("*")]) {
    for (const name of ["aria-label", "aria-valuetext", "title"]) {
      const value = el.getAttribute(name);
      if (value) out.push(value);
    }
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE && child.textContent) out.push(child.textContent);
    }
  }
  return out;
}

describe("numbers for screen readers (#676)", () => {
  // `1.234,5` is German; `1234.5` and `12.34` are raw. A dot is a group mark only before
  // exactly three digits.
  const RAW = /\d\.\d{1,2}(?!\d)|\d\.\d{4,}|\d{4,}\.\d/;

  it.each(ALL_CASES)('"%s": no text has a raw decimal point under de-DE', (_name, spec) => {
    render(
      <AutoChart
        data-testid="chart"
        onDatapointClick={noop}
        spec={{ title: "Chart", ...spec, locale: "de-DE" } as AnyChartSpec}
      />,
    );
    expect(texts(chartOf("chart")).filter((text) => RAW.test(text))).toEqual([]);
  });

  it.each([
    ["parallel", "North, before 1.234,5, after 2.345,75, load 9.876,5"],
    ["sankey", "2.345,5"],
    ["network", "1.234,5"],
  ] as const)('"%s" prints %j', (type, expected) => {
    render(
      <AutoChart
        data-testid="chart"
        onDatapointClick={noop}
        spec={{ ...ALL_SPECS[type], locale: "de-DE" } as AnyChartSpec}
      />,
    );
    expect(texts(chartOf("chart")).join(" | ")).toContain(expected);
  });

  it("tree: a name stays as written, on screen and in the click", () => {
    const onClick = vi.fn();
    render(
      <AutoChart
        onDatapointClick={onClick}
        spec={{ ...STRUCTURED_SPECS.tree, locale: "de-DE" } as AnyChartSpec}
      />,
    );
    const leaf = screen.getByRole("treeitem", { name: /^2024-10-01/ });
    expect(screen.getAllByText("2024-10-01").length).toBeGreaterThan(0);
    fireEvent.click(leaf);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[0]).toMatchObject({
      category: "2024-10-01",
      datum: { name: "2024-10-01" },
    });
  });

  it("choropleth: a region is named with its value in German", () => {
    render(<AutoChart spec={{ ...SPECS.choropleth, locale: "de-DE" } as ChartSpec} />);
    expect(screen.getByRole("option", { name: "Region A, hours: 1.234,5" })).toBeInTheDocument();
  });

  it("unit: the summary prints value and share in German", () => {
    render(<AutoChart spec={{ ...SPECS.unit, locale: "de-DE" } as ChartSpec} />);
    expect(screen.getByRole("img", { name: /Cycled: 1\.234,5 \([\d.]+\u00a0%\)/ })).toBeTruthy();
  });

  it("scatter: the fit of a trend line is described in German", () => {
    const { container } = render(
      <ChartConfigProvider value={{ locale: "de-DE" }}>
        <ScatterChart
          accessibleLabel="Fit"
          data={[
            { x: 1, y: 2 },
            { x: 2, y: 5 },
            { x: 3, y: 4 },
          ]}
          xDataKey="x"
          xScale="linear"
        >
          <Scatter dataKey="y" trend="linear" />
        </ScatterChart>
      </ChartConfigProvider>,
    );
    expect(container.textContent).toMatch(/r² 0,\d\d/);
  });

  it("network: the default node name takes the chart's number format", () => {
    const point = {
      datum: { id: "a", label: "Alpha", value: 1234.5, degree: 1 },
    } as unknown as Parameters<typeof defaultNetworkDatapointLabel>[0];
    const german = new Intl.NumberFormat("de-DE");
    expect(defaultNetworkDatapointLabel(point, (v) => german.format(v))).toBe(
      "Alpha, value 1.234,5, 1 link",
    );
  });
});

// Midnight UTC, so in New York it is still 30 September. A date WITHOUT a time has no zone and
// keeps its day (#694): see the last test here and `date-only.test.tsx`.
const withTime = (rows: readonly Record<string, unknown>[] | undefined) =>
  (rows ?? []).map((row) => ({ ...row, month: `${String(row.month)}T00:00:00Z` }));
const timed = withTime(months);
describe("one day in every date text (#676)", () => {
  const dateFormat = {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "America/New_York",
  } as const;
  const UTC_DAY = /\b(Mar|May|Oct|Dec) 1\b/;

  it.each(["line", "area", "stream", "dual-axis", "candlestick"] as const)(
    '"%s": axis, target names and summary name the day in the spec\'s time zone',
    (type) => {
      render(
        <AutoChart
          data-testid="chart"
          onDatapointClick={noop}
          spec={
            {
              title: "Chart",
              ...SPECS[type],
              data: withTime(SPECS[type].data),
              locale: "en-US",
              dateFormat,
            } as ChartSpec
          }
        />,
      );
      const all = texts(chartOf("chart"));
      expect(all.filter((text) => UTC_DAY.test(text))).toEqual([]);
      expect(all.some((text) => text.includes("Sep 30"))).toBe(true);
    },
  );

  it("parallel: a line named by a date names the day in that zone", () => {
    const names = (data: { at: string }[]) => {
      const rows = data.map((row, i) => ({ ...row, a: 1 + i, b: 2 + i, c: 3 - i }));
      const spec = { type: "parallel", data: rows, x: "at", series: ["a", "b", "c"], dateFormat };
      const view = render(
        <AutoChart
          data-testid="chart"
          onDatapointClick={noop}
          spec={{ ...spec, locale: "en-US" } as ChartSpec}
        />,
      );
      const all = texts(chartOf("chart")).join(" | ");
      view.unmount();
      return all;
    };
    const timedNames = names([{ at: "2024-10-01T00:00:00Z" }, { at: "2024-12-01T00:00:00Z" }]);
    expect(timedNames).toContain("Sep 30, 2024, a 1");
    expect(timedNames).not.toMatch(/Oct 1|2024-10/);
    // Two moments of one day stay apart; a date without a time keeps its day (#694).
    expect(names([{ at: "2024-10-01T00:00:00Z" }, { at: "2024-10-01T01:00:00Z" }])).toMatch(
      /Sep 30, 2024, 8:00\sPM, a 1.*Sep 30, 2024, 9:00\sPM, a 2/,
    );
    expect(names([{ at: "2024-10-01" }, { at: "2024-12-01" }])).toContain("Oct 1, 2024, a 1");
    // No such day: as written, not rolled over to March 2.
    expect(names([{ at: "2024-02-31" }, { at: "2024-12-01" }])).toContain("2024-02-31, a 1");
  });

  it("a hand-composed parallel chart keeps the day of a date without a time (#694)", () => {
    render(
      <ChartConfigProvider value={{ locale: "en-US", dateOptions: { timeZone: "Pacific/Niue" } }}>
        <div data-testid="chart">
          <ParallelCoordinatesChart
            data={[
              { at: "2024-10-01", a: 1, b: 2, c: 3 },
              { at: "2024-12-01", a: 2, b: 3, c: 1 },
            ]}
            dimensions={["a", "b", "c"].map((key) => ({ key, label: key }))}
            entity="at"
            onDatapointClick={noop}
          />
        </div>
      </ChartConfigProvider>,
    );
    expect(texts(chartOf("chart")).join(" | ")).toContain("Oct 1, 2024, a 1");
  });

  it("the hover title names that day too", async () => {
    const { container } = render(
      <AutoChart spec={{ ...lineSpec, data: timed, locale: "en-US", dateFormat } as ChartSpec} />,
    );
    const plot = container.querySelector("svg > g") as SVGGElement;
    const box = await waitFor(
      () => {
        fireEvent.mouseMove(plot, { clientX: 850, clientY: 120 });
        const found = document.querySelector('[data-slot="chart-tooltip-box"]');
        expect(found).not.toBeNull();
        return found as HTMLElement;
      },
      { timeout: 4000 },
    );
    expect(box.textContent).toContain("Sat, Nov 30");
    // The pill under the plot stacks every row's month, then every row's day.
    expect(document.body.textContent).toContain("FebAprSepNov29303030");
    expect(texts(container).filter((text) => UTC_DAY.test(text))).toEqual([]);
  });

  it("the spoken description names that day, in the chart's locale", () => {
    const data = [
      { month: "2024-03-10T00:00:00Z", sales: 1234.5 },
      { month: "2024-05-20T00:00:00Z", sales: 2345.5 },
      { month: "2024-10-15T00:00:00Z", sales: 3456.5 },
    ];
    render(
      <AutoChart
        data-testid="chart"
        spec={{ ...lineSpec, data, locale: "de-DE", dateFormat } as ChartSpec}
      />,
    );
    expect(chartOf("chart").textContent).toContain("over 9. März 2024–14. Okt. 2024;");
  });

  it("the table of an enclosing ChartFrame names that day", () => {
    render(
      <ChartFrame
        columns={[{ key: "month" }, { key: "sales" }]}
        data={timed}
        features={["table"]}
        title="Sales"
      >
        <AutoChart spec={{ ...lineSpec, data: timed, locale: "en-US", dateFormat } as ChartSpec} />
      </ChartFrame>,
    );
    act(() => void fireEvent.click(screen.getByRole("button", { name: /table/i })));
    expect(screen.getByRole("cell", { name: /^Sep 30, 2024/ })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: /2024-10-01/ })).toBeNull();
  });

  it("leaves the table's dates as given when the options name no zone or calendar", () => {
    render(
      <ChartFrame
        columns={[{ key: "month" }, { key: "sales" }]}
        data={months}
        features={["table"]}
        title="Sales"
      >
        <AutoChart spec={{ ...lineSpec, dateFormat: { month: "long" } } as ChartSpec} />
      </ChartFrame>,
    );
    act(() => void fireEvent.click(screen.getByRole("button", { name: /table/i })));
    expect(screen.getByRole("cell", { name: "2024-10-01" })).toBeInTheDocument();
  });

  it("draws the same as the hand-composed chart under ChartConfigProvider dateOptions", () => {
    const rows = timed.map((r) => ({ ...r, month: new Date(r.month) }));
    render(
      <>
        <AutoChart
          data-testid="auto"
          spec={
            { ...lineSpec, data: timed, title: undefined, locale: "en-US", dateFormat } as ChartSpec
          }
        />
        <ChartConfigProvider
          value={{ locale: "en-US", dateOptions: { timeZone: "America/New_York" } }}
        >
          <div data-testid="hand">
            <LineChart data={rows} xDataKey="month">
              <Grid />
              <Line dataKey="sales" name="Sales" />
              <XAxis dateFormat={{ day: "numeric", month: "short", year: "numeric" }} />
              <YAxis formatValue={makeValueFmt("en-US", "number")} />
              <ChartTooltip />
            </LineChart>
          </div>
        </ChartConfigProvider>
      </>,
    );
    expect(chartOf("auto").textContent).toContain("Sep 30, 2024");
    expect(chartOf("auto").textContent).toBe(chartOf("hand").textContent);
  });

  it("a date without a time keeps its day in the chart and in the frame's table (#694)", () => {
    render(
      <ChartFrame
        columns={[{ key: "month" }, { key: "sales" }]}
        data={months}
        features={["table"]}
        title="Sales"
      >
        <AutoChart
          data-testid="chart"
          onDatapointClick={noop}
          spec={{ ...lineSpec, locale: "en-US", dateFormat } as ChartSpec}
        />
      </ChartFrame>,
    );
    const all = texts(chartOf("chart")).join(" | ");
    expect(all).toContain("Oct 1, 2024");
    expect(all).not.toMatch(/Sep 30|Feb 29|Apr 30|Nov 30/);
    act(() => void fireEvent.click(screen.getByRole("button", { name: /table/i })));
    expect(screen.getByRole("cell", { name: "2024-10-01" })).toBeInTheDocument();
  });
});

describe("an unusable locale or preset (#676)", () => {
  it.each([["de_DE"], [""], ["xx-XX"], [null]])(
    "spec locale %j falls back to the ChartConfigProvider's, not the app's",
    (locale) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(noop);
      render(
        <LocaleProvider locale="en-US">
          <ChartConfigProvider value={{ locale: "de-DE" }}>
            <AutoChart
              onDatapointClick={noop}
              spec={{ ...lineSpec, locale } as unknown as ChartSpec}
            />
          </ChartConfigProvider>
        </LocaleProvider>,
      );
      expect(screen.getByRole("button", { name: /1\.234,5/ })).toBeInTheDocument();
      expect(warn).toHaveBeenCalled();
    },
  );

  it("a nested ChartConfigProvider's bad locale falls back to the outer one", () => {
    vi.spyOn(console, "warn").mockImplementation(noop);
    render(
      <ChartConfigProvider value={{ locale: "de-DE" }}>
        <ChartConfigProvider value={{ locale: "de_DE" }}>
          <AutoChart onDatapointClick={noop} spec={lineSpec} />
        </ChartConfigProvider>
      </ChartConfigProvider>,
    );
    expect(screen.getByRole("button", { name: /1\.234,5/ })).toBeInTheDocument();
  });

  it("an unknown preset keeps the automatic labels and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(noop);
    const bad = render(
      <AutoChart
        data-testid="chart"
        spec={{ ...lineSpec, dateFormat: "dd.MM.yyyy" } as unknown as ChartSpec}
      />,
    );
    const badMarkup = markup(chartOf("chart"));
    bad.unmount();
    render(<AutoChart data-testid="chart" spec={lineSpec} />);
    expect(badMarkup).toBe(markup(chartOf("chart")));
    expect(warn.mock.calls.some(([m]) => String(m).includes("dateFormat"))).toBe(true);
  });

  it("plural forms follow the language of the words, not the chart's locale", () => {
    const Count = () => <p>{useChartTranslate()("charts.legend.showItem", { count: 1 })}</p>;
    render(
      <LocaleProvider locale="en-US">
        <ChartConfigProvider value={{ locale: "ja-JP" }}>
          <ChartMessagesScope
            messages={{ "charts.legend.showItem": { one: "{count} node", other: "{count} nodes" } }}
          >
            <Count />
          </ChartMessagesScope>
        </ChartConfigProvider>
      </LocaleProvider>,
    );
    expect(screen.getByText("1 node")).toBeInTheDocument();
  });
});

describe("dates with and without a time in one chart (#676)", () => {
  const mixed = months.map((row, i) => (i === 1 ? { ...row, month: "2024-05-01T12:00:00Z" } : row));
  const zone = { timeZone: "America/New_York" };
  const zoneWarnings = (warn: { mock: { calls: unknown[][] } }) =>
    warn.mock.calls.map(([text]) => String(text)).filter((text) => text.includes("timeZone"));

  it("one development warning names the field whose time zone is ignored", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const spec = { ...lineSpec, data: mixed, dateFormat: zone } as ChartSpec;
    const { rerender } = render(<AutoChart spec={spec} />);
    rerender(<AutoChart spec={{ ...spec, title: "Again" }} />);
    expect(zoneWarnings(warn)).toEqual([expect.stringContaining('"month" mixes dates')]);
  });

  it("a hand-composed chart warns for the zone of its XAxis", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(
      <LineChart data={mixed} xDataKey="month">
        <Line dataKey="sales" />
        <XAxis dateFormat={{ month: "short", ...zone }} />
      </LineChart>,
    );
    expect(zoneWarnings(warn)).toEqual([expect.stringContaining('"month" mixes dates')]);
  });

  it.each([
    ["every date lacks a time", months, zone],
    ["every date has a time", timed, zone],
    ["no zone is asked for", mixed, { month: "short" }],
    ["the other value is no date", [...months, { ...months[0], month: "Total" }], zone],
  ])("says nothing when %s", (_name, data, dateFormat) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const spec = { ...lineSpec, data, dateFormat } as ChartSpec;
    render(<AutoChart spec={spec} />);
    expect(zoneWarnings(warn)).toEqual([]);
    expect(validateChartSpec(spec).issues.map((i) => i.code)).not.toContain("time-zone-ignored");
  });

  it("validateChartSpec warns and names the field", () => {
    const result = validateChartSpec({ ...lineSpec, data: mixed, dateFormat: zone });
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        path: "dateFormat",
        code: "time-zone-ignored",
        severity: "warning",
        message: expect.stringContaining('"month"'),
      }),
    ]);
  });
});
describe("validateChartSpec: locale and dateFormat (#676)", () => {
  const check = (extra: Record<string, unknown>) => validateChartSpec({ ...lineSpec, ...extra });

  it("accepts a good locale, a preset and an options object", () => {
    for (const extra of [
      { locale: "de-AT" },
      { dateFormat: "month" },
      { dateFormat: { day: "2-digit", month: "2-digit", year: "2-digit" } },
      { dateFormat: { dateStyle: "medium", timeZone: "UTC" } },
    ]) {
      expect(check(extra)).toMatchObject({ ok: true, issues: [] });
    }
  });

  it.each(["not a locale", "de_DE", "", 42, null])("reports locale %j", (locale) => {
    const result = check({ locale });
    expect(result.ok).toBe(false);
    expect(result.issues[0]).toMatchObject({ path: "locale", code: "invalid-value" });
  });

  it.each(STRUCTURED_CHART_TYPES)("checks the locale of a %s spec too", (type) => {
    const spec = STRUCTURED_SPECS[type];
    expect(validateChartSpec({ ...spec, locale: "de-AT" })).toMatchObject({ ok: true, issues: [] });
    expect(validateChartSpec({ ...spec, locale: "de_DE" })).toMatchObject({
      ok: false,
      issues: [{ path: "locale", code: "invalid-value" }],
    });
    expect(validateChartSpec({ ...spec, locale: "xx-XX" })).toMatchObject({
      ok: true,
      issues: [{ path: "locale", severity: "warning" }],
    });
  });

  it("warns about a well-formed tag this runtime has no data for", () => {
    const result = check({ locale: "xx-XX" });
    expect(result.ok).toBe(true);
    expect(result.issues[0]).toMatchObject({ path: "locale", severity: "warning" });
  });

  it.each([
    ["an unknown preset", "monthly"],
    ["a value Intl refuses", { month: "tiny" }],
    ["a time zone Intl refuses", { timeZone: "Mars/Olympus" }],
    ["a combination Intl refuses", { dateStyle: "short", month: "long" }],
    ["a misspelt option Intl would ignore", { moth: "short" }],
    ["a list", ["month"]],
    ["null", null],
  ])("reports %s", (_name, dateFormat) => {
    const result = check({ dateFormat });
    expect(result.ok).toBe(false);
    expect(result.issues[0]).toMatchObject({ path: "dateFormat", code: "invalid-value" });
  });
});
