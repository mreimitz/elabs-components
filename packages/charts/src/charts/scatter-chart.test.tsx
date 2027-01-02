import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `useLayoutMeasure` reads the layout box, which jsdom does not lay out.
// Mock it to return a fixed size so the chart's inner
// render gate (width > 0 && height > 0) is satisfied.
// Real render + a11y are covered by the Storybook interaction tests.
// `box` is mutable (same technique as `labels.test.tsx`) so the RM-115 ×
// RM-110 bubble-label-priority suite below can re-render at several widths.
const box = vi.hoisted(() => ({ width: 560, height: 288 }));
// The real hook hands back one size object until the size changes; so does this.
const measured = vi.hoisted(() => ({ current: { width: 0, height: 0 } }));
vi.mock("./layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => {
    if (measured.current.width !== box.width || measured.current.height !== box.height) {
      measured.current = { ...box };
    }
    return [() => undefined, measured.current];
  },
}));

import { type TooltipData, useChartHover } from "./chart-context";
import { resolveExtremeLabelY } from "./scatter";
import { ScatterChart, Scatter } from "./scatter-chart";
import { scatterTargetAt } from "./scatter-targets";
import { CustomShapes } from "./custom-shapes";
import { XAxis } from "./x-axis";
import { niceYDomain } from "./y-domain-utils";

afterEach(cleanup);

// Local calendar-day constructors (not `new Date("2024-01-01")`, which parses
// as UTC midnight): `buildDomainTicks` now prefers d3's calendar-aligned
// `.ticks()` (date-ladder round, #478), and d3 operates in LOCAL time — a
// UTC-midnight instant is not a local calendar boundary in any timezone
// ahead of UTC, so d3 correctly ceils past it, dropping the naive "first
// tick at domain start" a test author might expect. Constructing at local
// midnight sidesteps that (real, disclosed) footgun instead of pinning this
// suite's result to whatever timezone happens to run it.
const chartData = [
  { date: new Date(2024, 0, 1), sessions: 420, conversions: 28 },
  { date: new Date(2024, 1, 1), sessions: 510, conversions: 34 },
  { date: new Date(2024, 2, 1), sessions: 390, conversions: 22 },
];

// A categorical x dimension — single letters are genuinely non-Date-coercible
// (`new Date("A").getTime()` is `NaN`), matching the LineChart/AreaChart #352
// regression repro exactly. ScatterChart carried an un-synced copy of the same
// crash: `shortDateFmt.format(xAccessor(d))` on an Invalid Date throws
// `RangeError: Invalid time value`.
const nonDateXData = [
  { ch: "A", value: 5 },
  { ch: "B", value: 8 },
];

describe("ScatterChart drill-down (RM-224)", () => {
  const TARGET = '[data-slot="chart-datapoint-layer-target"]';
  const numeric = [
    { weight: 10, mpg: 30 },
    { weight: 20, mpg: 20 },
    { weight: 30, mpg: 10 },
  ];
  const draw = (props: Partial<React.ComponentProps<typeof ScatterChart>> = {}) =>
    render(
      <ScatterChart
        animationDuration={0}
        data={numeric}
        tooltip={false}
        xDataKey="weight"
        {...props}
      >
        <Scatter dataKey="mpg" name="Economy" />
      </ScatterChart>,
    ).container;

  it("adds nothing without a handler, also when only onPartSelect is set", () => {
    expect(draw().querySelector('[data-slot="chart-datapoint-layer"]')).toBeNull();
    expect(
      draw({ onPartSelect: () => {} }).querySelector('[data-slot="chart-datapoint-layer"]'),
    ).toBeNull();
  });

  it("is one tab stop, moves with the arrows and activates the focused point", async () => {
    const onDatapointClick = vi.fn();
    const container = draw({ onDatapointClick });
    const targets = [...container.querySelectorAll<HTMLButtonElement>(TARGET)];
    expect(targets.map((target) => target.getAttribute("aria-label"))).toEqual([
      "Economy, 10: 30",
      "Economy, 20: 20",
      "Economy, 30: 10",
    ]);
    expect(container.querySelectorAll(`${TARGET}[tabindex="0"]`)).toHaveLength(1);
    expect(targets.every((target) => target.closest("svg") === null)).toBe(true);
    targets[0]?.focus();
    fireEvent.keyDown(targets[0] as Element, { key: "ArrowRight" });
    await waitFor(() => expect(targets[1]).toHaveFocus());
    fireEvent.click(targets[1] as Element);
    expect(onDatapointClick).toHaveBeenCalledTimes(1);
    expect(onDatapointClick.mock.calls[0]?.[0]).toMatchObject({
      datum: numeric[1],
      index: 1,
      seriesKey: "mpg",
      seriesLabel: "Economy",
      source: "keyboard",
      value: 20,
    });
  });
});

describe("ScatterChart keyboard order, cap and category values (RM-224)", () => {
  const TARGET = '[data-slot="chart-datapoint-layer-target"]';
  const names = (container: HTMLElement) =>
    [...container.querySelectorAll(TARGET)].map((button) => button.getAttribute("aria-label"));

  it("moves left to right whatever the row order, top to bottom on one x", async () => {
    const onDatapointClick = vi.fn();
    const rows = [
      { weight: 30, mpg: 10 },
      { weight: 20, mpg: 15 },
      { weight: 10, mpg: 30 },
      { weight: 20, mpg: 25 },
    ];
    const { container } = render(
      <ScatterChart
        animationDuration={0}
        data={rows}
        onDatapointClick={onDatapointClick}
        tooltip={false}
        xDataKey="weight"
      >
        <Scatter dataKey="mpg" name="Economy" />
      </ScatterChart>,
    );
    const first = container.querySelector<HTMLElement>(`${TARGET}[tabindex="0"]`);
    expect(first).toHaveAccessibleName("Economy, 10: 30");
    first?.focus();
    const press = (key: string) => fireEvent.keyDown(document.activeElement as Element, { key });
    for (const name of ["Economy, 20: 25", "Economy, 20: 15", "Economy, 30: 10"]) {
      press("ArrowRight");
      await waitFor(() => expect(document.activeElement).toHaveAccessibleName(name));
    }
    press("Home");
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName("Economy, 10: 30"));
    press("End");
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName("Economy, 30: 10"));
    fireEvent.click(document.activeElement as Element);
    // The payload keeps the row's own index and nothing of the layer's.
    const point = onDatapointClick.mock.calls[0]?.[0];
    expect(point).toMatchObject({ datum: rows[0], index: 0 });
    expect(point).not.toHaveProperty("order");
    expect(point).not.toHaveProperty("text");
  });

  it("mounts no keyboard layer above maxInteractiveDatapoints, and says so", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const draw = (max: number) =>
      render(
        <ScatterChart
          data={[
            { weight: 10, mpg: 30 },
            { weight: 20, mpg: 20 },
          ]}
          maxInteractiveDatapoints={max}
          onDatapointClick={() => {}}
          xDataKey="weight"
        >
          <Scatter dataKey="mpg" />
        </ScatterChart>,
      ).container;
    expect(draw(2).querySelectorAll(TARGET)).toHaveLength(2);
    expect(draw(1).querySelector('[data-slot="chart-datapoint-layer"]')).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("maxInteractiveDatapoints"));
    warn.mockRestore();
  });

  it("speaks and copies a category y, and keeps the series name", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      "navigator",
      Object.assign(Object.create(navigator), { clipboard: { writeText } }),
    );
    const rows = [
      { minutes: 12, team: "Core" },
      { minutes: 18, team: "Edge" },
    ];
    const draw = (onDatapointClick?: () => void) =>
      render(
        <ScatterChart
          copyValueOnActivate
          data={rows}
          onDatapointClick={onDatapointClick}
          xDataKey="minutes"
        >
          <Scatter dataKey="team" name="Team" yType="category" />
        </ScatterChart>,
      ).container;
    try {
      const container = draw();
      expect(names(container)).toEqual(["Team, 12: Core", "Team, 18: Edge"]);
      fireEvent.click(container.querySelector(TARGET) as Element);
      await waitFor(() => expect(writeText).toHaveBeenCalledWith("Core"));
      const onDatapointClick = vi.fn();
      fireEvent.click(draw(onDatapointClick).querySelector(TARGET) as Element);
      expect(onDatapointClick.mock.calls[0]?.[0]).toMatchObject({
        datum: rows[0],
        seriesKey: "team",
        seriesLabel: "Team",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("scatterTargetAt", () => {
  const target = (id: string, x: number, size = 24) =>
    ({ id, rect: { x: x - size / 2, y: 50 - size / 2, width: size, height: size } }) as never;
  const targets = new Map([
    ["a", [target("a0", 100), target("a1", 110)]],
    ["b", [target("b0", 300, 60)]],
  ]);
  it("takes the nearest point whose box holds the pointer, and nothing on empty plot", () => {
    expect(scatterTargetAt(targets, 103, 50)?.id).toBe("a0");
    expect(scatterTargetAt(targets, 108, 50)?.id).toBe("a1");
    expect(scatterTargetAt(targets, 325, 50)?.id).toBe("b0");
    expect(scatterTargetAt(targets, 200, 50)).toBeUndefined();
    expect(scatterTargetAt(targets, 100, 90)).toBeUndefined();
  });
});

describe("ScatterChart", () => {
  it("is exported as a function / forwardRef component", () => {
    expect(typeof ScatterChart).toBe("object"); // forwardRef returns an object
    expect(ScatterChart.displayName).toBe("ScatterChart");
  });

  it("mounts without throwing and attaches to the document", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    expect(container.firstChild).toBeInTheDocument();
  });

  it("applies a custom className to the container", () => {
    const { container } = render(
      <ScatterChart data={chartData} className="my-chart">
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    expect(container.firstChild).toHaveClass("my-chart");
  });

  it("forwards a ref to the container div", () => {
    let capturedRef: HTMLDivElement | null = null;
    render(
      <ScatterChart
        data={chartData}
        ref={(el) => {
          capturedRef = el;
        }}
      >
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    expect(capturedRef).toBeInstanceOf(HTMLDivElement);
  });

  it("adds role/aria-label/tabIndex when accessibleLabel is provided", () => {
    const { container } = render(
      <ScatterChart
        data={chartData}
        accessibleLabel="Sessions vs conversions scatter chart"
        accessibleDescription="Series: Sessions (390–510), Conversions (22–34)."
      >
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    const root = container.firstChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("figure");
    expect(root.getAttribute("aria-label")).toBe("Sessions vs conversions scatter chart");
    expect(root.getAttribute("tabindex")).toBe("0");
    const descSpan = root.querySelector("span.sr-only");
    expect(descSpan).toBeInTheDocument();
  });

  it("does NOT add role/aria-label when accessibleLabel is absent", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    const root = container.firstChild as HTMLElement;
    expect(root.getAttribute("role")).toBeNull();
    expect(root.getAttribute("aria-label")).toBeNull();
  });
});

describe("ScatterChart — non-Date xDataKey value (#352)", () => {
  it("does not throw when xDataKey values are not Date-coercible", () => {
    expect(() =>
      render(
        <ScatterChart data={nonDateXData} xDataKey="ch">
          <Scatter dataKey="value" />
        </ScatterChart>,
      ),
    ).not.toThrow();
  });

  it('does not throw with a mounted XAxis (default tickMode="domain") — a SECOND, independent #352 crash site', () => {
    // ScatterChart builds its xScale domain via `Math.min`/`Math.max` over
    // `.getTime()` (not the NaN-skipping `extent()` LineChart/AreaChart use),
    // so an all-invalid dataset poisons the WHOLE domain to NaN rather than
    // degrading to a finite [0, 0] range. `XAxis`'s default tickMode="domain"
    // then interpolates within that NaN domain in `buildDomainTicks`
    // (x-axis.tsx), which threw the SAME `RangeError: Invalid time value` —
    // reachable via the exact path `AutoChart`'s scatter branch always mounts
    // (it renders a default, unconfigured `<XAxis />`). Guarded independently
    // of the ScatterChartInner dateLabels memo above.
    expect(() =>
      render(
        <ScatterChart data={nonDateXData} xDataKey="ch">
          <Scatter dataKey="value" />
          <XAxis />
        </ScatterChart>,
      ),
    ).not.toThrow();
  });

  it("warns once (dev-only) instead of silently swallowing the invalid x value", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { rerender } = render(
        <ScatterChart data={nonDateXData} xDataKey="ch">
          <Scatter dataKey="value" />
        </ScatterChart>,
      );
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]?.[0]).toMatch(/xDataKey.*"ch"/);

      // Re-rendering (e.g. a parent re-render) must NOT warn again — "once" holds.
      rerender(
        <ScatterChart data={nonDateXData} xDataKey="ch">
          <Scatter dataKey="value" />
        </ScatterChart>,
      );
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("does NOT warn for valid Date-based x data (no regression on the common case)", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      render(
        <ScatterChart data={chartData}>
          <Scatter dataKey="sessions" />
        </ScatterChart>,
      );
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});

// RM-031: dropLines, labelExtremes, categorical jitter, highlightKey.
describe("Scatter — RM-031 dropLines / labelExtremes / jitter / highlightKey", () => {
  it("a plain numeric Scatter (no new props) renders through the SAME path as before — no new data-slots", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    // The advanced-feature overlays/markup introduced by this item must be
    // entirely absent when none of dropLines / labelExtremes / jitter /
    // highlightKey is set — the acceptance bar for "existing numeric scatter
    // stories unchanged".
    expect(container.querySelector('[data-slot="scatter-markers"]')).toBeNull();
    expect(container.querySelector('[data-slot="scatter-drop-lines"]')).toBeNull();
    expect(container.querySelector('[data-slot="scatter-highlights"]')).toBeNull();
    // #549: the default (animated) path now names each point like the
    // static path does — still through SeriesMarkers, no scatter-markers group.
    expect(container.querySelectorAll('[data-slot="scatter-point"]')).toHaveLength(
      chartData.length,
    );
  });

  it("the default animated point path (issue 549) carries data-slot=scatter-point + data-index, like the static path", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    const points = Array.from(container.querySelectorAll('[data-slot="scatter-point"]'));
    expect(points).toHaveLength(chartData.length);
    expect(points.map((p) => p.getAttribute("data-index"))).toEqual(
      chartData.map((_, i) => String(i)),
    );
  });

  it("dropLines='both' draws two hairlines per point, under the markers and excluded from hit-testing", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter animate={false} dataKey="sessions" dropLines="both" />
      </ScatterChart>,
    );
    const group = container.querySelector('[data-slot="scatter-drop-lines"]');
    expect(group).not.toBeNull();
    expect(group?.getAttribute("aria-hidden")).toBe("true");
    expect((group as HTMLElement).style.pointerEvents).toBe("none");
    // one "x" line + one "y" line per point
    expect(group?.querySelectorAll("line")).toHaveLength(chartData.length * 2);
  });

  it("dropLines is false (default) — no drop-line group at all", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter dataKey="sessions" />
      </ScatterChart>,
    );
    expect(container.querySelector('[data-slot="scatter-drop-lines"]')).toBeNull();
  });

  it("F8 recreation: labelExtremes labels ONLY the best and worst point; the other 10 fade to fadedOpacity", () => {
    const rows = [
      { date: new Date("2024-01-01"), name: "Editor", score: 92 },
      { date: new Date("2024-01-02"), name: "Hub", score: 11 },
      ...Array.from({ length: 10 }, (_, i) => ({
        date: new Date(2024, 1, i + 1),
        name: `Product ${i}`,
        score: 40 + i,
      })),
    ];

    const { container, getByText } = render(
      <ScatterChart data={rows}>
        <Scatter
          animate={false}
          dataKey="score"
          fadedOpacity={0.35}
          labelExtremes={{ by: "y", count: 1, labelKey: "name" }}
        />
      </ScatterChart>,
    );

    // Best and worst, and ONLY best and worst, are labeled.
    expect(getByText("Editor")).toBeInTheDocument();
    expect(getByText("Hub")).toBeInTheDocument();
    for (let i = 0; i < 10; i++) {
      expect(container.textContent).not.toContain(`Product ${i}`);
    }

    const points = Array.from(container.querySelectorAll('[data-slot="scatter-point"]'));
    expect(points).toHaveLength(rows.length);
    const faded = points.filter((p) => p.getAttribute("opacity") === "0.35");
    const full = points.filter((p) => p.getAttribute("opacity") === "1");
    expect(faded).toHaveLength(10);
    expect(full).toHaveLength(2);
  });

  it("jitter positions are IDENTICAL across independent renders (deterministic seededRnd)", () => {
    const rows = [
      { date: new Date("2024-01-01"), tier: "Free" },
      { date: new Date("2024-01-02"), tier: "Pro" },
      { date: new Date("2024-01-03"), tier: "Free" },
      { date: new Date("2024-01-04"), tier: "Enterprise" },
      { date: new Date("2024-01-05"), tier: "Pro" },
    ];

    const readTransforms = () => {
      const { container, unmount } = render(
        <ScatterChart data={rows}>
          <Scatter animate={false} dataKey="tier" jitter={0.4} yType="category" />
        </ScatterChart>,
      );
      const transforms = Array.from(
        container.querySelectorAll('[data-slot="scatter-point"] > g'),
      ).map((el) => el.getAttribute("transform"));
      unmount();
      return transforms;
    };

    const first = readTransforms();
    const second = readTransforms();
    expect(first).toHaveLength(rows.length);
    expect(first).toEqual(second);
  });

  it("jitter is ignored (no crash, numeric path) when yType is not 'category'", () => {
    expect(() =>
      render(
        <ScatterChart data={chartData}>
          <Scatter dataKey="sessions" jitter={0.4} />
        </ScatterChart>,
      ),
    ).not.toThrow();
  });

  it("highlightKey (string) rings only matching points — a shape channel, not color alone", () => {
    const rows = [
      { date: new Date("2024-01-01"), isHero: true, sessions: 100 },
      { date: new Date("2024-01-02"), isHero: false, sessions: 200 },
      { date: new Date("2024-01-03"), isHero: false, sessions: 300 },
    ];

    const { container } = render(
      <ScatterChart data={rows}>
        <Scatter animate={false} dataKey="sessions" highlightKey="isHero" />
      </ScatterChart>,
    );

    expect(container.querySelectorAll('[data-slot="peak-ring"]')).toHaveLength(1);
  });

  it("highlightKey (predicate function) rings the points the predicate matches", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter
          animate={false}
          dataKey="sessions"
          highlightKey={(d) => (d.sessions as number) > 450}
        />
      </ScatterChart>,
    );

    // Only the 510-session row clears the threshold.
    expect(container.querySelectorAll('[data-slot="peak-ring"]')).toHaveLength(1);
  });
});

// #252: the `<Grid horizontal />` family had no `<YAxis />` in any story, so a
// `dropLines` plumb line measured against a rule that carried no value, and
// `labelExtremes`' hero label had no collision check against those rules.
describe("Scatter — labelExtremes label placement avoids the top edge (#252)", () => {
  /** Reads the `translate(cx, cy)` transform `ScatterCustomMarkers` puts on each point's group. */
  function readMarkerCenter(container: HTMLElement, index: number): { cx: number; cy: number } {
    const group = container.querySelector(`[data-slot="scatter-point"][data-index="${index}"] > g`);
    const transform = group?.getAttribute("transform") ?? "";
    const match = /translate\(([-\d.]+),\s*([-\d.]+)\)/.exec(transform);
    expect(match).not.toBeNull();
    return { cx: Number(match?.[1]), cy: Number(match?.[2]) };
  }

  it("flips the label BELOW the point when the default (above) position would run off the plot's top edge", () => {
    // `labelExtremes` domain padding (`resolveDomain`) always sets the
    // y-domain top to `max * 1.1`, then `nice: true` rounds it — for this
    // `max` the niced top lands at `1100`, so the highest-scoring point sits
    // ~19px (of a 208px plot) below the top edge, exactly where the naive
    // `cy - radius - 8` placement runs out of room.
    const rows = [
      { date: new Date("2024-01-01"), name: "Hero", score: 1000 },
      { date: new Date("2024-01-02"), name: "Runner", score: 50 },
      { date: new Date("2024-01-03"), name: "Low", score: 5 },
    ];

    const { container } = render(
      <ScatterChart data={rows}>
        <Scatter
          animate={false}
          dataKey="score"
          labelExtremes={{ by: "y", count: 1, labelKey: "name" }}
          radius={6}
        />
      </ScatterChart>,
    );

    const { cy } = readMarkerCenter(container, 0);
    const heroLabel = within(container).getByText("Hero");
    const labelY = Number(heroLabel.getAttribute("y"));

    // Above the top edge is `cy - radius - 8` — below the point is `cy` plus
    // a positive offset. A flip is the ONLY way `labelY` ends up > `cy`.
    expect(labelY).toBeGreaterThan(cy);
  });

  it("keeps the label ABOVE the point when the default position has room (unchanged default)", () => {
    // A point comfortably clear of both the top edge and every gridline
    // (mid-plot, with a taller outlier elsewhere in the dataset providing
    // headroom) keeps today's placement — this item is a collision fix, not
    // a wholesale repositioning.
    const rows = [
      { date: new Date("2024-01-01"), name: "First", score: 45 },
      { date: new Date("2024-01-05"), name: "PeakOutlier", score: 1000 },
      { date: new Date("2024-01-10"), name: "Last", score: 45 },
    ];

    const { container } = render(
      <ScatterChart data={rows}>
        <Scatter
          animate={false}
          dataKey="score"
          labelExtremes={{ by: "x", count: 1, labelKey: "name" }}
          radius={6}
        />
      </ScatterChart>,
    );

    const { cy } = readMarkerCenter(container, 0);
    const label = within(container).getByText("First");
    const labelY = Number(label.getAttribute("y"));

    expect(labelY).toBeLessThan(cy);
  });
});

// #302: ScatterChart hard-coded `scaleTime`, so a genuinely numeric x
// (`weight`, `price`, …) rendered as an epoch date. `xScale="linear"` (and
// the automatic inference when every x value is already a `number`) fixes
// the LABEL only — point positions were already correct (a linear map over
// milliseconds is the same linear map over the numbers).
describe("ScatterChart — non-temporal (linear) x-scale (#302)", () => {
  const numericXData = [
    { weight: 1240, mpg: 41 },
    { weight: 1835, mpg: 34 },
    { weight: 2900, mpg: 22 },
  ];

  it('xScale="linear" renders the x tick labels as plain numbers, never a date', () => {
    const { container } = render(
      <ScatterChart data={numericXData} xDataKey="weight" xScale="linear">
        <Scatter dataKey="mpg" />
        <XAxis />
      </ScatterChart>,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("1240");
    expect(text).not.toMatch(/1970/);
  });

  it('infers "linear" when every x value is already a number, with no xScale prop set', () => {
    const { container } = render(
      <ScatterChart data={numericXData} xDataKey="weight">
        <Scatter dataKey="mpg" />
        <XAxis />
      </ScatterChart>,
    );
    expect(container.textContent ?? "").toContain("1240");
  });

  it("does NOT infer linear for a numeric-looking STRING x — today's Date-coercion behavior is unchanged", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const stringWeightData = numericXData.map((d) => ({ ...d, weight: String(d.weight) }));
      const { container } = render(
        <ScatterChart data={stringWeightData} xDataKey="weight">
          <Scatter dataKey="mpg" />
        </ScatterChart>,
      );
      // `new Date("1240")` parses (as a year) rather than raising the
      // Invalid Date fallback — unchanged from before #302, and NOT the
      // `fallbackXLabel` raw-number path `xScale="linear"` takes.
      expect(container.firstChild).toBeInTheDocument();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("point x POSITIONS are unaffected by xScale — only the label changes", () => {
    // `dropLines="x"` renders each point's x position as a literal `x1`/`x2`
    // attribute (`ScatterDropLines`), sidestepping the marker layer's
    // animate-vs-static timing to read the plotted position directly.
    const readDropLineXs = (xScale: "time" | "linear" | undefined) => {
      const { container, unmount } = render(
        <ScatterChart data={numericXData} xDataKey="weight" xScale={xScale}>
          <Scatter animate={false} dataKey="mpg" dropLines="x" />
        </ScatterChart>,
      );
      const xs = Array.from(
        container.querySelectorAll('[data-slot="scatter-drop-lines"] line'),
      ).map((el) => Number(el.getAttribute("x1")));
      unmount();
      return xs;
    };

    // A linear map over the raw numbers and a linear map over the SAME
    // numbers re-expressed as synthetic milliseconds (`xScale="time"`'s
    // `new Date(weight)` coercion) place points identically — #302's own
    // acceptance bar ("the fix must not move the marks, only relabel the
    // axis"). Both go through an intermediate synthetic-Date normalization
    // (see `x-scale-mode.ts`), so the two are equal up to floating-point
    // precision, not byte-for-byte.
    const linearXs = readDropLineXs("linear");
    const timeXs = readDropLineXs("time");
    expect(linearXs).toHaveLength(numericXData.length);
    linearXs.forEach((x, i) => {
      // Sub-pixel tolerance — both paths round-trip through a synthetic
      // Date's integer millisecond, so they agree to well under 1px, not to
      // the last IEEE-754 bit.
      expect(x).toBeCloseTo(timeXs[i] as number, 1);
    });
  });

  it("still paints calendar month labels with xScale unset and Date x data (date-ladder round, #478: exact ticks now d3-calendar-aligned, not byte-for-byte)", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter dataKey="sessions" />
        <XAxis />
      </ScatterChart>,
    );
    expect(container.textContent).toContain("Jan");
  });
});

describe("resolveExtremeLabelY (#252)", () => {
  const gridLineYs = [200, 163.6, 127.3, 90.9, 54.5, 18.2];
  const boxClears = (y: number) => gridLineYs.every((gridY) => gridY < y - 11 || gridY > y + 3);

  it("nudges a low point's label past the rule it would cross when below has no room", () => {
    const y = resolveExtremeLabelY({ cy: 180, radius: 6, gridLineYs, innerHeight: 200 });
    expect(boxClears(y)).toBe(true);
    expect(y).toBeLessThan(180);
  });

  it("keeps the default above placement when it is already clear", () => {
    expect(resolveExtremeLabelY({ cy: 120, radius: 6, gridLineYs, innerHeight: 200 })).toBe(106);
  });
});

// RM-115: sizeKey bubbles, colorBy / shapeBy columns, trend line, custom shapes.
describe("Scatter — RM-115 sizeKey / colorBy / shapeBy / trend", () => {
  const bubbleData = [
    { x: 1, y: 10, loaned: 25 },
    { x: 2, y: 20, loaned: 100 },
  ];

  // The FIRST <circle> under a marker's <g> is the filled inner shape
  // (`MarkerInnerShape`); the ring stroke circle that follows is `fill="none"`.
  const fillCircleOf = (markerGroup: Element) => markerGroup.querySelector("circle");

  it("scales bubble radius by sqrt(value / max) — a 4x value draws at 2x radius", () => {
    const { container } = render(
      <ScatterChart data={bubbleData} xDataKey="x" xScale="linear">
        <Scatter animate={false} dataKey="y" sizeKey="loaned" sizeRange={[0, 20]} />
      </ScatterChart>,
    );
    const points = container.querySelectorAll('[data-slot="scatter-point"]');
    expect(points).toHaveLength(2);
    const [smallCircle, largeCircle] = Array.from(points).map(
      (p) => fillCircleOf(p) as SVGCircleElement,
    );
    const smallR = Number(smallCircle?.getAttribute("r"));
    const largeR = Number(largeCircle?.getAttribute("r"));
    expect(largeR).toBeCloseTo(20, 5); // the larger value IS the domain max → draws at sizeRange[1]
    expect(largeR / smallR).toBeCloseTo(2, 5);
  });

  it("colorBy assigns a distinct fill per category, keeping the series fill for an unset row", () => {
    const data = [
      { x: 1, y: 1, region: "EU" },
      { x: 2, y: 2, region: "US" },
      { x: 3, y: 3, region: undefined },
    ];
    const { container } = render(
      <ScatterChart data={data} xDataKey="x" xScale="linear">
        <Scatter animate={false} dataKey="y" colorBy={{ key: "region" }} fill="var(--chart-2)" />
      </ScatterChart>,
    );
    const points = Array.from(container.querySelectorAll('[data-slot="scatter-point"]'));
    expect(points).toHaveLength(3);
    const fills = points.map((p) => fillCircleOf(p)?.getAttribute("fill"));
    expect(fills[0]).not.toBe(fills[1]);
    expect(fills[2]).toBe("var(--chart-2)"); // no `region` on this row → falls back to `fill`
    // With no `stroke` set, a point's ring is its own colour, never the series colour.
    for (const [i, point] of points.entries()) {
      const strokes = Array.from(point.querySelectorAll("[stroke]"))
        .map((el) => el.getAttribute("stroke"))
        .filter((value) => value && value !== "none" && !value.includes("background"));
      for (const stroke of strokes) expect(stroke).toBe(fills[i]);
    }
  });

  it("shapeBy assigns a distinct marker shape per category", () => {
    const data = [
      { x: 1, y: 1, kind: "a" },
      { x: 2, y: 2, kind: "b" },
    ];
    const { container } = render(
      <ScatterChart data={data} xDataKey="x" xScale="linear">
        <Scatter
          animate={false}
          dataKey="y"
          shapeBy={{ key: "kind", shapes: ["star", "hexagon"] }}
        />
      </ScatterChart>,
    );
    const points = Array.from(container.querySelectorAll('[data-slot="scatter-point"]'));
    // "star"/"hexagon" render a <polygon>, never the default <circle>.
    expect(points[0]?.querySelector("polygon")).not.toBeNull();
    expect(points[1]?.querySelector("polygon")).not.toBeNull();
    expect(points[0]?.querySelector("polygon")?.getAttribute("points")).not.toBe(
      points[1]?.querySelector("polygon")?.getAttribute("points"),
    );
  });

  it("trend draws a least-squares path and exposes r² / slope sign as data attributes", () => {
    // y = 2x + 1 exactly → r² = 1, "increasing".
    const linearData = [0, 1, 2, 3, 4].map((x) => ({ x, y: 2 * x + 1 }));
    const { container } = render(
      <ScatterChart data={linearData} xDataKey="x" xScale="linear">
        <Scatter animate={false} dataKey="y" trend="linear" />
      </ScatterChart>,
    );
    const trend = container.querySelector('[data-slot="scatter-trend-line"]');
    expect(trend).not.toBeNull();
    expect(trend).toHaveAttribute("aria-hidden", "true");
    expect(trend).toHaveAttribute("data-trend", "increasing");
    expect(Number(trend?.getAttribute("data-r2"))).toBeCloseTo(1, 2);
    expect(trend?.querySelector("line")).not.toBeNull();
  });

  it("renders no trend line for fewer than 2 usable points", () => {
    const { container } = render(
      <ScatterChart data={[{ x: 1, y: 1 }]} xDataKey="x" xScale="linear">
        <Scatter animate={false} dataKey="y" trend="linear" />
      </ScatterChart>,
    );
    expect(container.querySelector('[data-slot="scatter-trend-line"]')).toBeNull();
  });

  it("folds trend direction and r² into the auto summary (RM-115 × RM-110)", () => {
    // y = 2x + 1 exactly → r² = 1, "increasing" — same fixture as the
    // data-attribute test above, this time read through the accessible
    // description rather than `TrendLine`'s own `data-r2`/`data-trend`.
    const linearData = [0, 1, 2, 3, 4].map((x) => ({ x, y: 2 * x + 1 }));
    const { container } = render(
      <ScatterChart
        accessibleLabel="Revenue vs. spend"
        data={linearData}
        xDataKey="x"
        xScale="linear"
      >
        <Scatter animate={false} dataKey="y" trend="linear" />
      </ScatterChart>,
    );
    const figure = container.querySelector('[role="figure"]');
    const descId = figure?.getAttribute("aria-describedby");
    const description = container.querySelector(`#${descId}`)?.textContent;
    expect(description).toContain("trend increasing (r² 1.00)");
  });

  it("never appends trend facts to a caller-supplied accessibleDescription", () => {
    const linearData = [0, 1, 2, 3, 4].map((x) => ({ x, y: 2 * x + 1 }));
    const { container } = render(
      <ScatterChart
        accessibleDescription="Custom description, written by the caller."
        accessibleLabel="Revenue vs. spend"
        data={linearData}
        xDataKey="x"
        xScale="linear"
      >
        <Scatter animate={false} dataKey="y" trend="linear" />
      </ScatterChart>,
    );
    const figure = container.querySelector('[role="figure"]');
    const descId = figure?.getAttribute("aria-describedby");
    const description = container.querySelector(`#${descId}`)?.textContent;
    expect(description).toBe("Custom description, written by the caller.");
  });
});

describe("CustomShapes — RM-115 lines / paths in data space", () => {
  const data = [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ];

  it("draws a horizontal `y=` line spanning the full plot width", () => {
    const { container } = render(
      <ScatterChart data={data} xDataKey="x" xScale="linear">
        <CustomShapes shapes={[{ kind: "line", y: 5 }]} />
        <Scatter animate={false} dataKey="y" />
      </ScatterChart>,
    );
    const group = container.querySelector('[data-slot="scatter-custom-shapes"]');
    expect(group).toHaveAttribute("aria-hidden", "true");
    const line = group?.querySelector("line");
    expect(line).not.toBeNull();
    expect(line?.getAttribute("x1")).toBe("0");
    expect(Number(line?.getAttribute("x2"))).toBeGreaterThan(0);
    expect(line?.getAttribute("y1")).toBe(line?.getAttribute("y2"));
  });

  it("draws a vertical `x=` line and a multi-point path", () => {
    const { container } = render(
      <ScatterChart data={data} xDataKey="x" xScale="linear">
        <CustomShapes
          shapes={[
            { kind: "line", x: 5 },
            {
              kind: "path",
              points: [
                [0, 0],
                [5, 5],
                [10, 2],
              ],
            },
          ]}
        />
        <Scatter animate={false} dataKey="y" />
      </ScatterChart>,
    );
    const group = container.querySelector('[data-slot="scatter-custom-shapes"]');
    const lines = group?.querySelectorAll("line");
    expect(lines).toHaveLength(1);
    expect(lines?.[0]?.getAttribute("y1")).toBe("0");
    const polyline = group?.querySelector("polyline");
    expect(polyline?.getAttribute("points")?.split(" ")).toHaveLength(3);
  });

  it("draws a closed path as a filled polygon", () => {
    const { container } = render(
      <ScatterChart data={data} xDataKey="x" xScale="linear">
        <CustomShapes
          shapes={[
            {
              kind: "path",
              closed: true,
              points: [
                [0, 0],
                [10, 0],
                [10, 10],
              ],
            },
          ]}
        />
        <Scatter animate={false} dataKey="y" />
      </ScatterChart>,
    );
    const group = container.querySelector('[data-slot="scatter-custom-shapes"]');
    expect(group?.querySelector("polygon")).not.toBeNull();
    expect(group?.querySelector("polyline")).toBeNull();
  });
});

// RM-115 × RM-110 wave-1 integration: `sizeKey` becomes the default label
// `priority` when `labels` sets none of its own — the biggest bubbles keep
// their names first, and every dropped name stays reachable `sr-only`.
describe("Scatter — sizeKey defaults label priority (RM-115 × RM-110)", () => {
  // 40 points, `population` strictly increasing and unique (`(i + 1) * 997`)
  // so "highest priority" always names exactly one row: "P40".
  const bubbleLabelData = Array.from({ length: 40 }, (_, i) => ({
    id: `P${i + 1}`,
    x: i,
    y: 10 + ((i * 37) % 50),
    population: (i + 1) * 997,
  }));
  const highestPriorityLabel = "P40"; // the largest `population`

  function renderAtWidth(width: number, height = 320) {
    box.width = width;
    box.height = height;
    return render(
      <ScatterChart
        accessibleLabel="Bubble label priority fixture"
        data={bubbleLabelData}
        xDataKey="x"
        xScale="linear"
      >
        <Scatter
          dataKey="y"
          fill="var(--chart-1)"
          labels={{ key: "id", mode: "auto" }}
          sizeKey="population"
          sizeRange={[3, 20]}
        />
      </ScatterChart>,
    );
  }

  function paintedAndDropped(container: HTMLElement) {
    const painted = Array.from(container.querySelectorAll('[data-slot="scatter-point-label"]')).map(
      (el) => el.textContent,
    );
    const dropped = Number(
      container.querySelector('[data-slot="chart-labels-unpainted"]')?.getAttribute("data-count") ??
        0,
    );
    return { painted, dropped };
  }

  it("paints more labels as the plot widens — 380px < 600px < 900px — and accounts for every point at each width", () => {
    // Measured (jsdom's deterministic per-character text-width fallback,
    // `use-text-measurer.ts`): 12 painted / 28 sr-only at 380px, 20 / 20 at
    // 600px, 32 / 8 at 900px — real-browser widths differ slightly by font
    // metrics, but the width-driven monotonic ordering below is what the
    // budget formula (`AUTO_LABEL_AREA_PX`) guarantees regardless.
    const narrow = renderAtWidth(380);
    const { painted: paintedNarrow, dropped: droppedNarrow } = paintedAndDropped(narrow.container);
    expect(paintedNarrow.length + droppedNarrow).toBe(bubbleLabelData.length);
    narrow.unmount();

    const mid = renderAtWidth(600);
    const { painted: paintedMid, dropped: droppedMid } = paintedAndDropped(mid.container);
    expect(paintedMid.length + droppedMid).toBe(bubbleLabelData.length);
    mid.unmount();

    const wide = renderAtWidth(900);
    const { painted: paintedWide, dropped: droppedWide } = paintedAndDropped(wide.container);
    expect(paintedWide.length + droppedWide).toBe(bubbleLabelData.length);
    wide.unmount();

    expect(paintedNarrow.length).toBeLessThan(paintedMid.length);
    expect(paintedMid.length).toBeLessThan(paintedWide.length);
  });

  it("keeps the highest-population bubble's label painted at every width", () => {
    for (const width of [380, 600, 900]) {
      const { container, unmount } = renderAtWidth(width);
      const { painted } = paintedAndDropped(container);
      expect(painted).toContain(highestPriorityLabel);
      unmount();
    }
  });

  it("restates every dropped label sr-only, reachable even though the mark itself is aria-hidden", () => {
    const { container } = renderAtWidth(380);
    const { painted, dropped } = paintedAndDropped(container);
    expect(dropped).toBeGreaterThan(0); // 40 points into a 380px column WILL drop some
    const restated = container.querySelector('[data-slot="chart-labels-unpainted"]');
    expect(restated).toHaveClass("sr-only");
    const restatedNames = restated?.textContent?.split(", ") ?? [];
    expect(restatedNames).toHaveLength(dropped);
    // Every restated name is a real row's `id`, and none of them is also painted.
    const allIds = bubbleLabelData.map((d) => d.id);
    for (const name of restatedNames) {
      expect(allIds).toContain(name);
      expect(painted).not.toContain(name);
    }
  });
});

// Legend engine (RM-118): `legend` prop → `useContainerLegend`.
describe("ScatterChart legend (RM-118)", () => {
  it("an unset legend renders no legend, even with more than one series (R1 default)", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter animate={false} dataKey="sessions" />
        <Scatter animate={false} dataKey="conversions" />
      </ScatterChart>,
    );
    expect(container.querySelector('[data-slot="container-legend-root"]')).toBeNull();
  });

  it("legend={true} lists every series' dataKey, in data order, as plain rows (no toggle, R3)", () => {
    const { container } = render(
      <ScatterChart data={chartData} legend>
        <Scatter animate={false} dataKey="sessions" />
        <Scatter animate={false} dataKey="conversions" />
      </ScatterChart>,
    );
    expect(container.querySelector('[data-slot="container-legend-root"]')).not.toBeNull();
    const legend = container.querySelector(".legend-container");
    expect(legend?.textContent).toContain("sessions");
    expect(legend?.textContent).toContain("conversions");
    // No TOGGLE affordance in this family (R3) — no `aria-pressed` button.
    // #607: the rows ARE real `<button>`s now (keyboard path to the hover
    // highlight), just not toggles.
    expect(container.querySelectorAll(".legend-container button[aria-pressed]")).toHaveLength(0);
  });

  // RM-196 (ADR 0042 A.7): Scatter gains the `series` group's `name`. Unset,
  // the legend falls back to `dataKey` (the test above) — a given `name` must
  // both show up AND replace that fallback to prove it actually reaches the
  // legend, not merely compile.
  it("a given `name` labels the legend entry instead of the falling-back dataKey", () => {
    const { container } = render(
      <ScatterChart data={chartData} legend>
        <Scatter animate={false} dataKey="sessions" name="Sessions (weekly)" />
        <Scatter animate={false} dataKey="conversions" />
      </ScatterChart>,
    );
    const legend = container.querySelector(".legend-container");
    expect(legend?.textContent).toContain("Sessions (weekly)");
    expect(legend?.textContent).not.toMatch(/\bsessions\b/);
    expect(legend?.textContent).toContain("conversions");
  });

  it('an interactive: "toggle" request downgrades to hover — no aria-pressed buttons (no hide wiring)', () => {
    const { container } = render(
      <ScatterChart data={chartData} legend={{ interactive: "toggle" }}>
        <Scatter animate={false} dataKey="sessions" />
      </ScatterChart>,
    );
    expect(container.querySelector('[data-slot="container-legend-root"]')).not.toBeNull();
    expect(container.querySelectorAll(".legend-container button[aria-pressed]")).toHaveLength(0);
  });

  it("hovering or focusing a legend row sets data-hovered, uncontrolled", () => {
    const { container } = render(
      <ScatterChart data={chartData} legend>
        <Scatter animate={false} dataKey="sessions" />
        <Scatter animate={false} dataKey="conversions" />
      </ScatterChart>,
    );
    // #607: hover-only rows are real focusable `<button>`s, not `<div>`s.
    const rows = container.querySelectorAll(".legend-container > button");
    expect(rows).toHaveLength(2);

    fireEvent.mouseEnter(rows[1] as Element);
    expect(rows[1]).toHaveAttribute("data-hovered", "");
    expect(rows[0]).not.toHaveAttribute("data-hovered");

    fireEvent.mouseLeave(rows[1] as Element);
    expect(rows[1]).not.toHaveAttribute("data-hovered");

    fireEvent.focus(rows[0] as Element);
    expect(rows[0]).toHaveAttribute("data-hovered", "");
    fireEvent.blur(rows[0] as Element);
    expect(rows[0]).not.toHaveAttribute("data-hovered");
  });

  const colorByData = [
    { region: "EU", value: 10, x: 1 },
    { region: "US", value: 20, x: 2 },
    { region: "EU", value: 15, x: 3 },
    { region: "APAC", value: 30, x: 4 },
  ];

  it("a colorBy child's colour key replaces the per-series legend (R4, one key per chart)", () => {
    const { container } = render(
      <ScatterChart data={colorByData} legend xDataKey="x" xScale="linear">
        <Scatter animate={false} colorBy={{ key: "region" }} dataKey="value" />
      </ScatterChart>,
    );
    const legend = container.querySelector(".legend-container");
    expect(legend?.textContent).toContain("EU");
    expect(legend?.textContent).toContain("US");
    expect(legend?.textContent).toContain("APAC");
    // The plain per-series row ("value", the dataKey) does not ALSO show —
    // only the colour key (one key per chart, R4). #607: hover-only rows are
    // real focusable `<button>`s, not `<div>`s.
    const rows = container.querySelectorAll(".legend-container > button");
    expect(rows).toHaveLength(3);
  });

  it("without colorBy, the legend falls back to the plain per-series dataKey row", () => {
    const { container } = render(
      <ScatterChart data={colorByData} legend xDataKey="x" xScale="linear">
        <Scatter animate={false} dataKey="value" />
      </ScatterChart>,
    );
    const legend = container.querySelector(".legend-container");
    expect(legend?.textContent).toContain("value");
    // #607: hover-only rows are real focusable `<button>`s, not `<div>`s.
    const rows = container.querySelectorAll(".legend-container > button");
    expect(rows).toHaveLength(1);
  });

  // #610: matches BarChart's own `ChartLegendHoverProvider` seam — hovering a
  // legend row must dim every OTHER series' points, same as bar/line/area.
  it("hovering a legend item dims every other series' points via ChartLegendHoverProvider", () => {
    const { container } = render(
      <ScatterChart animationDuration={0} data={chartData} legend>
        <Scatter animate={false} dataKey="sessions" fill="var(--chart-1)" />
        <Scatter animate={false} dataKey="conversions" fill="var(--chart-2)" />
      </ScatterChart>,
    );
    // Each series' points sit inside `SeriesMarkers`' dim wrapper `<g
    // opacity=…>` — read it off the nearest hovered/dimmed marker's fill.
    const dimOpacity = (fill: string) =>
      container
        .querySelector(`circle[fill="${fill}"]`)
        ?.closest("g[opacity]")
        ?.getAttribute("opacity");
    expect(dimOpacity("var(--chart-1)")).toBe("1");
    expect(dimOpacity("var(--chart-2)")).toBe("1");

    // #607: hover-only rows are real focusable `<button>`s.
    const legendItems = container.querySelectorAll(".legend-container > button");
    expect(legendItems.length).toBeGreaterThanOrEqual(2);
    fireEvent.mouseEnter(legendItems[1] as Element);

    expect(dimOpacity("var(--chart-2)")).toBe("1");
    expect(dimOpacity("var(--chart-1)")).toBe("0.5");

    fireEvent.mouseLeave(legendItems[1] as Element);
    expect(dimOpacity("var(--chart-1)")).toBe("1");
  });
});

// RM-165: the value domain was always `[0, max * 1.1]`, so a negative y
// mapped below the plot's bottom edge and was clipped away.
describe("ScatterChart — value domain with negative y (RM-165)", () => {
  // The 288px measured box minus the default 40px top and bottom margins.
  const INNER_HEIGHT = 208;

  // An earlier suite re-renders at other sizes through the shared `box`.
  beforeEach(() => {
    box.width = 560;
    box.height = 288;
  });

  /**
   * Each point's `cy`, in data order: the `translate(cx, cy)` on the group
   * around each marker's filled inner circle (its ring is `fill="none"`).
   */
  function readCenterYs(container: HTMLElement, count: number): number[] {
    const markers = Array.from(container.querySelectorAll('circle[fill="var(--chart-1)"]'));
    expect(markers).toHaveLength(count);
    return markers.map((circle) => {
      const match = /translate\(([-\d.]+),\s*([-\d.]+)\)/.exec(
        circle.parentElement?.getAttribute("transform") ?? "",
      );
      expect(match).not.toBeNull();
      return Number(match?.[2]);
    });
  }

  it("draws a negative point below the zero line and inside the plot", () => {
    const rows = [
      { date: new Date(2024, 0, 1), delta: -40 },
      { date: new Date(2024, 0, 2), delta: 0 },
      { date: new Date(2024, 0, 3), delta: 60 },
    ];
    const { container } = render(
      <ScatterChart data={rows}>
        <Scatter animate={false} dataKey="delta" fill="var(--chart-1)" />
      </ScatterChart>,
    );
    const [negative, zero, positive] = readCenterYs(container, rows.length) as [
      number,
      number,
      number,
    ];
    expect(negative).toBeGreaterThan(zero);
    expect(zero).toBeGreaterThan(positive);
    for (const cy of [negative, zero, positive]) {
      expect(cy).toBeGreaterThanOrEqual(0);
      expect(cy).toBeLessThanOrEqual(INNER_HEIGHT);
    }
  });

  it("keeps an all-negative series inside the plot", () => {
    const rows = [
      { date: new Date(2024, 0, 1), delta: -80 },
      { date: new Date(2024, 0, 2), delta: -20 },
    ];
    const { container } = render(
      <ScatterChart data={rows}>
        <Scatter animate={false} dataKey="delta" fill="var(--chart-1)" />
      </ScatterChart>,
    );
    const [low, high] = readCenterYs(container, rows.length) as [number, number];
    expect(low).toBeGreaterThan(high);
    expect(low).toBeLessThanOrEqual(INNER_HEIGHT);
    expect(high).toBeGreaterThanOrEqual(0);
  });

  it("keeps today's zero-based `[0, max * 1.1]` domain for all-positive data", () => {
    const { container } = render(
      <ScatterChart data={chartData}>
        <Scatter animate={false} dataKey="sessions" fill="var(--chart-1)" />
      </ScatterChart>,
    );
    // The pre-RM-165 domain, niced exactly as `computeYDomainsByAxis` does.
    const [d0, d1] = niceYDomain([0, 510 * 1.1]);
    const expected = chartData.map(
      (row) => INNER_HEIGHT - ((row.sessions - d0) / (d1 - d0)) * INNER_HEIGHT,
    );
    const actual = readCenterYs(container, chartData.length);
    expect(actual).toHaveLength(expected.length);
    actual.forEach((cy, index) => expect(cy).toBeCloseTo(expected[index] as number, 6));
  });
});

describe("ScatterChart touch readout (shared pointer hook)", () => {
  beforeEach(() => {
    box.width = 560;
    box.height = 288;
  });

  const svgProto = SVGSVGElement.prototype as unknown as Record<string, unknown>;
  const originals = {
    getScreenCTM: Object.getOwnPropertyDescriptor(svgProto, "getScreenCTM"),
    createSVGPoint: Object.getOwnPropertyDescriptor(svgProto, "createSVGPoint"),
  };

  afterEach(() => {
    vi.restoreAllMocks();
    for (const [key, descriptor] of Object.entries(originals)) {
      if (descriptor) {
        Object.defineProperty(svgProto, key, descriptor);
      } else {
        delete svgProto[key];
      }
    }
  });

  /** Reads the chart's live hover state from inside its context. */
  const probe: { tooltip: TooltipData | null } = { tooltip: null };
  function HoverProbe() {
    probe.tooltip = useChartHover().tooltipData;
    return null;
  }

  function stubSvgGeometry() {
    // jsdom has no SVG geometry: an identity screen matrix maps client
    // coordinates straight to SVG user space.
    const point = { x: 0, y: 0 };
    Object.defineProperty(SVGSVGElement.prototype, "getScreenCTM", {
      configurable: true,
      value: () => ({ inverse: () => ({}) }),
    });
    Object.defineProperty(SVGSVGElement.prototype, "createSVGPoint", {
      configurable: true,
      value: () => ({ ...point, matrixTransform: () => ({ ...point }) }),
    });
    return point;
  }

  it("a tap shows the readout at once, never cancels the touch, follows new data and clears on touchcancel", async () => {
    const point = stubSvgGeometry();
    const phases: string[] = [];
    const renderChart = (rows: typeof chartData) => (
      <ScatterChart
        animationDuration={0}
        data={rows}
        onPhaseChange={(phase) => phases.push(phase)}
        tooltip={false}
      >
        <Scatter dataKey="sessions" />
        <HoverProbe />
      </ScatterChart>
    );
    const { container, rerender } = render(renderChart(chartData));
    await waitFor(() => expect(phases.at(-1)).toBe("ready"));

    const plot = container.querySelector("svg > g") as SVGGElement;
    expect(plot).not.toBeNull();
    const preventDefault = vi.spyOn(Event.prototype, "preventDefault");

    // Just inside the plot's left edge: the first row is the nearest.
    point.x = 60;
    point.y = 100;
    fireEvent.touchStart(plot, { touches: [{ clientX: 60, clientY: 100 }] });
    // No timer or animation frame has run: the readout is committed synchronously.
    expect(probe.tooltip?.point).toBe(chartData[0]);
    expect(preventDefault).toHaveBeenCalledTimes(0);

    // New data under the resting touch: the readout re-anchors on the new row.
    const updated = chartData.map((row) => ({ ...row, sessions: row.sessions + 100 }));
    rerender(renderChart(updated));
    expect(probe.tooltip?.point).toBe(updated[0]);

    // A scroll that takes over the touch cancels it; the readout clears.
    fireEvent.touchCancel(plot);
    expect(probe.tooltip).toBeNull();
  });
});
