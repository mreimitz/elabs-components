/**
 * Mark fields of a `ChartSpec` (#674): the highlighted mark, value labels on bars and the
 * hatched fill. Each is compared with the hand-composed chart, mark by mark.
 */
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

  it("labels each segment of a stack inside that segment", () => {
    const root = draw(
      <AutoChart
        spec={spec({
          series: ["now", "plan"],
          stacked: "percent",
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
