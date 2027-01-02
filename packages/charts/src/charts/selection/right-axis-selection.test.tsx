/**
 * A selection on a chart whose series all use the right axis reads that axis,
 * not the unused left one: the same gesture on the same data reports the same
 * values whichever side the axis is on.
 */
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// The real hook hands back one size object until the size changes; so does this.
const MEASURED_BOX = { width: 560, height: 288 };
vi.mock("../layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));
vi.mock("../chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => <div>{children({ width: 560, height: 288 })}</div>,
}));

import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import { ComposedChart } from "../composed-chart";
import { Line } from "../line";
import { LineChart } from "../line-chart";
import { SeriesBar } from "../series-bar";
import type { ChartSelectionGesture, ChartSelectionIntent } from "./types";

// jsdom has neither; restored so no other suite sees them.
const hadTotalLength = "getTotalLength" in SVGElement.prototype;
const originalPointerEvent = window.PointerEvent;
beforeAll(() => {
  if (!hadTotalLength) {
    Object.defineProperty(SVGElement.prototype, "getTotalLength", {
      configurable: true,
      value: () => 100,
    });
  }
  if (typeof window.PointerEvent === "undefined") {
    class PointerEventPolyfill extends MouseEvent {
      pointerId: number;
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    Object.defineProperty(window, "PointerEvent", {
      value: PointerEventPolyfill,
      configurable: true,
    });
  }
});
afterAll(() => {
  if (!hadTotalLength) Reflect.deleteProperty(SVGElement.prototype, "getTotalLength");
  Object.defineProperty(window, "PointerEvent", {
    value: originalPointerEvent,
    configurable: true,
  });
});
afterEach(cleanup);

const data = [
  { day: new Date(2024, 0, 1), name: "A", v: 3000, w: 900 },
  { day: new Date(2024, 0, 2), name: "B", v: 5000, w: 200 },
  { day: new Date(2024, 0, 3), name: "C", v: 2000, w: 500 },
];

type Axes = { v: string; w?: string };
type Shared = {
  selectionGestures: ChartSelectionGesture[];
  onSelectionIntent: (intent: ChartSelectionIntent) => void;
};

const charts: Record<string, (axes: Axes, shared: Shared) => ReactElement> = {
  "standing BarChart": (axes, shared) => (
    <BarChart {...shared} data={data} xDataKey="name">
      <Bar dataKey="v" yAxisId={axes.v} />
      {axes.w ? <Bar dataKey="w" yAxisId={axes.w} /> : null}
    </BarChart>
  ),
  "lying BarChart": (axes, shared) => (
    <BarChart {...shared} data={data} orientation="horizontal" xDataKey="name">
      <Bar dataKey="v" yAxisId={axes.v} />
      {axes.w ? <Bar dataKey="w" yAxisId={axes.w} /> : null}
    </BarChart>
  ),
  LineChart: (axes, shared) => (
    <LineChart {...shared} data={data} xDataKey="day">
      <Line dataKey="v" yAxisId={axes.v} />
      {axes.w ? <Line dataKey="w" yAxisId={axes.w} /> : null}
    </LineChart>
  ),
  ComposedChart: (axes, shared) => (
    <ComposedChart {...shared} data={data} xDataKey="day">
      <SeriesBar dataKey="v" yAxisId={axes.v} />
      <Line dataKey={axes.w ? "w" : "v"} yAxisId={axes.w ?? axes.v} />
    </ComposedChart>
  ),
};

/** Drags over the middle of the value axis (or of the plot) and returns the intent. */
function select(name: string, axes: Axes, gesture: "range" | "rect"): ChartSelectionIntent {
  const onSelectionIntent = vi.fn<(intent: ChartSelectionIntent) => void>();
  const chart = charts[name] as (typeof charts)[string];
  const { container } = render(chart(axes, { onSelectionIntent, selectionGestures: [gesture] }));
  const lying = name.startsWith("lying");
  const target =
    gesture === "rect"
      ? container.querySelector('[data-slot="chart-selection-gesture"]')?.parentElement
      : container.querySelector(
          `[data-slot="chart-selection-gesture-gutter-${lying ? "x" : "y"}"]`,
        );
  const base = { pointerId: 1, pointerType: "mouse", button: 0 };
  const from = { clientX: 60, clientY: 5 }; // above the highest mark
  const to = { clientX: 300, clientY: 150 };
  act(() => {
    fireEvent.pointerDown(target as Element, { ...base, ...from });
    fireEvent.pointerMove(target as Element, { ...base, ...to });
    fireEvent.pointerUp(target as Element, { ...base, ...to });
  });
  expect(onSelectionIntent).toHaveBeenCalledTimes(1);
  cleanup();
  return onSelectionIntent.mock.calls[0]?.[0] as ChartSelectionIntent;
}

describe("a selection reads the axis the series use", () => {
  const cases = Object.keys(charts).flatMap((name) =>
    (["range", "rect"] as const).map((gesture) => [name, gesture] as const),
  );

  it.each(cases)("%s, %s: right axis only reports what left axis only does", (name, gesture) => {
    const left = select(name, { v: "left" }, gesture);
    const right = select(name, { v: "right" }, gesture);
    expect(left.values.length).toBeGreaterThan(0);
    expect(right.gesture).toEqual(left.gesture);
    expect(right.values).toEqual(left.values);
  });

  it.each(["standing BarChart", "LineChart", "ComposedChart"])(
    "%s: with series on both axes the left axis is read",
    (name) => {
      const both = select(name, { v: "left", w: "right" }, "range");
      const leftOnly = select(name, { v: "left" }, "range");
      expect(both.gesture).toEqual(leftOnly.gesture);
    },
  );
});
