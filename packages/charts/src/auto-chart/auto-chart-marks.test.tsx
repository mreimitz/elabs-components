/**
 * Mark fields of a `ChartSpec` (#674): the highlighted mark, value labels on bars and the
 * hatched fill. Each is compared with the hand-composed chart, mark by mark.
 */
import { LocaleProvider } from "@elabs-ai/components-ui";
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

import {
  Bar,
  BarChart,
  BarXAxis,
  ChartTooltip,
  Grid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "../charts";
import { SELECTION_EXCLUDED_OPACITY } from "../charts/chart-opacity";
import { AutoChart } from "./auto-chart";
import { ChartFrameAltTextContext } from "../charts/chart-a11y";
import type { ChartSelectionStatesResolver } from "../charts/chart-selection";
import type { ChartSpec } from "./chart-spec";

beforeAll(() => {
  if (!("getTotalLength" in Element.prototype)) {
    // @ts-expect-error jsdom has no SVG geometry
    Element.prototype.getTotalLength = () => 0;
  }
});
// Value labels wait for the enter animation (a real 1.1 s timer).
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const rows = [
  { region: "North", now: 40, plan: 30 },
  { region: "South", now: 18, plan: 27 },
  { region: "West", now: 33, plan: 21 },
];

function draw(node: ReactNode) {
  const { container } = render(<>{node}</>);
  act(() => {
    vi.advanceTimersByTime(1500);
  });
  return container;
}

/** Every bar and label a chart drew: geometry, ink, opacity, text. Pattern ids are per instance. */
function marks(root: HTMLElement) {
  return [...root.querySelectorAll('[class^="bar-series-"]')].map((series) => ({
    bars: [...series.querySelectorAll("rect, path")]
      .filter((el) => !el.closest("defs"))
      .map((el) =>
        ["x", "y", "width", "height", "d", "opacity", "stroke"]
          .map((name) => el.getAttribute(name))
          .concat(el.getAttribute("fill")?.replace(/#.*\)/, "#hatch)") ?? null),
      ),
    labels: [...series.querySelectorAll("text")].map((el) => [
      el.getAttribute("x"),
      el.getAttribute("y"),
      el.textContent,
    ]),
    inks: [...series.querySelectorAll("pattern path")].map((el) => el.getAttribute("stroke")),
  }));
}

const labelTexts = (root: HTMLElement) =>
  marks(root).map((series) => series.labels.map((label) => label[2]));

const barOpacities = (root: HTMLElement) =>
  marks(root).map((series) => series.bars.map((bar) => bar[5]));

const spec = (extra: Partial<ChartSpec>): ChartSpec => ({
  type: "bar",
  data: rows,
  x: "region",
  series: ["now"],
  ...extra,
});

const DIM = String(SELECTION_EXCLUDED_OPACITY);

/** The bar chart AutoChart composes, by hand. */
function ByHand({ children, stacked }: { children: ReactNode; stacked?: "percent" }) {
  return (
    <BarChart data={rows} stacked={stacked ?? false} xDataKey="region">
      <Grid horizontal />
      {children}
      <BarXAxis />
      <YAxis />
      <ChartTooltip />
    </BarChart>
  );
}

describe("ChartSpec.highlight on bars", () => {
  it("draws the same marks as Bar highlightKey with highlightMode dim", () => {
    const auto = draw(<AutoChart spec={spec({ highlight: { categories: ["South"] } })} />);
    const autoMarks = marks(auto);
    expect(barOpacities(auto)).toEqual([[DIM, "1", DIM]]);
    cleanup();
    const hand = draw(
      <ByHand>
        <Bar dataKey="now" fill="var(--chart-1)" highlightKey="South" highlightMode="dim" />
      </ByHand>,
    );
    expect(autoMarks).toEqual(marks(hand));
  });

  it("sets one series apart, and one bar where a series and a category cross", () => {
    const series = draw(
      <AutoChart spec={spec({ series: ["now", "plan"], highlight: { series: ["plan"] } })} />,
    );
    expect(barOpacities(series)).toEqual([
      [DIM, DIM, DIM],
      ["1", "1", "1"],
    ]);
    cleanup();
    const crossed = draw(
      <AutoChart
        spec={spec({
          series: ["now", "plan"],
          highlight: { series: ["plan"], categories: ["West"] },
        })}
      />,
    );
    expect(barOpacities(crossed)).toEqual([
      [DIM, DIM, DIM],
      [DIM, DIM, "1"],
    ]);
  });

  it.each([
    ["a category", { categories: ["Atlantis"] }],
    ["a series", { series: ["ghost"] }],
    ["nothing", {}],
    ["empty lists", { series: [], categories: [] }],
  ])("highlights nothing when it names %s that is not there", (_name, highlight) => {
    const plain = marks(draw(<AutoChart spec={spec({})} />));
    cleanup();
    expect(marks(draw(<AutoChart spec={spec({ highlight })} />))).toEqual(plain);
  });

  it("matches a numeric category", () => {
    const years = rows.map((row, i) => ({ ...row, region: 2024 + i }));
    const root = draw(
      <AutoChart spec={spec({ data: years, highlight: { categories: [2025] } })} />,
    );
    expect(barOpacities(root)).toEqual([[DIM, "1", DIM]]);
  });
});

describe("ChartSpec.highlight on lines", () => {
  const time = [
    { d: "2026-01-01", a: 1, b: 4 },
    { d: "2026-02-01", a: 3, b: 2 },
    { d: "2026-03-01", a: 2, b: 5 },
  ];
  const dimmed = (root: HTMLElement) =>
    [...root.querySelectorAll('[data-dimmed="true"]')].map((el) =>
      el.querySelector("path")?.getAttribute("d"),
    );

  it("dims the other series, like Line dimmed", () => {
    const auto = dimmed(
      draw(
        <AutoChart
          spec={{
            type: "line",
            data: time,
            x: "d",
            series: ["a", "b"],
            highlight: { series: ["b"] },
          }}
        />,
      ),
    );
    expect(auto).toHaveLength(1);
    cleanup();
    const hand = draw(
      <LineChart data={time.map((r) => ({ ...r, d: new Date(r.d) }))} xDataKey="d">
        <Grid horizontal />
        <Line dataKey="a" dimmed stroke="var(--chart-1)" />
        <Line dataKey="b" stroke="var(--chart-2)" />
        <XAxis />
        <YAxis />
      </LineChart>,
    );
    expect(auto).toEqual(dimmed(hand));
  });

  it("does the same on an area chart", () => {
    const root = draw(
      <AutoChart
        spec={{
          type: "area",
          data: time,
          x: "d",
          series: ["a", "b"],
          highlight: { series: ["a"] },
        }}
      />,
    );
    expect(dimmed(root)).toHaveLength(1);
  });
});

describe("ChartSpec.labels.values on bars", () => {
  it("prints every value, like Bar labels", () => {
    const auto = marks(
      draw(<AutoChart spec={spec({ labels: { values: { placement: "all" } } })} />),
    );
    expect(auto[0]?.labels.map((l) => l[2])).toEqual(["40", "18", "33"]);
    cleanup();
    const hand = draw(
      <ByHand>
        <Bar dataKey="now" fill="var(--chart-1)" labels="outside" />
      </ByHand>,
    );
    expect(auto).toEqual(marks(hand));
  });

  it.each([
    [{ placement: "first" as const }, ["40"]],
    [{ placement: "last" as const }, ["33"]],
    [{ placement: "peaks" as const }, ["40"]],
    [{ placement: "peaks" as const, count: 2 }, ["40", "33"]],
  ])("labels only the bars %o asks for", (values, expected) => {
    const root = draw(<AutoChart spec={spec({ labels: { values } })} />);
    expect(labelTexts(root)).toEqual([expected]);
  });

  it("counts first and last in the order the bars are drawn", () => {
    const root = draw(
      <AutoChart spec={spec({ sort: "desc", labels: { values: { placement: "last" } } })} />,
    );
    expect(labelTexts(root)).toEqual([["18"]]);
  });

  it("formats with its own format, else with the chart's", () => {
    const own = draw(
      <AutoChart
        spec={spec({
          valueFormat: "number",
          labels: { values: { placement: "first", format: { suffix: " kg" } } },
        })}
      />,
    );
    expect(labelTexts(own)).toEqual([["40 kg"]]);
    cleanup();
    const chart = draw(
      <AutoChart
        spec={spec({
          valueFormat: "currency",
          currency: "EUR",
          labels: { values: { placement: "first" } },
        })}
      />,
    );
    expect(labelTexts(chart)[0]?.[0]).toContain("€");
  });

  it.each(["percent", true] as const)("labels each segment inside it, stacked: %s", (stacked) => {
    const root = draw(
      <AutoChart
        spec={spec({
          series: ["now", "plan"],
          stacked,
          labels: { values: { placement: "all" } },
        })}
      />,
    );
    const series = marks(root);
    expect(series.map((s) => s.labels.length)).toEqual([3, 3]);
    for (const { bars, labels } of series) {
      bars.forEach((bar, i) => {
        const top = Number(bar[1]);
        const y = Number(labels[i]?.[1]);
        expect(y).toBeGreaterThan(top);
        expect(y).toBeLessThan(top + Number(bar[3]));
      });
    }
  });

  it("prints the segment's own value on a plain stack, one label above the other", () => {
    const root = draw(
      <AutoChart
        spec={spec({
          data: [{ region: "North", now: 40, plan: 30 }],
          series: ["now", "plan"],
          stacked: true,
          labels: { values: { placement: "all" } },
        })}
      />,
    );
    const [lower, upper] = marks(root);
    expect([lower?.labels[0]?.[2], upper?.labels[0]?.[2]]).toEqual(["40", "30"]);
    expect(Number(upper?.labels[0]?.[1])).toBeLessThan(Number(lower?.bars[0]?.[1]));
  });

  it("leaves a bar chart without the field unlabelled", () => {
    expect(labelTexts(draw(<AutoChart spec={spec({})} />))).toEqual([[]]);
  });
});

describe("ChartSpec series fillStyle", () => {
  it("hatches the series, like Bar fillStyle", () => {
    const auto = marks(
      draw(<AutoChart spec={spec({ series: ["now", { key: "plan", fillStyle: "hatch" }] })} />),
    );
    expect(auto.map((s) => s.inks)).toEqual([[], ["var(--chart-2)"]]);
    cleanup();
    const hand = draw(
      <ByHand>
        <Bar dataKey="now" fill="var(--chart-1)" />
        <Bar dataKey="plan" fill="var(--chart-2)" fillStyle="hatch" />
      </ByHand>,
    );
    expect(auto).toEqual(marks(hand));
  });

  it("lets a negative series opt back into a solid fill", () => {
    const root = draw(
      <AutoChart spec={spec({ series: [{ key: "now", tone: "negative", fillStyle: "solid" }] })} />,
    );
    expect(marks(root)[0]?.inks).toEqual([]);
  });
});

describe("ChartSpec.highlight, read aloud", () => {
  const two = (extra: Partial<ChartSpec>): ChartSpec =>
    spec({
      title: "Regions",
      description: "Sales per region.",
      series: [
        { key: "now", label: "This year" },
        { key: "plan", label: "Plan" },
      ],
      ...extra,
    });
  /** The descriptions of every chart in `root`, as a screen reader gets them. */
  const descriptions = (root: HTMLElement) =>
    [...root.querySelectorAll('[role="figure"]')].map((figure) => {
      const id = figure.getAttribute("aria-describedby");
      return (id && root.ownerDocument.getElementById(id)?.textContent) || "";
    });
  const describe1 = (extra: Partial<ChartSpec>) =>
    descriptions(draw(<AutoChart spec={two(extra)} />))[0];

  it.each<[string, Partial<ChartSpec>, string]>([
    ["a category", { highlight: { categories: ["West"] } }, "Highlighted: West."],
    ["a series, by its label", { highlight: { series: ["now"] } }, "Highlighted: This year."],
    [
      "both",
      { highlight: { series: ["plan"], categories: ["South", "West"] } },
      "Highlighted: Plan in South and West.",
    ],
    [
      "only the marks that exist",
      { highlight: { categories: ["Atlantis", "West"] } },
      "Highlighted: West.",
    ],
    [
      "a diverging bar",
      { type: "diverging-bar", highlight: { categories: ["West"] } },
      "Highlighted: West.",
    ],
  ])("names %s after the author's description", (_label, extra, sentence) => {
    expect(describe1(extra)).toBe(`Sales per region. ${sentence}`);
  });

  it.each(["line", "area", "stream"] as const)("names the series of a %s chart", (type) => {
    const extra: Partial<ChartSpec> = {
      type,
      x: "d",
      data: [
        { d: "2026-01-01", now: 1, plan: 2 },
        { d: "2026-02-01", now: 3, plan: 4 },
      ],
      // A line chart has no categories to set apart, so a stray one changes nothing.
      highlight: { series: ["plan"], categories: ["Atlantis"] },
    };
    expect(describe1(extra)).toBe("Sales per region. Highlighted: Plan.");
  });

  it.each<[string, Partial<ChartSpec>]>([
    ["nothing exists", { highlight: { categories: ["Atlantis"] } }],
    ["every mark is named", { highlight: { series: ["now", "plan"] } }],
    ["there is no highlight", {}],
  ])("says nothing when %s", (_label, extra) => {
    expect(describe1(extra)).toBe("Sales per region.");
  });

  it("adds to the automatic summary instead of replacing it", () => {
    const plain = describe1({ description: undefined });
    cleanup();
    expect(plain).toBeTruthy();
    const said = describe1({ description: undefined, highlight: { categories: ["West"] } });
    expect(said?.startsWith(plain ?? "")).toBe(true);
    expect(said?.endsWith(" Highlighted: West.")).toBe(true);
  });

  it("adds to the frame's alt text instead of replacing it", () => {
    const root = draw(
      <ChartFrameAltTextContext value="From the frame">
        <AutoChart spec={two({ description: undefined, highlight: { categories: ["West"] } })} />
      </ChartFrameAltTextContext>,
    );
    expect(descriptions(root)[0]).toBe("From the frame. Highlighted: West.");
  });

  it("names in each facet panel only what that panel shows", () => {
    const root = draw(
      <AutoChart
        spec={two({
          data: [
            { region: "North", year: "2025", now: 4, plan: 3 },
            { region: "West", year: "2025", now: 5, plan: 3 },
            { region: "North", year: "2026", now: 6, plan: 5 },
          ],
          facet: { by: "year" },
          highlight: { categories: ["West"] },
        })}
      />,
    );
    const said = descriptions(root).filter((text) => text.startsWith("Sales per region."));
    expect(said).toEqual(["Sales per region. Highlighted: West.", "Sales per region."]);
  });

  it("keeps the chart mounted when a highlight arrives", () => {
    const view = render(<AutoChart spec={two({})} />);
    const before = view.container.querySelector("svg");
    view.rerender(<AutoChart spec={two({ highlight: { categories: ["West"] } })} />);
    expect(view.container.querySelector("svg")).toBe(before);
    expect(descriptions(view.container)[0]).toBe("Sales per region. Highlighted: West.");
  });

  it("speaks the reader's language", () => {
    const root = draw(
      <LocaleProvider
        locale="de-DE"
        messages={{ "charts.highlight.marksIn": "Hervorgehoben: {series} in {categories}." }}
      >
        <AutoChart spec={two({ highlight: { series: ["plan"], categories: ["South", "West"] } })} />
      </LocaleProvider>,
    );
    expect(descriptions(root)[0]).toBe("Sales per region. Hervorgehoben: Plan in South und West.");
  });
});

describe("ChartSpec.highlight on a plain diverging bar", () => {
  it("ignores a series the chart does not draw", () => {
    const root = draw(
      <AutoChart
        spec={spec({
          type: "diverging-bar",
          series: ["now", "plan"],
          highlight: { series: ["plan"] },
        })}
      />,
    );
    expect(barOpacities(root).flat()).not.toContain(DIM);
  });
});

describe("a selection wins over the highlight", () => {
  const states =
    (selected?: string): ChartSelectionStatesResolver =>
    (category) =>
      selected === undefined ? "associated" : category === selected ? "selected" : "excluded";
  const markDims = (root: HTMLElement) =>
    [...root.querySelectorAll('[data-slot="chart-selection-mark"]')].map((mark) => [
      mark.getAttribute("data-selection"),
      mark.querySelector('[data-slot="chart-selection-mark-dim"]')?.getAttribute("opacity") ?? null,
    ]);
  const highlighted = spec({ highlight: { categories: ["South"] } });

  it("dims an excluded bar once, and the selected bar not at all", () => {
    const root = draw(<AutoChart spec={highlighted} selectionStates={states("West")} />);
    expect(markDims(root)).toEqual([
      ["excluded", DIM],
      ["excluded", DIM],
      ["selected", null],
    ]);
    const own = [...root.querySelectorAll('[class^="bar-series-"] rect[opacity]')];
    expect(own.map((rect) => rect.getAttribute("opacity"))).toEqual(["1", "1", "1"]);
  });

  it("keeps the highlight while nothing is selected", () => {
    const root = draw(<AutoChart spec={highlighted} selectionStates={states()} />);
    const own = [...root.querySelectorAll('[class^="bar-series-"] rect[opacity]')];
    expect(own.map((rect) => rect.getAttribute("opacity"))).toEqual([DIM, "1", DIM]);
  });

  it.each(["line", "area"] as const)("a %s stops dimming its other series", (type) => {
    const chart: ChartSpec = {
      type,
      x: "d",
      data: [
        { d: "2026-01-01", now: 1, plan: 2 },
        { d: "2026-02-01", now: 3, plan: 4 },
      ],
      series: ["now", "plan"],
      highlight: { series: ["plan"] },
    };
    const dimmed = (root: HTMLElement) => root.querySelectorAll('[data-dimmed="true"]').length;
    expect(dimmed(draw(<AutoChart spec={chart} selectionStates={() => "associated"} />))).toBe(1);
    cleanup();
    expect(dimmed(draw(<AutoChart spec={chart} selectionStates={() => "selected"} />))).toBe(0);
  });
});
