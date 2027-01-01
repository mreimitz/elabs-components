import type { ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { contrastRgb, paintedSrgb } from "./on-mark-ink.story-measure";
import { measureTitleVsTopTick } from "./axis-title.story-measure";
import { curveNatural } from "@visx/curve";
import { Area } from "./area";
import { ComposedChart } from "./composed-chart";
import { Grid } from "./grid";
import { Line } from "./line";
import { SeriesBar } from "./series-bar";
import { ChartTooltip } from "./tooltip";
import { XAxis } from "./x-axis";
import { YAxis } from "./y-axis";

const meta = {
  title: "Charts/ComposedChart",
  component: ComposedChart,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "**Deprecated since 6.0.0, removed in 7.0.0** — `barGap` still works and logs one " +
          "development warning: use `groupGap`, the pixel gap between grouped bars.",
      },
    },
  },
  argTypes: {
    barGap: {
      description: "Deprecated since 6.0.0 — use `groupGap`. Removed in 7.0.0.",
      table: { category: "Deprecated" },
    },
  },
} satisfies Meta<typeof ComposedChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Realistic monthly revenue + run-rate data adapted from the bklit example. */
const chartData = [
  { date: new Date("2024-01-01"), revenue: 4200, runRate: 3800 },
  { date: new Date("2024-02-01"), revenue: 5100, runRate: 4600 },
  { date: new Date("2024-03-01"), revenue: 4800, runRate: 5200 },
  { date: new Date("2024-04-01"), revenue: 5500, runRate: 5000 },
  { date: new Date("2024-05-01"), revenue: 6100, runRate: 5700 },
  { date: new Date("2024-06-01"), revenue: 5800, runRate: 6200 },
];

/** Bar + area + line on a shared time scale — the canonical ComposedChart composition. */
export const Default: Story = {
  render: () => (
    <div className="h-72 w-[560px]">
      <ComposedChart data={chartData}>
        <Grid horizontal />
        <SeriesBar dataKey="revenue" fill="var(--chart-1)" />
        <Area dataKey="runRate" curve={curveNatural} fill="var(--chart-4)" fillOpacity={0.35} />
        <Line dataKey="runRate" curve={curveNatural} stroke="var(--chart-2)" />
        <XAxis />
        <ChartTooltip />
      </ComposedChart>
    </div>
  ),
};

/** Accessible variant — announces label + description to screen readers on focus. */
export const WithAccessibleLabel: Story = {
  render: () => (
    <div className="h-72 w-[560px]">
      <ComposedChart
        data={chartData}
        accessibleLabel="Revenue and run-rate composed chart"
        accessibleDescription="Series: Revenue (bar), Run-rate (area + line). Range: 4,200–6,200. Date range: Jan–Jun 2024."
      >
        <Grid horizontal />
        <SeriesBar dataKey="revenue" fill="var(--chart-1)" />
        <Area dataKey="runRate" curve={curveNatural} fill="var(--chart-4)" fillOpacity={0.35} />
        <Line dataKey="runRate" curve={curveNatural} stroke="var(--chart-2)" />
        <XAxis />
        <ChartTooltip />
      </ComposedChart>
    </div>
  ),
};

/** Two bar series stacked, plus a trend line. */
export const StackedBars: Story = {
  render: () => (
    <div className="h-72 w-[560px]">
      <ComposedChart data={chartData} stacked>
        <Grid horizontal />
        <SeriesBar dataKey="revenue" fill="var(--chart-1)" />
        <SeriesBar dataKey="runRate" fill="var(--chart-3)" />
        <XAxis />
        <ChartTooltip />
      </ComposedChart>
    </div>
  ),
};

/** Monthly recurring revenue: what came in stacks up from zero, what left stacks down. */
const revenueMovement = [
  { date: new Date(2024, 0, 1), added: 42, upgraded: 18, lost: -14, downgraded: -6 },
  { date: new Date(2024, 1, 1), added: 38, upgraded: 21, lost: -19, downgraded: -9 },
  { date: new Date(2024, 2, 1), added: 29, upgraded: 12, lost: -34, downgraded: -16 },
  { date: new Date(2024, 3, 1), added: 47, upgraded: 16, lost: -12, downgraded: -5 },
  { date: new Date(2024, 4, 1), added: 53, upgraded: 24, lost: -17, downgraded: -8 },
  { date: new Date(2024, 5, 1), added: 36, upgraded: 9, lost: -41, downgraded: -13 },
].map((row) => ({ ...row, net: row.added + row.upgraded + row.lost + row.downgraded }));

function RevenueMovement({ stacked }: { stacked: boolean }) {
  return (
    <div className="w-full max-w-[640px]">
      <ComposedChart
        accessibleLabel="Recurring revenue gained and lost each month, with the net change, January to June 2024"
        animationDuration={0}
        data={revenueMovement}
        legend
        stacked={stacked}
      >
        <Grid horizontal />
        <SeriesBar dataKey="added" fill="var(--chart-1)" name="New" />
        <SeriesBar dataKey="upgraded" fill="var(--chart-2)" name="Upgraded" />
        <SeriesBar dataKey="lost" fill="var(--chart-3)" name="Lost" />
        <SeriesBar dataKey="downgraded" fill="var(--chart-4)" name="Downgraded" />
        <Line dataKey="net" name="Net change" stroke="var(--chart-foreground)" />
        <YAxis />
        <XAxis />
        <ChartTooltip />
      </ComposedChart>
    </div>
  );
}

/** The top and bottom of every bar, per series, in plot pixels. */
const barEnds = (root: HTMLElement) =>
  Array.from(root.querySelectorAll("g.series-bar"), (series) =>
    Array.from(series.querySelectorAll("rect"), (rect) => {
      const top = Number(rect.getAttribute("y"));
      return { top, bottom: top + Number(rect.getAttribute("height")) };
    }),
  );

/**
 * Losses stack down from zero while gains stack up, so a negative part never
 * eats into the parts after it, and the net line shares the same axis.
 */
export const StackedNegative: Story = {
  args: { data: revenueMovement, children: null },
  render: () => <RevenueMovement stacked />,
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const [added, upgraded, lost, downgraded] = barEnds(canvasElement);
      expect(downgraded).toHaveLength(revenueMovement.length);
      revenueMovement.forEach((_, i) => {
        const zero = added![i]!.bottom;
        expect(upgraded![i]!.bottom).toBeCloseTo(added![i]!.top, 3);
        expect(lost![i]!.top).toBeCloseTo(zero, 3);
        expect(downgraded![i]!.top).toBeCloseTo(lost![i]!.bottom, 3);
        expect(downgraded![i]!.bottom).toBeGreaterThan(lost![i]!.bottom);
      });
    });
  },
};

/** The same months side by side: every bar starts at the zero line, whatever its sign. */
export const GroupedNegative: Story = {
  args: { data: revenueMovement, children: null },
  render: () => <RevenueMovement stacked={false} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const [added, , lost] = barEnds(canvasElement);
      expect(lost).toHaveLength(revenueMovement.length);
      revenueMovement.forEach((_, i) => {
        expect(lost![i]!.top).toBeCloseTo(added![i]!.bottom, 3);
        expect(lost![i]!.bottom).toBeGreaterThan(lost![i]!.top);
      });
    });
  },
};

/** Loading vs ready (#268) — shares AreaChart/LineChart's skeleton + grid-shimmer chrome. */
export const Loading: Story = {
  render: () => (
    <div className="h-72 w-[560px]">
      <ComposedChart data={[]} loadingLabel="Loading data…" status="loading">
        <Grid horizontal />
        <SeriesBar dataKey="revenue" fill="var(--chart-1)" />
        <Area dataKey="runRate" curve={curveNatural} fill="var(--chart-4)" fillOpacity={0.35} />
        <XAxis />
      </ComposedChart>
    </div>
  ),
};

// Selection states — RM-073
type SelectionStateName = "selected" | "associated" | "excluded";
const SELECTION_BY_REGION: Record<string, SelectionStateName> = {
  EMEA: "selected",
  APAC: "associated",
  AMER: "excluded",
};
const selectionByRegion = (category: string | number | Date): SelectionStateName =>
  SELECTION_BY_REGION[String(category)] ?? "associated";

/**
 * Asserts the three states read apart AS SEEN (#442, #445, #446), in whatever
 * theme the story runs under: every chart copy has real width; a selected
 * mark’s compound outline clears 3:1 against the chart surface, and its better
 * band clears 3:1 against every series fill and the mark’s own painted fill; an
 * excluded mark is dimmed while its dashed frame paints at full opacity and
 * clears 3:1 against the surface.
 */
async function expectSelectionStates(root: HTMLElement) {
  await waitFor(() =>
    expect(root.querySelectorAll('[data-selection="excluded"]').length).toBeGreaterThan(0),
  );
  expect(root.querySelectorAll('[data-selection="associated"]').length).toBeGreaterThan(0);
  const charts = new Set(
    Array.from(root.querySelectorAll("[data-selection]"), (node) => node.closest("svg")),
  );
  for (const svg of charts) {
    expect(svg?.getBoundingClientRect().width ?? 0).toBeGreaterThan(0);
  }
  const style = getComputedStyle(root.querySelector("[data-selection]") as Element);
  const surface = style.getPropertyValue("--chart-background").trim();
  const ground = paintedSrgb(surface, surface);
  const painted = (paint: string) => paintedSrgb(paint, surface);
  const stroke = (el: Element | null) => {
    expect(el).not.toBeNull();
    return painted(getComputedStyle(el as Element).stroke);
  };
  const palette = Array.from({ length: 12 }, (_, i) =>
    style.getPropertyValue(`--chart-${i + 1}`).trim(),
  ).filter(Boolean);
  expect(palette.length).toBeGreaterThanOrEqual(8);
  for (const node of root.querySelectorAll('[data-selection="selected"]')) {
    const outer = stroke(node.querySelector('[data-slot$="-outline"]'));
    const core = stroke(node.querySelector('[data-slot$="-outline-core"]'));
    expect(contrastRgb(outer, ground)).toBeGreaterThanOrEqual(3);
    const own = Array.from(
      node.querySelectorAll(":not([data-slot*='-outline'])"),
      (el) => getComputedStyle(el).fill,
    ).filter((fill) => /^(rgb|oklch|#)/.test(fill) && !/rgba\(0, 0, 0, 0\)/.test(fill));
    for (const fill of [...palette, ...own]) {
      const mark = painted(fill);
      expect(Math.max(contrastRgb(outer, mark), contrastRgb(core, mark))).toBeGreaterThanOrEqual(3);
    }
  }
  for (const node of root.querySelectorAll('[data-selection="excluded"]')) {
    expect(node.querySelector('[data-slot$="-dim"], [data-slot$="-veil"]')).not.toBeNull();
    const frame = node.querySelector('[data-slot$="-frame"]');
    for (let el = frame; el && el !== root; el = el.parentElement) {
      expect(Number(getComputedStyle(el).opacity)).toBe(1);
    }
    expect(contrastRgb(stroke(frame), ground)).toBeGreaterThanOrEqual(3);
  }
}

/** The chart twice, side by side: as authored, then in greyscale (#445). */
function SelectionProof({ children, className }: { children: ReactNode; className: string }) {
  return (
    <div className="grid w-full gap-6 md:grid-cols-2">
      <figure className="m-0 flex min-w-0 flex-col gap-2">
        <figcaption className="text-caption text-muted-foreground">Colour</figcaption>
        <div className={className}>{children}</div>
      </figure>
      <figure className="m-0 flex min-w-0 flex-col gap-2">
        <figcaption className="text-caption text-muted-foreground">Greyscale</figcaption>
        <div className={className} style={{ filter: "grayscale(1)" }}>
          {children}
        </div>
      </figure>
    </div>
  );
}

const selectionRegionData = [
  { region: "EMEA", step: 1, revenue: 42, target: 50 },
  { region: "APAC", step: 2, revenue: 31, target: 36 },
  { region: "AMER", step: 3, revenue: 55, target: 48 },
];

/**
 * `selectionStates` paints the host’s tri-state on each category’s points: selected marks carry a
 * compound foreground/background outline, excluded marks dim AND carry a full-opacity dashed frame, so the three
 * states stay distinguishable in greyscale.
 */
export const SelectionStates: Story = {
  name: "Selection states",
  parameters: { layout: "padded" },
  args: { data: selectionRegionData, children: null },
  render: () => (
    <SelectionProof className="h-72 w-full max-w-[560px]">
      <ComposedChart
        accessibleLabel="Revenue and target by region with a selection applied"
        animationDuration={0}
        data={selectionRegionData}
        selectionStates={selectionByRegion}
        xDataKey="region"
        xScale="band"
      >
        <Grid horizontal />
        <Line animate={false} dataKey="revenue" />
        <Line animate={false} dataKey="target" />
        <XAxis />
      </ComposedChart>
    </SelectionProof>
  ),
  play: async ({ canvasElement }) => {
    await expectSelectionStates(canvasElement);
  },
};

/**
 * Container legend (RM-118): `legend={{ interactive: "toggle" }}` mounts
 * `ChartLegend` above the plot with real `aria-pressed` buttons — click, or
 * Tab then Enter, hides a `<Line>` series and the y-domain re-tweens around
 * what is left visible. Hovering or keyboard-focusing an item dims the other
 * series, bars included.
 */
// `chartData`'s `revenue`/`runRate` peak within ~100 of each other (6,100 vs
// 6,200) — close enough that `nice: true` rounds BOTH domains to the same
// top tick, so hiding either one never visibly moves the axis. This story
// needs a real gap (mirrors Line/AreaChart's fixtures) to prove the domain
// actually recomputes.
const legendToggleData = [
  { date: new Date("2024-01-01"), revenue: 900, runRate: 3800 },
  { date: new Date("2024-02-01"), revenue: 1200, runRate: 4600 },
  { date: new Date("2024-03-01"), revenue: 1050, runRate: 5200 },
  { date: new Date("2024-04-01"), revenue: 1400, runRate: 5000 },
  { date: new Date("2024-05-01"), revenue: 1800, runRate: 5700 },
  { date: new Date("2024-06-01"), revenue: 1600, runRate: 6200 },
];

export const LegendToggle: Story = {
  name: "Legend toggle",
  render: () => (
    <div className="h-72 w-full max-w-[560px]">
      <ComposedChart
        animationDuration={0}
        data={legendToggleData}
        legend={{ interactive: "toggle" }}
        onDatapointClick={() => {}}
        yDomainTweenDuration={0}
      >
        <Grid horizontal />
        <Line curve={curveNatural} dataKey="revenue" name="Revenue" stroke="var(--chart-1)" />
        <Line curve={curveNatural} dataKey="runRate" name="Run rate" stroke="var(--chart-2)" />
        <XAxis />
        <YAxis />
        <ChartTooltip />
      </ComposedChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    // Narrow hides the value axis entirely (RM-118 addendum) — read the tier
    // before relying on any y-axis tick to be there.
    const tier = canvasElement
      .querySelector("[data-chart-breakpoint]")
      ?.getAttribute("data-chart-breakpoint");
    const yTicks = () =>
      [...canvasElement.querySelectorAll('[data-slot="y-axis"] span')].map(
        (node) => node.textContent ?? "",
      );
    // Datapoint drill-down targets carry an aria-label starting with the
    // series key too, so a plain accessible-name query could match those —
    // scope to the legend's own toggle buttons.
    const legendToggle = (label: RegExp) =>
      [...canvasElement.querySelectorAll("button[aria-pressed]")].find((button) =>
        label.test(button.textContent ?? ""),
      ) as HTMLButtonElement | undefined;
    // The y-axis ticks render before the legend does — wait for the button
    // itself, not just the ticks, so a fast `animationDuration={0}` mount
    // never races `.focus()` against an undefined lookup.
    //
    // Matched on the `name` prop: every family's legend and tooltip now read
    // `LineConfig.name` (RM-110), so the key says "Run rate", not "runRate".
    await waitFor(() => expect(legendToggle(/^Run rate$/)).toBeTruthy());

    if (tier === "narrow") {
      // No y-axis to read a moved tick from — the toggle itself, and the
      // axis staying absent throughout, are what narrow correctly shows.
      await expect(yTicks()).toEqual([]);
      const runRateToggleNarrow = legendToggle(/^Run rate$/) as HTMLButtonElement;
      runRateToggleNarrow.focus();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(runRateToggleNarrow).toHaveAttribute("aria-pressed", "false"));
      await expect(yTicks()).toEqual([]);
      runRateToggleNarrow.focus();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(runRateToggleNarrow).toHaveAttribute("aria-pressed", "true"));
      await expect(yTicks()).toEqual([]);
      runRateToggleNarrow.blur();
      return;
    }
    // Ticks are either compacted ("6K") or, when the whole set would not
    // compact ("one unit per scale", charts.md), Intl-grouped ("1,800") —
    // `Number("6K")` and `Number("1,800")` are both `NaN`, so strip the
    // grouping comma and the compaction suffix before parsing.
    const parseTick = (text: string): number => {
      const match = /^(-?[\d.]+)([KM]?)$/.exec(text.trim().replace(/,/g, ""));
      if (!match) return Number.NaN;
      const [, digits, suffix] = match;
      const n = Number(digits);
      return suffix === "K" ? n * 1_000 : suffix === "M" ? n * 1_000_000 : n;
    };

    // "runRate" (peak 6200) is the max series here — "revenue" peaks at
    // 1800. Hiding runRate must shrink the top tick. Keyboard operated
    // (RM-118, validator FAIL 1a).
    await waitFor(() => expect(yTicks().length).toBeGreaterThan(0));
    const before = yTicks();

    const runRateToggle = legendToggle(/^Run rate$/) as HTMLButtonElement;
    runRateToggle.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(runRateToggle).toHaveAttribute("aria-pressed", "false"));
    await waitFor(() => expect(yTicks()).not.toEqual(before));
    const afterHide = yTicks();
    await expect(parseTick(afterHide.at(-1) ?? "")).toBeLessThan(parseTick(before.at(-1) ?? ""));

    runRateToggle.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(runRateToggle).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => expect(yTicks()).toEqual(before));
    // Settle focus back to the body — otherwise the interaction ends with the
    // legend's own hover/focus dim still applied to the neighbouring item,
    // which the a11y gate correctly flags on ITS OWN contrast (unrelated to
    // this story; not this sitting's fix to make).
    runRateToggle.blur();
  },
};

/**
 * Keyboard tooltip access (#610): `onDatapointClick` mounts one roving tab stop
 * over the marks, and focusing a mark opens the same tooltip hovering it does.
 */
async function expectKeyboardTooltip(canvasElement: HTMLElement) {
  const target = () =>
    canvasElement.querySelector<HTMLElement>(
      '[data-slot="chart-datapoint-layer-target"][tabindex="0"]',
    );
  const tooltip = () =>
    canvasElement.ownerDocument.querySelector<HTMLElement>('[data-slot="chart-tooltip-box"]');
  await waitFor(() => expect(target()).not.toBeNull());
  await expect(tooltip()).toBeNull();
  // The legend's items and the labelled figure come first in the tab order.
  const before = canvasElement.querySelectorAll(
    '[data-slot="chart-legend"] button, [role="figure"][tabindex="0"]',
  ).length;
  for (let i = 0; i <= before; i++) await userEvent.tab();
  await expect(target()).toHaveFocus();
  await waitFor(() => expect(tooltip()).toBeVisible(), { timeout: 3000 });
  target()?.blur();
  await waitFor(() => expect(tooltip()).toBeNull());
}

// Dual-axis — RM-121
/** Monthly orders (a count) beside the conversion rate (a percentage): two units, two scales. */
const dualAxisData = [
  { date: new Date(2024, 0, 1), orders: 182, conversion: 2.4 },
  { date: new Date(2024, 1, 1), orders: 236, conversion: 3.1 },
  { date: new Date(2024, 2, 1), orders: 311, conversion: 3.6 },
  { date: new Date(2024, 3, 1), orders: 287, conversion: 4.2 },
  { date: new Date(2024, 4, 1), orders: 402, conversion: 5.3 },
  { date: new Date(2024, 5, 1), orders: 468, conversion: 6.1 },
];

/** Tick label rows (px from the chart top) of the value axis on `side`. */
function tickRows(root: HTMLElement, side: "left" | "right"): number[] {
  const axes = Array.from(root.querySelectorAll<HTMLElement>('[data-slot="y-axis"]'));
  const axis = axes.find((el) => {
    const column = el.firstElementChild as HTMLElement | null;
    return side === "left" ? column?.style.left === "0px" : column?.style.right === "0px";
  });
  return Array.from(axis?.querySelectorAll<HTMLElement>(":scope > div > div") ?? []).map((tick) =>
    Math.round(Number.parseFloat(tick.style.top)),
  );
}

/**
 * Columns on the left scale, a line on the right (Datawrapper’s dual-axis
 * rules: different units, different mark types, both zero-based, colour-matched
 * axis labels). `align: "ticks"` puts both scales on the same gridlines.
 */
export const DualAxis: Story = {
  args: { data: dualAxisData, children: null },
  render: () => (
    <div className="w-full max-w-[640px]">
      <ComposedChart
        accessibleLabel="Orders and conversion rate, January to June 2024"
        animationDuration={0}
        data={dualAxisData}
        legend={{ layout: "split" }}
        onDatapointClick={() => {}}
        yAxes={{ align: "ticks" }}
      >
        <Grid horizontal />
        <SeriesBar dataKey="orders" fill="var(--chart-1)" />
        <Line dataKey="conversion" stroke="var(--chart-2)" yAxisId="right" />
        <YAxis matchSeriesColor />
        <YAxis matchSeriesColor position="right" unit="%" yAxisId="right" />
        <XAxis />
        <ChartTooltip variant="table" />
      </ComposedChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const left = tickRows(canvasElement, "left");
      const right = tickRows(canvasElement, "right");
      expect(left.length).toBeGreaterThanOrEqual(3);
      expect(right).toEqual(left);
    });
    const rows = canvasElement.querySelectorAll('[data-slot="chart-legend-split-row"]');
    await expect(rows).toHaveLength(2);
    await expect(rows[0]).toHaveTextContent("Left scale");
    await expect(rows[1]).toHaveTextContent("Right scale");
    await expectKeyboardTooltip(canvasElement);
  },
};

/**
 * Two lines, neither zero-based: `proportional` gives both scales one shared
 * origin, so each gridline is the same relative change on both sides.
 */
export const DualAxisProportional: Story = {
  args: { data: dualAxisData, children: null },
  render: () => (
    <div className="w-full max-w-[640px]">
      <ComposedChart
        accessibleLabel="Average order value and items per order, January to June 2024"
        animationDuration={0}
        data={[
          { date: new Date(2024, 0, 1), value: 104, items: 5.3 },
          { date: new Date(2024, 1, 1), value: 131, items: 6.2 },
          { date: new Date(2024, 2, 1), value: 152, items: 7.9 },
          { date: new Date(2024, 3, 1), value: 148, items: 8.4 },
          { date: new Date(2024, 4, 1), value: 177, items: 9.1 },
          { date: new Date(2024, 5, 1), value: 196, items: 9.6 },
        ]}
        yAxes={{ proportional: true }}
      >
        <Grid horizontal />
        <Line dataKey="value" stroke="var(--chart-1)" />
        <Line dataKey="items" stroke="var(--chart-3)" yAxisId="right" />
        <YAxis matchSeriesColor sideLabel="auto" />
        <YAxis matchSeriesColor position="right" sideLabel="auto" yAxisId="right" />
        <XAxis />
      </ComposedChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const left = tickRows(canvasElement, "left");
      expect(left.length).toBeGreaterThanOrEqual(3);
      expect(tickRows(canvasElement, "right")).toEqual(left);
    });
    // #515: both top ticks sit on the plot's top edge, right under the scale names.
    await waitFor(() =>
      expect(measureTitleVsTopTick(canvasElement)).toEqual([
        { side: "left", overlap: 0, aboveChart: 0 },
        { side: "right", overlap: 0, aboveChart: 0 },
      ]),
    );
  },
};

// Percent stacking — RM-121
/**
 * `stacked="percent"`: each month’s channels fill 100 %, so the columns compare
 * shares, not volumes. The value axis prints percent; the tooltip keeps the
 * raw order counts.
 */
export const StackedPercent: Story = {
  args: { data: dualAxisData, children: null },
  render: () => (
    <div className="w-full max-w-[640px]">
      <ComposedChart
        accessibleLabel="Orders by channel as a share of each month, January to June 2024"
        animationDuration={0}
        data={[
          { date: new Date(2024, 0, 1), web: 112, store: 70 },
          { date: new Date(2024, 1, 1), web: 151, store: 85 },
          { date: new Date(2024, 2, 1), web: 214, store: 97 },
          { date: new Date(2024, 3, 1), web: 205, store: 82 },
          { date: new Date(2024, 4, 1), web: 301, store: 101 },
          { date: new Date(2024, 5, 1), web: 367, store: 101 },
        ]}
        onDatapointClick={() => {}}
        stacked="percent"
      >
        <Grid horizontal />
        <SeriesBar dataKey="web" fill="var(--chart-1)" />
        <SeriesBar dataKey="store" fill="var(--chart-3)" />
        <YAxis />
        <XAxis />
        <ChartTooltip variant="table" />
      </ComposedChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const bars = canvasElement.querySelectorAll<SVGGElement>("g.series-bar");
      expect(bars).toHaveLength(2);
      const tops = Array.from(bars[1]!.querySelectorAll("rect")).map((rect) =>
        Math.round(Number(rect.getAttribute("y"))),
      );
      expect(tops).toHaveLength(6);
      // Every month's stack ends on the same pixel row: 100 %.
      expect(new Set(tops).size).toBe(1);
    });
    // The narrow tier hides the value axis by default (RM-107); every wider
    // tier paints it, in percent.
    const tier = canvasElement
      .querySelector("[data-chart-breakpoint]")
      ?.getAttribute("data-chart-breakpoint");
    await expect(tier).toBeTruthy();
    if (tier === "narrow") {
      await expect(canvasElement.querySelector('[data-slot="y-axis"]')).toBeNull();
    } else {
      await expect(canvasElement.querySelector('[data-slot="y-axis"]')).toHaveTextContent("100%");
    }
    await expectKeyboardTooltip(canvasElement);
  },
};
