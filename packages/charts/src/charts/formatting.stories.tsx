/**
 * The format engine (RM-109): `ChartValueFormat`'s object-spec form, `YAxis`
 * `unit`/`unitOn`, and the `XAxis` date-format ladder across a short and a
 * long time span. See `date-format.ts` and `value-format.ts` for the
 * underlying pure functions this wires into components. `GermanLocale`
 * (RM-187) shows charts following a de-DE `LocaleProvider`.
 *
 * A bare chart has no name and no Tab stop, so each story adds them (#517):
 * `accessibleLabel` + `accessibleDescription` name the figure and its value
 * range, `copyValueOnActivate` puts every datapoint in the keyboard path, and
 * `datapointLabel` speaks the value in the format the axis prints. The daily
 * ten-year series has too many points for that; a `ChartFrame` table holds them.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { curveNatural } from "@visx/curve";
import { LocaleProvider, MetricCard, type Messages } from "@elabs-ai/components-ui";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ChartFrame } from "../chart-frame/chart-frame";
import type { ChartDatapointLabel } from "./chart-datapoint";
import { ChartTooltip } from "./tooltip";
import { Bar } from "./bar";
import { BarChart } from "./bar-chart";
import { BarXAxis } from "./bar-x-axis";
import { ChartLegend } from "./chart-legend";
import { Grid } from "./grid";
import { HeatmapChart } from "./heatmap/heatmap-chart";
import { Line } from "./line";
import { LineChart } from "./line-chart";
import { SankeyChart } from "./sankey/sankey-chart";
import { SankeyNode } from "./sankey/sankey-node";
import { SankeyThreadLinks } from "./sankey/sankey-threads";
import { WaterfallChart } from "./waterfall-chart";
import { XAxis } from "./x-axis";
import { YAxis } from "./y-axis";

const meta = {
  title: "Charts/Formatting",
  tags: ["autodocs"],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Presses Tab until `target` has focus: proof it is in the page's Tab order. */
async function tabTo(target: HTMLElement) {
  for (let i = 0; i < 20 && target.ownerDocument.activeElement !== target; i++) {
    await userEvent.tab();
  }
  await expect(target).toHaveFocus();
}

/**
 * Tab reaches the named chart, the next Tab its datapoints, and End the last
 * one. `lastPoint` matches that datapoint's spoken name; `tooltip`, when given,
 * the text a mouse user sees on the same point.
 */
async function expectKeyboardPath(
  canvasElement: HTMLElement,
  name: string,
  lastPoint: RegExp,
  tooltip?: string,
) {
  const figure = await within(canvasElement).findByRole("figure", { name });
  await waitFor(() => expect(figure.querySelector("button")).not.toBeNull());
  await tabTo(figure);
  await userEvent.tab();
  await expect(figure.querySelector("button")).toHaveFocus();
  await userEvent.keyboard("{End}");
  await waitFor(() => expect(figure.ownerDocument.activeElement).toHaveAccessibleName(lastPoint));
  await expect(figure).toContainElement(figure.ownerDocument.activeElement as HTMLElement);
  if (tooltip) {
    const box = () => figure.ownerDocument.querySelector('[data-slot="chart-tooltip-box"]');
    await waitFor(() => expect(box()).toHaveTextContent(tooltip), { timeout: 3000 });
  }
  (figure.ownerDocument.activeElement as HTMLElement).blur();
}

/** The "table" half of a framed chart: the toggle takes Tab and Enter, and the rows hold the values. */
async function expectTablePath(canvasElement: HTMLElement, lastValue: string) {
  const toggle = within(canvasElement).getByRole("button", { name: "Flip to table view" });
  await tabTo(toggle);
  await userEvent.keyboard("{Enter}");
  await waitFor(() =>
    expect(canvasElement.querySelector("tbody tr:last-child td:last-child")?.textContent).toBe(
      lastValue,
    ),
  );
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(canvasElement.querySelector("table")).toBeNull());
  toggle.blur();
}

const monthYear = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** "June 2024: $1,620,800" — the exact value, in the unit the axis prints. */
const revenueLabel: ChartDatapointLabel = ({ category, value }) =>
  `${monthYear.format(category as Date)}: ${dollars.format(value ?? 0)}`;

const revenueData = [
  { month: new Date(2024, 0, 1), revenue: 812_000 },
  { month: new Date(2024, 1, 1), revenue: 940_500 },
  { month: new Date(2024, 2, 1), revenue: 1_284_200 },
  { month: new Date(2024, 3, 1), revenue: 1_102_900 },
  { month: new Date(2024, 4, 1), revenue: 1_450_300 },
  { month: new Date(2024, 5, 1), revenue: 1_620_800 },
];

/**
 * `valueFormat` as an object spec instead of a preset string — always
 * abbreviated, one decimal, a literal `"$"` prefix. Compare `WithPresetFormat`
 * below: same axis, same data, only the format knob changed.
 */
export const ValueFormatObjectSpec: Story = {
  render: () => (
    <div className="h-72 w-full max-w-[560px]">
      <LineChart
        accessibleLabel="Revenue by month, abbreviated dollar axis"
        accessibleDescription="Six months, January to June 2024. Revenue runs from $812,000 to $1,620,800."
        aspectRatio={undefined}
        copyValueOnActivate
        data={revenueData}
        datapointLabel={revenueLabel}
        xDataKey="month"
      >
        <Grid horizontal />
        <Line curve={curveNatural} dataKey="revenue" stroke="var(--chart-1)" />
        <XAxis />
        <YAxis valueFormat={{ abbreviate: true, decimals: 1, prefix: "$" }} />
        <ChartTooltip />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const labels = (slot: "x-axis" | "y-axis") =>
      [...canvasElement.querySelectorAll(`[data-slot="${slot}"] span`)].map((n) => n.textContent);
    await waitFor(() => expect(labels("x-axis").length).toBeGreaterThan(0));
    await expectKeyboardPath(
      canvasElement,
      "Revenue by month, abbreviated dollar axis",
      /: \$1,620,800$/,
      "$1,620,800",
    );
    // A narrow chart hides its value axis and paints at most four x ticks.
    if (canvasElement.querySelector('[data-chart-breakpoint="narrow"]')) {
      expect(labels("x-axis").length).toBeLessThanOrEqual(4);
      return;
    }
    await waitFor(() => expect(labels("y-axis")).toEqual(["$0", "$500K", "$1M", "$1.5M"]));
  },
};

/** The `"compact"` preset string on the same axis/data, for comparison. */
export const WithPresetFormat: Story = {
  render: () => (
    <div className="h-72 w-full max-w-[560px]">
      <LineChart
        accessibleLabel="Revenue by month, currency axis"
        accessibleDescription="Six months, January to June 2024. Revenue runs from $812,000 to $1,620,800."
        aspectRatio={undefined}
        copyValueOnActivate
        data={revenueData}
        datapointLabel={revenueLabel}
        xDataKey="month"
      >
        <Grid horizontal />
        <Line curve={curveNatural} dataKey="revenue" stroke="var(--chart-1)" />
        <XAxis />
        <YAxis valueFormat="currency" />
        <ChartTooltip />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectKeyboardPath(
      canvasElement,
      "Revenue by month, currency axis",
      /: \$1,620,800$/,
      "$1,620,800",
    );
  },
};

const feesByRegion = [
  { region: "North", fees: 980.25 },
  { region: "South", fees: 1_234.5 },
  { region: "West", fees: 1_102 },
];

/**
 * A `BarChart` with no `ChartTooltip` and no `datapointLabel` of its own: the default
 * hover readout and the spoken names still print the value as the `YAxis` formats it,
 * to the cent, under the name of the `Bar`.
 */
export const BarAxisFormat: Story = {
  render: () => (
    <div className="h-72 w-full max-w-[560px]">
      <BarChart
        accessibleLabel="Fees by region, euro axis"
        accessibleDescription="Three regions. South has the highest fees, €1,234.50."
        copyValueOnActivate
        data={feesByRegion}
        plotHeight={260}
        xDataKey="region"
      >
        <Grid horizontal />
        <Bar dataKey="fees" name="Service fees" />
        <BarXAxis />
        <YAxis currency="EUR" valueFormat="currency" />
      </BarChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectKeyboardPath(
      canvasElement,
      "Fees by region, euro axis",
      /^Service fees, West: €1,102$/,
      "Service fees€1,102",
    );
  },
};

const distanceData = [
  { month: new Date(2024, 0, 1), distance: 120 },
  { month: new Date(2024, 1, 1), distance: 340 },
  { month: new Date(2024, 2, 1), distance: 210 },
  { month: new Date(2024, 3, 1), distance: 480 },
  { month: new Date(2024, 4, 1), distance: 390 },
  { month: new Date(2024, 5, 1), distance: 610 },
];

/** "June 2024: 610 km": the unit an axis paints once is in every spoken value. */
const distanceLabel: ChartDatapointLabel = ({ category, value }) =>
  `${monthYear.format(category as Date)}: ${value} km`;

/** `YAxis unit="km"` paints the unit on the LAST tick only (the default). */
export const AxisUnit: Story = {
  render: () => (
    <div className="h-72 w-full max-w-[560px]">
      <LineChart
        accessibleLabel="Distance by month, in kilometres"
        accessibleDescription="Six months, January to June 2024. Distance runs from 120 km to 610 km."
        aspectRatio={undefined}
        copyValueOnActivate
        data={distanceData}
        datapointLabel={distanceLabel}
        xDataKey="month"
      >
        <Grid horizontal />
        <Line curve={curveNatural} dataKey="distance" stroke="var(--chart-2)" />
        <XAxis />
        <YAxis unit="km" valueFormat="number" />
        <ChartTooltip />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectKeyboardPath(
      canvasElement,
      "Distance by month, in kilometres",
      /: 610 km$/,
      "610 km",
    );
  },
};

// 36 hourly points — the date ladder's "hour" rung.
const shortSpanData = Array.from({ length: 36 }, (_, i) => ({
  time: new Date(2024, 0, 1, i),
  temp: 12 + 6 * Math.sin(i / 4),
}));

const hourOfDay = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
});
const temperatureLabel: ChartDatapointLabel = ({ category, value }) =>
  `${hourOfDay.format(category as Date)}: ${(value ?? 0).toFixed(1)}`;

/**
 * A 36-hour series: the date ladder resolves to the "hour" rung on its own
 * (no `dateFormat` override) — ticks read a time of day, and the tick that
 * starts a day names the date (`Jan 2`), so the two midnights differ.
 * Fluid (`w-full`, no max-width) like `Charts/Axes`' `WidthDerivedTicks` —
 * resize the canvas to watch the tick count (and, on a longer span, the
 * ladder rung) track the plot's own pixel width, not the viewport.
 */
export const DateLadderShortSpan: Story = {
  render: () => (
    <div className="h-72 w-full">
      <LineChart
        accessibleLabel="Temperature by hour"
        accessibleDescription="36 hours from January 1, 2024. Temperature runs from 6.0 to 18.0."
        aspectRatio={undefined}
        copyValueOnActivate
        data={shortSpanData}
        datapointLabel={temperatureLabel}
        xDataKey="time"
      >
        <Grid horizontal />
        <Line curve={curveNatural} dataKey="temp" stroke="var(--chart-3)" />
        <XAxis />
        <YAxis valueFormat="number" />
        <ChartTooltip />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const labels = [...canvasElement.querySelectorAll('[data-slot="x-axis"] span')].map(
        (n) => n.textContent,
      );
      expect(labels).toEqual(expect.arrayContaining(["Jan 1", "12:00", "Jan 2"]));
      expect(labels).not.toContain("00:00");
    });
    await expectKeyboardPath(canvasElement, "Temperature by hour", /^Jan 2.*: \d+\.\d$/);
  },
};

// A real ten-year DAILY series, 2016-01-01 to 2025-12-31 (3,653 points, the
// Acceptance's own span — date-ladder round, #478). Local calendar-day
// constructors (`new Date(2016, 0, 1 + i)`), not ms-offset arithmetic off a
// single base Date — that would drift across DST transitions in a non-UTC
// timezone and land off local midnight on some days. Deterministic trend +
// seasonal wave (`Math.sin`, never `Math.random` — `charts-honesty`).
const longSpanData = Array.from({ length: 3653 }, (_, i) => ({
  date: new Date(2016, 0, 1 + i),
  users: 40_000 + i * 15 + 8_000 * Math.sin(i / 91.31),
}));

const longSpanUsers = longSpanData.map((row) => Math.round(row.users));
const longSpanSummary =
  "Daily figures, January 2016 to December 2025. Users run from " +
  `${Math.min(...longSpanUsers).toLocaleString("en-US")} to ` +
  `${Math.max(...longSpanUsers).toLocaleString("en-US")}.`;

/** The table view of the framed charts below: the same rows, readable on their own. */
const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const longSpanTable = longSpanData.map((row, i) => ({
  day: fullDate.format(row.date),
  users: longSpanUsers[i],
}));
const longSpanColumns = [
  { key: "day", header: "Day" },
  { key: "users", header: "Users" },
];
const lastLongSpanUsers = longSpanUsers.at(-1)?.toLocaleString("en-US") ?? "";

/**
 * A ten-year DAILY series, fluid width like `Charts/Axes`' `WidthDerivedTicks`
 * — resize the canvas to watch RM-108's width-derived tick target carry the
 * RM-109 date ladder with it. The year rung's abbreviation follows the
 * axis's own room, not the tick count: at 380 px `XAxis` is RM-107's `sm`
 * (narrow, `cramped`) density, so `dateFormatForSpan` abbreviates —
 * `’16 ’20 ’24`, a 2-year calendar step thinned to the four-tick cap; at 900 px there is
 * room to spell the year out — `2016 2017 … 2025`, a 1-year step. Every
 * label lands on a real calendar-year boundary (d3's own `.ticks()`, via
 * `buildDomainTicks`'s `preferCalendarAlignment`) — no duplicate or skipped
 * year within the step. The x axis itself stays visible at narrow — RM-107's
 * `sm` density drops the value axis and legend only, never the category axis.
 */
export const DateLadderLongSpan: Story = {
  render: () => (
    <ChartFrame
      chrome="tile"
      className="w-full"
      columns={longSpanColumns}
      data={longSpanTable}
      features={["table"]}
      plotHeight={{ base: { aspect: 2 }, narrow: { aspect: 1.25 } }}
      title="Daily users over ten years"
    >
      <LineChart
        accessibleDescription={longSpanSummary}
        accessibleLabel="Daily users over ten years"
        aspectRatio={undefined}
        data={longSpanData}
        xDataKey="date"
      >
        <Grid horizontal />
        <Line curve={curveNatural} dataKey="users" stroke="var(--chart-4)" />
        <XAxis />
        <YAxis valueFormat="compact" />
        <ChartTooltip />
      </LineChart>
    </ChartFrame>
  ),
  play: async ({ canvasElement }) => {
    const figure = await within(canvasElement).findByRole("figure", {
      name: "Daily users over ten years",
    });
    await expect(figure).toHaveAccessibleDescription(longSpanSummary);
    await tabTo(figure);
    await expectTablePath(canvasElement, lastLongSpanUsers);
  },
};

/**
 * A caller-supplied `dateFormat` preset pins one rung regardless of span —
 * here "month" on the same ten-year daily series `DateLadderLongSpan` shows
 * as "month", to demonstrate the override winning outright.
 */
export const DateFormatOverride: Story = {
  render: () => (
    <ChartFrame
      chrome="tile"
      className="w-full max-w-[560px]"
      columns={longSpanColumns}
      data={longSpanTable}
      features={["table"]}
      plotHeight={{ base: { aspect: 2 }, narrow: { aspect: 1.25 } }}
      title="Daily users over ten years"
    >
      <LineChart
        accessibleDescription={longSpanSummary}
        accessibleLabel="Daily users over ten years, month ticks"
        aspectRatio={undefined}
        data={longSpanData}
        xDataKey="date"
      >
        <Grid horizontal />
        <Line curve={curveNatural} dataKey="users" stroke="var(--chart-4)" />
        <XAxis dateFormat="month" />
        <YAxis valueFormat="compact" />
        <ChartTooltip />
      </LineChart>
    </ChartFrame>
  ),
  play: async ({ canvasElement }) => {
    const figure = await within(canvasElement).findByRole("figure", {
      name: "Daily users over ten years, month ticks",
    });
    await expect(figure).toHaveAccessibleDescription(longSpanSummary);
    await tabTo(figure);
    await expectTablePath(canvasElement, lastLongSpanUsers);
  },
};

const legendItems = [
  { color: "var(--chart-1)", label: "Direct", value: 812_400 },
  { color: "var(--chart-2)", label: "Referral", value: 128_900 },
  { color: "var(--chart-3)", label: "Organic", value: 402_100 },
];

/**
 * `ChartLegend`'s `valueFormat` resolves as a SET across every item (#250) —
 * with an object spec, every value shares the same abbreviate/decimals
 * decision instead of compacting independently.
 */
export const LegendObjectSpec: Story = {
  render: () => (
    <div className="w-full max-w-[280px]">
      <ChartLegend items={legendItems} valueFormat={{ abbreviate: true, decimals: 1 }} />
    </div>
  ),
};

/**
 * `MetricCard`'s `valueFormat` (`@elabs-ai/components-ui`) accepts the same
 * object-spec shape as the chart engine — a deliberate twin
 * (`packages/ui/src/lib/compact-number.ts`), since `ui` cannot import
 * `charts`.
 */
export const MetricCardObjectSpec: Story = {
  render: () => (
    <div className="w-full max-w-[280px]">
      <MetricCard
        label="Conversion rate"
        value={12.844}
        valueFormat={{ decimals: 1, sign: "always", suffix: "%" }}
      />
    </div>
  ),
};

/** The German words an app hands its `LocaleProvider`, keyed by the ui `charts.*` keys. */
const GERMAN_CHART_MESSAGES: Messages = {
  "charts.datapointLayer.label": "Datenpunkte",
  "charts.datapoint.copied": "Genauer Wert kopiert",
  "charts.heatmap.grid": "{rows} Zeilen × {columns} Spalten",
  "charts.heatmap.summary": "Heatmap, {grid}, Spitze {value} bei {where}.",
  "charts.heatmap.legendSteps": "Farbskala: {count} Stufen von {lo} bis {hi}.",
  "charts.heatmap.legendMissing": "keine Daten",
  "charts.heatmap.missing": {
    one: "{count} Zelle ohne Daten.",
    other: "{count} Zellen ohne Daten.",
  },
  "charts.sankey.threads": "Pfade",
  "charts.sankey.nodeValue": "{value} Sitzungen",
};

const sessionThreads = {
  nodes: [{ name: "Suche" }, { name: "Produktseite" }, { name: "Kasse" }],
  links: [{ source: 0, target: 1, value: 1234, path: ["Suche", "Produktseite", "Kasse"] }],
};

/**
 * Charts under `<LocaleProvider locale="de-DE" messages={…}>` (RM-187): every
 * number follows the provider's locale (`1.234`, `7,5`, `1.000`) and every
 * chart word the app supplies in `messages` replaces the English default. No
 * chart takes a prop for it.
 */
export const GermanLocale: Story = {
  render: () => (
    <LocaleProvider locale="de-DE" messages={GERMAN_CHART_MESSAGES}>
      <div className="flex w-full max-w-[560px] flex-col gap-8">
        <HeatmapChart
          copyValueOnActivate
          data={[
            { day: "Mo", hour: "09", count: 4 },
            { day: "Mo", hour: "10", count: 7.5 },
            { day: "Di", hour: "09", count: 2 },
          ]}
          valueKey="count"
          xDataKey="hour"
          yDataKey="day"
        />
        <div className="h-56 w-full">
          <SankeyChart
            accessibleDescription="Ein Pfad führt von der Suche über die Produktseite zur Kasse, mit 1.234 Besuchen."
            accessibleLabel="Sitzungen von der Suche bis zur Kasse"
            data={sessionThreads}
            mode="threads"
          >
            <SankeyThreadLinks />
            <SankeyNode />
          </SankeyChart>
        </div>
        <div className="h-64 w-full">
          <WaterfallChart
            accessibleDescription="Nach 120 an Erstattungen bleiben 880 netto."
            accessibleLabel="Vom Brutto- zum Nettoumsatz"
            copyValueOnActivate
            data={[
              { label: "Brutto", value: 1000, kind: "total" },
              { label: "Erstattungen", value: -120 },
              { label: "Netto", value: 880, kind: "total" },
            ]}
          />
        </div>
      </div>
    </LocaleProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // German words from `messages`, German decimals in the generated sentence.
    await canvas.findByRole("figure", {
      name: "Heatmap, 2 Zeilen × 2 Spalten, Spitze 7,5 bei Mo 10. 1 Zelle ohne Daten.",
    });
    await waitFor(() => {
      expect(canvasElement.textContent).toContain("Farbskala: 5 Stufen von 2 bis 7,5.");
      expect(canvasElement.textContent).toContain("keine Daten");
    });
    // German grouping in the Sankey node value and the Waterfall bar labels.
    await waitFor(() => expect(canvasElement.textContent).toContain("1.234 Sitzungen"));
    await waitFor(() => expect(canvasElement.textContent).toContain("1.000"));
    expect(canvasElement.textContent).not.toContain("1,234");
    expect(canvasElement.querySelector('[aria-label="Pfade"]')).not.toBeNull();
    // Each of the three charts is a named Tab stop with its values behind it.
    await expectKeyboardPath(
      canvasElement,
      "Heatmap, 2 Zeilen × 2 Spalten, Spitze 7,5 bei Mo 10. 1 Zelle ohne Daten.",
      /^Mo, 10: 7,5$/,
    );
    await expectKeyboardPath(
      canvasElement,
      "Sitzungen von der Suche bis zur Kasse",
      /^Suche › Produktseite › Kasse: 1\.234$/,
    );
    await expectKeyboardPath(canvasElement, "Vom Brutto- zum Nettoumsatz", /^Netto: 880$/);
  },
};
