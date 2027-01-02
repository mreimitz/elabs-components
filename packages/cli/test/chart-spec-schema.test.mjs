/**
 * The two data files `@elabs-ai/components-charts` ships (#677), as an app gets them: both in
 * the packed tarball, and each importable by a plain Node script without React or a bundler.
 * What is IN them is tested in packages/charts/src/auto-chart/chart-spec-schema.test.tsx.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildChartSpecSchema } from "../scripts/gen-chart-spec-schema.mjs";
import { plainDoc } from "../scripts/chart-spec-schema.mjs";

const CHARTS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "charts");
const SUBPATHS = {
  "./chart-spec.schema.json": "./schemas/chart-spec.schema.json",
  "./chart-definitions.json": "./schemas/chart-definitions.json",
};
const pkg = JSON.parse(readFileSync(join(CHARTS, "package.json"), "utf8"));

test("both files are exported in the workspace and after publishing", () => {
  for (const [subpath, file] of Object.entries(SUBPATHS)) {
    assert.equal(pkg.exports[subpath], file);
    assert.equal(pkg.publishConfig.exports[subpath], file);
  }
});

test("the packed tarball holds both files, and plain Node imports each subpath", () => {
  const dir = mkdtempSync(join(tmpdir(), "charts-pack-"));
  try {
    const npm = (...args) =>
      execFileSync("npm", args, {
        cwd: CHARTS,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    const [{ filename, files }] = JSON.parse(
      npm("pack", "--json", "--ignore-scripts", "--pack-destination", dir),
    );
    for (const file of Object.values(SUBPATHS))
      assert.ok(
        files.some((f) => `./${f.path}` === file),
        `${file} is in the tarball`,
      );

    const root = join(dir, "node_modules", pkg.name);
    mkdirSync(root, { recursive: true });
    execFileSync("tar", ["-xzf", join(dir, filename), "-C", root, "--strip-components=1"]);
    // `npm pack` leaves `publishConfig.exports` to the publisher (pnpm swaps it in).
    const packed = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    packed.exports = packed.publishConfig.exports;
    writeFileSync(join(root, "package.json"), JSON.stringify(packed));
    writeFileSync(
      join(dir, "read.mjs"),
      `import schema from "${pkg.name}/chart-spec.schema.json" with { type: "json" };
import definitions from "${pkg.name}/chart-definitions.json" with { type: "json" };
console.log(JSON.stringify([schema["x-package-version"], definitions.version, definitions.charts.BarChart.specTypes]));`,
    );
    const out = execFileSync(process.execPath, ["--no-warnings", "read.mjs"], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.deepEqual(JSON.parse(out), [pkg.version, pkg.version, ["bar", "diverging-bar"]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a fact about a field the type does not have stops the generator", () => {
  const facts = {
    CHART_SPEC_FIELD_TYPES: { nosuch: new Set(["bar"]) },
    CHART_SPEC_DEFAULTS: {},
    CHART_SPEC_RULES: {
      hierarchyTypes: [],
      minSeries: {},
      candlestickSeries: [],
      paletteType: "treemap",
      isoDateStart: "",
      defaultNetworkLayout: "force",
      structuredLimits: { sankey: {}, network: {}, tree: {} },
    },
  };
  assert.throws(() => buildChartSpecSchema({ anyOf: [] }, facts, "0.0.0"), /called nosuch/);
});

test("a description keeps its sentences and loses links and internal references", () => {
  assert.equal(
    plainDoc("Axes (RM-108) — see {@link AxisSpec}.\nSecond line.\n\nNext (#674, ADR 0040)."),
    "Axes — see `AxisSpec`. Second line.\n\nNext.",
  );
});
