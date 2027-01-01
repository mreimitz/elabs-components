// @vitest-environment node
/**
 * Stacked areas in panels, in server HTML (#664, #647). No effect runs there, so
 * the grid never hears what a panel's stack covers: the shared axis has to be
 * right in the one and only render.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { Area, AreaChart, StaticChartPreviewProvider, YAxis } from "../charts";
import type { AreaStackOffset } from "../charts/area-stacked";
import { useChartFacetScope } from "../charts/chart-config-context";
import { useChartStable } from "../charts/chart-context";
import { ChartMultiples, type ChartMultiplesProps } from "./chart-multiples";

/** Panels whose stacks reach 80 and 160; no single series passes 90. */
const KEYS = ["a", "b", "c"];
const ROWS: Record<string, unknown>[] = [
  { region: "North", month: new Date(2024, 0, 1), a: 10, b: 90, c: 30, plan: 300 },
  { region: "North", month: new Date(2024, 1, 1), a: 40, b: 60, c: 60, plan: 300 },
  { region: "South", month: new Date(2024, 0, 1), a: 5, b: 45, c: 15, plan: 300 },
  { region: "South", month: new Date(2024, 1, 1), a: 20, b: 30, c: 30, plan: 300 },
];

const domains: Record<string, number[]> = {};
let plotHeight = 0;
function PanelDomain() {
  const { innerHeight, yScales } = useChartStable();
  domains[useChartFacetScope()?.panelKey ?? ""] = yScales.left?.domain() ?? [];
  plotHeight = innerHeight;
  return null;
}

/** A caller's own wrapper: the grid cannot read the offset off this element. */
function RegionChart({
  rows,
  offset,
}: {
  rows: Record<string, unknown>[];
  offset: AreaStackOffset;
}) {
  return (
    <AreaChart data={rows} offset={offset} xDataKey="month">
      {KEYS.map((key, i) => (
        <Area curve="linear" dataKey={key} fill={`var(--chart-${i + 1})`} key={key} />
      ))}
      <YAxis />
      <PanelDomain />
    </AreaChart>
  );
}

const serverHtml = (
  offset: AreaStackOffset,
  props: Partial<ChartMultiplesProps<Record<string, unknown>>> = {},
) =>
  renderToStaticMarkup(
    <StaticChartPreviewProvider width={800}>
      <ChartMultiples
        by="region"
        columns={2}
        data={ROWS}
        dataKeys={KEYS}
        xDataKey="month"
        {...props}
      >
        {(panel) => <RegionChart offset={offset} rows={panel.data} />}
      </ChartMultiples>
    </StaticChartPreviewProvider>,
  );

beforeEach(() => {
  for (const key of Object.keys(domains)) delete domains[key];
});

describe("ChartMultiples of stacked areas in server HTML", () => {
  it.each([
    ["none", 0, 160],
    ["expand", 0, 1],
    ["silhouette", -80, 80],
  ] as const)("%s: one shared axis fits every panel's stack", (offset, low, high) => {
    serverHtml(offset);
    expect(domains.North).toEqual(domains.South);
    expect(domains.North?.[0]).toBeLessThanOrEqual(low);
    expect(domains.North?.[1]).toBeGreaterThanOrEqual(high);
    expect((domains.North?.[1] ?? 0) - (domains.North?.[0] ?? 0)).toBeLessThanOrEqual(
      (high - low) * 1.5,
    );
  });

  it.each(["none", "expand", "silhouette", "wiggle"] as const)(
    "%s: no band leaves its panel",
    (offset) => {
      const crests = [...serverHtml(offset).matchAll(/<path\b[^>]*>/g)]
        .map(([tag]) => tag)
        .filter((tag) => tag.includes('stroke="var(--chart-'));
      expect(crests).toHaveLength(KEYS.length * 2);
      for (const crest of crests) {
        for (const point of (/ d="([^"]*)"/.exec(crest)?.[1] ?? "").matchAll(/,(-?[\d.]+)/g)) {
          expect(Number(point[1])).toBeGreaterThanOrEqual(-0.001);
          expect(Number(point[1])).toBeLessThanOrEqual(plotHeight + 0.001);
        }
      }
    },
  );

  it("prints the percent axis of a filled stack", () => {
    expect(serverHtml("expand")).toMatch(/>100%</);
  });

  it("keeps independent scales, a baseline and a pinned end", () => {
    serverHtml("none", { scales: { y: "independent", rangeRounding: true } });
    expect(domains.North?.[1]).toBeGreaterThanOrEqual(160);
    expect(domains.South?.[1]).toBeLessThan(160);
    serverHtml("none", { baseline: { series: "plan" } });
    expect(domains.North?.[1]).toBeGreaterThanOrEqual(300);
    serverHtml("none", { scales: { yDomain: [0, 500] } });
    expect(domains.North).toEqual([0, 500]);
  });
});
