/**
 * Series tones (#675): a `ChartSpec` series names a theme role, never a free colour.
 * AutoChart must draw exactly what the hand-composed chart draws with that role.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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

// ScatterChart measures its own box instead: without a size it draws no plot at all.
vi.mock("../charts/layout-size", async (importOriginal) => {
  const measured = [() => undefined, { width: 560, height: 288 }];
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useLayoutMeasure: () => measured,
  };
});

import { chartCssVars, defaultScatterColors } from "../charts/chart-context";
import { CHART_TONES, isChartSeriesToken, resolveChartTone } from "../charts/chart-tone";
import { AutoChart } from "./auto-chart";
import type { ChartSpec } from "./chart-spec";

beforeAll(() => {
  // jsdom has no SVG geometry, and a dashed stroke needs a path with a length.
  Object.assign(Element.prototype, { getTotalLength: () => 100 });
});
afterEach(cleanup);

const rows = [
  { region: "North", won: 40, lost: 12 },
  { region: "South", won: 18, lost: 9 },
];

const barSpec = (series: ChartSpec["series"]): ChartSpec => ({
  type: "bar",
  data: rows,
  x: "region",
  series,
});

/** Ink of the hatch patterns a chart defines, in order. */
const hatchInks = (root: HTMLElement) =>
  [...root.querySelectorAll('pattern[id^="bp-hatch-"] path')].map((p) => p.getAttribute("stroke"));

const barFills = (root: HTMLElement) =>
  [...root.querySelectorAll('[class^="bar-series-"] rect[fill]')]
    .filter((r) => !r.closest("defs"))
    .map((r) => r.getAttribute("fill"));

describe("isChartSeriesToken", () => {
  it("knows the twelve series colours the theme defines, and no other number", () => {
    for (let n = 1; n <= 12; n++) expect(isChartSeriesToken(`var(--chart-${n})`)).toBe(true);
    for (const n of [0, 13, 99, 120, "01"]) {
      expect(isChartSeriesToken(`var(--chart-${n})`)).toBe(false);
    }
  });
});

describe("resolveChartTone", () => {
  it("maps every tone onto a theme token, and the series tones onto the series palette", () => {
    expect(CHART_TONES).toHaveLength(15);
    for (const tone of CHART_TONES) {
      expect(resolveChartTone(tone)).toMatch(/^var\(--chart-[a-z0-9-]+\)$/);
    }
    expect(CHART_TONES.slice(0, 12).map(resolveChartTone)).toEqual([...defaultScatterColors]);
  });

  it("reads the sign tones off the package's one gain/loss pair", () => {
    expect(resolveChartTone("positive")).toBe(chartCssVars.signPositive);
    expect(resolveChartTone("negative")).toBe(chartCssVars.signNegative);
  });
});

describe("AutoChart series tone", () => {
  it("paints a bar series in its role", () => {
    const { container } = render(<AutoChart spec={barSpec([{ key: "won", tone: "series-7" }])} />);
    expect(new Set(barFills(container))).toEqual(new Set(["var(--chart-7)"]));
  });

  it("wins over the deprecated color, which keeps working on its own", () => {
    const both = render(
      <AutoChart spec={barSpec([{ key: "won", color: "var(--chart-2)", tone: "positive" }])} />,
    );
    expect(new Set(barFills(both.container))).toEqual(new Set([chartCssVars.signPositive]));
    cleanup();
    const old = render(<AutoChart spec={barSpec([{ key: "won", color: "var(--chart-2)" }])} />);
    expect(new Set(barFills(old.container))).toEqual(new Set(["var(--chart-2)"]));
  });

  it("falls back to the palette for a role that does not exist", () => {
    const { container } = render(
      <AutoChart spec={barSpec([{ key: "won", tone: "crimson" as never }])} />,
    );
    expect(new Set(barFills(container))).toEqual(new Set(["var(--chart-1)"]));
  });

  it("tells negative from positive without hue: the negative bars are hatched, and so is their key", () => {
    const { container } = render(
      <AutoChart
        spec={barSpec([
          { key: "won", tone: "positive" },
          { key: "lost", tone: "negative" },
        ])}
      />,
    );
    expect(hatchInks(container)).toEqual([chartCssVars.signNegative]);
    expect(container.querySelectorAll('[data-marker="hollow"]')).toHaveLength(1);
  });

  it("dashes a negative line", () => {
    const line = (tone: "positive" | "negative"): ChartSpec => ({
      type: "line",
      data: [
        { d: "2026-01-01", v: 1 },
        { d: "2026-02-01", v: 3 },
        { d: "2026-03-01", v: 2 },
      ],
      x: "d",
      series: [{ key: "v", tone }],
    });
    const negative = render(<AutoChart spec={line("negative")} />);
    expect(negative.container.querySelector('path[stroke-dasharray="6,4"]')).not.toBeNull();
    cleanup();
    const positive = render(<AutoChart spec={line("positive")} />);
    expect(positive.container.querySelector('path[stroke-dasharray="6,4"]')).toBeNull();
  });
});

describe("negative has a cue beside its hue, and its key shows the same cue", () => {
  const data = [
    { d: "2026-01-01", won: 4, lost: 2 },
    { d: "2026-02-01", won: 6, lost: 3 },
    { d: "2026-03-01", won: 5, lost: 1 },
  ];
  const both = (type: ChartSpec["type"], extra: Partial<ChartSpec> = {}): ChartSpec => ({
    type,
    data,
    x: "d",
    series: [
      { key: "won", label: "Won", tone: "positive" },
      { key: "lost", label: "Lost", tone: "negative" },
    ],
    legend: true,
    ...extra,
  });
  /** The legend row of one series: its swatch, without the label. */
  const keyOf = (root: HTMLElement, label: string) => {
    const text = [...root.querySelectorAll('[data-slot="chart-legend"] span')].find(
      (el) => el.textContent === label,
    );
    const row = text?.parentElement;
    if (!row) throw new Error(`no legend row "${label}"`);
    return row;
  };
  const DASHED = '[data-slot="chart-legend-dashed-marker"]';

  it.each(["line", "area"] as const)("%s: a dashed key for the dashed series", (type) => {
    const { container } = render(<AutoChart spec={both(type)} />);
    expect(keyOf(container, "Lost").querySelector(DASHED)).not.toBeNull();
    expect(keyOf(container, "Won").querySelector(DASHED)).toBeNull();
  });

  it("dual-axis: a hollow key for a hatched column, a dashed key for a dashed line", () => {
    const { container } = render(
      <AutoChart
        spec={both("dual-axis", {
          data: data.map((row) => ({ ...row, left: 3 })),
          series: [
            { key: "won", label: "Won", tone: "positive", mark: "column" },
            { key: "lost", label: "Lost", tone: "negative", mark: "column" },
            { key: "left", label: "Left", tone: "negative", mark: "line" },
          ],
        })}
      />,
    );
    expect(keyOf(container, "Won").querySelector('[data-marker="hollow"]')).toBeNull();
    expect(keyOf(container, "Lost").querySelector('[data-marker="hollow"]')).not.toBeNull();
    expect(keyOf(container, "Left").querySelector(DASHED)).not.toBeNull();
  });

  it("scatter: negative points are diamonds, and so is their key", () => {
    const spec = both("scatter", { xType: "time" });
    const { container } = render(<AutoChart spec={spec} />);
    const diamonds = container.querySelectorAll('[data-slot="scatter-point"] polygon');
    expect(diamonds).toHaveLength(data.length);
    for (const el of diamonds) expect(el.getAttribute("fill")).toBe(chartCssVars.signNegative);
    expect(keyOf(container, "Lost").querySelector("svg")).not.toBeNull();
    expect(keyOf(container, "Won").querySelector("svg")).toBeNull();
  });

  it("scatter: keeps the diamond when the points are sized", () => {
    const spec = both("scatter", { xType: "time", size: { key: "won" } });
    const { container } = render(<AutoChart spec={spec} />);
    expect(container.querySelectorAll('[data-slot="scatter-point"] polygon')).toHaveLength(3);
  });

  it("radar: a dashed outline and a dashed key", () => {
    const { container } = render(<AutoChart spec={both("radar")} />);
    const dashed = container.querySelectorAll('path[stroke-dasharray="4 3"]');
    expect([...dashed].map((el) => el.getAttribute("stroke"))).toEqual([chartCssVars.signNegative]);
    expect(keyOf(container, "Lost").querySelector(DASHED)).not.toBeNull();
    expect(keyOf(container, "Won").querySelector(DASHED)).toBeNull();
  });
});
