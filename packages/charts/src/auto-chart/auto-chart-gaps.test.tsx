/**
 * Chart options a stored `ChartSpec` can now carry (#679): waterfall totals by column, one row,
 * step or cell set apart, and the waterfall and heatmap options. Each is compared with the
 * hand-composed chart, mark by mark.
 */
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom lays nothing out: every chart measures this box, one object as the real hook returns.
const MEASURED_BOX = { width: 560, height: 288 };
vi.mock("../charts/layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

import { DumbbellChart, HeatmapChart, WaterfallChart, type WaterfallChartProps } from "../charts";
import { ChartConfigProvider } from "../charts/chart-config-context";
import { SELECTION_EXCLUDED_OPACITY } from "../charts/chart-opacity";
import { AutoChart } from "./auto-chart";
import type { ChartSpec } from "./chart-spec";
import { explainChartType } from "./infer-chart-type";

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

/** The descriptions of every chart in `root`, as a screen reader gets them. */
const descriptions = (root: HTMLElement) =>
  [...root.querySelectorAll('[role="figure"]')].map((figure) => {
    const id = figure.getAttribute("aria-describedby");
    return (id && root.ownerDocument.getElementById(id)?.textContent) || "";
  });
const DIM = String(SELECTION_EXCLUDED_OPACITY);
const named = { title: "Sales", description: "By region." };

describe("ChartSpec.highlight on a waterfall step", () => {
  it("dims the other steps, like WaterfallChart highlightKey, and leaves every label", () => {
    const auto = draw(
      <AutoChart
        spec={bridge({ ...named, kindKey: "role", highlight: { categories: ["Costs"] } })}
      />,
    );
    const context = [...auto.querySelectorAll('[data-slot="waterfall-chart-context"]')];
    expect(context.map((el) => el.getAttribute("opacity"))).toEqual([DIM, DIM, DIM]);
    expect(context.some((el) => el.querySelector("text"))).toBe(false);
    expect(descriptions(auto)).toEqual(["By region. Highlighted: Costs."]);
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
        highlightKey="Costs"
      />,
    );
    expect(bars).toBe(plot(hand, "waterfall-chart-bars"));
  });

  it("dims nothing for a step that is not there", () => {
    const auto = draw(<AutoChart spec={bridge({ highlight: { categories: ["Ghost"] } })} />);
    expect(auto.querySelector('[data-slot="waterfall-chart-context"]')).toBeNull();
  });
});

const pairs = [
  { region: "North", before: 40, after: 52 },
  { region: "South", before: 18, after: 12 },
  { region: "West", before: 33, after: 41 },
];

describe("ChartSpec.highlight on a dumbbell row", () => {
  it.each(["dumbbell", "slope", "arrow", "dots"] as const)(
    "dims the marks of the other rows, never their labels: %s",
    (variant) => {
      const auto = draw(
        <AutoChart
          spec={{
            ...named,
            type: "dumbbell",
            variant,
            data: pairs,
            x: "region",
            series: ["before", "after"],
            legend: false,
            highlight: { categories: ["West"] },
          }}
        />,
      );
      const context = [...auto.querySelectorAll('[data-slot="dumbbell-chart-context"]')];
      expect(context.map((el) => el.getAttribute("opacity"))).toEqual([DIM, DIM]);
      expect(context.some((el) => el.querySelector("text"))).toBe(false);
      expect(descriptions(auto)).toEqual(["By region. Highlighted: West."]);
      const drawn = auto.querySelector('[data-slot="dumbbell-chart"] svg')?.innerHTML;
      cleanup();
      const hand = draw(
        <DumbbellChart
          accessibleLabel="Sales"
          category="region"
          copyValueOnActivate
          data={pairs}
          endKey="after"
          highlightKey={(row) => row.category === "West"}
          legend={false}
          startKey="before"
          valueKeys={variant === "dots" ? ["before", "after"] : undefined}
          variant={variant}
        />,
      );
      const byHand = hand.querySelector('[data-slot="dumbbell-chart"] svg')?.innerHTML;
      const plain = (html?: string) => html?.replace(/url\(#[^)]*\)| id="[^"]*"/g, "");
      expect(drawn).toBeTruthy();
      expect(plain(drawn)).toBe(plain(byHand));
    },
  );
});

const grid = ["West", "East"].flatMap((region, r) =>
  ["Q1", "Q2", "Q3"].map((quarter, q) => ({ region, quarter, sales: 10 * r + q + 1 })),
);
const heat = (extra: Partial<ChartSpec> = {}): ChartSpec => ({
  ...named,
  type: "heatmap",
  data: grid,
  x: "quarter",
  y2: "region",
  series: ["sales"],
  ...extra,
});
const outlined = (root: HTMLElement) =>
  ["row", "column", "cell"].map(
    (what) => root.querySelectorAll(`[data-slot="heatmap-${what}-highlight"] rect`).length,
  );

describe("ChartSpec.highlight on a heatmap", () => {
  it.each<[string, ChartSpec["highlight"], number[], string]>([
    ["a row", { rows: ["West"] }, [1, 0, 0], "Highlighted: West."],
    ["a column", { categories: ["Q2"] }, [0, 1, 0], "Highlighted: Q2."],
    ["one cell", { rows: ["West"], categories: ["Q2"] }, [0, 0, 1], "Highlighted: West in Q2."],
  ])("outlines %s, names it and drops the ring on the peak", (_label, highlight, count, said) => {
    const root = draw(<AutoChart spec={heat({ highlight })} />);
    expect(outlined(root)).toEqual(count);
    expect(root.querySelector("[data-peak]")).toBeNull();
    expect(descriptions(root)).toEqual([`By region. ${said}`]);
  });

  it.each([
    ["with its order", { xOrder: ["Q1", "Q2"], yOrder: ["E", "W"] }],
    ["without one", {}],
  ])("names an outlined cell that has no data row, %s", (_label, order) => {
    const data = [
      { region: "W", quarter: "Q1", sales: 1 },
      { region: "W", quarter: "Q2", sales: 2 },
      { region: "E", quarter: "Q1", sales: 3 },
    ];
    const highlight = { rows: ["E"], categories: ["Q2"] };
    const root = draw(<AutoChart spec={heat({ data, highlight, ...order })} />);
    expect(outlined(root)).toEqual([0, 0, 1]);
    expect(descriptions(root)).toEqual(["By region. Highlighted: E in Q2."]);
  });

  it("draws the same marks as the component", () => {
    const auto = draw(<AutoChart spec={heat({ highlight: { categories: ["Q2"] } })} />);
    const cells = plot(auto, "heatmap-chart");
    cleanup();
    const hand = draw(
      <HeatmapChart
        accessibleDescription="By region. Highlighted: Q2."
        accessibleLabel="Sales"
        columnHighlight={(label) => label === "Q2"}
        copyValueOnActivate
        data={grid}
        highlight="none"
        valueKey="sales"
        xDataKey="quarter"
        yDataKey="region"
      />,
    );
    expect(cells).toBe(plot(hand, "heatmap-chart"));
  });

  it("keeps the ring on the peak without the field", () => {
    const root = draw(<AutoChart spec={heat()} />);
    expect(outlined(root)).toEqual([0, 0, 0]);
    expect(root.querySelector("[data-peak]")).not.toBeNull();
  });
});

describe("ChartSpec.highlight on facet panels", () => {
  const spec = (type: "bar" | "pie"): ChartSpec => ({
    ...named,
    type,
    data: grid,
    x: "quarter",
    series: ["sales"],
    legend: false,
    facet: { by: "region" },
    highlight: { panels: ["East"] },
  });
  const panelOf = (root: HTMLElement, key: string) => {
    const panel = root.querySelector<HTMLElement>(`[data-panel-key="${key}"]`);
    if (!panel) throw new Error(`no panel ${key}`);
    return panel;
  };

  it.each(["bar", "pie"] as const)("dims the marks of the other panels: %s", (type) => {
    const root = draw(<AutoChart spec={spec(type)} />);
    const dimmed = (key: string) =>
      panelOf(root, key).querySelectorAll(`[opacity="${DIM}"]`).length;
    expect(dimmed("West")).toBeGreaterThan(0);
    expect(dimmed("East")).toBe(0);
  });

  it("shades every panel, steps the context panels back, and says both (#680)", () => {
    const data = ["North", "South"].flatMap((region, i) =>
      [5, 15, 8].map((sales, month) => ({
        region,
        month: `2026-0${month + 1}-01`,
        sales: sales + i,
      })),
    );
    const spec: ChartSpec = {
      type: "line",
      data,
      x: "month",
      series: [{ key: "sales", label: "Sales" }],
      facet: { by: "region" },
      fillBetween: [{ series: "sales", to: 10, label: "Budget" }],
      highlight: { panels: ["South"] },
    };
    const root = draw(<AutoChart spec={spec} />);
    const bands = [...root.querySelectorAll('[data-slot="chart-multiples-panel"]')].map((panel) =>
      [...panel.querySelectorAll('[data-slot^="area-band-"]')].map((el) =>
        el.closest("[opacity]")?.getAttribute("opacity"),
      ),
    );
    expect(bands.map((panel) => panel.length > 0)).toEqual([true, true]);
    expect(bands[0]).not.toEqual(bands[1]);
    const [north, south] = descriptions(root);
    expect(north).toMatch(/The area between Sales and Budget \(10\) is shaded/);
    expect(north).not.toContain("Highlighted");
    expect(south).toMatch(
      /The area between Sales and Budget \(10\) is shaded.* Highlighted: South\.$/,
    );
  });

  it("names the panel in the description of its own chart", () => {
    const root = draw(<AutoChart spec={spec("bar")} />);
    const said = descriptions(root).filter((text) => text.startsWith("By region."));
    expect(said).toEqual(["By region.", "By region. Highlighted: East."]);
  });

  it("dims nothing for a panel that is not there", () => {
    const root = draw(<AutoChart spec={{ ...spec("bar"), highlight: { panels: ["South"] } }} />);
    expect(root.querySelectorAll(`[opacity="${DIM}"]`)).toHaveLength(0);
  });

  it.each<[string, Partial<NonNullable<ChartSpec["facet"]>>]>([
    ["the baseline", { baseline: { key: "East" } }],
    ["hidden at every width", { showAt: { East: false } }],
    ["hidden at this width", { showAt: { East: { base: true, narrow: false } } }],
  ])("dims nothing for a panel that is not drawn: %s", (_label, facet) => {
    const three = [...grid, { region: "North", quarter: "Q1", sales: 5 }];
    const root = draw(
      <ChartConfigProvider value={{ breakpoint: "narrow" }}>
        <AutoChart spec={{ ...spec("bar"), data: three, facet: { by: "region", ...facet } }} />
      </ChartConfigProvider>,
    );
    expect(root.querySelectorAll("[data-panel-key]")).toHaveLength(2);
    expect(root.querySelectorAll(`[opacity="${DIM}"]`)).toHaveLength(0);
    expect(descriptions(root).join()).not.toContain("Highlighted");
  });
});

describe("ChartSpec waterfall options", () => {
  const steps = cash.map((row) => ({
    label: row.item,
    value: row.amount,
    kind: row.role === "total" ? ("total" as const) : ("step" as const),
  }));
  const POSITIVE = "var(--chart-div-pos-2)";
  const NEGATIVE = "var(--chart-div-neg-2)";

  it.each<[string, Partial<ChartSpec>, Partial<WaterfallChartProps>]>([
    ["connectors: false", { connectors: false }, { connectors: false }],
    ["connectors: thick", { connectors: "thick" }, { connectors: "thick" }],
    [
      "start and end",
      { start: { label: "January" }, end: { show: false } },
      { start: { label: "January" }, end: { show: false } },
    ],
    [
      "labels.steps",
      { labels: { steps: { totals: "all", differences: "percent", placement: "inside" } } },
      { labels: { totals: "all", differences: "percent", placement: "inside" } },
    ],
    [
      "stepTones",
      { stepTones: { increase: "positive", decrease: "negative", total: "series-3" } },
      {
        positiveFill: POSITIVE,
        negativeFill: NEGATIVE,
        totalFill: "var(--chart-3)",
        stepFillStyle: { decrease: "hatch" },
      },
    ],
  ])("draws %s like the component", (_label, extra, props) => {
    const plain = plot(
      draw(<AutoChart spec={bridge({ kindKey: "role" })} />),
      "waterfall-chart-bars",
    );
    cleanup();
    const auto = plot(
      draw(<AutoChart spec={bridge({ kindKey: "role", ...extra })} />),
      "waterfall-chart-bars",
    );
    cleanup();
    const hand = plot(
      draw(<WaterfallChart copyValueOnActivate data={steps} {...props} />),
      "waterfall-chart-bars",
    );
    expect(auto).not.toBe(plain);
    expect(auto).toBe(hand);
  });

  it("hatches whichever kind of step is in the negative tone", () => {
    const root = draw(
      <AutoChart
        spec={bridge({
          kindKey: "role",
          stepTones: { increase: "negative", decrease: "positive" },
        })}
      />,
    );
    const strokes = [...root.querySelectorAll('[data-slot="waterfall-chart-step"]')].map((el) =>
      el.getAttribute("stroke"),
    );
    expect(strokes).toEqual([null, NEGATIVE, null, null]);
    expect(stepFills(root)[1]).toMatch(/^url\(#/);
    expect(stepFills(root)[2]).toBe(POSITIVE);
  });

  it("paints nothing for a colour that is not a role", () => {
    const stepTones = { increase: "#00ff00" } as unknown as ChartSpec["stepTones"];
    const root = draw(<AutoChart spec={bridge({ kindKey: "role", stepTones })} />);
    expect(stepFills(root)[1]).toBe("var(--chart-1)");
  });

  it("highlights a renamed column by its name in the data, and says the drawn one", () => {
    const root = draw(
      <AutoChart
        spec={bridge({
          ...named,
          kindKey: "role",
          start: { label: "January" },
          highlight: { categories: ["Opening"] },
        })}
      />,
    );
    expect(root.querySelectorAll('[data-slot="waterfall-chart-context"]')).toHaveLength(3);
    expect(descriptions(root)).toEqual(["By region. Highlighted: January."]);
  });

  const quarters = [
    { item: "Opening", amount: 100, role: "total", quarter: "Q1" },
    { item: "Sales", amount: 40, role: "step", quarter: "Q1" },
    { item: "Costs", amount: -30, role: "step", quarter: "Q2" },
    { item: "Closing", amount: 110, role: "total", quarter: "Q3" },
  ];
  const sorted = [
    { item: "Up", amount: 10 },
    { item: "Down", amount: -4 },
    { item: "Up2", amount: 5 },
  ];
  /** The one step at full strength, by place, and what is said about it. */
  const apart = (extra: Partial<ChartSpec>) => {
    const root = draw(<AutoChart spec={bridge({ ...named, ...extra })} />);
    const steps = [...root.querySelectorAll('[data-slot="waterfall-chart-step"]')];
    const dim = (el: Element) => el.closest('[data-slot="waterfall-chart-context"]') !== null;
    return [steps.map((el) => (dim(el) ? "dim" : "full")).join(" "), descriptions(root)[0]];
  };

  it.each<[string, Partial<ChartSpec>, string, string]>([
    [
      "a closing total behind group subtotals, renamed",
      { data: quarters, groupBy: "quarter", end: { label: "December" } },
      "dim dim dim dim dim full",
      "By region. Highlighted: December.",
    ],
    [
      "a closing total behind group subtotals, hidden",
      { data: quarters, groupBy: "quarter", end: { show: false } },
      "full full full full full",
      "By region.",
    ],
  ])("draws and describes the same step: %s", (_label, extra, drawn, said) => {
    const highlight = { categories: ["Closing"] };
    expect(apart({ kindKey: "role", highlight, ...extra })).toEqual([drawn, said]);
  });

  it("follows a step that a sort moves to the renamed or hidden first place", () => {
    const moved = { data: sorted, sort: "decreasesFirst" } as const;
    const down = { ...moved, highlight: { categories: ["Down"] } };
    expect(apart({ ...down, start: { label: "First" } })).toEqual([
      "full dim dim",
      "By region. Highlighted: First.",
    ]);
    cleanup();
    expect(apart({ ...down, start: { show: false } })).toEqual(["full full", "By region."]);
    cleanup();
    expect(
      apart({
        data: sorted,
        sort: "increasesFirst",
        start: { label: "First" },
        highlight: { categories: ["Up"] },
      }),
    ).toEqual(["full dim dim", "By region. Highlighted: First."]);
  });

  it("draws callouts like the component, by the name in the data", () => {
    const callouts = [
      { label: "Opening", note: "A good start" },
      { label: "Costs", note: "The main driver" },
    ];
    const start = { label: "January" };
    const notes = (root: HTMLElement) =>
      [...root.querySelectorAll('[data-slot="waterfall-chart-callout-note"]')].map(
        (el) => el.textContent,
      );
    const auto = draw(<AutoChart spec={bridge({ kindKey: "role", start, callouts })} />);
    expect(notes(auto)).toEqual(["A good start", "The main driver"]);
    const bars = plot(auto, "waterfall-chart-bars");
    cleanup();
    const hand = draw(
      <WaterfallChart
        callouts={[{ label: "January", note: "A good start" }, callouts[1]!]}
        copyValueOnActivate
        data={steps}
        margin={{ top: 64 }}
        start={start}
      />,
    );
    expect(bars).toBe(plot(hand, "waterfall-chart-bars"));
  });

  it("says the drawn callouts after the description, before the highlight", () => {
    const callouts = [
      { label: "Opening", note: "A good start." },
      { label: "Costs", note: "The main driver" },
      { label: "Rent", note: "Not a step" },
    ];
    const start = { label: "January" };
    const said = (extra: Partial<ChartSpec>) => {
      const text = descriptions(
        draw(<AutoChart spec={bridge({ ...named, kindKey: "role", start, callouts, ...extra })} />),
      );
      cleanup();
      return text;
    };
    expect(said({ highlight: { categories: ["Sales"] } })).toEqual([
      "By region. January: A good start. Costs: The main driver. Highlighted: Sales.",
    ]);
    expect(said({ description: undefined })[0]).toMatch(
      /January: A good start\. Costs: The main driver$/,
    );
    expect(said({ orientation: "horizontal" })).toEqual(["By region."]);
  });

  it("dims nothing when the highlighted column is hidden", () => {
    const root = draw(
      <AutoChart
        spec={bridge({
          ...named,
          kindKey: "role",
          start: { show: false },
          highlight: { categories: ["Opening"] },
        })}
      />,
    );
    expect(root.querySelector('[data-slot="waterfall-chart-context"]')).toBeNull();
    expect(descriptions(root)).toEqual(["By region."]);
  });
});

describe("ChartSpec heatmap options", () => {
  it("orders the columns and rows and prints the values, like the component", () => {
    const auto = draw(
      <AutoChart
        spec={heat({
          xOrder: ["Q3", "Q1", "Q2"],
          yOrder: ["East", "West"],
          labels: { values: { placement: "all" } },
        })}
      />,
    );
    const axes = [...auto.querySelectorAll('[data-slot="heatmap-axes"] text')];
    expect(axes.map((el) => el.textContent)).toEqual(["East", "West", "Q3", "Q1", "Q2"]);
    const cells = plot(auto, "heatmap-chart");
    cleanup();
    const hand = draw(
      <HeatmapChart
        accessibleDescription="By region."
        accessibleLabel="Sales"
        copyValueOnActivate
        data={grid}
        labels
        valueKey="sales"
        xDataKey="quarter"
        xOrder={["Q3", "Q1", "Q2"]}
        yDataKey="region"
        yOrder={["East", "West"]}
      />,
    );
    expect(cells).toBe(plot(hand, "heatmap-chart"));
    expect(cells).toContain(">13<");
  });

  it("highlights nothing in a row its order leaves out", () => {
    const root = draw(
      <AutoChart spec={heat({ yOrder: ["East"], highlight: { rows: ["West"] } })} />,
    );
    expect(outlined(root)).toEqual([0, 0, 0]);
    expect(descriptions(root)).toEqual(["By region."]);
  });
});

describe("a selection and the highlight together", () => {
  const pick = (selected: string) => (category: unknown) =>
    category === selected ? ("selected" as const) : ("excluded" as const);
  const pies: ChartSpec = {
    type: "pie",
    data: grid,
    x: "quarter",
    series: ["sales"],
    legend: false,
    facet: { by: "region" },
    highlight: { panels: ["East"] },
  };
  const rows: ChartSpec = {
    type: "dumbbell",
    data: [
      { team: "Sales", before: 1, after: 3 },
      { team: "Legal", before: 2, after: 4 },
    ],
    x: "team",
    series: ["before", "after"],
    highlight: { categories: ["Sales"] },
  };
  const context = '[data-slot$="-chart-context"], [data-panel-key] svg g[style*="cursor"][opacity]';

  it.each<[string, ChartSpec, string]>([
    ["waterfall", bridge({ kindKey: "role", highlight: { categories: ["Costs"] } }), "Sales"],
    ["dumbbell", rows, "Legal"],
    ["pie panels", pies, "Q1"],
  ])("lets the selection win, so nothing dims twice: %s", (_label, spec, selected) => {
    const resting = draw(<AutoChart spec={spec} />);
    expect(resting.querySelectorAll(context).length).toBeGreaterThan(0);
    cleanup();
    const picked = draw(<AutoChart spec={spec} selectionStates={pick(selected)} />);
    expect(picked.querySelectorAll(context)).toHaveLength(0);
    cleanup();
    // A resolver that calls every mark associated has picked nothing.
    const none = draw(<AutoChart spec={spec} selectionStates={() => "associated"} />);
    expect(none.querySelectorAll(context).length).toBeGreaterThan(0);
  });
});
