/** The panels of a grid keep one margin: the widest panel's (#514). */
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../charts/chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => children({ width: 400, height: 280 }),
}));
vi.mock("../charts/layout-size", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../charts/layout-size")>()),
  useLayoutMeasure: () => [() => {}, { width: 400, height: 280 }],
}));

import {
  Bar,
  BarChart,
  Line,
  LineChart,
  Scatter,
  ScatterChart,
  StaticChartPreviewProvider,
  YAxis,
} from "../charts";
import { ChartConfigProvider, useChartFacetScope } from "../charts/chart-config-context";
import { type Margin, useChartStable } from "../charts/chart-context";
import { ChartMultiples } from "./chart-multiples";

beforeAll(() => {
  Object.assign(SVGElement.prototype, {
    getTotalLength: () => 100,
    getPointAtLength: () => ({ x: 0, y: 0 }),
  });
});
afterEach(cleanup);

/** South's values are a million times North's, so only its labels are wide. */
const ROWS = ["North", "South"].flatMap((region) =>
  [1, 2, 3].map((n) => ({
    region,
    month: new Date(2024, n, 1),
    name: `M${n}`,
    value: n * 10 * (region === "South" ? 1_000_000 : 1),
  })),
);
const plain = (value: number) => String(value);

const margins: Record<string, Margin> = {};
function Probe() {
  margins[useChartFacetScope()?.panelKey ?? ""] = useChartStable().margin;
  return null;
}

function grid(
  scales: "shared" | "independent",
  kind: "line" | "bar" | "scatter" = "line",
  format = plain,
  rows = ROWS,
) {
  for (const key of Object.keys(margins)) delete margins[key];
  return (
    <ChartConfigProvider value={{ breakpoint: "wide" }}>
      <ChartMultiples
        by="region"
        columns={2}
        data={rows}
        dataKeys={["value"]}
        scales={{ y: scales }}
        xDataKey={kind === "bar" ? "name" : "month"}
      >
        {(panel) =>
          kind === "scatter" ? (
            <ScatterChart animationDuration={0} data={panel.data} xDataKey="month">
              <Scatter dataKey="value" />
              <YAxis formatValue={format} />
              <Probe />
            </ScatterChart>
          ) : kind === "line" ? (
            <LineChart animationDuration={0} data={panel.data} xDataKey="month">
              <Line dataKey="value" />
              <YAxis formatValue={format} />
              <Probe />
            </LineChart>
          ) : (
            <BarChart animationDuration={0} data={panel.data} xDataKey="name">
              <Bar dataKey="value" />
              <YAxis formatValue={format} />
              <Probe />
            </BarChart>
          )
        }
      </ChartMultiples>
    </ChartConfigProvider>
  );
}

describe("ChartMultiples with wide value-axis labels", () => {
  it.each([
    ["shared", "line"],
    ["independent", "line"],
    ["shared", "bar"],
    ["independent", "bar"],
    ["shared", "scatter"],
    ["independent", "scatter"],
  ] as const)("%s y, %s: every panel has the same, wider margin", (scales, kind) => {
    render(grid(scales, kind));
    expect(margins.South?.left).toBeGreaterThan(40);
    expect(margins.North).toEqual(margins.South);
  });

  it("keeps the margin when every label fits", () => {
    render(grid("independent", "line", () => "1"));
    expect(margins.North?.left).toBe(40);
    expect(margins.South?.left).toBe(40);
  });

  it("gives the room back when the wide panel leaves", () => {
    const view = render(grid("independent"));
    expect(margins.North?.left).toBeGreaterThan(40);
    view.rerender(
      grid(
        "independent",
        "line",
        plain,
        ROWS.filter((row) => row.region === "North"),
      ),
    );
    expect(margins.North?.left).toBe(40);
  });

  it("lines shared-y panels up in server HTML too", () => {
    renderToString(
      <StaticChartPreviewProvider width={800}>{grid("shared")}</StaticChartPreviewProvider>,
    );
    expect(margins.South?.left).toBeGreaterThan(40);
    expect(margins.North).toEqual(margins.South);
  });
});
