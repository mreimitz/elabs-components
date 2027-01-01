/**
 * structured-chart-loader.test.tsx (#681) — the wait for a chart whose code is
 * loaded on demand: one box of the final size, one announcement, and a fallback
 * that the next chart may recover from.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { SankeyChartSpec } from "./chart-spec";

const SANKEY: SankeyChartSpec = {
  type: "sankey",
  nodes: [{ id: "a" }, { id: "b" }],
  links: [{ source: "a", target: "b", value: 1 }],
};

beforeEach(() => vi.resetModules());
afterEach(() => {
  cleanup();
  vi.doUnmock("./structured-chart");
  vi.restoreAllMocks();
});

it("holds the chart's box and announces the wait once, then draws the chart", async () => {
  let arrive: (() => void) | undefined;
  vi.doMock(
    "./structured-chart",
    () =>
      new Promise((resolve) => {
        arrive = () => resolve({ StructuredChart: () => <p>the chart</p> });
      }),
  );
  const { AutoChart } = await import("./auto-chart");
  const { container } = render(<AutoChart plotHeight={340} spec={SANKEY} />);
  const box = container.querySelector<HTMLElement>('[data-slot="structured-chart-loading"]');
  expect(box?.style.height).toBe("340px");
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(screen.getByRole("status")).toHaveTextContent("Loading chart…");

  await vi.waitFor(() => expect(arrive).toBeDefined());
  arrive?.();
  expect(await screen.findByText("the chart")).toBeInTheDocument();
  expect(screen.queryByRole("status")).toBeNull();
  // Once it is here, the next one is drawn at once.
  cleanup();
  render(<AutoChart spec={SANKEY} />);
  expect(screen.getByText("the chart")).toBeInTheDocument();
});

it("shows the fallback in the same box when the code cannot be loaded", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.doMock("./structured-chart", () => {
    throw new Error("offline");
  });
  const { AutoChart } = await import("./auto-chart");
  const { container } = render(<AutoChart plotHeight={340} spec={SANKEY} />);
  expect(await screen.findByText("This chart can’t be displayed.")).toBeInTheDocument();
  const box = container.querySelector<HTMLElement>('[data-slot="chart-fallback"]');
  expect(box?.style.height).toBe("340px");
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("could not load"));
});

it("loads nothing for a flat spec", async () => {
  const load = vi.fn(() => ({ StructuredChart: () => null }));
  vi.doMock("./structured-chart", load);
  const { AutoChart } = await import("./auto-chart");
  render(<AutoChart spec={{ data: [], x: "a", series: ["b"] }} />);
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  expect(load).not.toHaveBeenCalled();
});
