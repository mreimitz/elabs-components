// @vitest-environment node
/**
 * Named tones (#675) and highlighted marks (#674) in a still render (#647): one server
 * render, nothing measured and no effect run, already carries the cue beside the hue.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StaticChartPreviewProvider } from "../charts";
import { SELECTION_EXCLUDED_OPACITY } from "../charts/chart-opacity";
import type { ChartSpec, ChartType } from "./chart-spec";
import { AutoChart } from "./auto-chart";
import { STILL_SPECS } from "./still-charts.fixtures";

const still = (spec: ChartSpec) =>
  renderToStaticMarkup(
    <StaticChartPreviewProvider width={640}>
      <AutoChart spec={spec} />
    </StaticChartPreviewProvider>,
  );

const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;

describe("series tones in a still chart", () => {
  const CUES: [ChartType, string, RegExp][] = [
    ["line", "a dashed stroke", /<path[^>]*stroke-dasharray="6,4"/g],
    ["area", "a dashed stroke", /<path[^>]*stroke-dasharray="6,4"/g],
    ["bar", "a hatch", /<pattern\b/g],
    ["scatter", "diamonds", /<polygon\b/g],
    ["radar", "a dashed outline", /stroke-dasharray="4 3"/g],
  ];

  it.each(CUES)("%s draws a negative series with %s", (type, _cue, pattern) => {
    const spec = STILL_SPECS[type];
    const key = type === "scatter" ? "sales" : "a";
    const negative = still({ ...spec, series: [{ key, tone: "negative" }] });
    const positive = still({ ...spec, series: [{ key, tone: "positive" }] });
    expect(count(negative, pattern)).toBeGreaterThan(count(positive, pattern));
  });
});

describe("highlight in a still chart", () => {
  const dimmed = new RegExp(`opacity(:|=")${SELECTION_EXCLUDED_OPACITY}[;"]`, "g");

  it.each(["line", "area", "bar"] as const)("%s dims the series that are not named", (type) => {
    const spec = STILL_SPECS[type];
    expect(count(still(spec), dimmed)).toBe(0);
    expect(count(still({ ...spec, highlight: { series: ["a"] } }), dimmed)).toBeGreaterThan(0);
  });
});

describe("shading to a target in a still chart (#680)", () => {
  it.each(["line", "area"] as const)("%s draws both sides, one of them hatched", (type) => {
    const spec = STILL_SPECS[type];
    const values = spec.data.map((row) => Number(row.a));
    const target = (Math.min(...values) + Math.max(...values)) / 2;
    const html = still({
      ...spec,
      series: ["a"],
      fillBetween: [{ series: "a", to: target, label: "Budget" }],
    });
    for (const side of ["above", "below"]) {
      expect(html).toMatch(new RegExp(`data-slot="area-band-${side}"><path[^>]* d="M[^"]+"`));
    }
    expect(count(html, /<pattern id="bp-hatch-/g)).toBe(1);
    expect(html).toContain("Budget");
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});
