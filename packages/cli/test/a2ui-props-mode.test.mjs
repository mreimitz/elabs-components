/**
 * `"propsMode": "listed"` and `"shape": "ChartSpec"` in catalog.source.json (#637): an entry
 * that is an allow list, and the attacks a catalog built only from such entries refuses —
 * the footing the `site-safe` profile (#638) stands on.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { validateA2uiSurface } from "../lib/a2ui.generated.mjs";
import { loadDefinitionsSnapshot } from "../lib/core.mjs";
import { chartSpecSchema } from "../scripts/chart-spec-schema.mjs";
import { buildCatalog } from "../scripts/gen-a2ui-catalog.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
const source = readJson("packages/ai/src/a2ui/catalog.source.json");
const manifest = readJson("brand-ui.manifest.json");
const definitions = loadDefinitionsSnapshot(REPO_ROOT);

/** The real catalog with `types` replacing or joining its entries. */
const build = (types) =>
  buildCatalog({ ...source, types: { ...source.types, ...types } }, manifest, definitions);

const strict = build({
  Slider: {
    propsMode: "listed",
    props: { min: { type: "number" }, max: { type: "number" }, "aria-label": { type: "string" } },
    events: { change: "onValueChange" },
  },
  Card: { propsMode: "listed", children: true, props: { detailLabel: {} } },
  Gauge: {
    ...source.types.Gauge,
    propsMode: "listed",
    props: { value: { required: true }, centerValue: {}, target: {}, height: {} },
  },
  AutoChart: { ...source.types.AutoChart, omit: undefined, propsMode: "listed" },
});
const check = (type, props) =>
  validateA2uiSurface({ a2ui: "1", root: { type, props } }, strict).errors.map((e) => e.path);

test("a listed entry generates only the props it names — no manifest extras, no cva axis", () => {
  assert.deepEqual(Object.keys(strict.Slider.props), ["aria-label", "max", "min"]);
  assert.deepEqual(Object.keys(strict.Gauge.props), ["centerValue", "height", "target", "value"]);
  assert.deepEqual(Object.keys(strict.Card.props), ["detailLabel"]);
  assert.ok(build({}).Card.props.interactive, "the unlisted Card still carries its cva axis");
  // A bare name inherits what the manifest and the definitions snapshot know.
  assert.equal(strict.Gauge.props.target.type, "number");
  assert.ok(strict.Gauge.props.target.description);
});

test("a listed catalog refuses every known paint route, with no deprecated way round", () => {
  const spec = (extra) => ({ spec: { data: [], x: "t", series: ["v"], ...extra } });
  const attacks = [
    ["Slider", { thumbProps: [{ style: { background: "#ff0000" } }] }, "thumbProps"],
    ["Gauge", { value: 1, centerValue: 1, activeFill: "#ff00ff" }, "activeFill"],
    ["Gauge", { value: 1, centerValue: 1, inactiveFill: "rgb(0,255,0)" }, "inactiveFill"],
    ["Gauge", { value: 1, centerValue: 1, useGradient: true }, "useGradient"],
    ["Card", { interactive: "true" }, "interactive"],
    ["AutoChart", spec({ fill: "#00ff00" }), "spec.fill"],
    ["AutoChart", spec({ colorBy: { key: "t", colors: { A: "#f00" } } }), "spec.colorBy.colors"],
    // Even a theme token: the deprecated colour fields are gone, not just warned about.
    [
      "AutoChart",
      spec({ series: [{ key: "v", color: "var(--chart-2)" }] }),
      "spec.series[0].color",
    ],
    [
      "AutoChart",
      spec({ annotations: [{ kind: "row", category: "a", text: "b", color: "var(--chart-2)" }] }),
      "spec.annotations[0].color",
    ],
    [
      "AutoChart",
      spec({ shapes: [{ kind: "line", y: 1, style: { color: "var(--chart-2)" } }] }),
      "spec.shapes[0].style.color",
    ],
  ];
  for (const [type, props, path] of attacks)
    assert.deepEqual(check(type, props), [`root.props.${path}`], path);
  assert.doesNotMatch(JSON.stringify(strict.AutoChart.props.spec), /"deprecated"|var\\/);
  assert.deepEqual(
    check(
      "AutoChart",
      spec({ annotations: [{ kind: "row", category: "a", text: "b", color: "series:v" }] }),
    ),
    [],
  );
});

test("a stored chart may name an annotation; a misspelled key is still refused (#673)", () => {
  const surface = (extra) => ({
    a2ui: "1",
    root: {
      type: "AutoChart",
      props: {
        spec: { data: [], x: "t", series: ["v"], annotations: [{ ...extra, kind: "line", y: 1 }] },
      },
    },
  });
  // The shipped catalog and one whose AutoChart is an allow list agree.
  for (const catalog of [build({}), strict]) {
    const paths = (extra) =>
      validateA2uiSurface(surface(extra), catalog).errors.map((error) => error.path);
    assert.deepEqual(paths({ id: "goal" }), []);
    assert.deepEqual(paths({ idd: "goal" }), ["root.props.spec.annotations[0].idd"]);
    assert.notDeepEqual(paths({ id: 7 }), []);
  }
});

test("a spec made of connections is checked against its own shape, a flat one against the flat shape (#681)", () => {
  const nodes = [{ id: "a" }, { id: "b" }];
  const links = [{ source: "a", target: "b", value: 1 }];
  const sound = [
    { type: "sankey", nodes, links, valueFormat: "number" },
    { type: "network", nodes, links, layout: "arc" },
    { type: "tree", data: [{ id: 1, boss: null }], idKey: "id", parentKey: "boss" },
    { type: "parallel", data: [], x: "t", series: ["a", "b", "c"] },
    { type: "bar", data: [], x: "t", series: ["v"] },
    { data: [], x: "t", series: ["v"] },
  ];
  for (const spec of sound)
    assert.deepEqual(check("AutoChart", { spec }), [], JSON.stringify(spec));

  const wrong = [
    [{ type: "sankey", nodes, links: [{ source: "a", target: "b" }] }, "spec.links[0].value"],
    [{ type: "sankey", nodes: [{ label: "x" }], links }, "spec.nodes[0].id"],
    [{ type: "sankey", nodes, links, layout: "arc" }, "spec.layout"],
    [{ type: "network", nodes: [{ id: "a", color: "#f00" }], links }, "spec.nodes[0].color"],
    [{ type: "network", nodes, links, layout: "spiral" }, "spec.layout"],
    [{ type: "tree", data: [{ id: { a: 1 } }], idKey: "id", parentKey: "p" }, "spec.data[0].id"],
    [{ type: "chord", data: [], x: "t", series: ["v"] }, "spec.type"],
    [{ type: "bar", data: [], x: "t", series: ["v"], nodes }, "spec.nodes"],
  ];
  for (const [spec, path] of wrong)
    assert.deepEqual(check("AutoChart", { spec }), [`root.props.${path}`], path);
});

test("a listed entry that names nothing real, or something unsafe, stops the build", () => {
  const listed = (props, extra) => () =>
    build({ Slider: { propsMode: "listed", props, ...extra } });
  assert.throws(listed({ thumbColour: {} }), /"Slider" lists "thumbColour"/);
  assert.throws(listed({ className: { type: "string" } }), /may not list "className"/);
  assert.throws(listed({ min: {} }, { omit: ["max"] }), /"omit" does nothing/);
  assert.throws(() => build({ Slider: { propsMode: "strict" } }), /the only value is "listed"/);
  assert.throws(listed({ min: { shape: "Nope" } }), /unknown shape "Nope"/);
});

test("the chart spec shape fails closed: undecided paint and untyped fields stop the build", () => {
  const file = "packages/cli/test/fixtures/chart-spec-paint.ts";
  assert.throws(
    () => chartSpecSchema({ file, typeName: "PaintSpec" }),
    /PaintSpec\.haloColor is named like paint/,
  );
  assert.throws(() => chartSpecSchema({ file, typeName: "UntypedSpec" }), /extra is untyped/);
  assert.deepEqual(chartSpecSchema({ file, typeName: "SafeSpec" }).properties, {
    matchColor: { type: "boolean" },
    style: { type: "string", enum: ["dashed", "solid"] },
  });
});
