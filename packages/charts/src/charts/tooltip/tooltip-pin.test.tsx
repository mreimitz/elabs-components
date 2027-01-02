/**
 * `ChartTooltip pin`, `variant="inline"` and a hover shared by two charts
 * (RM-119, #481), exercised on a real `LineChart` rather than on the parts.
 */

import { Profiler, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../chart-parent-size", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- vi.mock factory is hoisted; lazy require avoids TDZ
  const React = require("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) => React.createElement(React.Fragment, null, children({ width: 560, height: 288 })),
  };
});

import type { ChartHoverCategory } from "../chart-hover-link";
import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import { Candlestick } from "../candlestick";
import { CandlestickChart } from "../candlestick-chart";
import { LineChart } from "../line-chart";
import { ChartTooltip, type ChartTooltipProps } from "./chart-tooltip";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const data = [
  { month: "Jan", users: 10, sessions: 90 },
  { month: "Feb", users: 14, sessions: 95 },
  { month: "Mar", users: 12, sessions: 85 },
  { month: "Apr", users: 18, sessions: 80 },
];

/** Stands in for `<Line>` (the real one calls `getTotalLength()`, which jsdom lacks). */
function SeriesStub(_props: { dataKey: string; name?: string }) {
  return null;
}

const TOOLTIP_BOX = '[data-slot="chart-tooltip-box"]';
const INLINE = '[data-slot="chart-tooltip-inline"]';
const PIN_STATUS = '[data-slot="chart-tooltip-pin-status"]';
const INDICATOR = '[data-slot="chart-hover-link-indicator"]';
const APRIL = { clientX: 540, clientY: 120 };

const plotOf = (root: ParentNode) => root.querySelector("svg > g") as SVGGElement;
const box = () => document.querySelector(TOOLTIP_BOX);

function renderChart(tooltip: ChartTooltipProps = { pin: true }, onDatapointClick?: () => void) {
  return render(
    <>
      <LineChart
        animationDuration={0}
        data={data}
        onDatapointClick={onDatapointClick}
        xDataKey="month"
        xScale="band"
      >
        <SeriesStub dataKey="users" name="Users" />
        <SeriesStub dataKey="sessions" name="Sessions" />
        <ChartTooltip {...tooltip} />
      </LineChart>
      <button type="button">Elsewhere</button>
    </>,
  );
}

/** Lets a hover scheduled for the next animation frame land. */
async function nextFrames() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

/** One finger tap on the plot. */
async function tap(plot: Element, at = APRIL) {
  fireEvent.touchStart(plot, { touches: [at] });
  fireEvent.touchEnd(plot, { touches: [] });
  await nextFrames();
}

/** A chart answers only once its entrance has settled. */
async function ready(container: HTMLElement) {
  await waitFor(() => {
    fireEvent.mouseMove(plotOf(container), APRIL);
    expect(
      container.querySelector(`${INLINE}, ${TOOLTIP_BOX}`) ?? box(),
      "the chart is live",
    ).not.toBeNull();
  });
  fireEvent.mouseLeave(plotOf(container));
  await waitFor(() => expect(container.querySelector(`${INLINE}, ${TOOLTIP_BOX}`)).toBeNull());
}

describe("ChartTooltip pin", () => {
  it("keeps the tooltip open after the finger lifts, and announces it once", async () => {
    const { container } = renderChart();
    await ready(container);
    await tap(plotOf(container));

    expect(box()).toHaveTextContent("Apr");
    expect(box()).toHaveTextContent("18");
    expect(container.querySelectorAll(PIN_STATUS)).toHaveLength(1);
    expect(container.querySelector(PIN_STATUS)).toHaveTextContent("Apr: Users 18, Sessions 80");

    fireEvent.mouseLeave(plotOf(container));
    await nextFrames();
    expect(box()).toHaveTextContent("Apr");
  });

  it("Esc releases it, with nothing of the hover left behind", async () => {
    const { container } = renderChart({ pin: true, variant: "inline" });
    await ready(container);
    await tap(plotOf(container));
    expect(container.querySelector(INLINE)).not.toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    await nextFrames();
    expect(container.querySelector(INLINE)).toBeNull();
    expect(container.querySelector(PIN_STATUS)).toBeNull();
  });

  it("a second tap on the chart releases it and it does not come back", async () => {
    const { container } = renderChart();
    await ready(container);
    await tap(plotOf(container));
    expect(box()).not.toBeNull();

    await tap(plotOf(container));
    await waitFor(() => expect(box()).toBeNull());

    await tap(plotOf(container));
    expect(box()).not.toBeNull();
  });

  it("a tap outside the chart releases it; one inside does not", async () => {
    const { container } = renderChart();
    await ready(container);
    await tap(plotOf(container));

    fireEvent.pointerDown(plotOf(container));
    await nextFrames();
    expect(box()).not.toBeNull();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    await waitFor(() => expect(box()).toBeNull());
  });

  it("pin={false} lets the tooltip go when the finger lifts", async () => {
    const { container } = renderChart({ pin: false });
    await ready(container);
    fireEvent.touchStart(plotOf(container), { touches: [APRIL] });
    await waitFor(() => expect(box()).not.toBeNull());
    fireEvent.touchEnd(plotOf(container), { touches: [] });
    await waitFor(() => expect(box()).toBeNull());
  });

  it.each([
    ["coarse", true],
    ["fine", false],
  ])("unset, a %s pointer decides: pins = %s", async (_pointer, coarse) => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(pointer: coarse)" ? coarse : false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }));
    const { container } = renderChart({});
    await ready(container);
    fireEvent.touchStart(plotOf(container), { touches: [APRIL] });
    fireEvent.touchEnd(plotOf(container), { touches: [] });
    await nextFrames();
    expect(container.querySelector(PIN_STATUS) !== null).toBe(coarse);
  });

  it("keyboard focus shows the tooltip without pinning it, and leaving closes it", async () => {
    const { container } = renderChart({ pin: true }, () => {});
    await ready(container);
    const target = container.querySelector<HTMLElement>(
      '[data-slot="chart-datapoint-layer-target"][tabindex="0"]',
    ) as HTMLElement;
    // jsdom does no layout: stand in for the target's centre and the shape
    // under it. The replayed hover is the real code path.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      left: 290,
      top: 110,
      width: 24,
      height: 24,
    } as DOMRect);
    const original = document.elementsFromPoint;
    document.elementsFromPoint = () => [plotOf(container)];
    try {
      fireEvent.focus(target);
      await waitFor(() => expect(box()).not.toBeNull());
      expect(container.querySelector(PIN_STATUS)).toBeNull();
      fireEvent.blur(target);
      await waitFor(() => expect(box()).toBeNull());
    } finally {
      document.elementsFromPoint = original;
    }
  });
});

describe.each([
  ["standing", "vertical", { clientX: 540, clientY: 120 }],
  ["lying", "horizontal", { clientX: 200, clientY: 240 }],
] as const)("ChartTooltip pin on %s bars", (_name, orientation, april) => {
  function renderBars(tooltip: ChartTooltipProps = { pin: true }, onDatapointClick?: () => void) {
    return render(
      <>
        <BarChart
          animationDuration={0}
          data={data}
          onDatapointClick={onDatapointClick}
          orientation={orientation}
          xDataKey="month"
        >
          <Bar dataKey="users" name="Users" />
          <ChartTooltip {...tooltip} />
        </BarChart>
        <button type="button">Elsewhere</button>
      </>,
    );
  }
  async function live(container: HTMLElement) {
    await waitFor(
      () => {
        fireEvent.mouseMove(plotOf(container), april);
        expect(box()).not.toBeNull();
      },
      { timeout: 4000 },
    );
    fireEvent.mouseLeave(plotOf(container));
    await waitFor(() => expect(box()).toBeNull());
  }

  it("a tap keeps the tooltip open; a second tap, Esc and a tap outside release it", async () => {
    const { container } = renderBars();
    await live(container);
    const plot = plotOf(container);

    await tap(plot, april);
    // The mouse events a browser sends after a tap end with the pointer leaving.
    fireEvent.mouseLeave(plot);
    await nextFrames();
    expect(box()).toHaveTextContent("Apr");
    expect(box()).toHaveTextContent("18");
    expect(container.querySelector(PIN_STATUS)).toHaveTextContent("Apr: Users 18");

    await tap(plot, april);
    await waitFor(() => expect(box()).toBeNull());

    await tap(plot, april);
    expect(box()).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(box()).toBeNull());

    await tap(plot, april);
    expect(box()).not.toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    await waitFor(() => expect(box()).toBeNull());
  });

  it("a finger that scrolls the page, or a second finger, leaves nothing open", async () => {
    const { container } = renderBars();
    await live(container);
    const plot = plotOf(container);

    fireEvent.touchStart(plot, { touches: [april] });
    expect(box()).not.toBeNull();
    fireEvent.touchCancel(plot, { touches: [] });
    await waitFor(() => expect(box()).toBeNull());

    // Chrome cancels the pointer when it starts to scroll, yet still ends the touch.
    fireEvent.touchStart(plot, { touches: [april] });
    fireEvent.pointerCancel(plot);
    fireEvent.touchEnd(plot, { touches: [] });
    await nextFrames();
    expect(box()).toBeNull();

    fireEvent.touchStart(plot, { touches: [april] });
    fireEvent.touchStart(plot, { touches: [april, april] });
    fireEvent.touchEnd(plot, { touches: [april] });
    fireEvent.touchEnd(plot, { touches: [] });
    await nextFrames();
    expect(box()).toBeNull();
    expect(container.querySelector(PIN_STATUS)).toBeNull();
    // and the next single tap still pins
    await tap(plot, april);
    expect(box()).not.toBeNull();
  });

  it("a tap on a bar reports its datapoint once", async () => {
    const onDatapointClick = vi.fn();
    const { container } = renderBars({ pin: true }, onDatapointClick);
    await live(container);
    const bar = [...container.querySelectorAll('svg rect[style*="cursor: pointer"]')].at(-1);
    if (!bar) throw new Error("no clickable bar");
    await tap(bar, april);
    fireEvent.click(bar, april);
    expect(onDatapointClick).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll(PIN_STATUS)).toHaveLength(1);
  });
});

describe("ChartTooltip pin on candles", () => {
  const candles = ["2024-01-01", "2024-01-02", "2024-01-03"].map((date, i) => ({
    date: new Date(date),
    open: 10 + i,
    high: 14 + i,
    low: 8 + i,
    close: 12 + i,
  }));
  const renderCandles = (onRender = () => {}) =>
    render(
      <Profiler id="candles" onRender={onRender}>
        <CandlestickChart animationDuration={0} data={candles}>
          <Candlestick />
          <ChartTooltip pin />
        </CandlestickChart>
      </Profiler>,
    );

  it("a resting mouse does not keep re-rendering the chart", async () => {
    const onRender = vi.fn();
    const { container } = renderCandles(onRender);
    await waitFor(
      () => {
        fireEvent.mouseMove(plotOf(container), APRIL);
        expect(box()).not.toBeNull();
      },
      { timeout: 4000 },
    );
    await nextFrames();
    onRender.mockClear();
    await nextFrames();
    expect(onRender.mock.calls.length).toBeLessThan(5);
  });

  it("a tap keeps the tooltip open", async () => {
    const { container } = renderCandles();
    await waitFor(
      () => {
        // Before the fix this throws "Maximum update depth exceeded".
        fireEvent.touchStart(plotOf(container), { touches: [APRIL] });
        expect(box()).not.toBeNull();
      },
      { timeout: 4000 },
    );
    fireEvent.touchEnd(plotOf(container), { touches: [] });
    await nextFrames();
    expect(box()).toHaveTextContent("14");
    expect(container.querySelectorAll(PIN_STATUS)).toHaveLength(1);
  });
});

describe('ChartTooltip variant="inline"', () => {
  it("paints one value at the nearest series and no box", async () => {
    const { container } = renderChart({ variant: "inline", focus: true, pin: false });
    await ready(container);

    // Sessions run along the top of the plot, Users along the bottom.
    const hover = async (clientY: number, expected: string) => {
      await waitFor(() => {
        fireEvent.mouseMove(plotOf(container), { clientX: 540, clientY });
        expect(container.querySelector(INLINE)?.textContent).toBe(expected);
      });
      expect(container.querySelectorAll(INLINE)).toHaveLength(1);
      expect(box()).toBeNull();
    };
    await hover(30, "80");
    await hover(250, "18");
  });

  it("carries the axis unit and the caller's number style", async () => {
    const { container } = renderChart({
      pin: false,
      unit: "km",
      valueFormat: { decimals: 1, optionalDecimals: false },
      variant: "inline",
    });
    await waitFor(() => {
      fireEvent.mouseMove(plotOf(container), { clientX: 540, clientY: 250 });
      expect(container.querySelector(INLINE)?.textContent).toBe("18.0 km");
    });
  });
});

describe("two charts sharing one hovered category", () => {
  function Linked() {
    const [category, setCategory] = useState<ChartHoverCategory>(null);
    return (
      <>
        {["first", "second"].map((id) => (
          <div data-testid={id} key={id}>
            <LineChart
              animationDuration={0}
              data={data}
              hoverCategory={category}
              onHoverCategory={setCategory}
              xDataKey="month"
              xScale="band"
            >
              <SeriesStub dataKey={id === "first" ? "users" : "sessions"} />
            </LineChart>
          </div>
        ))}
      </>
    );
  }

  it.each([
    ["first", "second"],
    ["second", "first"],
  ])("hovering the %s marks the same month in the %s, and leaving clears it", async (from, to) => {
    render(<Linked />);
    const source = screen.getByTestId(from);
    const other = screen.getByTestId(to);

    await waitFor(() => {
      fireEvent.mouseMove(plotOf(source), APRIL);
      expect(other.querySelector(INDICATOR)).toHaveAttribute("data-category-index", "3");
    });
    // The pointer's own chart shows its tooltip; the other only the crosshair.
    expect(source.querySelector(INDICATOR)).toBeNull();
    expect(document.querySelectorAll(TOOLTIP_BOX)).toHaveLength(1);

    fireEvent.mouseLeave(plotOf(source));
    await waitFor(() => expect(other.querySelector(INDICATOR)).toBeNull());
  });
});
