/**
 * The hover readout and the spoken datapoint names print a value in the chart's own
 * format and name its series by its label (#496), for `AutoChart` and for hand-written
 * charts alike.
 */
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const MEASURED_BOX = { width: 900, height: 420 };
vi.mock("../chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => <div>{children(MEASURED_BOX)}</div>,
}));
vi.mock("../layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

beforeAll(() => {
  if (!("getTotalLength" in Element.prototype)) {
    // @ts-expect-error jsdom stub: getTotalLength is not in the TS lib for Element
    Element.prototype.getTotalLength = () => 0;
  }
});

import { LocaleProvider } from "@elabs-ai/components-ui";
import { AutoChart } from "../../auto-chart/auto-chart";
import type { ChartSpec } from "../../auto-chart/chart-spec";
import { Area, AreaChart } from "../area-chart";
import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import { BarValueAxis } from "../bar-value-axis";
import { BarXAxis } from "../bar-x-axis";
import { BarYAxis } from "../bar-y-axis";
import { Line } from "../line";
import { LineChart } from "../line-chart";
import { YAxis } from "../y-axis";
import { ChartTooltip } from "./chart-tooltip";

afterEach(cleanup);

/** The tooltip box's text once the last point is hovered. */
async function hoverLast(container: HTMLElement): Promise<string> {
  const plot = container.querySelector("svg > g") as SVGGElement;
  // A chart takes no hover until its entrance has finished, so keep moving until it does.
  const box = await waitFor(
    () => {
      fireEvent.mouseMove(plot, { clientX: 850, clientY: 300 });
      const found = container.querySelector('[data-slot="chart-tooltip-box"]');
      expect(found?.textContent).toBeTruthy();
      return found as HTMLElement;
    },
    { timeout: 4000 },
  );
  return (box.textContent ?? "").replace(/\u00a0/g, " ");
}

const names = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="chart-datapoint-layer-target"]')].map((target) =>
    (target.getAttribute("aria-label") ?? "").replace(/\u00a0/g, " "),
  );

const churn = [
  { day: "2026-07-03", churn: 0.0299 },
  { day: "2026-07-10", churn: 0.0346 },
];
const churnDates = churn.map((row) => ({ ...row, day: new Date(`${row.day}T00:00`) }));
const sales = [
  { team: "North", sales: 980.25 },
  { team: "South", sales: 1234.5 },
];
const noop = () => undefined;

const autoSpec = (type: "line" | "area" | "bar" | "scatter", extra: Partial<ChartSpec> = {}) =>
  ({
    type,
    ...(type === "bar" ? { data: sales, x: "team" } : { data: churn, x: "day" }),
    ...(type === "scatter" ? { xType: "time" } : {}),
    series: [
      type === "bar" ? { key: "sales", label: "Net sales" } : { key: "churn", label: "Logo churn" },
    ],
    ...extra,
  }) as ChartSpec;

describe("AutoChart readouts (#496)", () => {
  it.each(["line", "area", "scatter"] as const)(
    "a %s chart's tooltip prints the label and the percent value",
    async (type) => {
      const { container } = render(<AutoChart spec={autoSpec(type, { valueFormat: "percent" })} />);
      const text = await hoverLast(container);
      expect(text).toContain("Logo churn3.5%");
    },
  );

  it("prints a currency with its cents, in the spec's currency", async () => {
    const { container } = render(
      <AutoChart spec={autoSpec("bar", { valueFormat: "currency", currency: "EUR" })} />,
    );
    expect(await hoverLast(container)).toContain("Net sales€1,234.50");
  });

  it("prints a custom unit", async () => {
    const { container } = render(
      <AutoChart spec={autoSpec("bar", { valueFormat: { suffix: " kWh" } })} />,
    );
    expect(await hoverLast(container)).toContain("Net sales1,234.5 kWh");
  });

  it("speaks the series label and the value its tooltip prints", () => {
    const line = render(
      <AutoChart onDatapointClick={noop} spec={autoSpec("line", { valueFormat: "percent" })} />,
    );
    expect(names(line.container)).toEqual([
      "Logo churn, Jul 3, 2026: 3%",
      "Logo churn, Jul 10, 2026: 3.5%",
    ]);
    line.unmount();
    const bar = render(
      <AutoChart onDatapointClick={noop} spec={autoSpec("bar", { valueFormat: "currency" })} />,
    );
    expect(names(bar.container)).toEqual([
      "Net sales, North: $980.25",
      "Net sales, South: $1,234.50",
    ]);
  });

  it("follows the spec's German locale in the tooltip and the spoken name", async () => {
    const { container } = render(
      <AutoChart
        onDatapointClick={noop}
        spec={autoSpec("bar", { valueFormat: "currency", currency: "EUR", locale: "de-DE" })}
      />,
    );
    expect(await hoverLast(container)).toContain("Net sales1.234,50 €");
    expect(names(container)[1]).toBe("Net sales, South: 1.234,50 €");
  });

  it("keeps plain numbers without a valueFormat", async () => {
    const { container } = render(<AutoChart onDatapointClick={noop} spec={autoSpec("bar")} />);
    expect(await hoverLast(container)).toContain("Net sales1,234.5");
    expect(names(container)[1]).toBe("Net sales, South: 1,234.5");
  });

  it("does not read a 100 % stack's raw values as percentages", async () => {
    const spec = {
      type: "bar",
      data: [
        { team: "North", a: 112, b: 40 },
        { team: "South", a: 50, b: 30 },
      ],
      x: "team",
      series: ["a", "b"],
      stacked: "percent",
      valueFormat: "percent",
    } as ChartSpec;
    const { container } = render(<AutoChart onDatapointClick={noop} spec={spec} />);
    expect(await hoverLast(container)).not.toContain("%");
    expect(names(container).join()).not.toContain("%");
  });
});

describe("hand-written charts borrow their value axis' format (#496)", () => {
  const bars = (axis: React.ReactNode, tooltip?: React.ReactNode) => (
    <BarChart data={sales} onDatapointClick={noop} xDataKey="team">
      <Bar dataKey="sales" name="Net sales" />
      <BarXAxis />
      {axis}
      {tooltip}
    </BarChart>
  );

  it.each([
    ["currency", <YAxis currency="EUR" key="y" valueFormat="currency" />, "€1,234.50"],
    ["a unit", <YAxis key="y" unit="kWh" />, "1,234.5 kWh"],
  ])("a BarChart's default tooltip and names print %s", async (_name, axis, value) => {
    const { container } = render(bars(axis));
    expect(await hoverLast(container)).toContain(`Net sales${value}`);
    expect(names(container)[1]).toBe(`Net sales, South: ${value}`);
  });

  it("a tooltip's own format wins over the axis", async () => {
    const { container } = render(
      bars(<YAxis valueFormat="currency" />, <ChartTooltip valueFormat={{ suffix: " pts" }} />),
    );
    expect(await hoverLast(container)).toContain("1,234.5 pts");
    expect(names(container)[1]).toBe("Net sales, South: 1,234.5 pts");
  });

  it("a horizontal BarChart reads its BarValueAxis", async () => {
    const { container } = render(
      <BarChart data={sales} onDatapointClick={noop} orientation="horizontal" xDataKey="team">
        <Bar dataKey="sales" name="Net sales" />
        <BarYAxis />
        <BarValueAxis valueFormat="currency" />
      </BarChart>,
    );
    expect(await hoverLast(container)).toMatch(/\$(980\.25|1,234\.50)/);
    expect(names(container)[1]).toBe("Net sales, South: $1,234.50");
  });

  it("two bar axes with different formats lend the tooltip neither, and each name its own", async () => {
    const { container } = render(
      <BarChart
        data={[{ team: "North", sales: 980.25, rate: 0.42 }]}
        onDatapointClick={noop}
        xDataKey="team"
      >
        <Bar dataKey="sales" name="Net sales" />
        <Bar dataKey="rate" name="Win rate" yAxisId="right" />
        <YAxis valueFormat="currency" />
        <YAxis position="right" valueFormat="percent" yAxisId="right" />
      </BarChart>,
    );
    expect(await hoverLast(container)).toContain("Net sales980.25Win rate0.42");
    expect(names(container)).toEqual(["Net sales, North: $980.25", "Win rate, North: 42%"]);
  });

  it("a percent-stacked BarChart keeps raw values beside its percent axis", async () => {
    const { container } = render(
      <BarChart
        data={[{ team: "North", a: 112, b: 40 }]}
        onDatapointClick={noop}
        stacked="percent"
        tooltip={false}
        xDataKey="team"
      >
        <Bar dataKey="a" />
        <Bar dataKey="b" />
        <YAxis />
      </BarChart>,
    );
    expect(names(container)).toEqual(["a, North: 112", "b, North: 40"]);
    cleanup();
    const hovered = render(
      <BarChart data={[{ team: "North", a: 112, b: 40 }]} stacked="percent" xDataKey="team">
        <Bar dataKey="a" />
        <Bar dataKey="b" />
        <YAxis />
      </BarChart>,
    );
    expect(await hoverLast(hovered.container)).toContain("a112b40");
  });

  it("a share-stacked AreaChart speaks raw values", () => {
    const { container } = render(
      <AreaChart
        data={churnDates.map((row) => ({ day: row.day, a: 112, b: 40 }))}
        offset="expand"
        onDatapointClick={noop}
        tooltip={false}
        xDataKey="day"
      >
        <Area dataKey="a" />
        <Area dataKey="b" />
        <YAxis />
      </AreaChart>,
    );
    expect(names(container)[0]).toBe("a, Jul 3, 2026: 112");
  });

  it("a LineChart speaks its label and format under a German LocaleProvider", async () => {
    const { container } = render(
      <LocaleProvider locale="de-DE">
        <LineChart data={churnDates} onDatapointClick={noop} xDataKey="day">
          <Line dataKey="churn" name="Kundenverlust" />
          <YAxis valueFormat="percent" />
        </LineChart>
      </LocaleProvider>,
    );
    expect(await hoverLast(container)).toContain("Kundenverlust3,5 %");
    expect(names(container)[1]).toMatch(/^Kundenverlust, .*: 3,5 %$/);
  });
});
