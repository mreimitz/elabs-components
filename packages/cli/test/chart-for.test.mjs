import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { extractChartDataShapes } from "../lib/core.mjs";
import {
  deviceHints,
  matchBlocksFor,
  matchChartFor,
  queryRoles,
  renderChartForText,
} from "../lib/chart-for.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// ── the extractor (source → manifest) ────────────────────────────────────────

const HEATMAP_LIKE = `
/**
 * A container that closes two readings.
 *
 * @dataShape two categorical axes (weekday by hour, for example) with one numeric value per
 *   cell — ticket volume, event counts
 * @dataShape one measure per calendar day over several months
 * @avoidWhen more than about 10 columns of continuous data
 */
export const HeatmapChart = forwardRef(function HeatmapChart() {});

/** A tuning constant that lives in the same file. */
export const CALENDAR_ROWS = 7;
`;

test("extractChartDataShapes reads repeated @dataShape tags and folds continuation lines", () => {
  const got = extractChartDataShapes(HEATMAP_LIKE, "HeatmapChart");
  assert.deepEqual(got.dataShapes, [
    "two categorical axes (weekday by hour, for example) with one numeric value per cell — ticket volume, event counts",
    "one measure per calendar day over several months",
  ]);
  assert.equal(got.avoidWhen, "more than about 10 columns of continuous data");
});

test("extractChartDataShapes does NOT leak a container's tags onto a sibling export", () => {
  // The regression this guards: a whole-file scan handed `CALENDAR_ROWS` the
  // heatmap's data shapes, and it then surfaced as a `chart-for` candidate.
  assert.equal(extractChartDataShapes(HEATMAP_LIKE, "CALENDAR_ROWS"), null);
});

test("extractChartDataShapes ignores a docblock that is not adjacent to the declaration", () => {
  const src = `
/**
 * @dataShape somebody else's shape
 */
import { forwardRef } from "react";

export const Chart = forwardRef(function Chart() {});
`;
  assert.equal(extractChartDataShapes(src, "Chart"), null);
});

test("extractChartDataShapes returns null for an untagged component", () => {
  assert.equal(extractChartDataShapes("export const Plain = () => null;", "Plain"), null);
  assert.equal(extractChartDataShapes("", "Plain"), null);
});

// ── the ranking (manifest → candidates) ──────────────────────────────────────

const MANIFEST = {
  packages: {
    "@elabs-ai/components-charts": {
      intent: {
        HeatmapChart: {
          dataShapes: [
            "two categorical axes (weekday by hour, for example) with one numeric value per cell — ticket volume, event counts",
            "one measure per calendar day over several months",
          ],
          avoidWhen: "more than about 10 columns of continuous data",
        },
        UnitChart: {
          dataShapes: [
            "parts of a whole as discrete unit counts rather than a percentage",
            "one tally row per category, ticks summing to a total — ticket volume by weekday",
          ],
        },
        LineChart: { dataShapes: ["one or more measures over continuous time"] },
        Button: { purpose: "an authored intent row with no data shapes" },
      },
    },
  },
};

test("matchChartFor ranks by whole-token overlap, best-matching shape wins", () => {
  const got = matchChartFor(MANIFEST, "weekday by hour ticket volume");
  assert.deepEqual(
    got.map((c) => [c.name, c.score]),
    [
      ["HeatmapChart", 4],
      ["UnitChart", 3],
      // a ROLE point each for time ("hour") and measure ("volume") — no literal word
      // shared — plus 0.5: its shape names measure AND time (the general time series)
      ["LineChart", 2.5],
    ],
  );
  // the quoted reason is the container's OWN best-matching tag, not an average
  assert.match(got[0].matchedShape, /weekday by hour/);
  assert.match(got[1].matchedShape, /one tally row per category/);
  assert.equal(got[0].avoidWhen, "more than about 10 columns of continuous data");
  assert.equal(got[1].avoidWhen, null);
});

test("matchChartFor skips intent entries that declare no data shapes", () => {
  assert.equal(
    matchChartFor(MANIFEST, "authored intent row").some((c) => c.name === "Button"),
    false,
  );
});

test("matchChartFor returns nothing for a stopword-only query or a missing manifest", () => {
  assert.deepEqual(matchChartFor(MANIFEST, "the of and by"), []);
  assert.deepEqual(matchChartFor(null, "weekday by hour"), []);
});

test("matchChartFor honours its limit and breaks ties alphabetically", () => {
  assert.equal(matchChartFor(MANIFEST, "one measure over time", { limit: 1 }).length, 1);
  const tied = matchChartFor(
    {
      packages: {
        p: {
          intent: {
            Zeta: { dataShapes: ["rank over periods"] },
            Alpha: { dataShapes: ["rank over periods"] },
          },
        },
      },
    },
    "rank",
  );
  assert.deepEqual(
    tied.map((c) => c.name),
    ["Alpha", "Zeta"],
  );
});

test("renderChartForText names every candidate and says so when there are none", () => {
  const text = renderChartForText("weekday by hour", matchChartFor(MANIFEST, "weekday by hour"));
  assert.match(text, /1\. HeatmapChart/);
  assert.match(text, /avoid when:/);
  assert.match(renderChartForText("zzz", []), /no chart container declared a matching @dataShape/);
});

test("a DATA description reaches SHAPE vocabulary through roles (measure × time × category)", () => {
  assert.deepEqual(queryRoles("revenue by month by region").sort(), [
    "category",
    "geography",
    "measure",
    "time",
  ]);
  const manifest = JSON.parse(readFileSync(join(repoRoot, "brand-ui.manifest.json"), "utf8"));
  const got = matchChartFor(manifest, "revenue by month by region");
  assert.ok(got.length >= 3, "the selection rules need at least three candidates to compare");
  const names = got.map((c) => c.name);
  assert.ok(names.includes("LineChart"), names.join(","));
  // a map cannot show the month dimension — it must not lead
  assert.notEqual(names[0], "ChoroplethChart");
  assert.match(renderChartForText("revenue by month by region", got), /read as: /);
});

test("measure × time puts the general time-series chart first; specialists and other shapes keep their place", () => {
  const manifest = JSON.parse(readFileSync(join(repoRoot, "brand-ui.manifest.json"), "utf8"));
  const first = (q) => matchChartFor(manifest, q)[0]?.name;
  // Before the rule these led with a two-time-point dumbbell or a calendar heatmap.
  for (const q of [
    "revenue by month by region",
    "revenue by month",
    "monthly sales by product",
    "quarterly revenue by team",
  ])
    assert.equal(first(q), "LineChart", q);
  // Queries whose best answer is a specialist, or that have no time role, are untouched.
  assert.equal(first("ticket volume by weekday by hour"), "HeatmapChart");
  assert.equal(first("before and after revenue by team"), "DumbbellChart");
  assert.equal(first("sales by country"), "ChoroplethChart");
  assert.equal(first("market share by product"), "PieChart");
});

// ── the shipped manifest (the acceptance example, end to end) ────────────────

test("the committed manifest answers the chart-selection acceptance example", () => {
  const manifest = JSON.parse(readFileSync(join(repoRoot, "brand-ui.manifest.json"), "utf8"));
  const got = matchChartFor(manifest, "weekday by hour ticket volume");
  assert.ok(got.length >= 2, "at least two candidates");
  assert.equal(got[0].name, "HeatmapChart");
  assert.match(got[0].matchedShape, /mode="dot"/);
  assert.equal(got[1].name, "UnitChart");
  assert.match(got[1].matchedShape, /layout="rows"/);
});

test("HeatmapChart's candidate targets deep-equal the manifest's own targets, and binds: prints prop names (F04)", () => {
  const manifest = JSON.parse(readFileSync(join(repoRoot, "brand-ui.manifest.json"), "utf8"));
  const heatmap = manifest.packages["@elabs-ai/components-charts"].intent.HeatmapChart;
  const got = matchChartFor(manifest, "weekday by hour ticket volume");
  const candidate = got.find((c) => c.name === "HeatmapChart");
  assert.ok(candidate, "HeatmapChart did not rank for its own acceptance query");
  // Not mere presence — the candidate's targets are the SAME objects/values the manifest
  // declares, not ids-only or a re-derived shape a mutation could quietly drift from.
  assert.deepEqual(candidate.targets, heatmap.targets);

  const text = renderChartForText("weekday by hour ticket volume", got);
  // Pinned exact so a mutation that prints a target's `id` instead of its `label` (or drops
  // the prop name) fails: `xDataKey`/`yDataKey`/`valueKey` are RM-196's renamed props.
  assert.match(
    text,
    /binds: Column → xDataKey \(dimension\), Row → yDataKey \(dimension\), Value → valueKey \(measure\)/,
  );
});

test("every chart container in the shipped manifest declares a data shape", () => {
  const manifest = JSON.parse(readFileSync(join(repoRoot, "brand-ui.manifest.json"), "utf8"));
  const charts = manifest.packages["@elabs-ai/components-charts"];
  const containers = charts.components
    .map((c) => c.name)
    .filter(
      (n) =>
        (/Chart$/.test(n) || n === "Gauge" || n === "Gantt") &&
        n !== "AutoChart" &&
        n !== "ChartFallback",
    );
  const untagged = containers.filter((n) => !charts.intent?.[n]?.dataShapes?.length);
  assert.deepEqual(untagged, [], `containers with no @dataShape tag: ${untagged.join(", ")}`);
});

// ── device hints (ADR 0040, RM-146) ──────────────────────────────────────────

test("device hints fire only on words the caller typed", () => {
  assert.deepEqual(deviceHints("weekday by hour ticket volume"), []);
  const hints = deviceHints("monthly revenue with targets and trend");
  assert.equal(hints.length, 2);
  assert.match(hints[0], /kind: "line", value: "mean"/);
  assert.match(hints[1], /kind: "trend"/);
  assert.match(deviceHints("daily signups forecast")[0], /kind: "forecast".*2 seasons/);
  assert.match(deviceHints("revenue for many stores")[0], /scrollbar="auto"/);
  assert.match(deviceHints("lasso select customers")[0], /selectionGestures/);
});

test("the acceptance query ranks a line chart first and prints the analytics hint", () => {
  const manifest = JSON.parse(readFileSync(join(repoRoot, "brand-ui.manifest.json"), "utf8"));
  const query = "monthly revenue with target and trend";
  const got = matchChartFor(manifest, query);
  assert.equal(got[0].name, "LineChart");
  const text = renderChartForText(query, got);
  assert.match(text, /also consider \(props, not other charts\):/);
  assert.match(text, /\+ analytics=\{\[\{ kind: "line", value: "mean" \}\]\}/);
  assert.match(text, /\+ analytics=\{\[\{ kind: "trend", model: "linear" \}\]\}/);
});

test("a query with no device word prints no hint block", () => {
  const text = renderChartForText("sales by country", [
    { name: "ChoroplethChart", pkg: "p", score: 1, matchedShape: "x", avoidWhen: null },
  ]);
  assert.doesNotMatch(text, /also consider/);
});

// ── registry blocks (#572) ───────────────────────────────────────────────────

const shipped = () => JSON.parse(readFileSync(join(repoRoot, "brand-ui.manifest.json"), "utf8"));

test("the issue's query surfaces the cohort and movers blocks, marked as copy-own", () => {
  const blocks = matchBlocksFor(shipped(), "monthly retention by cohort");
  const names = blocks.map((b) => b.name);
  assert.equal(names[0], "infographic-cohort-retention-01");
  assert.ok(names.includes("kpi-movers-01"), names.join(","));
  for (const b of blocks) {
    assert.equal(b.kind, "block");
    assert.equal("pkg" in b, false, "a block has no package to import from");
  }
  assert.equal(matchBlocksFor(shipped(), "top risers and fallers")[0].name, "kpi-movers-01");
});

test("blocks never change the chart ranking, even when a block scores higher", () => {
  const manifest = shipped();
  const { registry: _registry, ...chartsOnly } = manifest;
  for (const q of [
    "monthly retention by cohort",
    "before and after revenue by team",
    "weekday by hour ticket volume",
    "kpi against target",
  ]) {
    const got = matchChartFor(manifest, q);
    assert.deepEqual(got, matchChartFor(chartsOnly, q), q);
    assert.ok(got.length && got.every((c) => c.kind === "component" && c.pkg), q);
  }
});

test("matchBlocksFor skips blocks without shapes, honours its limit and tolerates no registry", () => {
  const manifest = {
    registry: [
      { name: "plain", title: "Rank", description: "rank" },
      { name: "b", title: "B", dataShapes: ["rank over periods"] },
      { name: "a", title: "A", dataShapes: ["rank over periods"] },
    ],
  };
  assert.deepEqual(
    matchBlocksFor(manifest, "rank").map((b) => b.name),
    ["a", "b"],
  );
  assert.equal(matchBlocksFor(manifest, "rank", { limit: 1 }).length, 1);
  assert.deepEqual(matchBlocksFor(null, "rank"), []);
  assert.deepEqual(matchBlocksFor({ packages: {} }, "rank"), []);
});

test("the text output is only extended: the chart part is unchanged and blocks get their own section", () => {
  const query = "monthly retention by cohort";
  const candidates = matchChartFor(shipped(), query);
  const blocks = matchBlocksFor(shipped(), query);
  const before = renderChartForText(query, candidates);
  const after = renderChartForText(query, candidates, { blocks, registryBase: "https://r.test" });
  const start = after.indexOf("\ncopy-own registry blocks (not importable");
  const end = after.indexOf("\nPer the chart-selection rules");
  assert.ok(start > 0 && end > start);
  assert.equal(after.slice(0, start) + after.slice(end), before);
  assert.match(after, /npx shadcn@latest add https:\/\/r\.test\/<block>\.json/);
  assert.match(after, /- kpi-movers-01 {2}\(registry block, score/);
  // No chart matched, but a block did: both facts are stated.
  const blockOnly = renderChartForText("retention", [], { blocks });
  assert.match(blockOnly, /no chart container declared a matching @dataShape/);
  assert.match(blockOnly, /infographic-cohort-retention-01/);
});

test("CLI --json keeps { query, candidates } and adds blocks", () => {
  const query = "monthly retention by cohort";
  const stdout = execFileSync(
    process.execPath,
    [join(repoRoot, "packages/cli/bin/brand-ui.mjs"), "chart-for", query, "--json"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  const got = JSON.parse(stdout);
  assert.deepEqual(got, {
    query,
    candidates: matchChartFor(shipped(), query),
    blocks: matchBlocksFor(shipped(), query),
  });
});
