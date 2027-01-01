import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
const MEASURED_BOX = { width: 900, height: 400 };
vi.mock("../charts/layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

import { AutoChart } from "./auto-chart";
import type { ChartSpec } from "./chart-spec";

afterEach(cleanup);
beforeAll(() => {
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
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

  it("a spec made of connections reports its title", () => {
    const onPartSelect = vi.fn();
    const spec = {
      type: "sankey" as const,
      title: "Flow",
      nodes: [{ id: "a" }, { id: "b" }],
      links: [{ source: "a", target: "b", value: 1 }],
    };
    render(<AutoChart onPartSelect={onPartSelect} spec={spec} />);
    fireEvent.click(screen.getByRole("button", { name: /select chart title/i }));
    expect(onPartSelect).toHaveBeenCalledWith({ kind: "title" });
  });

  it("a faceted spec: parts name their panel, the shared legend none, and one note moves in all", () => {
    const onAnnotationChange = vi.fn();
    const onPartSelect = vi.fn();
    const data = ["North", "South"].flatMap((region) =>
      (SPEC.data ?? []).map((row) => ({ ...row, region })),
    );
    render(
      <AutoChart
        onAnnotationChange={onAnnotationChange}
        onPartSelect={onPartSelect}
        spec={{ ...SPEC, data, facet: { by: "region" } }}
      />,
    );
    const south = screen.getAllByRole("button", { name: /select series b/i })[1] as HTMLElement;
    fireEvent.click(south);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "series", key: "b", panel: "South" });
    fireEvent.click(screen.getByRole("button", { name: /^b$/i }));
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "legend-item", key: "b" });
    const notes = () => screen.getAllByRole("button", { name: /move annotation: launch/i });
    expect(notes()).toHaveLength(2);
    const before = notes().map((note) => note.style.left);
    fireEvent.keyDown(notes()[1] as HTMLElement, { key: "ArrowRight" });
    for (const [index, note] of notes().entries()) expect(note.style.left).not.toBe(before[index]);
    fireEvent.keyDown(notes()[1] as HTMLElement, { key: "Enter" });
    expect(onAnnotationChange.mock.calls).toEqual([["launch", { x: "2024-01-03" }]]);
  });

  const ab = [{ key: "a" }, { key: "b" }];
  it.each<[string, Partial<ChartSpec>, string[]]>([
    ["parallel", { type: "parallel", x: "name", series: [...ab, { key: "c" }] }, []],
    ["heatmap", { type: "heatmap", x: "name", group: "date", series: [{ key: "a" }] }, []],
    ["calendar", { type: "calendar", series: [{ key: "a" }] }, []],
    ["unit", { type: "unit", x: "name", series: [{ key: "a" }] }, []],
    ["histogram", { type: "histogram", x: "name", series: [{ key: "a" }] }, []],
    ["box", { type: "box", x: "name", series: [{ key: "a" }] }, []],
    ["strip", { type: "strip", x: "name", series: [{ key: "a" }] }, ["a"]],
    ["bump", { type: "bump", x: "date", series: [{ key: "a" }] }, ["Row 0", "Row 1"]],
  ])("%s reports its title and no more than the series of its marks", (type, kind, keys) => {
    const onPartSelect = vi.fn();
    const onDatapointClick = vi.fn();
    const data = SPEC.data?.map((row, i) => ({ ...row, c: i, name: `Row ${i % 2}` }));
    const { container } = render(
      <AutoChart
        onDatapointClick={onDatapointClick}
        onPartSelect={onPartSelect}
        spec={{ ...SPEC, annotations: undefined, data, ...kind }}
      />,
    );
    for (const el of container.querySelectorAll("button, svg *")) fireEvent.click(el);
    const parts = new Set(onPartSelect.mock.calls.map(([part]) => JSON.stringify(part)));
    expect(parts).toEqual(
      new Set(
        [{ kind: "title" }, ...keys.map((key) => ({ kind: "series", key }))].map((part) =>
          JSON.stringify(part),
        ),
      ),
    );
    // A mark that is not a part keeps its datapoint click.
    if (["parallel", "heatmap", "calendar", "unit"].includes(type))
      expect(onDatapointClick).toHaveBeenCalled();
  });

  it.each([
    ["stacked area", { type: "area", stacked: true }],
    ["stream", { type: "stream" }],
  ] as const)("%s: a click selects the band it lands in, at any height", async (_name, kind) => {
    const onPartSelect = vi.fn();
    const data = SPEC.data?.map((row) => ({ ...row, a: 40, b: 30 }));
    const { container } = render(
      <AutoChart
        onPartSelect={onPartSelect}
        spec={{ ...SPEC, ...kind, annotations: undefined, data }}
      />,
    );
    const bands = container.querySelectorAll("path.visx-area");
    expect(bands).toHaveLength(2);
    for (const [index, key] of ["a", "b"].entries()) {
      const band = bands[index] as Element;
      await waitFor(() => {
        fireEvent.click(band, { clientX: 450, clientY: 200 });
        expect(onPartSelect).toHaveBeenCalled();
      });
      onPartSelect.mockClear();
      for (let clientY = 0; clientY <= 400; clientY += 5)
        fireEvent.click(band, { clientX: 450, clientY });
      const hits = onPartSelect.mock.calls.map(([part]) => part);
      expect(hits).toHaveLength(81);
      expect(new Set(hits.map((part) => JSON.stringify(part)))).toEqual(
        new Set([JSON.stringify({ kind: "series", key })]),
      );
      onPartSelect.mockClear();
    }
    // Off the bands, the raw values of the series are not lines to hit.
    const plot = container.querySelector("svg > g") as SVGGElement;
    for (let clientY = 0; clientY <= 400; clientY += 5)
      fireEvent.click(plot, { clientX: 450, clientY });
    expect(onPartSelect).not.toHaveBeenCalled();
  });

  describe("a click on a stacked band's edge line", () => {
    const proto = SVGElement.prototype as unknown as { isPointInFill?: unknown };
    // jsdom has no geometry. The bands here are flat, so a band is the y range of its path.
    const yRange = (band: Element): [number, number] => {
      const numbers = (band.getAttribute("d")?.match(/-?[\d.]+/g) ?? []).map(Number);
      const ys = numbers.filter((_, index) => index % 2 === 1);
      return [Math.min(...ys), Math.max(...ys)];
    };
    beforeEach(() => {
      vi.stubGlobal(
        "DOMPoint",
        class {
          constructor(
            readonly x: number,
            readonly y: number,
          ) {}
        },
      );
      proto.isPointInFill = function (this: Element, { y }: { y: number }) {
        const [top, bottom] = yRange(this);
        return y >= top && y <= bottom;
      };
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      delete proto.isPointInFill;
    });

    it("selects the band the line belongs to, whichever shape is painted on top", async () => {
      const onPartSelect = vi.fn();
      const data = SPEC.data?.map((row) => ({ ...row, a: 40, b: 30 }));
      const { container } = render(
        <AutoChart
          onPartSelect={onPartSelect}
          spec={{
            ...SPEC,
            annotations: undefined,
            curve: "linear",
            data,
            stacked: true,
            type: "area",
          }}
        />,
      );
      const bands = [...container.querySelectorAll("path[data-series-key]")];
      expect(bands.map((band) => band.getAttribute("data-series-key"))).toEqual(["a", "b"]);
      const offsetY = Number(
        container
          .querySelector("svg > g")
          ?.getAttribute("transform")
          ?.match(/[\d.]+/g)?.[1] ?? 0,
      );
      const clickAt = (target: Element, y: number) =>
        fireEvent.click(target, { clientX: 450, clientY: y + offsetY });
      await waitFor(() => {
        clickAt(bands[0] as Element, yRange(bands[0] as Element)[1] - 20);
        expect(onPartSelect).toHaveBeenCalledWith({ kind: "series", key: "a" });
      });
      for (const [index, key] of ["a", "b"].entries()) {
        const [top] = yRange(bands[index] as Element);
        // The line is 2px wide and centred on the band's top: both halves are that band's. A
        // browser rounds a click down to a whole pixel, so -0.9 can arrive as -1.9.
        for (const dy of [-1.9, -0.9, 0.9])
          for (const target of bands) {
            onPartSelect.mockClear();
            clickAt(target, top + dy);
            expect(onPartSelect.mock.calls, `${key} ${dy}`).toEqual([[{ kind: "series", key }]]);
          }
      }
    });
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
