/**
 * The accessible description of an AutoChart whose legend hides series (#696): every part of it
 * is about the series on show, and all of it comes back with them.
 */
import { act, cleanup, fireEvent, render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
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

import { AutoChart } from "./auto-chart";
import type { ChartSpec, ChartType } from "./chart-spec";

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

const spec = (extra: Partial<ChartSpec> = {}): ChartSpec => ({
  type: "line",
  title: "Report",
  x: "region",
  data: [
    { region: "North", sales: 5, plan: 9 },
    { region: "South", sales: 15, plan: 11 },
    { region: "West", sales: 8, plan: 12 },
  ],
  series: [
    { key: "sales", label: "Sales" },
    { key: "plan", label: "Plan" },
  ],
  legend: { interactive: "toggle" },
  ...extra,
});

/** Draws `chart` and returns its description, as it reads now, and a click on a legend entry. */
function draw(chart: ChartSpec) {
  const view = render(<AutoChart spec={chart} />);
  const settle = () => act(() => void vi.advanceTimersByTime(2000));
  settle();
  const figure = () => view.container.querySelector<HTMLElement>('[role="figure"]')!;
  const node = () =>
    view.container.querySelector(`[id="${figure().getAttribute("aria-describedby")}"]`);
  return {
    ...view,
    node,
    read: () => node()?.textContent ?? "",
    toggle: (name: string) => {
      fireEvent.click(within(view.container).getByRole("button", { name }));
      settle();
    },
  };
}

describe("the description of an AutoChart with a toggle legend", () => {
  it.each<[ChartType, string]>([
    ["line", "Line chart"],
    ["area", "Area chart"],
    ["stream", "Area chart"],
    ["bar", "Bar chart"],
  ])("%s: leaves a hidden series out and takes it back", (type, kind) => {
    const chart = draw(spec({ type, highlight: { series: ["sales"] } }));
    const full = `${kind}, 2 series over North–West; Sales peaks at 15 in South. Highlighted: Sales.`;
    expect(chart.read()).toBe(full);
    chart.toggle("Sales");
    expect(chart.read()).toBe(`${kind}, 1 series over North–West; Plan peaks at 12 in West`);
    chart.toggle("Sales");
    expect(chart.read()).toBe(full);
  });

  it("diverging-bar: leaves its one series out and takes it back", () => {
    const chart = draw(
      spec({
        type: "diverging-bar",
        series: [{ key: "sales", label: "Sales" }],
        highlight: { categories: ["South"] },
      }),
    );
    const full =
      "Bar chart, 1 series over North–West; Sales peaks at 15 in South. Highlighted: South.";
    expect(chart.read()).toBe(full);
    chart.toggle("Sales");
    expect(chart.read()).toBe("Bar chart, 0 series over North–West");
    chart.toggle("Sales");
    expect(chart.read()).toBe(full);
  });

  it("keeps the rest of a highlight that names several series", () => {
    const base = spec();
    const chart = draw({
      ...base,
      data: base.data.map((row) => ({ ...row, last: 1 })),
      series: [...base.series, { key: "last", label: "Last year" }],
      highlight: { series: ["sales", "plan"] },
    });
    expect(chart.read()).toContain("Highlighted: Sales and Plan.");
    chart.toggle("Sales");
    expect(chart.read()).toBe(
      "Line chart, 2 series over North–West; Plan peaks at 12 in West. Highlighted: Plan.",
    );
  });

  it.each(["line", "area"] as const)("%s: a shading goes with either of its series", (type) => {
    const chart = draw(
      spec({
        type,
        fillBetween: [
          { series: "sales", to: { series: "plan" } },
          { series: "plan", to: 10, label: "Budget" },
        ],
      }),
    );
    const full = chart.read();
    expect(full).toMatch(/Sales.*Sales.*Plan.*Plan.*Budget/);
    chart.toggle("Plan");
    expect(chart.read()).toMatch(
      /^\w+ chart, 1 series over North–West; Sales peaks at 15 in South$/,
    );
    chart.toggle("Plan");
    chart.toggle("Sales");
    expect(chart.read()).not.toContain("Sales");
    expect(chart.read()).toContain("Budget");
    chart.toggle("Sales");
    expect(chart.read()).toBe(full);
  });

  it.each<ChartType>(["line", "area", "bar", "dual-axis"])(
    "%s: a computed series goes with its measure, or on its own entry",
    (type) => {
      const chart = draw(
        spec({
          type,
          analytics: [
            { kind: "trend", of: "sales" },
            { kind: "window", k: 2, of: "plan" },
            { kind: "line", value: "mean", of: "plan" },
          ],
        }),
      );
      const full = chart.read();
      expect(full).toContain("Trend · Sales");
      expect(full).toMatch(/moving average of Plan/);
      chart.toggle("Sales");
      expect(chart.read()).not.toContain("Sales");
      expect(chart.read()).toMatch(/moving average of Plan/);
      chart.toggle("Sales");
      expect(chart.read()).toBe(full);
      const entry = within(chart.container)
        .getAllByRole("button")
        .find((button) => button.textContent?.startsWith("Trend"))!;
      fireEvent.click(entry);
      expect(chart.read()).not.toContain("Trend");
      // The average line stays on the plot, so the description keeps it.
      chart.toggle("Plan");
      expect(chart.container.querySelector('[data-analytic="line-2"]')).not.toBeNull();
      expect(chart.read()).toContain("Average");
    },
  );

  it("names the range of a sorted bar chart in the order of the series on show", () => {
    const chart = draw(
      spec({
        type: "bar",
        sort: "desc",
        view: { window: { kind: "index", start: 0, end: 1 } },
      }),
    );
    expect(chart.read()).toContain("Showing South.");
    chart.toggle("Sales");
    expect(chart.read()).toContain("Showing West.");
    chart.toggle("Sales");
    expect(chart.read()).toContain("Showing South.");
  });

  it("names nothing once every series is hidden", () => {
    const chart = draw(
      spec({ highlight: { series: ["sales"] }, fillBetween: [{ series: "sales", to: 10 }] }),
    );
    const full = chart.read();
    chart.toggle("Sales");
    chart.toggle("Plan");
    expect(chart.read()).toBe("Line chart, 0 series over North–West");
    chart.toggle("Plan");
    chart.toggle("Sales");
    expect(chart.read()).toBe(full);
  });

  it("leaves the text alone on hover and on an unrelated render", () => {
    const shown = spec({ highlight: { series: ["sales"] } });
    const chart = draw(shown);
    const before = chart.node()!;
    const changes = new MutationObserver(() => {});
    changes.observe(before, { childList: true, characterData: true, subtree: true });
    const entry = within(chart.container).getByRole("button", { name: "Plan" });
    fireEvent.mouseEnter(entry);
    fireEvent.focus(entry);
    chart.rerender(<AutoChart spec={{ ...shown }} />);
    act(() => void vi.advanceTimersByTime(2000));
    expect(chart.node()).toBe(before);
    expect(changes.takeRecords()).toEqual([]);
    expect(before.closest('[aria-live], [role="status"]')).toBeNull();
  });

  it("writes the full description on the server", () => {
    const shown = spec({ highlight: { series: ["sales"] } });
    expect(renderToString(<AutoChart spec={shown} />)).toContain(
      "Line chart, 2 series over North–West; Sales peaks at 15 in South. Highlighted: Sales.",
    );
  });

  it.each([undefined, true, { interactive: "hover" }] as ChartSpec["legend"][])(
    "changes nothing for legend %o",
    (legend) => {
      const chart = draw(spec({ legend, highlight: { series: ["sales"] } }));
      expect(chart.read()).toBe(
        "Line chart, 2 series over North–West; Sales peaks at 15 in South. Highlighted: Sales.",
      );
    },
  );
});
