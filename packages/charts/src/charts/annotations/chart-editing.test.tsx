import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { scaleBand, scaleLinear, scaleLog, scaleTime } from "@visx/scale";
import { type ReactElement, useState } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../chart-parent-size", () => {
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
vi.mock("../layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

import { ChartMultiples } from "../../multiples/chart-multiples";
import { ChartFrame } from "../../chart-frame/chart-frame";
import { AreaBand } from "../area-band";
import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import { BarValueAxis } from "../bar-value-axis";
import { BarXAxis } from "../bar-x-axis";
import { BarYAxis } from "../bar-y-axis";
import { ChartConfigProvider } from "../chart-config-context";
import { useChartHover } from "../chart-context";
import { DumbbellChart } from "../dumbbell-chart";
import { Line } from "../line";
import { LineChart } from "../line-chart";
import { StaticChartPreviewProvider } from "../static-chart-preview-provider";
import { WaterfallChart } from "../waterfall-chart";
import { XAxis } from "../x-axis";
import { YAxis } from "../y-axis";
import type { AnnotationPosition, ChartAnnotation } from "./annotation-types";
import {
  type AnnotationScales,
  annotationKeyStep,
  bandAxis,
  categoryValueScales,
  moveAnnotation,
  timeAxis,
  valueAxis,
} from "./resolve-annotation-position";

afterEach(cleanup);

beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, "getTotalLength", {
    configurable: true,
    value: () => 100,
  });
  // jsdom ships no PointerEvent: a MouseEvent carrying the pointer fields.
  if (typeof globalThis.PointerEvent === "undefined") {
    class PointerEventPolyfill extends MouseEvent {
      pointerId: number;
      pointerType: string;
      isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "";
        this.isPrimary = init.isPrimary ?? false;
      }
    }
    globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
  }
});

const DAYS = Array.from({ length: 11 }, (_, i) => ({
  date: new Date(2024, 0, i + 1),
  week: i,
  sales: 10 + i * 8,
}));

type Kit = { onAnnotationChange: ReturnType<typeof vi.fn>; onPartSelect?: () => void };

/** A controlled chart: a reported position is written back into the annotation. */
function Controlled({
  initial,
  kit,
  children,
}: {
  initial: ChartAnnotation[];
  kit: Kit;
  children: (props: {
    annotations: ChartAnnotation[];
    onAnnotationChange: (id: string, position: AnnotationPosition) => void;
  }) => ReactElement;
}) {
  const [annotations, setAnnotations] = useState(initial);
  return children({
    annotations,
    onAnnotationChange: (id, position) => {
      kit.onAnnotationChange(id, position);
      setAnnotations((all) =>
        all.map((a) => (a.id === id ? ({ ...a, ...position } as ChartAnnotation) : a)),
      );
    },
  });
}

function renderLine(annotation: ChartAnnotation, xDataKey: "date" | "week" = "date") {
  const kit: Kit = { onAnnotationChange: vi.fn() };
  render(
    <Controlled initial={[annotation]} kit={kit}>
      {(props) => (
        <LineChart
          animationDuration={0}
          data={DAYS}
          xDataKey={xDataKey}
          xScale={xDataKey === "week" ? "linear" : undefined}
          {...props}
        >
          <Line dataKey="sales" />
        </LineChart>
      )}
    </Controlled>,
  );
  return kit;
}

const handle = () => screen.getByRole("button", { name: /annotation/i });
const box = (el: HTMLElement) => ({
  left: Number.parseFloat(el.style.left),
  top: Number.parseFloat(el.style.top),
});

function drag(el: HTMLElement, dx: number, dy: number, { drop = true } = {}) {
  fireEvent.pointerDown(el, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: 100 + dx / 2, clientY: 100 + dy / 2, pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 });
  if (!drop) return;
  fireEvent.pointerUp(el, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 });
  fireEvent.click(el, { detail: 1 });
}

const NOTE: ChartAnnotation = {
  id: "note",
  kind: "text",
  x: new Date(2024, 0, 3),
  y: 50,
  text: "Launch",
};

describe("onAnnotationChange by drag", () => {
  it("reports a text note's id and position on a time axis, once, on drop", () => {
    const kit = renderLine(NOTE);
    // 11 days over an 820px plot: 82px is one day.
    drag(handle(), 164, 0, { drop: false });
    expect(kit.onAnnotationChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle(), { clientX: 264, clientY: 100, pointerId: 1 });
    expect(kit.onAnnotationChange).toHaveBeenCalledTimes(1);
    expect(kit.onAnnotationChange).toHaveBeenCalledWith("note", {
      x: new Date(2024, 0, 5),
      y: 50,
    });
  });

  it("moves both edges of a range by the same span and keeps ISO strings", () => {
    const kit = renderLine({
      id: "band",
      kind: "range",
      x1: "2024-01-02",
      x2: "2024-01-05",
      label: "Freeze",
    });
    drag(handle(), 82, 40);
    expect(kit.onAnnotationChange).toHaveBeenCalledWith("band", {
      x1: "2024-01-03",
      x2: "2024-01-06",
    });
  });

  it("moves a value line and lands where it was dropped", () => {
    const kit = renderLine({ id: "goal", kind: "line", y: 40, label: "Goal" });
    const before = box(handle()).top;
    drag(handle(), 30, -50);
    const [id, position] = kit.onAnnotationChange.mock.calls[0] as [string, { y: number }];
    expect(id).toBe("goal");
    expect(Object.keys(position)).toEqual(["y"]);
    expect(position.y).toBeGreaterThan(40);
    expect(box(handle()).top - before).toBeCloseTo(-50, 0);
  });

  it("reports raw numbers on a linear x axis", () => {
    const kit = renderLine({ id: "mark", kind: "line", x: 2, label: "Week" }, "week");
    drag(handle(), 164, 0);
    const [, position] = kit.onAnnotationChange.mock.calls[0] as [string, { x: number }];
    expect(position.x).toBeCloseTo(4, 1);
  });

  it("cancels on Escape and on a second finger, and a press without travel reports nothing", () => {
    const kit = renderLine(NOTE);
    const start = box(handle());
    drag(handle(), 164, 0, { drop: false });
    expect(box(handle()).left).not.toBe(start.left);
    fireEvent.keyDown(handle(), { key: "Escape" });
    expect(box(handle())).toEqual(start);
    fireEvent.pointerUp(handle(), { pointerId: 1 });

    drag(handle(), 164, 0, { drop: false });
    fireEvent.pointerDown(document.body, { pointerId: 2, pointerType: "touch" });
    expect(box(handle())).toEqual(start);
    fireEvent.pointerUp(handle(), { pointerId: 1 });

    drag(handle(), 1, 1);
    expect(kit.onAnnotationChange).not.toHaveBeenCalled();
  });

  it("moves a numbered marker at the narrow tier", () => {
    const kit: Kit = { onAnnotationChange: vi.fn() };
    render(
      <ChartConfigProvider value={{ breakpoint: "narrow" }}>
        <Controlled initial={[NOTE]} kit={kit}>
          {(props) => (
            <LineChart animationDuration={0} data={DAYS} {...props}>
              <Line dataKey="sales" />
            </LineChart>
          )}
        </Controlled>
      </ChartConfigProvider>,
    );
    drag(handle(), 82, 0);
    expect(kit.onAnnotationChange).toHaveBeenCalledWith("note", {
      x: new Date(2024, 0, 4),
      y: 50,
    });
  });
});

describe("onAnnotationChange by keyboard", () => {
  it.each<[string, ChartAnnotation, string, number, number]>([
    ["text", NOTE, "ArrowRight", 164, 0],
    [
      "range",
      { id: "r", kind: "range", x1: new Date(2024, 0, 2), x2: new Date(2024, 0, 4), label: "R" },
      "ArrowRight",
      164,
      0,
    ],
    ["line", { id: "l", kind: "line", x: new Date(2024, 0, 6), label: "L" }, "ArrowLeft", -164, 0],
  ])("two arrow presses on a %s equal the drag of the same distance", (_, a, key, dx, dy) => {
    const byDrag = renderLine(a);
    drag(handle(), dx, dy);
    cleanup();
    const byKey = renderLine(a);
    fireEvent.keyDown(handle(), { key });
    fireEvent.keyDown(handle(), { key });
    expect(byKey.onAnnotationChange).not.toHaveBeenCalled();
    fireEvent.keyDown(handle(), { key: "Enter" });
    expect(byKey.onAnnotationChange.mock.calls).toEqual(byDrag.onAnnotationChange.mock.calls);
    expect(byKey.onAnnotationChange).toHaveBeenCalledTimes(1);
  });

  it("equals a drag on a linear value axis", () => {
    const line: ChartAnnotation = { id: "l", kind: "line", y: 40, label: "L" };
    const byKey = renderLine(line);
    const before = box(handle()).top;
    for (let i = 0; i < 3; i++) fireEvent.keyDown(handle(), { key: "ArrowUp" });
    fireEvent.blur(handle());
    const travelled = box(handle()).top - before;
    cleanup();
    const byDrag = renderLine(line);
    drag(handle(), 0, travelled);
    expect(byDrag.onAnnotationChange.mock.calls).toEqual(byKey.onAnnotationChange.mock.calls);
  });

  it("announces politely, and Escape restores without reporting", () => {
    const kit = renderLine(NOTE);
    const start = box(handle());
    fireEvent.keyDown(handle(), { key: "ArrowRight" });
    const status = document.querySelector(
      '[data-slot="chart-annotation-handles"] [role="status"]',
    ) as HTMLElement;
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status.textContent).toContain("Jan 4, 2024");
    fireEvent.keyDown(handle(), { key: "Escape" });
    fireEvent.blur(handle());
    expect(box(handle())).toEqual(start);
    expect(status.textContent).toContain("cancelled");
    expect(kit.onAnnotationChange).not.toHaveBeenCalled();
  });
});

describe("moveAnnotation on every axis", () => {
  const size = { innerWidth: 500, innerHeight: 300 };
  const linear = valueAxis(scaleLinear({ domain: [0, 100], range: [300, 0] }) as never);
  const line = (value: number | string | Date, axis: "x" | "y"): ChartAnnotation =>
    ({ id: "a", kind: "line", [axis]: value }) as unknown as ChartAnnotation;

  it("log: the same distance multiplies, and both range edges keep their ratio", () => {
    const y = valueAxis(scaleLog({ domain: [1, 1000], range: [300, 0] }) as never);
    const scales: AnnotationScales = { x: linear, y, ...size };
    expect((moveAnnotation(line(10, "y"), scales, 0, -100) as { y: number }).y).toBeCloseTo(100, 0);
    const moved = moveAnnotation({ kind: "range", y1: 1, y2: 10 }, scales, 0, -100) as {
      y1: number;
      y2: number;
    };
    expect(moved.y2 / moved.y1).toBeCloseTo(10, 0);
  });

  it("time: hourly charts move by the hour or finer, written like the declared string", () => {
    const x = timeAxis(
      scaleTime({ domain: [new Date(2024, 0, 1), new Date(2024, 0, 2)], range: [0, 480] }) as never,
    );
    const moved = moveAnnotation(line("2024-01-01T06:00", "x"), { x, y: linear, ...size }, 40, 0);
    expect(moved).toEqual({ x: "2024-01-01T08:00" });
  });

  it("time: a date without a time moves by days and stays one, on an hourly chart too", () => {
    const x = timeAxis(
      scaleTime({ domain: [new Date(2024, 0, 1), new Date(2024, 0, 4)], range: [0, 720] }) as never,
    );
    const scales = { x, y: linear, ...size };
    expect(moveAnnotation(line("2024-01-02", "x"), scales, 200, 0)).toEqual({ x: "2024-01-03" });
    expect(annotationKeyStep(line("2024-01-02", "x"), scales, "x", 1)).toBeCloseTo(240, 0);
  });

  it("time: a day dropped past the edge of a zoomed plot lands on the last day inside (#699)", () => {
    // 100 px a day; the plot starts and ends 40 px before a midnight.
    const at = (d: number, h: number, m: number) => new Date(2024, 0, d, h, m);
    const x = timeAxis(
      scaleTime({ domain: [at(1, 14, 24), at(6, 14, 24)], range: [0, 500] }) as never,
    );
    const scales = { x, y: linear, ...size };
    expect(moveAnnotation(line("2024-01-04", "x"), scales, 9999, 0)).toEqual({ x: "2024-01-06" });
    expect(moveAnnotation(line("2024-01-04", "x"), scales, -9999, 0)).toEqual({ x: "2024-01-02" });
    const text: ChartAnnotation = { kind: "text", x: "2024-01-04", y: 50, text: "n" };
    expect(moveAnnotation(text, scales, 9999, 0)).toEqual({ x: "2024-01-06", y: 50 });
    // A range still overhangs, as it is cut at the edge.
    const range: ChartAnnotation = { kind: "range", x1: "2024-01-03", x2: "2024-01-04" };
    expect(moveAnnotation(range, scales, 9999, 0)).toEqual({ x1: "2024-01-06", x2: "2024-01-07" });
  });

  it("category: moves whole categories and stops at the last one", () => {
    const x = bandAxis(scaleBand({ domain: ["a", "b", "c"], range: [0, 300] }) as never);
    const scales: AnnotationScales = { x, y: linear, ...size, category: "x" };
    expect(moveAnnotation(line("a", "x"), scales, 110, 0)).toEqual({ x: "b" });
    expect(moveAnnotation(line("a", "x"), scales, 9999, 0)).toEqual({ x: "c" });
    expect(moveAnnotation({ kind: "range", x1: "a", x2: "b" }, scales, 9999, 0)).toEqual({
      x1: "b",
      x2: "c",
    });
  });

  it("horizontal bars: the value runs along x, a row note changes row", () => {
    const scales = categoryValueScales({
      categories: ["a", "b", "c"],
      categoryAxis: "y",
      categoryBands: [0, 100, 200].map((offset) => ({ offset, size: 100 })),
      valueScale: scaleLinear({ domain: [0, 100], range: [0, 500] }) as never,
      ...size,
    });
    expect(moveAnnotation(line(20, "x"), scales, 50, 80)).toEqual({ x: 30 });
    expect(moveAnnotation({ kind: "row", category: "a", text: "n" }, scales, 50, 100)).toEqual({
      category: "b",
    });
  });

  it("unevenly spaced rows: a move lands on the row drawn there, one key press per row", () => {
    // A tall group header sits between b and c, and the array order is not the drawn order.
    const scales = categoryValueScales({
      categories: ["a", "c", "b"],
      categoryAxis: "y",
      categoryBands: [
        { offset: 20, size: 40 },
        { offset: 220, size: 40 },
        { offset: 60, size: 40 },
      ],
      valueScale: scaleLinear({ domain: [0, 100], range: [0, 500] }) as never,
      ...size,
    });
    const note = (category: string): ChartAnnotation => ({
      id: "n",
      kind: "row",
      category,
      text: "n",
    });
    expect(moveAnnotation(note("a"), scales, 0, 45)).toEqual({ category: "b" });
    expect(moveAnnotation(note("b"), scales, 0, 60)).toEqual({ category: "b" });
    expect(moveAnnotation(note("b"), scales, 0, 100)).toEqual({ category: "c" });
    expect(annotationKeyStep(note("b"), scales, "y", 1)).toBe(160);
    expect(annotationKeyStep(note("b"), scales, "y", -1)).toBe(40);
    expect(annotationKeyStep(note("c"), scales, "y", 1)).toBe(0);
  });

  it("does not move along an axis without an inverse", () => {
    const flat = { point: () => 10, span: () => undefined };
    expect(moveAnnotation(line(5, "y"), { x: flat, y: flat, ...size }, 0, 40)).toEqual({ y: 5 });
  });
});

describe.each([
  ["America/Los_Angeles", 420],
  ["Pacific/Auckland", -720],
])("a date without a time in %s", (zone, offset) => {
  const suiteZone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = zone;
  });
  afterAll(() => {
    if (suiteZone === undefined) delete process.env.TZ;
    else process.env.TZ = suiteZone;
  });
  const data = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => ({ on: `2026-07-0${d}`, v: d * 10 }));
  const chart = (annotation: ChartAnnotation, onAnnotationChange: () => void) => (
    <LineChart
      animationDuration={0}
      annotations={[annotation]}
      data={data}
      onAnnotationChange={onAnnotationChange}
      xDataKey="on"
    >
      <Line dataKey="v" />
    </LineChart>
  );

  it("a nudged and a dragged note report the day they are on, without a time", () => {
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(offset);
    const nudged = vi.fn();
    render(chart({ id: "n", kind: "text", x: "2026-07-01", y: 50, text: "Go" }, nudged));
    fireEvent.keyDown(handle(), { key: "ArrowRight" });
    fireEvent.keyDown(handle(), { key: "Enter" });
    expect(nudged).toHaveBeenCalledWith("n", { x: "2026-07-02", y: 50 });
    cleanup();
    const dragged = vi.fn();
    render(chart({ id: "r", kind: "range", x1: "2026-07-02", x2: "2026-07-04" }, dragged));
    // Eight days across the plot, so two days and a bit stay two days.
    const plot = 900 / 8;
    drag(handle(), 2 * plot, 0);
    expect(dragged).toHaveBeenCalledWith("r", { x1: "2026-07-04", x2: "2026-07-06" });
  });
});

it("a day that starts at 01:00 keeps the date: clocks that skip midnight", () => {
  const suiteZone = process.env.TZ;
  process.env.TZ = "America/Sao_Paulo";
  try {
    // 4 November 2018 began at 01:00 there.
    expect(new Date(2018, 10, 4).getHours()).toBe(1);
    const x = timeAxis(
      scaleTime({
        domain: [new Date(2018, 10, 1), new Date(2018, 10, 11)],
        range: [0, 1000],
      }) as never,
    );
    const y = valueAxis(scaleLinear({ domain: [0, 100], range: [300, 0] }) as never);
    const scales = { x, y, innerWidth: 1000, innerHeight: 300 };
    const at = (day: string): ChartAnnotation => ({ id: "a", kind: "line", x: day });
    expect(moveAnnotation(at("2018-11-03"), scales, 100, 0)).toEqual({ x: "2018-11-04" });
    expect(moveAnnotation(at("2018-11-04"), scales, 100, 0)).toEqual({ x: "2018-11-05" });
  } finally {
    if (suiteZone === undefined) delete process.env.TZ;
    else process.env.TZ = suiteZone;
  }
});

const ROWS = [
  { name: "North", now: 40, before: 20 },
  { name: "South", now: 70, before: 50 },
  { name: "West", now: 90, before: 60 },
];

describe("containers", () => {
  it("horizontal BarChart: a value line moves along x", () => {
    const kit: Kit = { onAnnotationChange: vi.fn() };
    render(
      <Controlled initial={[{ id: "goal", kind: "line", x: 40, label: "Goal" }]} kit={kit}>
        {(props) => (
          <BarChart animationDuration={0} data={ROWS} orientation="horizontal" {...props}>
            <Bar dataKey="now" />
          </BarChart>
        )}
      </Controlled>,
    );
    const before = box(handle()).left;
    drag(handle(), 60, 0);
    expect((kit.onAnnotationChange.mock.calls[0]?.[1] as { x: number }).x).toBeGreaterThan(40);
    expect(box(handle()).left - before).toBeCloseTo(60, 0);
  });

  it("DumbbellChart: a row note moves to another category", () => {
    const kit: Kit = { onAnnotationChange: vi.fn() };
    render(
      <Controlled initial={[{ id: "row", kind: "row", category: "North", text: "Up" }]} kit={kit}>
        {(props) => (
          <DumbbellChart
            category="name"
            data={ROWS}
            endKey="now"
            startKey="before"
            {...(props as object)}
          />
        )}
      </Controlled>,
    );
    fireEvent.keyDown(handle(), { key: "ArrowDown" });
    fireEvent.keyDown(handle(), { key: "Enter" });
    expect(kit.onAnnotationChange).toHaveBeenCalledWith("row", { category: "South" });
  });
});

describe("grouped rows", () => {
  const GROUPED = [
    { name: "North", now: 40, before: 20, area: "Home" },
    { name: "South", now: 70, before: 50, area: "Home" },
    { name: "Lisbon", now: 90, before: 60, area: "Abroad" },
  ];

  it.each([
    [
      "DumbbellChart",
      (props: object) => (
        <DumbbellChart
          category="name"
          data={GROUPED}
          endKey="now"
          groupBy="area"
          startKey="before"
          {...props}
        />
      ),
    ],
    [
      "horizontal BarChart",
      (props: object) => (
        <BarChart
          animationDuration={0}
          data={GROUPED}
          groupBy="area"
          orientation="horizontal"
          xDataKey="name"
          {...props}
        >
          <Bar dataKey="now" />
          <BarYAxis />
        </BarChart>
      ),
    ],
  ])("%s: a row note steps over a group header, never onto it", (_name, chart) => {
    const kit: Kit = { onAnnotationChange: vi.fn() };
    render(
      <Controlled initial={[{ id: "row", kind: "row", category: "South", text: "Up" }]} kit={kit}>
        {(props) => chart(props)}
      </Controlled>,
    );
    fireEvent.keyDown(handle(), { key: "ArrowDown" });
    fireEvent.keyDown(handle(), { key: "Enter" });
    expect(kit.onAnnotationChange).toHaveBeenLastCalledWith("row", { category: "Lisbon" });
    fireEvent.keyDown(handle(), { key: "ArrowUp" });
    fireEvent.keyDown(handle(), { key: "Enter" });
    expect(kit.onAnnotationChange).toHaveBeenLastCalledWith("row", { category: "South" });
  });
});

describe("the plot under a handle or an axis target", () => {
  const plotOf = (container: HTMLElement) => container.querySelector("svg > g") as SVGGElement;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

  it("a pinch whose second finger lands on a note moves nothing", () => {
    const kit = renderLine(NOTE);
    const note = handle();
    const plot = plotOf(document.body);
    const before = note.style.left;
    const one = { button: 0, pointerId: 1, pointerType: "touch", isPrimary: true };
    const two = { button: 0, pointerId: 2, pointerType: "touch", isPrimary: false };
    fireEvent.pointerDown(plot, { ...one, clientX: 300, clientY: 100 });
    fireEvent.pointerDown(note, { ...two, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(note, { ...two, clientX: 190, clientY: 130 });
    expect(note.style.left).toBe(before);
    fireEvent.pointerUp(note, { ...two, clientX: 190, clientY: 130 });
    fireEvent.pointerUp(plot, { ...one, clientX: 300, clientY: 100 });
    expect(kit.onAnnotationChange).not.toHaveBeenCalled();
    // One finger on the note still drags it.
    fireEvent.pointerDown(note, { ...one, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(note, { ...one, clientX: 190, clientY: 130 });
    fireEvent.pointerUp(note, { ...one, clientX: 190, clientY: 130 });
    expect(kit.onAnnotationChange).toHaveBeenCalledTimes(1);
  });

  let tooltip: unknown = null;
  function TooltipProbe() {
    tooltip = useChartHover().tooltipData;
    return null;
  }
  const editing = { onAnnotationChange: () => undefined, onPartSelect: () => undefined };

  it.each([
    [
      "LineChart",
      <LineChart animationDuration={0} annotations={[NOTE]} data={DAYS} key="line" {...editing}>
        <Line dataKey="sales" />
        <XAxis />
        <YAxis />
        <TooltipProbe />
      </LineChart>,
      [/select x axis/i, /select y axis/i, /annotation: launch/i],
    ],
    [
      "BarChart",
      <BarChart animationDuration={0} data={ROWS} key="bar" {...editing}>
        <Bar dataKey="now" />
        <BarXAxis />
        <TooltipProbe />
      </BarChart>,
      [/select x axis/i],
    ],
  ] as const)(
    "%s: moving onto a target closes the tooltip and opens no other",
    async (_n, chart, targets) => {
      tooltip = null;
      const { container } = render(chart);
      const plot = plotOf(container);
      for (const name of targets) {
        const button = screen.getByRole("button", { name });
        await waitFor(() => {
          fireEvent.mouseMove(plot, { clientX: 300, clientY: 120 });
          expect(tooltip).not.toBeNull();
        });
        fireEvent.mouseOut(plot, { relatedTarget: button });
        await waitFor(() => expect(tooltip).toBeNull());
        fireEvent.mouseMove(button, { clientX: 300, clientY: 120 });
        await settle();
        expect(tooltip).toBeNull();
      }
    },
  );

  it("Escape cancels a move without reaching a dialog around the chart", () => {
    const kit = renderLine(NOTE);
    const dialog = vi.fn();
    document.addEventListener("keydown", dialog, true);
    try {
      fireEvent.keyDown(handle(), { key: "ArrowRight" });
      dialog.mockClear();
      fireEvent.keyDown(handle(), { key: "Escape" });
      expect(dialog).not.toHaveBeenCalled();
      expect(screen.getByRole("status").textContent).toMatch(/launch/i);
      // Nothing is being moved any more, so the next press is the dialog's.
      fireEvent.keyDown(handle(), { key: "Escape" });
      expect(dialog).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", dialog, true);
    }
    expect(kit.onAnnotationChange).not.toHaveBeenCalled();
  });

  it("the series buttons are one tab stop, moved by the arrow keys", () => {
    render(
      <LineChart animationDuration={0} data={DAYS} onPartSelect={vi.fn()}>
        <Line dataKey="sales" />
        <Line dataKey="week" />
      </LineChart>,
    );
    const [first, second] = screen.getAllByRole("button", { name: /select series/i });
    expect([first?.tabIndex, second?.tabIndex]).toEqual([0, -1]);
    first?.focus();
    fireEvent.keyDown(first as HTMLElement, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    expect([first?.tabIndex, second?.tabIndex]).toEqual([-1, 0]);
  });
});

describe("without the callbacks", () => {
  /** Ids from `useId` differ between two renders of the same markup. */
  const stable = (html: string) =>
    html.replace(/[«_:]r[\w]+[»_:]/g, "ID").replace(/_r_\w+_/g, "ID");
  const chart = (withIds: boolean, extra: object = {}) => (
    <LineChart
      animationDuration={0}
      annotations={[
        { ...NOTE, id: withIds ? "note" : undefined },
        { id: withIds ? "goal" : undefined, kind: "line", y: 40, label: "Goal" },
      ]}
      data={DAYS}
      legend
      {...extra}
    >
      <Line dataKey="sales" />
      <XAxis />
      <YAxis />
    </LineChart>
  );

  it("adds nothing to the DOM, ids or not", () => {
    const plain = render(chart(false)).container.innerHTML;
    cleanup();
    const withIds = render(chart(true)).container;
    expect(stable(withIds.innerHTML)).toBe(stable(plain));
    expect(
      withIds.querySelector(
        '[data-slot="chart-annotation-handles"], [data-slot="chart-axis-part"], [data-slot="chart-series-part"], [data-series-key]',
      ),
    ).toBeNull();
    cleanup();
    // The check above can fail: the callbacks do add targets.
    const live = render(chart(true, { onPartSelect: vi.fn() })).container;
    expect(live.querySelector('[data-slot="chart-annotation-handles"]')).not.toBeNull();
  });

  it("an annotation without an id is neither movable nor selectable", () => {
    render(chart(false, { onAnnotationChange: vi.fn(), onPartSelect: vi.fn() }));
    expect(document.querySelector('[data-slot="chart-annotation-handle"]')).toBeNull();
  });

  it("stands down when the host turns interactions off", () => {
    render(
      <ChartConfigProvider value={{ interactions: { active: false, select: false } }}>
        {chart(true, { onAnnotationChange: vi.fn(), onPartSelect: vi.fn() })}
      </ChartConfigProvider>,
    );
    expect(document.querySelector('[data-slot="chart-annotation-handle"]')).toBeNull();
    expect(document.querySelector('[data-slot="chart-axis-part"]')).toBeNull();
  });

  it("a still chart is the same picture with both callbacks, and a press on it reports nothing", () => {
    const callbacks = { onAnnotationChange: vi.fn(), onPartSelect: vi.fn() };
    const still = (extra: { onPartSelect?: () => void }) => (
      <StaticChartPreviewProvider width={900}>
        <ChartFrame onPartSelect={extra.onPartSelect} title="Revenue is up">
          {chart(true, extra)}
        </ChartFrame>
      </StaticChartPreviewProvider>
    );
    expect(stable(renderToString(still(callbacks)))).toBe(stable(renderToString(still({}))));
    const plain = render(still({})).container.innerHTML;
    cleanup();
    const { container } = render(still(callbacks));
    expect(stable(container.innerHTML)).toBe(stable(plain));
    // Not the icons of the frame's toolbar: a click on those exports or expands the chart.
    const drawn = [...container.querySelectorAll("svg, svg *")].filter(
      (el) => !el.closest("button"),
    );
    expect(drawn.length).toBeGreaterThan(5);
    for (const el of drawn) {
      fireEvent.pointerDown(el, { button: 0, clientX: 300, clientY: 200, pointerId: 1 });
      fireEvent.pointerMove(el, { clientX: 340, clientY: 240, pointerId: 1 });
      fireEvent.pointerUp(el, { clientX: 340, clientY: 240, pointerId: 1 });
    }
    for (const el of drawn) fireEvent.click(el);
    expect(callbacks.onAnnotationChange).not.toHaveBeenCalled();
    expect(callbacks.onPartSelect).not.toHaveBeenCalled();
  });
});

describe("onPartSelect", () => {
  function renderParts() {
    const onPartSelect = vi.fn();
    const onDatapointClick = vi.fn();
    const { container } = render(
      <LineChart
        animationDuration={0}
        annotations={[NOTE]}
        data={DAYS}
        legend
        onDatapointClick={onDatapointClick}
        onPartSelect={onPartSelect}
      >
        <Line dataKey="sales" />
        <XAxis />
        <YAxis />
      </LineChart>,
    );
    return { container, onDatapointClick, onPartSelect };
  }

  it("reports each part's kind and key and never the datapoint", () => {
    const { onDatapointClick, onPartSelect } = renderParts();
    const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    click(/select x axis/i);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "axis", key: "x" });
    click(/select y axis/i);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "axis", key: "y" });
    click(/^annotation: launch/i);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "annotation", key: "note" });
    click(/select series sales/i);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "series", key: "sales" });
    click(/^sales$/i);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "legend-item", key: "sales" });
    expect(onPartSelect).toHaveBeenCalledTimes(5);
    expect(onDatapointClick).not.toHaveBeenCalled();
  });

  it.each([
    ["above the tick labels", 40, "outside", "outside"],
    ["moved inside by a thin top margin", 4, "outside", "inside"],
    ["inside the plot", 40, "inside", "inside"],
  ] as const)("a click on a drawn axis title selects its axis: %s", (_n, top, placement, drawn) => {
    const onPartSelect = vi.fn();
    const onDatapointClick = vi.fn();
    const chart = (extra: object) => (
      <LineChart
        animationDuration={0}
        data={DAYS}
        margin={{ top, right: 40, bottom: 40, left: 40 }}
        {...extra}
      >
        <Line dataKey="sales" />
        <XAxis title="Day" titlePlacement={placement} />
        <YAxis title="Orders" titlePlacement={placement} />
      </LineChart>
    );
    const titles = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLElement>('[data-slot="axis-title"]')].map(
        (title) => title.querySelector("text, span") as Element,
      );
    const plain = render(chart({})).container;
    for (const title of titles(plain))
      expect(title.getAttribute("class")).not.toContain("pointer-events-auto");
    cleanup();
    const { container } = render(chart({ onDatapointClick, onPartSelect }));
    expect(
      container
        .querySelector('[data-slot="axis-title"][data-side="left"]')
        ?.getAttribute("data-placement"),
    ).toBe(drawn);
    const drawnTitles = titles(container);
    expect(drawnTitles).toHaveLength(2);
    for (const title of drawnTitles) {
      expect(title.getAttribute("class")).toContain("pointer-events-auto");
      fireEvent.click(title);
    }
    expect(onPartSelect.mock.calls.map(([part]) => part.key).sort()).toEqual(["x", "y"]);
    expect(onDatapointClick).not.toHaveBeenCalled();
  });

  it("a click on the line selects its series; a click away from it stays a datapoint click", async () => {
    const { container, onDatapointClick, onPartSelect } = renderParts();
    const plot = container.querySelector("svg > g") as SVGGElement;
    const target = container.querySelector<HTMLElement>(
      '[data-slot="chart-datapoint-layer-target"][data-target-id="sales:5"]',
    ) as HTMLElement;
    const x = box(target).left + Number.parseFloat(target.style.width) / 2;
    const y = box(target).top + Number.parseFloat(target.style.height) / 2;
    await waitFor(() => {
      fireEvent.click(plot, { clientX: x, clientY: y });
      expect(onPartSelect).toHaveBeenCalledWith({ kind: "series", key: "sales" });
    });
    expect(onDatapointClick).not.toHaveBeenCalled();
    onPartSelect.mockClear();
    fireEvent.click(plot, { clientX: x, clientY: y + 90 });
    expect(onPartSelect).not.toHaveBeenCalled();
    expect(onDatapointClick).toHaveBeenCalledTimes(1);
  });

  it("a click on a bar selects its series, and a horizontal chart names its drawn axes", async () => {
    const onPartSelect = vi.fn();
    const onDatapointClick = vi.fn();
    render(
      <BarChart
        animationDuration={0}
        data={ROWS}
        onDatapointClick={onDatapointClick}
        onPartSelect={onPartSelect}
        orientation="horizontal"
      >
        <Bar dataKey="now" />
        <BarYAxis />
        <BarValueAxis />
      </BarChart>,
    );
    fireEvent.click(screen.getByRole("button", { name: /select x axis/i }));
    fireEvent.click(screen.getByRole("button", { name: /select y axis/i }));
    fireEvent.click(screen.getByRole("button", { name: /select series now/i }));
    expect(onPartSelect.mock.calls.map(([part]) => part)).toEqual([
      { kind: "axis", key: "x" },
      { kind: "axis", key: "y" },
      { kind: "series", key: "now" },
    ]);
    expect(onDatapointClick).not.toHaveBeenCalled();
  });

  it("the drag's trailing click selects nothing; a plain click on a movable note selects it", () => {
    const onPartSelect = vi.fn();
    render(
      <LineChart
        animationDuration={0}
        annotations={[NOTE]}
        data={DAYS}
        onAnnotationChange={vi.fn()}
        onPartSelect={onPartSelect}
      >
        <Line dataKey="sales" />
      </LineChart>,
    );
    drag(handle(), 164, 0);
    expect(onPartSelect).not.toHaveBeenCalled();
    drag(handle(), 0, 0);
    expect(onPartSelect).toHaveBeenCalledWith({ kind: "annotation", key: "note" });
  });

  it("WaterfallChart and vertical BarChart report their annotations and axes", () => {
    const onPartSelect = vi.fn();
    render(
      <>
        <WaterfallChart
          annotations={[{ id: "goal", kind: "line", y: 50, label: "Goal" }]}
          data={[
            { label: "Start", value: 40 },
            { label: "Won", value: 20 },
          ]}
          onPartSelect={onPartSelect}
        />
        <BarChart animationDuration={0} data={ROWS} onPartSelect={onPartSelect}>
          <Bar dataKey="now" />
          <BarXAxis />
        </BarChart>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: /annotation: goal/i }));
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "annotation", key: "goal" });
    const axes = screen.getAllByRole("button", { name: /select x axis/i });
    fireEvent.click(axes[axes.length - 1] as HTMLElement);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "axis", key: "x" });
  });

  it("shading is not a part: a click on it is a plot click", async () => {
    const onPartSelect = vi.fn();
    const onDatapointClick = vi.fn();
    const { container } = render(
      <LineChart
        animationDuration={0}
        data={DAYS.map((day) => ({ ...day, plan: 0 }))}
        onDatapointClick={onDatapointClick}
        onPartSelect={onPartSelect}
      >
        <AreaBand highKey="sales" lowKey="plan" />
        <Line dataKey="sales" />
        <Line dataKey="plan" />
      </LineChart>,
    );
    const band = await waitFor(() => {
      const path = container.querySelector('[data-slot="area-band"] path');
      expect(path).not.toBeNull();
      return path as Element;
    });
    const mark = (id: string) => {
      const el = container.querySelector<HTMLElement>(`[data-target-id="${id}"]`) as HTMLElement;
      const { left, top } = box(el);
      return {
        clientX: left + Number.parseFloat(el.style.width) / 2,
        clientY: top + Number.parseFloat(el.style.height) / 2,
      };
    };
    const high = mark("sales:5");
    const low = mark("plan:5");
    await waitFor(() => {
      fireEvent.click(band, high);
      expect(onPartSelect).toHaveBeenCalledWith({ kind: "series", key: "sales" });
    });
    fireEvent.click(band, low);
    expect(onPartSelect).toHaveBeenLastCalledWith({ kind: "series", key: "plan" });
    expect(onDatapointClick).not.toHaveBeenCalled();
    onPartSelect.mockClear();
    fireEvent.click(band, { clientX: high.clientX, clientY: (high.clientY + low.clientY) / 2 });
    expect(onPartSelect).not.toHaveBeenCalled();
    expect(onDatapointClick).toHaveBeenCalledTimes(1);
  });

  it("a waterfall callout is not a part: no button, and a click on it reports nothing", () => {
    const onPartSelect = vi.fn();
    const { container } = render(
      <WaterfallChart
        callouts={[{ label: "Won", note: "The main driver" }]}
        data={[
          { label: "Start", value: 40 },
          { label: "Won", value: 20 },
        ]}
        onAnnotationChange={vi.fn()}
        onPartSelect={onPartSelect}
      />,
    );
    const note = container.querySelector('[data-slot="waterfall-chart-callout-note"]') as Element;
    fireEvent.click(note);
    expect(onPartSelect).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /annotation|driver/i })).toBeNull();
  });

  it("small multiples: a part names the panel it was selected in", () => {
    const onPartSelect = vi.fn();
    render(
      <ChartMultiples
        by="region"
        data={["North", "South"].flatMap((region) => DAYS.map((day) => ({ ...day, region })))}
        dataKeys={["sales"]}
        scales={{ y: "independent" }}
        xDataKey="date"
      >
        {(panel) => (
          <LineChart animationDuration={0} data={panel.data} onPartSelect={onPartSelect}>
            <Line dataKey="sales" />
            <YAxis />
          </LineChart>
        )}
      </ChartMultiples>,
    );
    for (const button of screen.getAllByRole("button", { name: /select (y axis|series sales)/i }))
      fireEvent.click(button);
    const parts = onPartSelect.mock.calls.map(([part]) => `${part.panel} ${part.kind} ${part.key}`);
    expect(parts.sort()).toEqual([
      "North axis y",
      "North series sales",
      "South axis y",
      "South series sales",
    ]);
  });

  it("ChartFrame reports its title, and draws the same title without the callback", () => {
    const onPartSelect = vi.fn();
    const { rerender, container } = render(
      <ChartFrame title="Revenue is up">
        <p>body</p>
      </ChartFrame>,
    );
    expect(container.querySelector('[data-slot="chart-title-part"]')).toBeNull();
    rerender(
      <ChartFrame onPartSelect={onPartSelect} title="Revenue is up">
        <p>body</p>
      </ChartFrame>,
    );
    fireEvent.click(screen.getByRole("button", { name: /select chart title/i }));
    expect(onPartSelect).toHaveBeenCalledWith({ kind: "title" });
  });
});
