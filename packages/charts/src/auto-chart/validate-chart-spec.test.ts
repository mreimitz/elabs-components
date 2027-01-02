/**
 * validate-chart-spec.test.ts
 *
 * Every `ChartType` builds from its own fixture spec and validates `ok`;
 * a "min violation" of that same fixture is rejected; `validateChartSpec`
 * never throws, on well-formed OR garbage input.
 */
import { describe, expect, it } from "vitest";
import {
  minSeriesFor,
  UNDER_MIN_SERIES_IS_WARNING_ONLY,
  validateChartSpec,
} from "./validate-chart-spec";
import type { ChartSpec, ChartType } from "./chart-spec";
import { CHART_TYPES } from "./infer-chart-type";

// ── One valid fixture per `ChartType` ──────────────────────────────────────
// Deliberately hand-built here (not imported from `auto-chart.stories.tsx`):
// this file stays a self-contained, minimal proof of what each spec type
// needs, not a mirror of the demo data.

const CHART_TYPE_FIXTURES: Record<ChartType, ChartSpec> = {
  line: {
    type: "line",
    data: [
      { month: "Jan", revenue: 100 },
      { month: "Feb", revenue: 120 },
    ],
    x: "month",
    series: ["revenue"],
  },
  area: {
    type: "area",
    data: [
      { month: "Jan", revenue: 100 },
      { month: "Feb", revenue: 120 },
    ],
    x: "month",
    series: ["revenue"],
  },
  bar: {
    type: "bar",
    data: [
      { region: "East", sales: 40 },
      { region: "West", sales: 55 },
    ],
    x: "region",
    series: ["sales"],
  },
  pie: {
    type: "pie",
    data: [
      { segment: "Direct", value: 40 },
      { segment: "Referral", value: 60 },
    ],
    x: "segment",
    series: ["value"],
  },
  scatter: {
    type: "scatter",
    data: [
      { weight: 10, height: 20 },
      { weight: 15, height: 28 },
    ],
    x: "weight",
    xType: "number",
    series: ["height"],
  },
  radar: {
    type: "radar",
    data: [
      { axis: "Speed", teamA: 80 },
      { axis: "Power", teamA: 60 },
    ],
    x: "axis",
    series: ["teamA"],
  },
  funnel: {
    type: "funnel",
    data: [
      { stage: "Visit", count: 1000 },
      { stage: "Signup", count: 400 },
    ],
    x: "stage",
    series: ["count"],
  },
  candlestick: {
    type: "candlestick",
    data: [
      { day: "Mon", open: 10, high: 12, low: 9, close: 11 },
      { day: "Tue", open: 11, high: 13, low: 10, close: 12 },
    ],
    x: "day",
    series: ["open", "high", "low", "close"],
  },
  heatmap: {
    type: "heatmap",
    data: [
      { day: "Mon", hour: "9am", visits: 3 },
      { day: "Mon", hour: "10am", visits: 5 },
      { day: "Tue", hour: "9am", visits: 2 },
    ],
    x: "day",
    series: ["visits"],
  },
  calendar: {
    type: "calendar",
    data: [
      { date: "2026-01-01", count: 1 },
      { date: "2026-01-02", count: 4 },
    ],
    x: "date",
    series: ["count"],
  },
  waterfall: {
    type: "waterfall",
    data: [
      { stage: "Start", value: 100 },
      { stage: "Gains", value: 20 },
    ],
    x: "stage",
    series: ["value"],
  },
  dumbbell: {
    type: "dumbbell",
    data: [
      { category: "Q1", before: 10, after: 18 },
      { category: "Q2", before: 12, after: 15 },
    ],
    x: "category",
    series: ["before", "after"],
  },
  unit: {
    type: "unit",
    data: [
      { segment: "Direct", value: 40 },
      { segment: "Referral", value: 60 },
    ],
    x: "segment",
    series: ["value"],
  },
  treemap: {
    type: "treemap",
    data: [],
    x: "name",
    series: [],
    hierarchy: {
      name: "root",
      children: [
        { name: "A", value: 40 },
        { name: "B", value: 60 },
      ],
    },
  },
  histogram: {
    type: "histogram",
    data: [{ latency: 12 }, { latency: 18 }, { latency: 9 }],
    x: "latency",
    series: ["latency"],
  },
  box: {
    type: "box",
    data: [
      { group: "A", value: 12 },
      { group: "A", value: 18 },
      { group: "B", value: 9 },
    ],
    x: "group",
    series: ["value"],
    group: "group",
  },
  strip: {
    type: "strip",
    data: [
      { group: "A", value: 12 },
      { group: "B", value: 9 },
    ],
    x: "group",
    series: ["value"],
    group: "group",
  },
  bump: {
    type: "bump",
    data: [
      { quarter: "Q1", team: "Falcons", rank: 1 },
      { quarter: "Q1", team: "Hawks", rank: 2 },
      { quarter: "Q2", team: "Falcons", rank: 2 },
    ],
    x: "quarter",
    series: ["rank"],
  },
  stream: {
    type: "stream",
    data: [
      { month: "Jan", a: 4, b: 6 },
      { month: "Feb", a: 5, b: 5 },
    ],
    x: "month",
    series: ["a", "b"],
  },
  "diverging-bar": {
    type: "diverging-bar",
    data: [
      { category: "A", change: 12 },
      { category: "B", change: -8 },
    ],
    x: "category",
    series: ["change"],
  },
  "dual-axis": {
    type: "dual-axis",
    data: [
      { month: "Jan", revenue: 100, growth: 4 },
      { month: "Feb", revenue: 120, growth: 6 },
    ],
    x: "month",
    series: [
      { key: "revenue", mark: "column" },
      { key: "growth", mark: "line", axis: "right" },
    ],
  },
  choropleth: {
    type: "choropleth",
    data: [
      { state: "CA", value: 40 },
      { state: "TX", value: 30 },
    ],
    x: "state",
    series: ["value"],
    geo: "us-states",
    match: { row: "state", feature: "postal" },
  },
  // Parallel coordinates — #681
  parallel: {
    type: "parallel",
    data: [
      { model: "A", price: 900, weight: 1.2, range: 14 },
      { model: "B", price: 1400, weight: 1.6, range: 18 },
    ],
    x: "model",
    series: ["price", "weight", "range"],
  },
};

const CHART_TYPE_LIST: readonly ChartType[] = CHART_TYPES;

describe("validateChartSpec — every ChartType", () => {
  it.each(CHART_TYPE_LIST)('"%s" fixture validates ok', (type) => {
    const result = validateChartSpec(CHART_TYPE_FIXTURES[type]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(CHART_TYPE_FIXTURES[type]);
    }
  });

  it("covers every ChartType union member (no type silently skipped)", () => {
    // Fails the moment a new ChartType ships without an entry above — the
    // TS `Record<ChartType, ChartSpec>` above already enforces this at
    // compile time; this is the runtime mirror so a `pnpm test` run (not
    // just `typecheck`) catches a mismatch too.
    expect(Object.keys(CHART_TYPE_FIXTURES).sort()).toEqual([...CHART_TYPES].sort());
  });
});

describe("validateChartSpec — a min violation is rejected, per type", () => {
  // `treemap` carries its nodes in `hierarchy`, not `series` (its fixture's
  // `series` is deliberately `[]`) — its own "missing hierarchy" min
  // violation is covered separately below.
  const seriesBearingTypes = CHART_TYPE_LIST.filter((type) => type !== "treemap");

  it.each(seriesBearingTypes)('"%s" fixture rejects an unknown series column', (type) => {
    const fixture = CHART_TYPE_FIXTURES[type];
    const broken: ChartSpec = {
      ...fixture,
      series: fixture.series.map((entry: ChartSpec["series"][number]) =>
        typeof entry === "string"
          ? `${entry}--does-not-exist`
          : { ...entry, key: `${entry.key}--does-not-exist` },
      ),
    };
    const result = validateChartSpec(broken);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.length).toBeGreaterThan(0);
    }
  });
});

describe("validateChartSpec — fewer series than the type needs is flagged", () => {
  // Only a type whose fixture is already AT its own derived minimum proves
  // anything by dropping one series — otherwise the fixture had slack and
  // still validates, which is not what this test is for. Excluded, each for
  // its own reason: `treemap` carries no series at all (hierarchy-based, its
  // own describe block above); `bump`/`dual-axis`/`choropleth` derive a
  // `minSeriesFor` of 0 today (no `role: "measure"` target); `stream`'s
  // fixture carries 2 series against a derived minimum of 1, so dropping one
  // still leaves a valid spec.
  const typesAtOwnMinimum = CHART_TYPE_LIST.filter((type) => {
    const fixture = CHART_TYPE_FIXTURES[type];
    const needed = minSeriesFor(type);
    return needed > 0 && fixture.series.length === needed;
  });

  it.each(typesAtOwnMinimum)('"%s" fixture with its last series dropped', (type) => {
    const fixture = CHART_TYPE_FIXTURES[type];
    const broken: ChartSpec = { ...fixture, series: fixture.series.slice(0, -1) };
    const result = validateChartSpec(broken);

    if (UNDER_MIN_SERIES_IS_WARNING_ONLY.has(type)) {
      // Still renders something real (a degenerate chart) today — a
      // warning, not a hard failure, so it must not fail a spec that
      // already renders.
      expect(result.ok).toBe(true);
      expect(
        result.issues.some((i) => i.code === "too-few-series" && i.severity === "warning"),
      ).toBe(true);
      return;
    }

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.length).toBeGreaterThan(0);
    }
  });

  it("covers every type this build derives a real minimum for, minus the acknowledged slack/zero cases", () => {
    expect(typesAtOwnMinimum.sort()).toEqual(
      CHART_TYPE_LIST.filter(
        (type) => !["treemap", "bump", "dual-axis", "choropleth", "stream"].includes(type),
      ).sort(),
    );
  });

  it("names today's only warning-only type", () => {
    expect([...UNDER_MIN_SERIES_IS_WARNING_ONLY].sort()).toEqual(["dumbbell"]);
  });
});

describe("validateChartSpec — family-specific rules", () => {
  it("rejects an invalid type", () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.line, type: "not-a-type" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("invalid-type");
    }
  });

  it("rejects a treemap spec missing hierarchy", () => {
    const { hierarchy: _hierarchy, ...withoutHierarchy } = CHART_TYPE_FIXTURES.treemap;
    const result = validateChartSpec(withoutHierarchy);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("missing-hierarchy");
    }
  });

  it("rejects a heatmap spec with only one categorical column", () => {
    const result = validateChartSpec({
      type: "heatmap",
      data: [
        { day: "Mon", visits: 3 },
        { day: "Tue", visits: 5 },
      ],
      x: "day",
      series: ["visits"],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("missing-column");
      expect(result.issues[0]?.path).toBe("y2");
    }
  });

  it("rejects a bump spec with only one categorical column", () => {
    const result = validateChartSpec({
      type: "bump",
      data: [
        { quarter: "Q1", rank: 1 },
        { quarter: "Q2", rank: 2 },
      ],
      x: "quarter",
      series: ["rank"],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("missing-column");
    }
  });

  it("does NOT require a second categorical column for calendar (excluded from the rule)", () => {
    const result = validateChartSpec(CHART_TYPE_FIXTURES.calendar);
    expect(result.ok).toBe(true);
  });

  it("rejects a candlestick spec missing an OHLC series", () => {
    const { series: _series, ...rest } = CHART_TYPE_FIXTURES.candlestick;
    const result = validateChartSpec({ ...rest, series: ["open", "high", "low"] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("missing-column");
      expect(result.issues[0]?.message).toMatch(/close/);
    }
  });

  it("rejects a distribution spec whose group names no real column", () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.box, group: "does-not-exist" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.path).toBe("group");
    }
  });

  it("rejects an invalid palette value", () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.treemap, palette: "rainbow" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("invalid-value");
    }
  });

  it("rejects a palette on a non-treemap type", () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.line, palette: "categorical" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("not-applicable");
    }
  });

  it("accepts a categorical palette on a treemap spec", () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.treemap, palette: "categorical" });
    expect(result.ok).toBe(true);
  });
});

describe("validateChartSpec — field applicability is a warning, never a fail", () => {
  it('warns, but still validates ok, when "group" is set on a non-distribution type', () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.bar, group: "region" });
    expect(result.ok).toBe(true);
    const warning = result.issues.find((i) => i.path === "group");
    expect(warning?.code).toBe("not-applicable");
    expect(warning?.severity).toBe("warning");
  });

  it('does not warn when "group" is set on a distribution type', () => {
    const result = validateChartSpec(CHART_TYPE_FIXTURES.box);
    expect(result.ok).toBe(true);
    expect(result.issues.find((i) => i.path === "group")).toBeUndefined();
  });

  it('warns, but still validates ok, when "y2" is set on a type that never reads it', () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.line, y2: "segment" });
    expect(result.ok).toBe(true);
    const warning = result.issues.find((i) => i.path === "y2");
    expect(warning?.code).toBe("not-applicable");
    expect(warning?.severity).toBe("warning");
  });

  it('does not warn when "y2" is set on a heatmap/bump/calendar spec', () => {
    // heatmap/bump: `y2` must still name a REAL second categorical column (a
    // separate, ERROR-level check, not this one) — "extra" would trip that
    // instead and never reach the applicability warning this test is for.
    // calendar carries no such required-column check, so "extra" is fine.
    const y2ByType = { heatmap: "hour", bump: "team", calendar: "extra" } as const;
    for (const type of ["heatmap", "bump", "calendar"] as const) {
      const result = validateChartSpec({ ...CHART_TYPE_FIXTURES[type], y2: y2ByType[type] });
      expect(
        result.issues.find((i) => i.path === "y2" && i.code === "not-applicable"),
      ).toBeUndefined();
    }
  });

  // The documented dumbbell `y2` form — one `series` entry (the "before"
  // value) plus `y2` (the "after" value), per `y2`'s own TSDoc in
  // `chart-spec.ts` — validates with zero issues: `y2` is a member of
  // `Y2_APPLICABLE_SPEC_TYPES` for dumbbell, so it draws no `not-applicable`
  // warning, and it counts toward the 2 measure series a dumbbell needs, so
  // it draws no `too-few-series` warning either.
  it('a documented dumbbell "series + y2" spec returns zero issues, not even a warning', () => {
    const result = validateChartSpec({
      type: "dumbbell",
      data: [
        { category: "Q1", "2024": 10, "2025": 18 },
        { category: "Q2", "2024": 12, "2025": 15 },
      ],
      x: "category",
      series: ["2024"],
      y2: "2025",
    });
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });
});

describe("validateChartSpec — version", () => {
  it("treats an absent version as ok, with no version issue", () => {
    const result = validateChartSpec(CHART_TYPE_FIXTURES.line);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.issues.find((i) => i.path === "version")).toBeUndefined();
    }
  });

  it("treats version 1 as ok, with no version issue", () => {
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.line, version: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.issues.find((i) => i.path === "version")).toBeUndefined();
    }
  });

  it("still validates an unrecognised version — a warning issue, not a failure", () => {
    // `version: 2` is deliberately out of the `1`-only union — `spec` is
    // `unknown`, the way an untrusted / future-built spec would arrive at
    // runtime, so this is not a type error to suppress.
    const result = validateChartSpec({ ...CHART_TYPE_FIXTURES.line, version: 2 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const versionIssue = result.issues.find((i) => i.path === "version");
      expect(versionIssue?.code).toBe("unsupported-version");
      expect(versionIssue?.severity).toBe("warning");
    }
  });
});

describe("validateChartSpec — never throws", () => {
  const garbageInputs: unknown[] = [
    null,
    undefined,
    42,
    "not a spec",
    [],
    {},
    { data: "not-an-array" },
    { data: [], series: "not-an-array" },
    { data: [], series: [], x: 42 },
    { data: [{}], series: [{}], x: "missing" },
    { data: [{ a: 1 }], series: [{ key: "" }], x: "a" },
    { type: "line", data: null, series: null, x: null },
    // A bare value standing in for a row — `isPlainRow` rejects it rather
    // than letting `key in row` throw on a number/string.
    { data: [1], series: ["a"], x: "a" },
    { data: ["abc"], series: ["a"], x: "a" },
    // A real row mixed with a bare value, exercised through the
    // distribution family's `group` check (`isPlainRow` guards that `some`
    // rather than letting the bare `7` throw on `"missing-col" in row`); the
    // real row still lacks `group`'s column, so this is still a rejected spec.
    {
      type: "histogram",
      data: [7, { a: 1 }],
      series: ["a"],
      x: "a",
      group: "missing-col",
    },
  ];

  it.each(garbageInputs)("does not throw on %j", (input) => {
    expect(() => validateChartSpec(input)).not.toThrow();
  });

  // A row whose column is a throwing getter, kept out of `garbageInputs`
  // itself — `it.each`'s own `%j` test-name formatting reads every property
  // to build the name, which would invoke (and re-throw from) the getter
  // before `validateChartSpec` ever ran. `key in row` never invokes it, but
  // `explainChartType`'s own value sampling does; the outer
  // `validateChartSpec` try/catch turns that throw into an issue, not a crash.
  it("does not throw when a row's column is a throwing getter", () => {
    const spec = {
      data: [
        Object.defineProperty({}, "a", {
          get: () => {
            throw new Error("boom");
          },
          enumerable: true,
        }),
      ],
      series: ["a"],
      x: "a",
    };
    expect(() => validateChartSpec(spec)).not.toThrow();
    expect(validateChartSpec(spec).ok).toBe(false);
  });

  it("accepts annotations with an id, without a warning (#673)", () => {
    const result = validateChartSpec({
      ...CHART_TYPE_FIXTURES.line,
      annotations: [{ id: "launch", kind: "line", y: 110, label: "Goal" }],
    });
    expect(result).toMatchObject({ ok: true, issues: [] });
  });

  it("reports ok:false for every one of them", () => {
    for (const input of garbageInputs) {
      expect(validateChartSpec(input).ok).toBe(false);
    }
  });
});

describe("validateChartSpec — series tones and refused colours (#675)", () => {
  const withSeries = (series: unknown) => ({ ...CHART_TYPE_FIXTURES.bar, series });

  it.each([
    "#ff0000",
    "red",
    "rgb(1, 2, 3)",
    "var(--primary)",
    "url(#x)",
    "",
    // The theme has series colours 1 to 12; any other number is a variable nobody defines.
    "var(--chart-0)",
    "var(--chart-13)",
    "var(--chart-99)",
  ])("reports the colour %j, naming the field", (color) => {
    const result = validateChartSpec(withSeries([{ key: "sales", color }]));
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      expect.objectContaining({ path: "series[0].color", code: "invalid-value" }),
    ]);
  });

  it("accepts a chart token and every named role", () => {
    for (let n = 1; n <= 12; n++) {
      const color = `var(--chart-${n})`;
      expect(validateChartSpec(withSeries([{ key: "sales", color }])).issues).toEqual([]);
    }
    for (const tone of ["series-1", "series-12", "positive", "negative", "neutral"]) {
      expect(validateChartSpec(withSeries([{ key: "sales", tone }])).issues).toEqual([]);
    }
  });

  it.each(["series-13", "crimson", 3, null])("refuses the tone %j", (tone) => {
    const result = validateChartSpec(withSeries([{ key: "sales", tone }]));
    expect(result.ok).toBe(false);
    expect(result.issues[0]).toMatchObject({ path: "series[0].tone", code: "invalid-value" });
  });
});

describe("validateChartSpec — highlight, bar labels and hatch (#674)", () => {
  const bar = CHART_TYPE_FIXTURES.bar;

  it("accepts a highlight that names what is there", () => {
    expect(
      validateChartSpec({ ...bar, highlight: { series: ["sales"], categories: ["West"] } }).issues,
    ).toEqual([]);
  });

  it.each([
    ["highlight", "West"],
    ["highlight.series", { series: "sales" }],
    ["highlight.categories", { categories: [{}] }],
  ])("refuses a malformed %s", (path, highlight) => {
    const result = validateChartSpec({ ...bar, highlight });
    expect(result.ok).toBe(false);
    expect(result.issues[0]).toMatchObject({ path, code: "wrong-type" });
  });

  it("warns, never fails, on a mark that is not in the data", () => {
    const result = validateChartSpec({
      ...bar,
      highlight: { series: ["ghost"], categories: ["Atlantis", "West"] },
    });
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({ path: "highlight.series[0]", severity: "warning" }),
      expect.objectContaining({ path: "highlight.categories[0]", severity: "warning" }),
    ]);
  });

  it("warns when the chart type ignores the field", () => {
    const pie = validateChartSpec({
      ...CHART_TYPE_FIXTURES.pie,
      highlight: { categories: ["Direct"] },
    });
    expect(pie.issues).toEqual([
      expect.objectContaining({ path: "highlight", code: "not-applicable", severity: "warning" }),
    ]);
    const line = validateChartSpec({
      ...CHART_TYPE_FIXTURES.line,
      highlight: { categories: ["Jan"] },
      series: [{ key: "revenue", fillStyle: "hatch" }],
    });
    expect(line.issues.map((i) => [i.path, i.code, i.severity])).toEqual([
      ["highlight.categories", "not-applicable", "warning"],
      ["series[0].fillStyle", "not-applicable", "warning"],
    ]);
  });

  it("refuses an unknown fillStyle", () => {
    const result = validateChartSpec({ ...bar, series: [{ key: "sales", fillStyle: "dots" }] });
    expect(result.issues[0]).toMatchObject({ path: "series[0].fillStyle", code: "invalid-value" });
  });
});

describe("validateChartSpec — mark fields that say nothing (#674, #675)", () => {
  const bar = CHART_TYPE_FIXTURES.bar;
  const pair = (won: object, lost: object, extra: object = {}) =>
    validateChartSpec({
      type: "bar",
      x: "region",
      data: [{ region: "North", won: 4, lost: 2 }],
      series: [
        { key: "won", tone: "positive", ...won },
        { key: "lost", tone: "negative", ...lost },
      ],
      ...extra,
    });

  it("warns about a key highlight does not have", () => {
    const result = validateChartSpec({ ...bar, highlight: { category: "West" } });
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        path: "highlight.category",
        code: "unknown-field",
        severity: "warning",
      }),
    ]);
  });

  it("warns when a gain and a loss end up with the same fill style", () => {
    expect(pair({}, {}).issues).toEqual([]);
    for (const result of [pair({ fillStyle: "hatch" }, {}), pair({}, { fillStyle: "solid" })]) {
      expect(result.ok).toBe(true);
      expect(result.issues).toEqual([
        expect.objectContaining({
          path: "series[1].fillStyle",
          code: "indistinct-tones",
          severity: "warning",
        }),
      ]);
    }
  });

  it("compares only the columns of a dual-axis chart: a line is no column", () => {
    const dual = { type: "dual-axis" };
    expect(pair({ mark: "column" }, { mark: "line" }, dual).issues).toEqual([]);
  });

  it("warns when shapeBy takes the point shape that tells a loss from a gain", () => {
    const scatter = { type: "scatter", shapeBy: { key: "region" } };
    expect(pair({}, {}, { type: "scatter" }).issues).toEqual([]);
    expect(pair({}, {}, scatter).issues).toEqual([
      expect.objectContaining({ path: "shapeBy", code: "indistinct-tones", severity: "warning" }),
    ]);
  });

  it("warns about a tone on a chart type that does not colour by series", () => {
    const pie = CHART_TYPE_FIXTURES.pie;
    const key = typeof pie.series[0] === "string" ? pie.series[0] : pie.series[0]?.key;
    expect(validateChartSpec({ ...pie, series: [{ key, tone: "negative" }] }).issues).toEqual([
      expect.objectContaining({ path: "series[0].tone", code: "not-applicable" }),
    ]);
  });
});

describe("validateChartSpec — view (#678)", () => {
  const bar = CHART_TYPE_FIXTURES.bar;
  const line = {
    type: "line",
    x: "on",
    series: ["v"],
    data: ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"].map((on, v) => ({ on, v })),
  };
  const time = (from: unknown, to: unknown) => ({ window: { kind: "time", from, to } });
  const rows = (start: unknown, end: unknown) => ({ window: { kind: "index", start, end } });
  const found = (spec: object, view: unknown) => {
    const result = validateChartSpec({ ...spec, view });
    return [result.ok, ...result.issues.map((i) => `${i.path} ${i.code}`)];
  };

  it("accepts a window and a highlight that fit", () => {
    expect(found(line, { ...time("2026-01-02", "2026-01-03"), highlight: {} })).toEqual([true]);
    // Partly outside is a window too: it is cut to the data.
    expect(found(line, time("2025-01-01", "2026-01-02T12:00:00Z"))).toEqual([true]);
    expect(found(line, rows(1, 3))).toEqual([true]);
    expect(found(bar, { ...rows(0, 2), highlight: { categories: ["West"] } })).toEqual([true]);
    expect(found(line, {})).toEqual([true]);
  });

  it.each([
    ["view wrong-type", "all"],
    ["view wrong-type", null],
    ["view.window wrong-type", { window: [0, 3] }],
    ["view.window.kind invalid-value", { window: { kind: "rows", start: 0, end: 3 } }],
    ["view.window.from invalid-value", time("soon", "2026-01-03")],
    ["view.window.from invalid-value", time("5", "2026-01-03")],
    ["view.window.to invalid-value", time("2026-01-02", "2026-02-30")],
    ["view.window.from invalid-value", time("2026-02-30T10:00:00Z", "2026-03-03")],
    ["view.window.to invalid-value", time("2026-01-02", undefined)],
    ["view.window.start invalid-value", rows("0", 3)],
    ["view.window.end invalid-value", rows(0, 2.5)],
    ["view.highlight wrong-type", { highlight: "v" }],
    ["view.highlight.series wrong-type", { highlight: { series: "v" } }],
  ])("refuses a malformed view: %s", (issue, view) => {
    expect(found(line, view)).toEqual([false, issue]);
  });

  it.each([
    ["view.window reversed", line, time("2026-01-03", "2026-01-02")],
    ["view.window empty", line, time("2026-01-02", "2026-01-02")],
    ["view.window empty", bar, rows(1, 1)],
    ["view.window outside-data", line, time("2030-01-01", "2031-01-01")],
    ["view.window outside-data", bar, rows(50, 60)],
    ["view.window.kind not-applicable", bar, time("2026-01-02", "2026-01-03")],
    ["view.window.kind not-applicable", { ...bar, type: "line" }, time("2026", "2027")],
    ["view.zoom unknown-field", line, { zoom: 2 }],
    ["view.window.step unknown-field", line, { window: { ...rows(0, 2).window, step: 1 } }],
    ["view.highlight.series[0] unknown-series", line, { highlight: { series: ["ghost"] } }],
    ["view.highlight.categories[0] unknown-category", bar, { highlight: { categories: ["X"] } }],
  ])("warns about a view that does not fit: %s", (issue, spec, view) => {
    expect(found(spec, view)).toEqual([true, issue]);
    const { severity } = validateChartSpec({ ...spec, view }).issues[0] ?? {};
    expect(severity).toBe("warning");
  });

  it("warns once on a chart type without a window, and on a highlight a type does not read", () => {
    const view = { ...rows(0, 2), highlight: { categories: ["Direct"] } };
    expect(found(CHART_TYPE_FIXTURES.pie, view)).toEqual([true, "view not-applicable"]);
    const tree = {
      type: "tree",
      idKey: "id",
      parentKey: "up",
      data: [{ id: "a" }, { id: "b", up: "a" }],
    };
    const { ok, issues } = validateChartSpec(tree);
    expect([ok, issues]).toEqual([true, []]);
    expect(found(tree, view)).toEqual([true, "view not-applicable"]);
    const dual = { ...line, type: "dual-axis", series: [{ key: "v", mark: "line" }] };
    expect(found(dual, { highlight: { series: ["v"] } })).toContain(
      "view.highlight not-applicable",
    );
  });

  it("reports the window and the highlight apart where a type reads only one (#679)", () => {
    const { heatmap, waterfall, pie } = CHART_TYPE_FIXTURES;
    const noWindow = "view.window not-applicable";
    expect(found(heatmap, { ...rows(0, 2) })).toEqual([true, noWindow]);
    expect(found(waterfall, { ...rows(0, 2), highlight: { series: ["x"] } })).toEqual([
      true,
      noWindow,
      "view.highlight.series not-applicable",
    ]);
    expect(found(waterfall, { highlight: { categories: ["Nowhere"] } })).toEqual([
      true,
      "view.highlight.categories[0] unknown-category",
    ]);
    const data = [
      { x: "a", v: 1, region: "N" },
      { x: "b", v: 2, region: "S" },
    ];
    const panels = { ...pie, data, x: "x", series: ["v"], facet: { by: "region" } };
    expect(found(panels, { highlight: { panels: ["N"] } })).toEqual([true]);
    expect(found(panels, { ...rows(0, 1), highlight: { panels: ["E"] } })).toEqual([
      true,
      noWindow,
      "view.highlight.panels[0] unknown-panel",
    ]);
    expect(found(bar, { highlight: { panels: ["N"] } })).toEqual([
      true,
      "view.highlight.panels not-applicable",
    ]);
  });

  it("measures a window of rows against the panels, not the whole table", () => {
    const data = ["N", "S"].flatMap((region) =>
      ["a", "b", "c"].map((name, v) => ({ name, v, region })),
    );
    const spec = { type: "bar", x: "name", series: ["v"], data, facet: { by: "region" } };
    expect(found(spec, rows(1, 3))).toEqual([true]);
    expect(found(spec, rows(4, 6))).toEqual([true, "view.window outside-data"]);
    expect(found({ ...spec, facet: undefined }, rows(4, 6))).toEqual([true]);
  });

  it("reads a day in the time zone of the chart (#676)", () => {
    const data = [5, 8, 11].map((hour) => ({
      on: new Date(Date.UTC(2026, 0, 2, hour)).toISOString(),
      v: hour,
    }));
    const spec = { ...line, data, dateFormat: { hour: "numeric", timeZone: "America/New_York" } };
    // 2 January starts at 05:00 UTC there, so the day before ends just before the data.
    expect(found(spec, time("2026-01-02", "2026-01-02"))).toEqual([true]);
    expect(found(spec, time("2026-01-01", "2026-01-01"))).toEqual([
      true,
      "view.window outside-data",
    ]);
    expect(found(spec, time("2026-01-02", "2026-01-03"))).toEqual([true]);
  });
});

describe("validateChartSpec — kindKey (#679)", () => {
  const bridge = {
    type: "waterfall",
    data: [
      { item: "Opening", amount: 100, role: "total" },
      { item: "Sales", amount: 40, role: "step" },
      { item: "Costs", amount: -30 },
    ],
    x: "item",
    series: ["amount"],
  };
  const found = (extra: object) =>
    validateChartSpec({ ...bridge, ...extra }).issues.map((i) => [i.path, i.code, i.severity]);

  it("accepts a column of kinds, with an empty cell for a step", () => {
    expect(found({ kindKey: "role" })).toEqual([]);
  });

  it("refuses a kindKey that is not a column name", () => {
    expect(found({ kindKey: 3 })).toEqual([["kindKey", "wrong-type", undefined]]);
  });

  it("warns about a column no row has, a kind nobody knows and another chart type", () => {
    expect(found({ kindKey: "ghost" })).toEqual([["kindKey", "unknown-column", "warning"]]);
    expect(found({ kindKey: "item" })).toEqual([["kindKey", "invalid-value", "warning"]]);
    expect(found({ type: "bar", kindKey: "role" })).toEqual([
      ["kindKey", "not-applicable", "warning"],
    ]);
  });
});

describe("validateChartSpec — highlight on rows, steps, cells and panels (#679)", () => {
  const found = (spec: object) =>
    validateChartSpec(spec).issues.map((i) => [i.path, i.code, i.severity]);
  const cells = {
    type: "heatmap",
    data: [
      { quarter: "Q1", region: "West", sales: 4 },
      { quarter: "Q2", region: "East", sales: 6 },
    ],
    x: "quarter",
    y2: "region",
    series: ["sales"],
  };

  it("reads categories on a waterfall and a dumbbell, and both lists on a heatmap", () => {
    const data = [{ step: "Price", a: 1, b: 2 }];
    const highlight = { categories: ["Price"] };
    expect(found({ type: "waterfall", data, x: "step", series: ["a"], highlight })).toEqual([]);
    expect(found({ type: "dumbbell", data, x: "step", series: ["a", "b"], highlight })).toEqual([]);
    expect(found({ ...cells, highlight: { categories: ["Q2"], rows: ["East"] } })).toEqual([]);
  });

  it("warns about a list the chart does not read and a name that is not there", () => {
    expect(found({ ...cells, highlight: { series: ["sales"], rows: ["North"] } })).toEqual([
      ["highlight.series", "not-applicable", "warning"],
      ["highlight.rows[0]", "unknown-category", "warning"],
    ]);
    expect(
      found({ ...cells, y2: undefined, type: "bar", highlight: { rows: ["East"], panels: ["x"] } }),
    ).toEqual([
      ["highlight.rows", "not-applicable", "warning"],
      ["highlight.panels", "not-applicable", "warning"],
    ]);
    expect(found({ ...cells, highlight: { rows: "East" } })).toEqual([
      ["highlight.rows", "wrong-type", undefined],
    ]);
  });

  it("checks panels against the facet, also on a type that reads nothing else", () => {
    const pie = { ...cells, y2: undefined, type: "pie", facet: { by: "region" } };
    expect(found({ ...pie, highlight: { panels: ["West"] } })).toEqual([]);
    expect(found({ ...pie, highlight: { panels: ["South"] } })).toEqual([
      ["highlight.panels[0]", "unknown-panel", "warning"],
    ]);
  });

  it("warns about a panel that is never drawn: the baseline, or one hidden at every width", () => {
    const pie = { ...cells, y2: undefined, type: "pie", highlight: { panels: ["West"] } };
    const unknown = [["highlight.panels[0]", "unknown-panel", "warning"]];
    expect(found({ ...pie, facet: { by: "region", baseline: { key: "West" } } })).toEqual(unknown);
    expect(found({ ...pie, facet: { by: "region", showAt: { West: false } } })).toEqual(unknown);
    const onPhones = { West: { base: true, narrow: false } };
    expect(found({ ...pie, facet: { by: "region", showAt: onPhones } })).toEqual([]);
  });
});

describe("validateChartSpec — waterfall and heatmap options (#679)", () => {
  const bridge = {
    type: "waterfall",
    data: [
      { item: "Total", amount: 100 },
      { item: "Costs", amount: -30 },
    ],
    x: "item",
    series: ["amount"],
  };
  const cells = {
    type: "heatmap",
    data: [
      { quarter: "Q1", region: "West", sales: 4 },
      { quarter: "Q2", region: "East", sales: 6 },
    ],
    x: "quarter",
    y2: "region",
    series: ["sales"],
  };
  const found = (spec: object) =>
    validateChartSpec(spec).issues.map((i) => [i.path, i.code, i.severity]);

  it("accepts every option on its own chart", () => {
    expect(
      found({
        ...bridge,
        stepTones: { increase: "positive", decrease: "negative", total: "series-3" },
        connectors: "thick",
        start: { label: "Opening" },
        end: { show: false },
        callouts: [{ label: "Total", note: "Before costs" }],
        labels: { steps: { totals: "all", differences: "percent" } },
      }),
    ).toEqual([]);
    expect(
      found({
        ...cells,
        xOrder: ["Q2", "Q1"],
        yOrder: ["West", "East"],
        labels: { values: { placement: "all" } },
      }),
    ).toEqual([]);
  });

  it.each([
    ["stepTones.decrease", "invalid-value", { stepTones: { decrease: "#ff0000" } }],
    ["stepTones.down", "unknown-field", { stepTones: { down: "negative" } }],
    ["stepTones", "wrong-type", { stepTones: "negative" }],
    ["connectors", "invalid-value", { connectors: "dotted" }],
    ["start", "wrong-type", { start: "Opening" }],
    ["end", "wrong-type", { end: { label: 3 } }],
    ["callouts", "wrong-type", { callouts: [{ label: "Costs" }] }],
    ["xOrder", "wrong-type", { xOrder: "Q1" }],
    ["labels.steps.totals", "invalid-value", { labels: { steps: { totals: "some" } } }],
    ["labels.steps.totals", "invalid-value", { labels: { steps: { placement: "inside" } } }],
  ])("refuses a malformed %s (%s)", (path, code, extra) => {
    expect(found({ ...bridge, ...extra })).toEqual([[path, code, undefined]]);
  });

  it("warns on a chart that ignores the option", () => {
    const options = {
      stepTones: { decrease: "negative" },
      connectors: false,
      start: {},
      end: {},
      callouts: [],
      labels: { steps: { totals: "all" } },
      xOrder: ["Total", "Costs"],
    };
    expect(found({ ...bridge, type: "bar", ...options })).toEqual(
      ["stepTones", "connectors", "start", "end", "callouts", "labels.steps", "xOrder"].map(
        (path) => [path, "not-applicable", "warning"],
      ),
    );
  });

  it("warns about a value an order leaves out, and labels a heatmap cannot place", () => {
    expect(found({ ...cells, yOrder: ["West"] })).toEqual([
      ["yOrder", "incomplete-order", "warning"],
    ]);
    expect(found({ ...cells, labels: { values: { placement: "peaks" } } })).toEqual([
      ["labels.values.placement", "not-applicable", "warning"],
    ]);
  });

  it("warns about a callout that is not drawn", () => {
    const callouts = [{ label: "Costs", note: "The main driver" }];
    expect(found({ ...bridge, callouts })).toEqual([]);
    expect(
      found({ ...bridge, callouts: [...callouts, { label: "Costs", note: "Twice" }] }),
    ).toEqual([["callouts[1].label", "not-applicable", "warning"]]);
    expect(found({ ...bridge, callouts, end: { show: false } })).toEqual([
      ["callouts[0].label", "unknown-category", "warning"],
    ]);
    expect(found({ ...bridge, callouts, orientation: "horizontal" })).toEqual([
      ["callouts", "not-applicable", "warning"],
    ]);
  });

  it("finds the hidden column behind a group subtotal", () => {
    const grouped = { groupBy: "part", end: { show: false }, highlight: { categories: ["Total"] } };
    const data = [
      { item: "Costs", amount: -30, part: "a" },
      { item: "Total", amount: 100, part: "b" },
    ];
    expect(found({ ...bridge, data, ...grouped })).toEqual([
      ["highlight.categories[0]", "unknown-category", "warning"],
    ]);
  });

  it("does not find a highlight on a column that is hidden", () => {
    expect(
      found({ ...bridge, start: { show: false }, highlight: { categories: ["Total"] } }),
    ).toEqual([["highlight.categories[0]", "unknown-category", "warning"]]);
  });
});

describe("facet (#482)", () => {
  const spec = {
    type: "bar",
    x: "quarter",
    series: ["sales"],
    data: [
      { quarter: "Q1", region: "West", sales: 10 },
      { quarter: "Q1", region: "East", sales: 7 },
    ],
  };
  const found = (extra: object) =>
    validateChartSpec({ ...spec, ...extra }).issues.map((i) => [i.path, i.code, i.severity]);

  it("accepts every field, well formed", () => {
    expect(
      found({
        facet: {
          by: "region",
          minPanelWidth: 180,
          reverse: true,
          syncHover: false,
          showAt: { West: { base: true, narrow: false }, East: true },
          panelTitle: { value: "deltaPercent", format: { style: "percent", decimals: 0 } },
        },
      }),
    ).toEqual([]);
  });

  it.each(["radar", "funnel", "waterfall"])("reports a facet that a %s ignores", (type) => {
    expect(found({ type, facet: { by: "region" } })).toContainEqual([
      "facet",
      "not-applicable",
      "warning",
    ]);
  });

  it("takes a facet on a scatter and a heatmap, and reports what they cannot do with it", () => {
    const facet = { by: "region", scales: { x: "independent" }, baseline: { key: "West" } };
    expect(found({ type: "scatter", facet: { by: "region" } })).toEqual([]);
    expect(found({ type: "scatter", facet }).map(([path]) => path)).toEqual(["facet.baseline"]);
    const heat = {
      type: "heatmap",
      x: "hour",
      series: ["visits"],
      data: ["West", "East"].flatMap((region) =>
        ["Mon", "Tue"].map((day, i) => ({ region, day, hour: `0${i}`, visits: i })),
      ),
    };
    expect(found({ ...heat, facet: { by: "region" } })).toEqual([]);
    expect(found({ ...heat, facet }).map(([path]) => path)).toEqual([
      "facet.baseline",
      "facet.scales.x",
    ]);
  });

  it("reports a dumbbell split by series, and takes one split by a column", () => {
    const dumbbell = { type: "dumbbell", series: ["sales"], y2: "sales" };
    expect(found({ ...dumbbell, facet: { by: { series: true } } })).toContainEqual([
      "facet",
      "not-applicable",
      "warning",
    ]);
    expect(found({ ...dumbbell, facet: { by: "region" } }).map(([path]) => path)).not.toContain(
      "facet",
    );
  });

  it.each([
    ["facet", "wrong-type", "region"],
    ["facet.by", "wrong-type", {}],
    ["facet.minPanelWidth", "invalid-value", { by: "region", minPanelWidth: 0 }],
    ["facet.reverse", "wrong-type", { by: "region", reverse: "yes" }],
    ["facet.syncHover", "wrong-type", { by: "region", syncHover: 1 }],
    ["facet.showAt", "wrong-type", { by: "region", showAt: { West: { narrow: false } } }],
    ["facet.panelTitle", "wrong-type", { by: "region", panelTitle: "delta" }],
    ["facet.panelTitle.value", "invalid-value", { by: "region", panelTitle: { value: "start" } }],
  ])("refuses a malformed %s (%s)", (path, code, facet) => {
    expect(found({ facet })).toEqual([[path, code, undefined]]);
  });

  it("warns about a panel or a column that is not there", () => {
    expect(found({ facet: { by: "region", showAt: { South: false } } })).toEqual([
      ["facet.showAt.South", "unknown-panel", "warning"],
    ]);
    expect(found({ facet: { by: "country" } })).toEqual([
      ["facet.by", "unknown-column", "warning"],
    ]);
  });
});

describe("validateChartSpec — fillBetween (#680)", () => {
  const line = {
    type: "line",
    x: "month",
    data: [
      { month: "Jan", sales: 5, plan: 9 },
      { month: "Feb", sales: 15, plan: 11 },
    ],
    series: ["sales", "plan"],
  };
  const check = (fillBetween: unknown, extra: object = {}) =>
    validateChartSpec({ ...line, fillBetween, ...extra });
  const seen = (result: ReturnType<typeof check>) =>
    result.issues.map((i) => [i.path, i.code, i.severity ?? "error"]);

  it("accepts a target value and a target series", () => {
    expect(check([{ series: "sales", to: -4, above: "series-2", label: "Budget" }]).issues).toEqual(
      [],
    );
    expect(check([{ series: "sales", to: { series: "plan" } }], { type: "area" }).issues).toEqual(
      [],
    );
  });

  it.each<[string, unknown, string]>([
    ["fillBetween", { series: "sales", to: 10 }, "wrong-type"],
    ["fillBetween[0]", ["sales"], "wrong-type"],
    ["fillBetween[0].series", [{ to: 10 }], "wrong-type"],
    ["fillBetween[0].to", [{ series: "sales" }], "invalid-value"],
    ["fillBetween[0].to", [{ series: "sales", to: "10" }], "invalid-value"],
    ["fillBetween[0].to", [{ series: "sales", to: Number.NaN }], "invalid-value"],
    ["fillBetween[0].to", [{ series: "sales", to: Number.POSITIVE_INFINITY }], "invalid-value"],
    ["fillBetween[0].to", [{ series: "sales", to: { series: 3 } }], "invalid-value"],
    ["fillBetween[0].to", [{ series: "sales", to: { series: "sales" } }], "invalid-value"],
    ["fillBetween[0].above", [{ series: "sales", to: 10, above: "#ff0000" }], "invalid-value"],
    ["fillBetween[0].below", [{ series: "sales", to: 10, below: "red" }], "invalid-value"],
    ["fillBetween[0].label", [{ series: "sales", to: 10, label: 4 }], "wrong-type"],
  ])("refuses a malformed %s (%j)", (path, fillBetween, code) => {
    const result = check(fillBetween);
    expect(result.ok).toBe(false);
    expect(seen(result)).toEqual([[path, code, "error"]]);
  });

  it("warns about an unknown series on either end", () => {
    const result = check([
      { series: "ghost", to: 10 },
      { series: "sales", to: { series: "phantom" } },
    ]);
    expect(result.ok).toBe(true);
    expect(seen(result)).toEqual([
      ["fillBetween[0].series", "unknown-series", "warning"],
      ["fillBetween[1].to", "unknown-series", "warning"],
    ]);
  });

  it.each<[string, object]>([
    ["a bar", { type: "bar" }],
    ["a stream", { type: "stream" }],
    ["a stacked area", { type: "area", stacked: true }],
  ])("warns that %s ignores it", (_name, extra) => {
    const result = check([{ series: "sales", to: 10 }], extra);
    expect(result.ok).toBe(true);
    expect(seen(result)).toEqual([["fillBetween", "not-applicable", "warning"]]);
  });

  it("warns about a target the value axis cannot show", () => {
    const log = check([{ series: "sales", to: 0 }], { axes: { y: { scale: "log" } } });
    expect(seen(log)).toEqual([["fillBetween[0].to", "not-applicable", "warning"]]);
    const pinned = check([{ series: "sales", to: 40 }], { axes: { y: { domain: [0, 20] } } });
    expect(seen(pinned)).toEqual([["fillBetween[0].to", "not-applicable", "warning"]]);
  });

  it("warns about a series that a moving average replaces", () => {
    const smoothed = { kind: "window", k: 3, replace: true };
    const both = [
      { series: "sales", to: 10 },
      { series: "plan", to: { series: "sales" } },
      { series: "plan", to: 10 },
    ];
    const replaced = [
      ["fillBetween[0].series", "not-applicable", "warning"],
      ["fillBetween[1].to", "not-applicable", "warning"],
    ];
    expect(seen(check(both, { analytics: [{ ...smoothed, of: "sales" }] }))).toEqual(replaced);
    // Without "of" the average reads the first series.
    expect(seen(check(both, { analytics: [smoothed] }))).toEqual(replaced);
    expect(seen(check(both, { analytics: [{ ...smoothed, replace: false }] }))).toEqual([]);
  });

  it("warns that a panel of one series has no second one to shade to", () => {
    const result = check([{ series: "sales", to: { series: "plan" } }], {
      facet: { by: { series: true } },
    });
    expect(seen(result)).toEqual([["fillBetween[0].to", "not-applicable", "warning"]]);
  });
});
