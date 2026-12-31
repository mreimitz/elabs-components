import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../charts/chart-parent-size", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- vi.mock factory is hoisted; lazy require avoids TDZ
  const React = require("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) => React.createElement("div", null, children({ width: 900, height: 400 })),
  };
});

import { AutoChart } from "./auto-chart";
import type { ChartSpec } from "./chart-spec";

afterEach(cleanup);
beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, "getTotalLength", {
    configurable: true,
    value: () => 100,
  });
});

const SPEC: ChartSpec = {
  type: "line",
  title: "Signups",
  x: "date",
  data: Array.from({ length: 5 }, (_, i) => ({ date: `2024-01-0${i + 1}`, a: i + 1, b: 9 - i })),
  series: [{ key: "a" }, { key: "b" }],
  annotations: [{ id: "launch", kind: "line", x: "2024-01-02", label: "Launch" }],
};

describe("AutoChart editing callbacks", () => {
  it("moves a spec annotation and reports parts, the title included", () => {
    const onAnnotationChange = vi.fn();
    const onPartSelect = vi.fn();
    render(
      <AutoChart onAnnotationChange={onAnnotationChange} onPartSelect={onPartSelect} spec={SPEC} />,
    );
    const handle = screen.getByRole("button", { name: /move annotation: launch/i });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(onAnnotationChange).toHaveBeenCalledWith("launch", { x: "2024-01-03" });
    fireEvent.click(screen.getByRole("button", { name: /select chart title/i }));
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "title" });
    fireEvent.click(screen.getByRole("button", { name: /select x axis/i }));
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "axis", key: "x" });
  });

  it("adds no targets without the callbacks", () => {
    const { container } = render(<AutoChart spec={SPEC} />);
    expect(
      container.querySelector(
        '[data-slot="chart-annotation-handles"], [data-slot="chart-axis-part"], [data-slot="chart-title-part"], [data-slot="chart-series-part"]',
      ),
    ).toBeNull();
  });
});
