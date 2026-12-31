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

import { chartCssVars, defaultScatterColors } from "../charts/chart-context";
import { CHART_TONES, resolveChartTone } from "../charts/chart-tone";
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
