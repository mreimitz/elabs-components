/**
 * `ChartSpec.fillBetween` (#680): a stored spec that shades between a line and a target, or
 * between two of its series, compared with the hand-composed chart.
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

import { AreaBand, ChartTooltip, Grid, Line, LineChart, XAxis, YAxis } from "../charts";
import { AutoChart } from "./auto-chart";
import type { ChartSpec } from "./chart-spec";

beforeAll(() => {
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
    vi.advanceTimersByTime(2000);
  });
  return container;
}

const rows = [
  { month: "Jan", sales: 5, plan: 9 },
  { month: "Feb", sales: 15, plan: 11 },
  { month: "Mar", sales: 8, plan: 12 },
];
const spec = (extra: Partial<ChartSpec> = {}): ChartSpec => ({
  type: "line",
  title: "Sales",
  x: "month",
  data: rows,
  series: [
    { key: "sales", label: "Sales" },
    { key: "plan", label: "Plan" },
  ],
  fillBetween: [{ series: "sales", to: 10 }],
  ...extra,
});

const sides = (root: HTMLElement) =>
  [...root.querySelectorAll('[data-slot^="area-band-"]')].map((g) => {
    const path = g.querySelector("path");
    return {
      side: g.getAttribute("data-slot"),
      d: path?.getAttribute("d"),
      hatched: path?.getAttribute("fill")?.startsWith("url(") ?? false,
    };
  });
const inks = (root: HTMLElement) =>
  [...root.querySelectorAll('[data-slot^="area-band-"]')].map((g) => {
    const fill = g.querySelector("path")?.getAttribute("fill") ?? "";
    const id = fill.match(/url\(#(.+)\)/)?.[1];
    return id ? root.querySelector(`pattern[id="${id}"] path`)?.getAttribute("stroke") : fill;
  });
const descriptions = (root: HTMLElement) =>
  [...root.querySelectorAll("[aria-describedby]")].map(
    (el) => root.querySelector(`[id="${el.getAttribute("aria-describedby")}"]`)?.textContent ?? "",
  );

describe("ChartSpec.fillBetween", () => {
  it("shades above and below a target, the lower side hatched, gain and loss by default", () => {
    const root = draw(<AutoChart spec={spec()} />);
    expect(sides(root).map(({ side, hatched }) => [side, hatched])).toEqual([
      ["area-band-above", false],
      ["area-band-below", true],
    ]);
    expect(inks(root)).toEqual(["var(--chart-div-pos-2)", "var(--chart-div-neg-2)"]);
  });

  it("matches the two-key AreaBand for another series", () => {
    const stored = sides(
      draw(
        <AutoChart spec={spec({ fillBetween: [{ series: "sales", to: { series: "plan" } }] })} />,
      ),
    );
    cleanup();
    const byHand = sides(
      draw(
        <LineChart data={rows} xDataKey="month">
          <Grid horizontal />
          <AreaBand
            fill="var(--chart-1)"
            highKey="sales"
            lowKey="plan"
            negativeFill="var(--chart-2)"
          />
          <Line dataKey="sales" name="Sales" />
          <Line dataKey="plan" name="Plan" />
          <XAxis />
          <YAxis />
          <ChartTooltip />
        </LineChart>,
      ),
    );
    expect(stored).toHaveLength(2);
    for (const { d } of stored) expect(d).toMatch(/^M/);
    expect(stored).toEqual(byHand);
  });

  it("paints the tones it is given and hatches the side that is the loss", () => {
    const root = draw(
      <AutoChart
        spec={spec({
          fillBetween: [{ series: "sales", to: 10, above: "negative", below: "series-3" }],
        })}
      />,
    );
    expect(inks(root)).toEqual(["var(--chart-div-neg-2)", "var(--chart-3)"]);
    expect(sides(root).map((s) => s.hatched)).toEqual([true, false]);
  });

  it("draws the target's name in the plot", () => {
    const root = draw(
      <AutoChart spec={spec({ fillBetween: [{ series: "sales", to: 10, label: "Budget" }] })} />,
    );
    expect(root.querySelector('[data-slot="chart-reference-line"]')?.textContent).toContain(
      "Budget",
    );
  });

  it("says the target in the description, in the reader's language", () => {
    const root = draw(<AutoChart spec={spec()} />);
    expect(descriptions(root)[0]).toContain(
      "The area between Sales and 10 is shaded, with a hatch where Sales is below.",
    );
    cleanup();
    const named = draw(
      <AutoChart
        spec={spec({
          fillBetween: [
            { series: "sales", to: 10, label: "Budget", above: "negative", below: "positive" },
          ],
        })}
      />,
    );
    expect(descriptions(named)[0]).toContain(
      "The area between Sales and Budget (10) is shaded, with a hatch where Sales is above.",
    );
    cleanup();
    const german = draw(
      <LocaleProvider
        locale="de-DE"
        messages={{
          "charts.fillBetween.hatchedBelow":
            "Fläche zwischen {series} und {target}, schraffiert, wo {series} darunter liegt.",
        }}
      >
        <AutoChart spec={spec({ fillBetween: [{ series: "sales", to: { series: "plan" } }] })} />
      </LocaleProvider>,
    );
    expect(descriptions(german)[0]).toContain(
      "Fläche zwischen Sales und Plan, schraffiert, wo Sales darunter liegt.",
    );
  });

  it("shades an area chart in place of the wash under that series", () => {
    const washes = (root: HTMLElement) =>
      root.querySelectorAll('path[fill^="url(#area-gradient"]').length;
    const plain = washes(draw(<AutoChart spec={spec({ type: "area", fillBetween: undefined })} />));
    cleanup();
    const shaded = draw(<AutoChart spec={spec({ type: "area" })} />);
    expect(sides(shaded)).toHaveLength(2);
    expect(plain).toBe(2);
    expect(washes(shaded)).toBe(1);
  });

  it("draws the first of two entries for the same pair", () => {
    const entry = { series: "sales", to: 10 };
    const root = draw(<AutoChart spec={spec({ fillBetween: [entry, { ...entry }] })} />);
    expect(sides(root)).toHaveLength(2);
  });

  it("works on a time axis", () => {
    const root = draw(
      <AutoChart
        spec={spec({
          data: rows.map((row, i) => ({ ...row, month: `2026-0${i + 1}-01` })),
        })}
      />,
    );
    expect(sides(root)).toHaveLength(2);
    expect(root.innerHTML).not.toContain("NaN");
  });

  it("steps back with its series, until the reader selects something", () => {
    const quiet = spec({ highlight: { series: ["plan"] } });
    const band = (state: "associated" | "selected") =>
      draw(<AutoChart spec={quiet} selectionStates={() => state} />).querySelector(
        '[data-slot="area-band"] [data-dimmed="true"]',
      );
    expect(band("associated")).toBeInTheDocument();
    cleanup();
    expect(band("selected")).not.toBeInTheDocument();
  });

  it("draws a target named like a label keyword under that name", () => {
    const root = draw(
      <AutoChart spec={spec({ fillBetween: [{ series: "sales", to: 10, label: "none" }] })} />,
    );
    expect(root.querySelector('[data-slot="chart-reference-line"]')).toHaveTextContent("none");
    expect(descriptions(root)[0]).toContain("none (10)");
  });

  it.each<[string, Partial<ChartSpec>]>([
    ["one point", { data: rows.slice(0, 1) }],
    ["a series that lies on the target", { data: rows.map((row) => ({ ...row, sales: 10 })) }],
    ["points that gaps keep apart", { data: [rows[0]!, { month: "Feb", plan: 11 }, rows[2]!] }],
  ])("describes no shading for %s", (_name, extra) => {
    const root = draw(<AutoChart spec={spec(extra)} />);
    expect(descriptions(root).join(" ")).not.toContain("shaded");
  });

  const smoothed = (of?: string) =>
    ({ kind: "window", k: 3, replace: true, ...(of ? { of } : {}) }) as const;
  it.each<[string, Partial<ChartSpec>]>([
    ["the shaded series", { analytics: [smoothed("sales")] }],
    ["the first series, by default,", { analytics: [smoothed()] }],
    [
      "the target series",
      {
        analytics: [smoothed("plan")],
        fillBetween: [{ series: "sales", to: { series: "plan" }, label: "Budget" }],
      },
    ],
  ])("neither draws nor describes a shading when a moving average replaces %s", (_name, extra) => {
    const root = draw(
      <AutoChart
        spec={spec({ fillBetween: [{ series: "sales", to: 10, label: "Budget" }], ...extra })}
      />,
    );
    expect(root.querySelector('[data-slot="area-band"]')).not.toBeInTheDocument();
    expect(root.querySelector('[data-slot="chart-reference-line"]')).not.toBeInTheDocument();
    expect(descriptions(root).join(" ")).not.toContain("shaded");
  });

  it("keeps the shading when the moving average is drawn beside the series", () => {
    const root = draw(<AutoChart spec={spec({ analytics: [{ kind: "window", k: 3 }] })} />);
    expect(sides(root)).toHaveLength(2);
    expect(descriptions(root)[0]).toContain("is shaded");
  });

  it.each<[string, Partial<ChartSpec>]>([
    ["a stacked area", { type: "area", stacked: true }],
    ["a stream", { type: "stream" }],
    ["a bar", { type: "bar" }],
    ["an unknown series", { fillBetween: [{ series: "ghost", to: 10 }] }],
    ["an unknown target series", { fillBetween: [{ series: "sales", to: { series: "ghost" } }] }],
    ["a series filled to itself", { fillBetween: [{ series: "sales", to: { series: "sales" } }] }],
    [
      "a target of zero on a log axis",
      {
        fillBetween: [{ series: "sales", to: 0 }],
        axes: { y: { scale: "log" } },
      },
    ],
    [
      "malformed entries",
      {
        fillBetween: [null, 4, {}, { series: "sales" }, { series: "sales", to: "10" }] as never,
      },
    ],
    ["no list at all", { fillBetween: "sales" as never }],
  ])("draws the chart and no shading for %s", (_name, extra) => {
    const root = draw(<AutoChart spec={spec(extra)} />);
    expect(root.querySelector("svg")).toBeInTheDocument();
    expect(root.querySelector('[data-slot="area-band"]')).not.toBeInTheDocument();
    expect(descriptions(root).join(" ")).not.toContain("shaded");
  });

  it("shades each facet panel, on a shared axis that holds the target", () => {
    const root = draw(
      <AutoChart
        spec={spec({
          data: [
            ...rows.map((row) => ({ ...row, year: "2025" })),
            ...rows.map((row) => ({ ...row, year: "2026" })),
          ],
          facet: { by: "year" },
          fillBetween: [{ series: "sales", to: 60, label: "Budget" }],
        })}
      />,
    );
    expect(root.querySelectorAll('[data-slot="area-band-below"]')).toHaveLength(2);
    // A reference line draws only when its value is inside the axis.
    expect(root.querySelectorAll('[data-slot="chart-reference-line"] line')).toHaveLength(2);
  });
});
