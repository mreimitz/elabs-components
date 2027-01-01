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

import { DumbbellChart, Grid, Line, LineChart, XAxis, YAxis, ChartTooltip } from "../charts";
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
