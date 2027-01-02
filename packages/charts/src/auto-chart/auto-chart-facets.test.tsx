/**
 * The facet fields of a stored `ChartSpec` (#482): each spec draws the same panels, in the same
 * order and with the same titles, as the matching `ChartMultiples`.
 */
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom lays nothing out: every chart measures this box, one object as the real hook returns.
const MEASURED_BOX = { width: 300, height: 200 };
vi.mock("../charts/layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

import {
  DumbbellChart,
  Grid,
  HeatmapChart,
  Line,
  LineChart,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ChartTooltip,
} from "../charts";
import { ChartConfigProvider } from "../charts/chart-config-context";
import { SELECTION_EXCLUDED_OPACITY } from "../charts/chart-opacity";
import { ChartMultiples, type ChartMultiplesProps } from "../multiples";
import { AutoChart } from "./auto-chart";
import type { ChartSpec, FacetSpec } from "./chart-spec";

beforeAll(() => {
  // Nothing waits for the viewport here; a heatmap only needs the global to exist.
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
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
  vi.restoreAllMocks();
});

const prices = [
  { chip: "DRAM", date: new Date(2024, 0, 1), price: 2 },
  { chip: "DRAM", date: new Date(2024, 1, 1), price: 8 },
  { chip: "NAND", date: new Date(2024, 0, 1), price: 5 },
  { chip: "NAND", date: new Date(2024, 1, 1), price: 4 },
  { chip: "HDD", date: new Date(2024, 0, 1), price: 10 },
  { chip: "HDD", date: new Date(2024, 1, 1), price: 13 },
];

function draw(node: ReactNode, breakpoint: "wide" | "narrow" = "wide") {
  const { container } = render(
    <ChartConfigProvider value={{ breakpoint }}>{node}</ChartConfigProvider>,
  );
  act(() => {
    vi.advanceTimersByTime(1500);
  });
  return container;
}

const panels = (root: HTMLElement) =>
  [...root.querySelectorAll("[data-slot='chart-multiples-panel']")].map((el) =>
    el.getAttribute("data-panel-key"),
  );
const figures = (root: HTMLElement) =>
  [...root.querySelectorAll("[data-slot='chart-multiples-panel-value']")].map(
    (el) => el.textContent,
  );
/** The whole grid, without the ids that differ per instance. */
const grid = (root: HTMLElement) =>
  (root.querySelector("[data-slot='chart-multiples']")?.outerHTML ?? "")
    .replace(/url\(#[^)]*\)/g, "url(#id)")
    .replace(/ (id|clip-path|aria-labelledby|aria-describedby)="[^"]*"/g, "");

const lines = (facet: Partial<FacetSpec> = {}, extra: Partial<ChartSpec> = {}): ChartSpec => ({
  type: "line",
  data: prices,
  x: "date",
  series: ["price"],
  facet: { by: "chip", ...facet },
  ...extra,
});
const compose = (props: Partial<ChartMultiplesProps> = {}) => (
  <ChartMultiples by="chip" data={prices} dataKeys={["price"]} xDataKey="date" {...props}>
    {(panel) => (
      <LineChart
        accessibleLabel={panel.title}
        copyValueOnActivate
        data={panel.data}
        xDataKey="date"
      >
        <Grid horizontal />
        <Line dataKey="price" stroke="var(--chart-1)" />
        <XAxis />
        <YAxis formatValue={String} />
        <ChartTooltip />
      </LineChart>
    )}
  </ChartMultiples>
);

describe("ChartSpec.facet", () => {
  it("reverses the panel order like ChartMultiples", () => {
    const auto = draw(<AutoChart spec={lines({ sort: "deltaPercent", reverse: true })} />);
    expect(panels(auto)).toEqual(["NAND", "HDD", "DRAM"]);
    const drawn = grid(auto);
    cleanup();
    expect(drawn).toBe(grid(draw(compose({ sort: "deltaPercent", reverse: true }))));
  });

  it("packs columns to minPanelWidth like ChartMultiples", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 900,
      height: 400,
      top: 0,
      left: 0,
    } as DOMRect);
    const columns = (root: HTMLElement) =>
      root.querySelector("[data-slot='chart-multiples']")?.getAttribute("data-columns");
    expect(columns(draw(<AutoChart spec={lines()} />))).toBe("3");
    cleanup();
    const auto = draw(<AutoChart spec={lines({ minPanelWidth: 400 })} />);
    expect(columns(auto)).toBe("2");
    const drawn = grid(auto);
    cleanup();
    expect(drawn).toBe(grid(draw(compose({ minPanelWidth: 400 }))));
  });

  it("hides a panel at narrow only, by its key", () => {
    const spec = lines({ showAt: { NAND: { base: true, narrow: false } } });
    expect(panels(draw(<AutoChart spec={spec} />))).toEqual(["DRAM", "NAND", "HDD"]);
    cleanup();
    const auto = draw(<AutoChart spec={spec} />, "narrow");
    expect(panels(auto)).toEqual(["DRAM", "HDD"]);
    const drawn = grid(auto);
    cleanup();
    const showAt = (panel: { key: string }) =>
      panel.key === "NAND" ? { base: true, narrow: false } : true;
    expect(drawn).toBe(grid(draw(compose({ showAt }), "narrow")));
  });

  it("does not read a panel key off the object prototype", () => {
    const data = prices.map((row) => ({ ...row, chip: `${row.chip}`.replace("HDD", "toString") }));
    expect(panels(draw(<AutoChart spec={{ ...lines({ showAt: {} }), data }} />))).toEqual([
      "DRAM",
      "NAND",
      "toString",
    ]);
  });

  it.each<[string, NonNullable<FacetSpec["panelTitle"]>, string[]]>([
    ["end", { value: "end" }, ["8", "4", "13"]],
    ["delta", { value: "delta" }, ["+6", "-1", "+3"]],
    ["deltaPercent", { value: "deltaPercent" }, ["+300%", "-20%", "+30%"]],
    [
      "deltaPercent with a percent format",
      { value: "deltaPercent", format: "percent" },
      ["300%", "-20%", "30%"],
    ],
    [
      "deltaPercent with a number format",
      { value: "deltaPercent", format: { suffix: " pct" } },
      ["300 pct", "-20 pct", "30 pct"],
    ],
    ["hovered, with nothing hovered", { value: "hovered" }, []],
  ])("prints %s beside each panel title", (_label, panelTitle, expected) => {
    const root = draw(<AutoChart spec={lines({ panelTitle })} />);
    expect(panels(root)).toEqual(["DRAM", "NAND", "HDD"]);
    expect(figures(root)).toEqual(expected);
  });

  it("prints an end value in the spec's own format", () => {
    const spec = lines({ panelTitle: { value: "end" } }, { valueFormat: "currency" });
    expect(figures(draw(<AutoChart spec={{ ...spec, currency: "EUR" }} />))).toEqual([
      "€8",
      "€4",
      "€13",
    ]);
  });

  it("leaves the title as it was without panelTitle", () => {
    const drawn = grid(draw(<AutoChart spec={lines()} />));
    cleanup();
    expect(drawn).toBe(grid(draw(compose())));
  });

  it("shows the hovered value in every title, unless syncHover is off", () => {
    const hover = (root: HTMLElement) => {
      const target = root.querySelector("[data-slot='chart-multiples-panel'] svg > g");
      if (!target) throw new Error("no plot to hover");
      fireEvent.mouseMove(target, { clientX: 250, clientY: 60 });
      act(() => {
        vi.advanceTimersByTime(200);
      });
      return figures(root);
    };
    const title = { value: "hovered", format: { decimals: 0, suffix: " $" } } as const;
    expect(hover(draw(<AutoChart spec={lines({ panelTitle: title })} />))).toEqual([
      "8 $",
      "4 $",
      "13 $",
    ]);
    cleanup();
    expect(
      hover(draw(<AutoChart spec={lines({ panelTitle: title, syncHover: false })} />)),
    ).toEqual([]);
  });
});

describe("ChartSpec.facet on a dumbbell", () => {
  const pay = [
    { team: "Sales", year: "2023", women: 40, men: 50 },
    { team: "Legal", year: "2023", women: 62, men: 70 },
    { team: "Sales", year: "2024", women: 44, men: 50 },
    { team: "Legal", year: "2024", women: 90, men: 95 },
  ];
  const spec = (extra: Partial<ChartSpec> = {}): ChartSpec => ({
    type: "dumbbell",
    title: "Pay",
    data: pay,
    x: "team",
    series: ["women", "men"],
    legend: false,
    facet: { by: "year" },
    ...extra,
  });

  it("draws one panel per value on one shared scale, like ChartMultiples", () => {
    const auto = draw(<AutoChart spec={spec()} />);
    expect(panels(auto)).toEqual(["2023", "2024"]);
    const drawn = grid(auto);
    cleanup();
    const hand = draw(
      <ChartMultiples by="year" data={pay} dataKeys={["women", "men"]} xDataKey="team">
        {(panel) => (
          <DumbbellChart
            accessibleLabel={panel.title}
            category="team"
            copyValueOnActivate
            data={panel.data}
            endKey="men"
            endLabel="men"
            legend={undefined}
            startKey="women"
            startLabel="women"
          />
        )}
      </ChartMultiples>,
    );
    expect(drawn).toBe(grid(hand));
  });

  it("places the same value at the same spot in every panel", () => {
    const auto = draw(<AutoChart spec={spec()} />);
    // Sales, men: 50 in both years.
    const spots = [...auto.querySelectorAll("[data-slot='chart-multiples-panel']")].map((panel) =>
      panel
        .querySelector('[data-slot="dumbbell-chart-marker-end"]')
        ?.outerHTML.replace(/ id="[^"]*"/g, ""),
    );
    expect(spots[0]).toBeTruthy();
    expect(spots[0]).toBe(spots[1]);
  });

  it("shares one legend: a hollow start and a filled end", () => {
    const root = draw(<AutoChart spec={spec({ legend: true })} />);
    const legend = root.querySelector('[data-slot="auto-chart-facet-legend-root"]');
    expect(root.querySelectorAll('[data-slot="chart-legend"]')).toHaveLength(1);
    expect(legend?.querySelector('[data-slot="chart-legend"]')?.textContent).toBe("womenmen");
  });

  it("dims the panels around a highlighted one", () => {
    const root = draw(<AutoChart spec={spec({ highlight: { panels: ["2024"] } })} />);
    const dimmed = (key: string) =>
      root.querySelectorAll(
        `[data-panel-key="${key}"] [data-slot="dumbbell-chart-context"][opacity="${SELECTION_EXCLUDED_OPACITY}"]`,
      ).length;
    expect([dimmed("2023"), dimmed("2024")]).toEqual([2, 0]);
  });

  it("draws one chart when split by series", () => {
    const root = draw(<AutoChart spec={spec({ facet: { by: { series: true } } })} />);
    expect(root.querySelector('[data-slot="chart-multiples"]')).toBeNull();
    expect(root.querySelectorAll('[data-slot="dumbbell-chart"]')).toHaveLength(1);
  });
});

/** The element of one panel. */
const panelOf = (root: HTMLElement, key: string) => {
  const panel = root.querySelector<HTMLElement>(`[data-panel-key="${key}"]`);
  if (!panel) throw new Error(`no panel ${key}`);
  return panel;
};
const describedBy = (panel: HTMLElement) => {
  const figure = panel.querySelector('[role="figure"]');
  const id = figure?.getAttribute("aria-describedby");
  return id ? (panel.querySelector(`[id="${id}"]`)?.textContent ?? "") : "";
};

describe("ChartSpec.facet on a scatter", () => {
  // The same point (price 50, sales 20, score 5, margin 8) sits in two very different ranges.
  const shops = [
    { region: "North", price: 50, sales: 20, score: 5, margin: 8, kind: "A" },
    { region: "North", price: 10, sales: 4, score: 1, margin: 2, kind: "B" },
    { region: "South", price: 400, sales: 90, score: 9, margin: 40, kind: "C" },
    { region: "South", price: 50, sales: 20, score: 5, margin: 8, kind: "A" },
  ];
  const spec = (extra: Partial<ChartSpec> = {}): ChartSpec => ({
    type: "scatter",
    data: shops,
    x: "price",
    xType: "number",
    series: ["sales"],
    size: { key: "margin" },
    colorBy: { key: "score", scale: "sequential" },
    facet: { by: "region" },
    ...extra,
  });
  /** What one point looks like: where it is, how big and in which colour. */
  const point = (root: HTMLElement, panel: string, index: number) =>
    panelOf(root, panel).querySelector(`[data-slot="scatter-point"][data-index="${index}"]`)
      ?.innerHTML;
  const count = (root: HTMLElement, panel: string) =>
    panelOf(root, panel).querySelectorAll('[data-slot="scatter-point"]').length;

  it("draws the panels like ChartMultiples", () => {
    const auto = draw(<AutoChart spec={spec()} />);
    expect(panels(auto)).toEqual(["North", "South"]);
    const drawn = grid(auto);
    cleanup();
    const hand = draw(
      <ChartMultiples by="region" data={shops} dataKeys={["sales"]} xDataKey="price">
        {(panel) => (
          <ScatterChart
            accessibleLabel={panel.title}
            copyValueOnActivate
            data={panel.data}
            xDataKey="price"
            xScale="linear"
          >
            <Grid horizontal />
            <Scatter
              colorBy={{ key: "score", scale: "sequential" }}
              dataKey="sales"
              fill="var(--chart-1)"
              sizeKey="margin"
            />
            <XAxis />
            <YAxis formatValue={String} />
            <ChartTooltip />
          </ScatterChart>
        )}
      </ChartMultiples>,
    );
    expect(drawn).toBe(grid(hand));
  });

  it("gives the same point the same place, size and colour in every panel", () => {
    const root = draw(<AutoChart spec={spec()} />);
    expect(point(root, "North", 0)).toBeTruthy();
    expect(point(root, "North", 0)).toBe(point(root, "South", 1));
    expect(point(root, "South", 0)).not.toBe(point(root, "South", 1));
  });

  it("gives every panel its own keyboard targets, each on its drawn point (RM-224)", () => {
    const onDatapointClick = vi.fn();
    const root = draw(<AutoChart onDatapointClick={onDatapointClick} spec={spec()} />);
    const shift = (el: Element | null | undefined) =>
      (/translate\(([^,]+),\s*([^)]+)\)/.exec(el?.getAttribute("transform") ?? "") ?? [])
        .slice(1)
        .map(Number);
    for (const [panel, names] of [
      ["North", ["10", "50"]],
      ["South", ["50", "400"]],
    ] as const) {
      const box = panelOf(root, panel);
      const targets = [
        ...box.querySelectorAll<HTMLElement>('[data-slot="chart-datapoint-layer-target"]'),
      ];
      // Left to right, and only this panel's points.
      expect(
        targets.map((el) => /, (\d+):/.exec(el.getAttribute("aria-label") ?? "")?.[1]),
      ).toEqual(names);
      expect(targets.filter((el) => el.tabIndex === 0)).toHaveLength(1);
      for (const el of targets) {
        const index = el.dataset.targetId?.split(":").at(-1);
        const mark = box.querySelector(`[data-slot="scatter-point"][data-index="${index}"]`);
        const [x = NaN, y = NaN] = shift(mark?.querySelector("g[transform]"));
        const [left = NaN, top = NaN] = shift(mark?.closest("svg")?.querySelector(":scope > g"));
        const px = (name: "left" | "top" | "width" | "height") => Number.parseFloat(el.style[name]);
        expect(px("left") + px("width") / 2).toBeCloseTo(left + x, 3);
        expect(px("top") + px("height") / 2).toBeCloseTo(top + y, 3);
      }
    }
    fireEvent.click(
      panelOf(root, "South").querySelector('[data-slot="chart-datapoint-layer-target"]')!,
    );
    expect(onDatapointClick.mock.calls[0]?.[0].datum).toMatchObject({ region: "South", price: 50 });
  });

  it.each(["x", "y"] as const)("lets each panel fit its own %s, colour and size kept", (axis) => {
    const root = draw(
      <AutoChart spec={spec({ facet: { by: "region", scales: { [axis]: "independent" } } })} />,
    );
    const marks = (panel: string, index: number) => {
      const group = panelOf(root, panel).querySelector(
        `[data-slot="scatter-point"][data-index="${index}"] g[transform]`,
      );
      const [, x, y] = /translate\(([^,]+), ([^)]+)\)/.exec(
        group?.getAttribute("transform") ?? "",
      )!;
      const look = [...(group?.querySelectorAll("circle") ?? [])].map((c) =>
        ["r", "fill", "stroke"].map((name) => c.getAttribute(name)),
      );
      return { x, y, look };
    };
    const [north, south] = [marks("North", 0), marks("South", 1)];
    expect(north.look).toEqual(south.look);
    expect(north[axis]).not.toBe(south[axis]);
    const other = axis === "x" ? "y" : "x";
    expect(north[other]).toBe(south[other]);
  });

  it("keys the colours once, above the grid", () => {
    const root = draw(<AutoChart spec={spec({ colorBy: { key: "kind" } })} />);
    const legends = root.querySelectorAll('[data-slot="chart-legend"]');
    expect(legends).toHaveLength(1);
    expect(legends[0]?.textContent).toBe("ABC");
    expect(legends[0]?.closest('[data-slot="chart-multiples"]')).toBeNull();
  });

  it("keeps every colour when a panel is hidden at this width", () => {
    const facet: FacetSpec = { by: "region", showAt: { South: { base: true, narrow: false } } };
    const wide = draw(<AutoChart spec={spec({ facet })} />);
    const before = panelOf(wide, "North").querySelector(
      '[data-slot="scatter-point"][data-index="0"] circle',
    );
    const look = (el: Element | null) => [el?.getAttribute("r"), el?.getAttribute("fill")];
    const expected = look(before);
    cleanup();
    const narrow = draw(<AutoChart spec={spec({ facet })} />, "narrow");
    expect(panels(narrow)).toEqual(["North"]);
    expect(
      look(narrow.querySelector('[data-slot="scatter-point"][data-index="0"] circle')),
    ).toEqual(expected);
  });

  it("draws panels with one point, with only missing values and with negative ones", () => {
    const data = [
      { region: "One", price: 50, sales: 20 },
      { region: "None", price: 20, sales: null },
      { region: "None", price: null, sales: null },
      { region: "Loss", price: 50, sales: 20 },
      { region: "Loss", price: 90, sales: -30 },
    ];
    const root = draw(<AutoChart spec={spec({ data, size: undefined, colorBy: undefined })} />);
    expect(panels(root)).toEqual(["One", "None", "Loss"]);
    expect(point(root, "One", 0)).toBe(point(root, "Loss", 0));
    expect(root.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it("holds the grid's ranges in a panel without rows", () => {
    const rows = (region: string) => shops.filter((row) => row.region === region);
    const root = draw(
      <ChartMultiples
        dataKeys={["sales"]}
        panels={[
          { key: "North", data: rows("North") },
          { key: "Empty", data: [] },
        ]}
        xDataKey="price"
      >
        {(panel) => (
          <ScatterChart accessibleLabel={panel.title} data={panel.data} xDataKey="price">
            <Scatter dataKey="sales" />
            <XAxis />
          </ScatterChart>
        )}
      </ChartMultiples>,
    );
    expect(count(root, "North")).toBe(2);
    expect(count(root, "Empty")).toBe(0);
    expect(root.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it("shares a log scale on both axes", () => {
    const log = { scale: "log" } as const;
    const root = draw(<AutoChart spec={spec({ axes: { x: log, y: log } })} />);
    expect(point(root, "North", 0)).toBe(point(root, "South", 1));
    const logged = point(root, "North", 0);
    cleanup();
    expect(logged).not.toBe(point(draw(<AutoChart spec={spec()} />), "North", 0));
  });

  it("shares a time axis read from ISO dates", () => {
    const data = [
      { region: "North", day: "2024-01-01", sales: 3 },
      { region: "North", day: "2024-02-01", sales: 9 },
      { region: "South", day: "2024-02-01", sales: 9 },
      { region: "South", day: "2024-06-01", sales: 5 },
    ];
    const root = draw(
      <AutoChart
        spec={spec({ data, x: "day", xType: "time", size: undefined, colorBy: undefined })}
      />,
    );
    expect(point(root, "North", 1)).toBeTruthy();
    expect(point(root, "North", 1)).toBe(point(root, "South", 0));
  });

  it("describes each panel's own data and names a highlighted panel", () => {
    const root = draw(<AutoChart spec={spec({ highlight: { panels: ["South"] } })} />);
    const [north, south] = [panelOf(root, "North"), panelOf(root, "South")];
    expect(describedBy(north)).toContain("20");
    expect(describedBy(north)).not.toContain("90");
    expect(describedBy(south)).toContain("90");
    expect(describedBy(south)).toMatch(/South/);
    expect(describedBy(north)).not.toMatch(/South|North/);
    const faded = `g[opacity="${SELECTION_EXCLUDED_OPACITY}"] [data-slot="scatter-point"]`;
    expect(north.querySelectorAll(faded)).toHaveLength(2);
    expect(south.querySelectorAll(faded)).toHaveLength(0);
  });
});

describe("ChartSpec.facet on a heatmap", () => {
  const visits = [
    { site: "Shop", day: "Mon", hour: "09", count: 10 },
    { site: "Shop", day: "Mon", hour: "10", count: 20 },
    { site: "Shop", day: "Wed", hour: "09", count: 30 },
    // Blog has a Tuesday and a noon that Shop lacks, and lacks Shop's ten o'clock.
    { site: "Blog", day: "Mon", hour: "09", count: 10 },
    { site: "Blog", day: "Tue", hour: "12", count: 90 },
    { site: "Blog", day: "Wed", hour: "09", count: null },
  ];
  const spec = (extra: Partial<ChartSpec> = {}): ChartSpec => ({
    type: "heatmap",
    data: visits,
    x: "hour",
    series: ["count"],
    facet: { by: "site" },
    ...extra,
  });
  const cells = (root: HTMLElement, panel: string) =>
    [...panelOf(root, panel).querySelectorAll('[data-slot="heatmap-cell"]')].map(
      (el) => el.innerHTML,
    );
  const axis = (root: HTMLElement, panel: string) =>
    [...panelOf(root, panel).querySelectorAll('[data-slot="heatmap-axes"] text')].map(
      (el) => el.textContent,
    );
  const legends = (root: HTMLElement) => root.querySelectorAll('[data-slot="heatmap-legend"]');

  it("draws the panels like ChartMultiples", () => {
    const auto = draw(<AutoChart spec={spec()} />);
    expect(panels(auto)).toEqual(["Shop", "Blog"]);
    const drawn = grid(auto);
    cleanup();
    const hand = draw(
      <ChartMultiples by="site" data={visits} dataKeys={["count"]} xDataKey="hour">
        {(panel) => (
          <HeatmapChart
            accessibleLabel={panel.title}
            copyValueOnActivate
            data={panel.data}
            legend={false}
            valueKey="count"
            xDataKey="hour"
            yDataKey="day"
          />
        )}
      </ChartMultiples>,
    );
    expect(drawn).toBe(grid(hand));
  });

  it("gives an equal value the same place and shade, under one legend", () => {
    const root = draw(<AutoChart spec={spec()} />);
    expect(cells(root, "Shop")[0]).toContain("var(--chart-");
    // Monday 09 is 10 in both, the lowest of one panel's range and of the other's.
    expect(cells(root, "Shop")[0]).toBe(cells(root, "Blog")[0]);
    expect(legends(root)).toHaveLength(1);
    expect(legends(root)[0]?.closest('[data-slot="chart-multiples"]')).toBeNull();
    expect(legends(root)[0]?.textContent).toMatch(/10.*90/);
    // Shop's own peak (30) is a pale step next to Blog's 90, not the darkest one.
    const fill = (panel: string, id: string) =>
      panelOf(root, panel)
        .querySelector(`[data-heatmap-cell="${id}"] rect:nth-of-type(2)`)
        ?.getAttribute("fill");
    expect(fill("Shop", "0:2")).toBeTruthy();
    expect(fill("Shop", "0:2")).not.toBe(fill("Blog", "2:1"));
  });

  it("keeps one order of rows and columns when a panel misses one", () => {
    const root = draw(<AutoChart spec={spec()} />);
    expect(axis(root, "Shop")).toEqual(["Mon", "Tue", "Wed", "09", "10", "12"]);
    expect(axis(root, "Blog")).toEqual(axis(root, "Shop"));
    expect(cells(root, "Shop")).toHaveLength(9);
  });

  it("finds the rows of a panel that holds a single one", () => {
    const data = [...visits, { site: "Docs", day: "Tue", hour: "10", count: 40 }];
    const root = draw(<AutoChart spec={spec({ data })} />);
    expect(axis(root, "Docs")).toEqual(axis(root, "Shop"));
  });

  it("follows xOrder and yOrder in every panel", () => {
    const root = draw(
      <AutoChart spec={spec({ xOrder: ["12", "09"], yOrder: ["Wed", "Mon", "Tue"] })} />,
    );
    for (const panel of ["Shop", "Blog"]) {
      expect(axis(root, panel)).toEqual(["Wed", "Mon", "Tue", "12", "09"]);
    }
  });

  it("gives each panel its own ramp and key with independent values", () => {
    const root = draw(
      <AutoChart spec={spec({ facet: { by: "site", scales: { y: "independent" } } })} />,
    );
    expect(legends(root)).toHaveLength(2);
    expect(legends(panelOf(root, "Shop"))[0]?.textContent).toMatch(/10.*30/);
    expect(legends(panelOf(root, "Blog"))[0]?.textContent).toMatch(/10.*90/);
  });

  it("draws a panel with only missing values", () => {
    const data = [...visits, { site: "Docs", day: "Mon", hour: "09", count: null }];
    const root = draw(<AutoChart spec={spec({ data })} />);
    expect(
      panelOf(root, "Docs").querySelectorAll('[data-slot="heatmap-missing-mark"]'),
    ).toHaveLength(9);
    expect(root.querySelectorAll('[data-slot="heatmap-legend-missing"]')).toHaveLength(1);
  });

  it("shares a diverging ramp around zero", () => {
    const change = [
      { site: "Shop", day: "Mon", hour: "09", count: -5 },
      { site: "Shop", day: "Tue", hour: "09", count: 5 },
      { site: "Blog", day: "Mon", hour: "09", count: -5 },
      { site: "Blog", day: "Tue", hour: "09", count: 80 },
    ];
    const root = draw(
      <ChartMultiples by="site" data={change} dataKeys={["count"]} xDataKey="hour">
        {(panel) => (
          <HeatmapChart
            accessibleLabel={panel.title}
            data={panel.data}
            highlight="none"
            palette="diverging"
            valueKey="count"
            xDataKey="hour"
            yDataKey="day"
          />
        )}
      </ChartMultiples>,
    );
    expect(cells(root, "Shop")[0]).toBe(cells(root, "Blog")[0]);
    for (const key of legends(root)) expect(key.textContent).toMatch(/80.*80/);
  });

  it("describes each panel's own data", () => {
    const root = draw(<AutoChart spec={spec()} />);
    expect(describedBy(panelOf(root, "Shop"))).toMatch(/peak 30 at Wed 09/);
    expect(describedBy(panelOf(root, "Blog"))).toMatch(/peak 90 at Tue 12/);
  });

  it("outlines a highlighted panel and fades no shade", () => {
    const plain = cells(draw(<AutoChart spec={spec()} />), "Shop")[0];
    cleanup();
    const root = draw(<AutoChart spec={spec({ highlight: { panels: ["Blog"] } })} />);
    const outline = '[data-slot="auto-chart-highlighted-panel"]';
    expect(panelOf(root, "Blog").querySelector(outline)).toBeTruthy();
    expect(panelOf(root, "Shop").querySelector(outline)).toBeNull();
    expect(cells(root, "Shop")[0]).toBe(plain);
    expect(describedBy(panelOf(root, "Blog"))).toMatch(/peak 90.*Blog/);
    expect(describedBy(panelOf(root, "Shop"))).not.toMatch(/Blog/);
  });

  it("outlines a highlighted row in every panel", () => {
    const root = draw(<AutoChart spec={spec({ highlight: { rows: ["Tue"] } })} />);
    expect(root.querySelectorAll('[data-row-highlight="Tue"]')).toHaveLength(2);
    expect(describedBy(panelOf(root, "Shop"))).toMatch(/peak 30.*Tue/);
  });
});
