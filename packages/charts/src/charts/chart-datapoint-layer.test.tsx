/**
 * Cross-family drill-down contract (#349).
 *
 * The three properties that must hold for EVERY chart family, because they are
 * the ones a per-family implementation can silently get wrong:
 *
 * 1. **Pointer** — clicking a rendered datapoint fires `onDatapointClick` with
 *    the right datum / series / value / category and `source: "pointer"`.
 * 2. **Keyboard** — the whole chart is exactly ONE tab stop (roving tabindex),
 *    arrows traverse, Enter activates with `source: "keyboard"`, and every
 *    target carries an accessible name. The targets live OUTSIDE the
 *    `aria-hidden` SVG, which is what keeps axe's `aria-hidden-focus` green.
 * 3. **Opt-out is inert** — with no handler there is no layer and no new
 *    focusable, so nothing about the existing charts changes.
 *
 * Plus the highest-probability implementation bug, called out in the design:
 * a layer that intercepts pointer events would silently kill hover tooltips.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// ChartParentSize uses ResizeObserver + real DOM measurement which jsdom lacks.
vi.mock("./chart-parent-size", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- vi.mock factory is hoisted; lazy require avoids TDZ
  const React = require("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) =>
      React.createElement(
        "div",
        { "data-testid": "parent-size" },
        children({ width: 560, height: 288 }),
      ),
  };
});

import type { ChartDatapoint } from "./chart-datapoint";
import { useChartHover, useChartStable } from "./chart-context";
import {
  ChartConfigProvider,
  DEFAULT_CHART_CONFIG,
  DEFAULT_CHART_INTERACTIONS,
  type ChartInteractions,
} from "./chart-config-context";
import {
  AutoChartDatapointProvider,
  ChartDatapointProvider,
  clampDatapointRectToPlot,
  MIN_DATAPOINT_TARGET_SIZE,
  useChartDatapointsEnabled,
} from "./chart-datapoint-layer";
import { LineChart } from "./line-chart";
import { XAxis } from "./x-axis";

afterEach(cleanup);

const seriesData = [
  { turn: "A", users: 10, sessions: 40 },
  { turn: "B", users: 20, sessions: 50 },
  { turn: "C", users: 30, sessions: 60 },
];

const TARGET = '[data-slot="chart-datapoint-layer-target"]';

/**
 * Stands in for `<Line>` / `<Area>`. The real ones call `getTotalLength()` on an
 * SVG path, which jsdom does not implement (the same pre-existing gap
 * `line-chart.test.tsx` documents) — but the shell only needs a child carrying a
 * `dataKey` to register the series, so a null-rendering stub exercises the
 * REAL registration + layer code path without that dependency.
 */
function SeriesStub(_props: { dataKey: string }) {
  return null;
}

/** Reports the chart's live hover state so a test can assert the tooltip path. */
function TooltipProbe({ onTooltip }: { onTooltip: (t: { index: number } | null) => void }) {
  const { tooltipData } = useChartHover();
  onTooltip(tooltipData);
  return null;
}

function renderLineChart(onDatapointClick?: (point: ChartDatapoint, event: unknown) => void) {
  return render(
    <LineChart
      aspectRatio={undefined}
      data={seriesData}
      onDatapointClick={onDatapointClick}
      xDataKey="turn"
      xScale="band"
    >
      <SeriesStub dataKey="users" />
      <SeriesStub dataKey="sessions" />
      <XAxis />
    </LineChart>,
  );
}

describe("ChartDatapointLayer — opt-out (#349)", () => {
  it("renders no layer and no focusable when onDatapointClick is unset", () => {
    const { container } = renderLineChart();
    expect(container.querySelector('[data-slot="chart-datapoint-layer"]')).toBeNull();
    expect(container.querySelectorAll("button")).toHaveLength(0);
  });
});

/** Reports whether a `ChartDatapointProvider` ancestor is enabled. */
function EnabledProbe({ onEnabled }: { onEnabled: (enabled: boolean) => void }) {
  onEnabled(useChartDatapointsEnabled());
  return null;
}

function renderProvider(
  Provider: typeof ChartDatapointProvider | typeof AutoChartDatapointProvider,
  props: {
    onDatapointClick?: () => void;
    copyValueOnActivate?: boolean;
    disabled?: boolean;
  },
) {
  let enabled: boolean | undefined;
  render(
    <Provider {...props}>
      <EnabledProbe onEnabled={(value) => (enabled = value)} />
    </Provider>,
  );
  return enabled;
}

describe("ChartDatapointProvider — the public provider's own default", () => {
  // The exported `ChartDatapointProvider` has no handler props of its own to
  // gate on: with no props at all, it stays enabled, exactly like every other
  // provider in this package — a consumer composing a custom chart from
  // primitives gets a working `useChartDatapointsEnabled()`/keyboard-target
  // registry the moment they mount it, with no extra prop required.
  it("stays enabled with no props at all", () => {
    expect(renderProvider(ChartDatapointProvider, {})).toBe(true);
  });

  it("stays enabled with onDatapointClick unset", () => {
    expect(renderProvider(ChartDatapointProvider, { onDatapointClick: undefined })).toBe(true);
  });

  it("an explicit disabled={true} still opts out", () => {
    expect(renderProvider(ChartDatapointProvider, { disabled: true })).toBe(false);
  });
});

describe("AutoChartDatapointProvider — the internal self-gating wrapper (RM-204)", () => {
  // Not part of the public API: `AutoChartDatapointProvider` computes
  // `!onDatapointClick && !copyValueOnActivate` as its own `disabled` default,
  // so every one of the 17 chart families can mount it UNCONDITIONALLY —
  // the one seam they all share — instead of each computing that expression
  // itself and conditionally rendering the public `ChartDatapointProvider`.
  it("is disabled with neither onDatapointClick nor copyValueOnActivate", () => {
    expect(renderProvider(AutoChartDatapointProvider, {})).toBe(false);
  });

  it("is enabled with only onDatapointClick", () => {
    expect(renderProvider(AutoChartDatapointProvider, { onDatapointClick: () => {} })).toBe(true);
  });

  it("is enabled with only copyValueOnActivate", () => {
    expect(renderProvider(AutoChartDatapointProvider, { copyValueOnActivate: true })).toBe(true);
  });

  it("is enabled with both onDatapointClick and copyValueOnActivate", () => {
    expect(
      renderProvider(AutoChartDatapointProvider, {
        onDatapointClick: () => {},
        copyValueOnActivate: true,
      }),
    ).toBe(true);
  });

  it("an explicit disabled={true} wins over an active handler (Tree's own-tree-shape case)", () => {
    expect(
      renderProvider(AutoChartDatapointProvider, { onDatapointClick: () => {}, disabled: true }),
    ).toBe(false);
  });

  it("an explicit disabled={false} wins with neither prop set", () => {
    expect(renderProvider(AutoChartDatapointProvider, { disabled: false })).toBe(true);
  });
});

describe("ChartDatapointLayer — keyboard model (#349)", () => {
  it("exposes exactly ONE tab stop for the whole chart", () => {
    const { container } = renderLineChart(() => {});
    // One target per (row × series): 3 rows × 2 series.
    const targets = container.querySelectorAll(TARGET);
    expect(targets).toHaveLength(6);
    expect(container.querySelectorAll(`${TARGET}[tabindex="0"]`)).toHaveLength(1);
  });

  it("keeps every keyboard target OUTSIDE the aria-hidden SVG", () => {
    const { container } = renderLineChart(() => {});
    for (const target of container.querySelectorAll(TARGET)) {
      expect(target.closest("svg")).toBeNull();
      expect(target.closest('[aria-hidden="true"]')).toBeNull();
    }
  });

  it("names every target for AT", () => {
    const { container } = renderLineChart(() => {});
    for (const target of container.querySelectorAll(TARGET)) {
      expect(target.getAttribute("aria-label")).toBeTruthy();
    }
    // Default template: "<series>, <category>: <value>".
    expect(container.querySelector(TARGET)?.getAttribute("aria-label")).toBe("users, A: 10");
  });

  it("honours a custom datapointLabel", () => {
    const { container } = render(
      <LineChart
        aspectRatio={undefined}
        data={seriesData}
        datapointLabel={(point) => `drill ${String(point.category)}`}
        onDatapointClick={() => {}}
        xDataKey="turn"
        xScale="band"
      >
        <SeriesStub dataKey="users" />
        <XAxis />
      </LineChart>,
    );
    expect(container.querySelector(TARGET)?.getAttribute("aria-label")).toBe("drill A");
  });

  it("moves the roving tabindex with ArrowRight and activates with a keyboard click", () => {
    const onDatapointClick = vi.fn();
    const { container } = renderLineChart(onDatapointClick);
    const targets = [...container.querySelectorAll<HTMLButtonElement>(TARGET)];
    const first = targets[0] as HTMLButtonElement;

    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });

    expect(container.querySelectorAll(`${TARGET}[tabindex="0"]`)).toHaveLength(1);
    expect(targets[1]?.getAttribute("tabindex")).toBe("0");
    expect(targets[0]?.getAttribute("tabindex")).toBe("-1");

    // `detail: 0` is what the platform reports for Enter/Space on a button.
    fireEvent.click(targets[1] as HTMLButtonElement, { detail: 0 });
    expect(onDatapointClick).toHaveBeenCalledTimes(1);
    const [point] = onDatapointClick.mock.calls[0] as [ChartDatapoint];
    expect(point).toMatchObject({
      category: "B",
      index: 1,
      seriesKey: "users",
      source: "keyboard",
      value: 20,
    });
    expect(point.datum).toBe(seriesData[1]);
  });

  it("Home / End jump within the series ROW, not across the whole chart", () => {
    // Targets are row-major: 0–2 are the `users` row, 3–5 the `sessions` row.
    const { container } = renderLineChart(() => {});
    const targets = [...container.querySelectorAll<HTMLButtonElement>(TARGET)];
    fireEvent.keyDown(targets[0] as HTMLButtonElement, { key: "End" });
    expect(targets[2]?.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(targets[2] as HTMLButtonElement, { key: "Home" });
    expect(targets[0]?.getAttribute("tabindex")).toBe("0");
  });

  it("ArrowDown / ArrowUp move ACROSS series, holding the column", () => {
    const { container } = renderLineChart(() => {});
    const targets = [...container.querySelectorAll<HTMLButtonElement>(TARGET)];
    fireEvent.keyDown(targets[1] as HTMLButtonElement, { key: "ArrowDown" });
    // Same column (index 1), next series row → the `sessions` point at "B".
    expect(targets[4]?.getAttribute("tabindex")).toBe("0");
    expect(targets[4]?.getAttribute("aria-label")).toBe("sessions, B: 50");
    fireEvent.keyDown(targets[4] as HTMLButtonElement, { key: "ArrowUp" });
    expect(targets[1]?.getAttribute("tabindex")).toBe("0");
  });

  it("gives every target a usable hit box (WCAG 2.5.8, ≥24×24)", () => {
    const { container } = renderLineChart(() => {});
    for (const target of container.querySelectorAll<HTMLButtonElement>(TARGET)) {
      expect(Number.parseFloat(target.style.width)).toBeGreaterThanOrEqual(24);
      expect(Number.parseFloat(target.style.height)).toBeGreaterThanOrEqual(24);
    }
  });
});

describe("ChartDatapointLayer — pointer must not be intercepted (#349)", () => {
  it("leaves the layer pointer-events:none so the SVG keeps hover/tooltip", () => {
    const { container } = renderLineChart(() => {});
    const layer = container.querySelector('[data-slot="chart-datapoint-layer"]');
    expect(layer?.className).toContain("pointer-events-none");
  });

  it("still resolves a hover tooltip while the interaction layer is mounted", async () => {
    // The single highest-probability way to break this feature is a layer that
    // swallows pointer events — hover tooltips would silently die on every
    // line/area chart. `TooltipProbe` reads the hover slice of the chart
    // context directly, so this asserts the REAL mousemove → tooltip path
    // rather than the presence of a class name.
    let seen: { index: number } | null = null;
    const { container } = render(
      <LineChart
        animationDuration={0}
        aspectRatio={undefined}
        data={seriesData}
        onDatapointClick={() => {}}
        xDataKey="turn"
        xScale="band"
      >
        <SeriesStub dataKey="users" />
        <TooltipProbe
          onTooltip={(tooltip) => {
            seen = tooltip;
          }}
        />
      </LineChart>,
    );

    const plotGroup = container.querySelector("svg > g") as SVGGElement;
    // The chart only accepts interaction once its enter phase settles, and the
    // tooltip commit is rAF-scheduled — so poll rather than assert once.
    await waitFor(() => {
      fireEvent.mouseMove(plotGroup, { clientX: 300, clientY: 120 });
      expect(seen).not.toBeNull();
    });
  });

  it("resolves a POINTER click on the plot area to the nearest point and series", async () => {
    // A `Line` is one path, so there is no per-datapoint element to click. The
    // pointer path reuses the tooltip's bisector lookup for the row and picks
    // the series by vertical distance — this is what makes a click on a
    // multi-line chart report WHICH line was hit.
    const onDatapointClick = vi.fn();
    const { container } = render(
      <LineChart
        animationDuration={0}
        aspectRatio={undefined}
        data={seriesData}
        onDatapointClick={onDatapointClick}
        xDataKey="turn"
        xScale="band"
      >
        <SeriesStub dataKey="users" />
        <SeriesStub dataKey="sessions" />
      </LineChart>,
    );

    const plotGroup = container.querySelector("svg > g") as SVGGElement;
    await waitFor(() => {
      fireEvent.click(plotGroup, { clientX: 300, clientY: 200 });
      expect(onDatapointClick).toHaveBeenCalled();
    });

    const [point] = onDatapointClick.mock.calls[0] as [ChartDatapoint];
    expect(point.source).toBe("pointer");
    expect(point.datum).toBe(seriesData[point.index]);
    expect(["users", "sessions"]).toContain(point.seriesKey);
    expect(point.value).toBe(seriesData[point.index]?.[point.seriesKey as "users"]);
  });

  it("still renders the layer group with an accessible name", () => {
    renderLineChart(() => {});
    expect(screen.getByRole("group", { name: "Chart data points" })).toBeInTheDocument();
  });
});

describe("ChartDatapointLayer — focus shows the hover feedback (#447)", () => {
  /**
   * jsdom does no layout, so the test stands in for the two measurements the
   * bridge makes: the focused button's centre (`getBoundingClientRect`) and
   * the chart shape under it (`elementsFromPoint`). Everything after that —
   * the replayed pointer events reaching the family's own handler and the
   * tooltip commit — is the real code path.
   */
  function withLayout(stack: () => Element[]) {
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({ left: 290, top: 110, width: 24, height: 24 } as DOMRect);
    const original = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => stack());
    return () => {
      rect.mockRestore();
      document.elementsFromPoint = original;
    };
  }

  /** The bridge samples two animation frames after focus. */
  const frames = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))),
    );

  function renderProbed(interactions?: ChartInteractions) {
    const seen: { current: { index: number } | null } = { current: null };
    const chart = (
      <LineChart
        animationDuration={0}
        aspectRatio={undefined}
        data={seriesData}
        onDatapointClick={() => {}}
        xDataKey="turn"
        xScale="band"
      >
        <SeriesStub dataKey="users" />
        <TooltipProbe
          onTooltip={(tooltip) => {
            seen.current = tooltip;
          }}
        />
      </LineChart>
    );
    const view = render(
      interactions ? (
        <ChartConfigProvider
          value={{
            ...DEFAULT_CHART_CONFIG,
            interactions: { ...DEFAULT_CHART_INTERACTIONS, ...interactions },
          }}
        >
          {chart}
        </ChartConfigProvider>
      ) : (
        chart
      ),
    );
    return { ...view, seen };
  }

  it("ONE focus shows the same tooltip hover shows, even before the chart is interactive; blur hides it", async () => {
    const { container, seen } = renderProbed();
    const plot = () => [container.querySelector("svg > g") as Element];
    const restore = withLayout(plot);
    try {
      const target = container.querySelector(TARGET) as HTMLButtonElement;
      // Focus exactly once, straight after mount: the chart is still in its
      // enter phase, so the bridge must replay when it becomes interactive.
      fireEvent.focus(target);
      await waitFor(() => expect(seen.current).not.toBeNull());
      fireEvent.blur(target);
      await waitFor(() => expect(seen.current).toBeNull());
    } finally {
      restore();
    }
  });

  it("the first and last of many points show their own tooltip, not their neighbour's", async () => {
    // 60 points: a 24 px box is wider than the gap, so the end boxes are pushed
    // inward and their centres sit over another point.
    const dense = Array.from({ length: 60 }, (_, i) => ({ day: new Date(2024, 0, 1 + i), n: i }));
    const seen: { current: { index: number } | null } = { current: null };
    const { container } = render(
      <LineChart
        animationDuration={0}
        aspectRatio={undefined}
        data={dense}
        onDatapointClick={() => {}}
        xDataKey="day"
      >
        <SeriesStub dataKey="n" />
        <TooltipProbe onTooltip={(tooltip) => (seen.current = tooltip)} />
      </LineChart>,
    );
    const restore = withLayout(() => [container.querySelector("svg > g") as Element]);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const [left, top, width, height] = (["left", "top", "width", "height"] as const).map(
        (side) => Number.parseFloat(this.style[side]) || 0,
      );
      return { left, top, width, height } as DOMRect;
    });
    try {
      const targets = [...container.querySelectorAll<HTMLButtonElement>(TARGET)];
      expect(targets).toHaveLength(dense.length);
      for (const index of [59, 58, 30, 1, 0]) {
        fireEvent.focus(targets[index]!);
        await waitFor(() => expect(seen.current?.index).toBe(index));
      }
    } finally {
      restore();
    }
  });

  it("skips an HTML wrapper stacked over the SVG and hovers the shape beneath (Pie)", async () => {
    const { container } = renderProbed();
    const plot = container.querySelector("svg > g") as Element;
    const wrapper = document.createElement("div");
    const overs = vi.fn();
    plot.addEventListener("mouseover", overs);
    const restore = withLayout(() => [wrapper, plot]);
    try {
      fireEvent.focus(container.querySelector(TARGET) as HTMLButtonElement);
      await waitFor(() => expect(overs).toHaveBeenCalled());
    } finally {
      restore();
    }
  });

  it("replays nothing when interactions.passive is false", async () => {
    const { container } = renderProbed({ passive: false });
    const plot = container.querySelector("svg > g") as Element;
    const moves = vi.fn();
    plot.addEventListener("mousemove", moves);
    const restore = withLayout(() => [plot]);
    try {
      fireEvent.focus(container.querySelector(TARGET) as HTMLButtonElement);
      await frames();
      expect(moves).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it("roving between targets moves the hover without an intermediate leave", async () => {
    const { container } = renderProbed();
    const plot = container.querySelector("svg > g") as Element;
    const outs = vi.fn();
    const moves = vi.fn();
    plot.addEventListener("mouseout", outs);
    plot.addEventListener("mousemove", moves);
    const restore = withLayout(() => [plot]);
    try {
      const [first, second] = container.querySelectorAll<HTMLButtonElement>(TARGET);
      fireEvent.focus(first as HTMLButtonElement);
      await frames();
      fireEvent.blur(first as HTMLButtonElement, { relatedTarget: second });
      fireEvent.focus(second as HTMLButtonElement);
      await frames();
      expect(moves).toHaveBeenCalled();
      expect(outs).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });
});

describe("ChartDatapointLayer — a hit band stays inside the plot (a-7)", () => {
  /** Reports the plot rect from inside the chart context. */
  function PlotProbe({ onMeasure }: { onMeasure: (plot: { x: number; width: number }) => void }) {
    const { innerWidth, margin } = useChartStable();
    onMeasure({ x: margin.left, width: innerWidth });
    return null;
  }

  const dated = [
    { day: new Date(2024, 0, 1), users: 10 },
    { day: new Date(2024, 0, 2), users: 20 },
    { day: new Date(2024, 0, 3), users: 30 },
  ];

  it("gives the two end points a half band instead of hanging one outside", () => {
    let plot = { x: 0, width: 0 };
    const { container } = render(
      <LineChart aspectRatio={undefined} data={dated} onDatapointClick={() => {}} xDataKey="day">
        <SeriesStub dataKey="users" />
        <PlotProbe onMeasure={(next) => (plot = next)} />
        <XAxis />
      </LineChart>,
    );
    expect(plot.width).toBeGreaterThan(0);

    const rects = [...container.querySelectorAll<HTMLButtonElement>(TARGET)].map((target) => ({
      left: Number.parseFloat(target.style.left),
      width: Number.parseFloat(target.style.width),
    }));
    expect(rects).toHaveLength(dated.length);

    // Before a-7: 3 points over a 763 px plot gave 394 px bands centred on the
    // point, so the first one started at x = −141 and the last reached 1041 on
    // a 900 px page. Every band is inside the plot now.
    for (const rect of rects) {
      expect(rect.left).toBeGreaterThanOrEqual(plot.x - 0.01);
      expect(rect.left + rect.width).toBeLessThanOrEqual(plot.x + plot.width + 0.01);
    }

    // The two ends keep HALF a band — the clamp trims, it does not move them.
    const band = plot.width / (dated.length - 1);
    expect(rects[0]!.width).toBeCloseTo(band / 2, 5);
    expect(rects.at(-1)!.width).toBeCloseTo(band / 2, 5);
    expect(rects[1]!.width).toBeCloseTo(band, 5);
  });

  it("never shrinks a clamped band under the 24 px minimum", () => {
    const clamped = clampDatapointRectToPlot(
      { x: -180, y: 10, width: 190, height: 24 },
      { x: 0, width: 400 },
    );
    expect(clamped.width).toBe(MIN_DATAPOINT_TARGET_SIZE);
    expect(clamped.x).toBe(0);
  });
});
