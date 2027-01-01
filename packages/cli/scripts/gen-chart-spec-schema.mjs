#!/usr/bin/env node
/**
 * gen-chart-spec-schema.mjs (#677) — what an app can read about charts without running one.
 *
 *   packages/charts/schemas/chart-spec.schema.json
 *       The JSON Schema (draft 2020-12) of `AnyChartSpec`, published as
 *       `@elabs-ai/components-charts/chart-spec.schema.json`. Its fields come from
 *       chart-spec-schema.mjs, the one reader of the type, which the A2UI catalog uses too. The
 *       chart types a field applies to, the defaults and the limits come from
 *       packages/charts/src/auto-chart/chart-spec-fields.ts, which names the constants the
 *       validator and the charts read.
 *   packages/charts/schemas/chart-definitions.json
 *       The charts part of definitions.generated.json as plain data, published as
 *       `@elabs-ai/components-charts/chart-definitions.json`.
 *
 * Runs after the `definitions` step. `--check` exits 1 when a file is stale. The output is
 * byte-deterministic; only the package version in it changes at a release.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildSync } from "esbuild";
import prettier from "prettier";

import { chartSpecSchema } from "./chart-spec-schema.mjs";
import { DEFINITIONS_PATH } from "./gen-definitions.mjs";
import { A2UI_LANGUAGE_TAG_SCHEMA } from "./profile-rules.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CHARTS = "@elabs-ai/components-charts";

export const CHART_SPEC_SCHEMA_PATH = "packages/charts/schemas/chart-spec.schema.json";
export const CHART_DEFINITIONS_PATH = "packages/charts/schemas/chart-definitions.json";

const readJson = (file) => JSON.parse(readFileSync(join(REPO_ROOT, file), "utf8"));

/**
 * chart-spec-fields.ts, bundled in memory. The modules it names reach React and the ui barrel
 * (formatters, hooks); tree-shaking drops what the facts do not use.
 */
async function loadFacts() {
  const { outputFiles } = buildSync({
    entryPoints: [join(REPO_ROOT, "packages/charts/src/auto-chart/chart-spec-fields.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
    write: false,
    logLevel: "silent",
  });
  const code = Buffer.from(outputFiles[0].contents).toString("base64");
  return import(`data:text/javascript;base64,${code}`);
}

const constOf = (key, value) => ({ properties: { [key]: { const: value } }, required: [key] });

/** The limits of single fields, by path; the structured specs' under their `type`. */
function fieldRules({ isoDateStart, structuredLimits }) {
  const id = { minLength: 1 };
  const weight = { minimum: 0 };
  return {
    locale: { pattern: A2UI_LANGUAGE_TAG_SCHEMA.pattern },
    "facet.by.series": { const: true },
    "facet.minPanelWidth": { exclusiveMinimum: 0 },
    "view.window.start": { type: "integer" },
    "view.window.end": { type: "integer" },
    "view.window.from": { pattern: isoDateStart },
    "view.window.to": { pattern: isoDateStart },
    "sankey.nodes": { maxItems: structuredLimits.sankey.nodes },
    "sankey.links": { maxItems: structuredLimits.sankey.links },
    "sankey.nodes[].id": id,
    "sankey.links[].value": weight,
    "network.nodes[].id": id,
    "network.nodes[].value": weight,
    "network.links[].value": weight,
    "tree.data": { maxItems: structuredLimits.tree.rows },
    "tree.idKey": id,
    "tree.parentKey": id,
    "tree.labelKey": id,
    ...Object.fromEntries(
      ["sankey", "network", "tree"].map((type) => [
        `${type}.locale`,
        { pattern: A2UI_LANGUAGE_TAG_SCHEMA.pattern },
      ]),
    ),
  };
}

/** What a flat spec needs as a whole: the checks `validateChartSpec` makes without the rows. */
function flatRules({ hierarchyTypes, minSeries, candlestickSeries, paletteType }) {
  const hasHierarchy = { required: ["hierarchy"] };
  const anyCase = (word) =>
    `^${[...word].map((c) => `[${c.toLowerCase()}${c.toUpperCase()}]`).join("")}$`;
  return [
    { anyOf: [hasHierarchy, { required: ["data", "x", "series"] }] },
    ...hierarchyTypes.map((type) => ({ if: constOf("type", type), then: hasHierarchy })),
    ...Object.entries(minSeries).map(([type, count]) => ({
      if: constOf("type", type),
      then: { properties: { series: { minItems: count } }, required: ["series"] },
    })),
    {
      if: {
        properties: { type: { const: "candlestick" }, data: { minItems: 1 } },
        required: ["type", "data"],
      },
      then: {
        required: ["series"],
        properties: {
          series: {
            allOf: candlestickSeries.map((name) => {
              const key = { type: "string", pattern: anyCase(name) };
              return {
                contains: {
                  anyOf: [key, { properties: { key }, required: ["key"], type: "object" }],
                },
              };
            }),
          },
        },
      },
    },
    {
      if: { required: ["palette"] },
      then: {
        anyOf: [
          constOf("type", paletteType),
          // Without a type, rows are never read as the one chart that takes a palette.
          {
            not: { required: ["type"] },
            anyOf: [hasHierarchy, { properties: { data: { maxItems: 0 } } }],
          },
        ],
      },
    },
  ];
}

/** The size limits of a network depend on its layout. */
function networkRules({ structuredLimits, defaultNetworkLayout }) {
  return Object.entries(structuredLimits.network).map(([layout, { nodes, links }]) => ({
    if:
      layout === defaultNetworkLayout
        ? { properties: { layout: { const: layout } } }
        : constOf("layout", layout),
    then: { properties: { nodes: { maxItems: nodes }, links: { maxItems: links } } },
  }));
}

/** The published document. `facts` is the module chart-spec-fields.ts. */
export function buildChartSpecSchema(source, facts, version) {
  const { CHART_SPEC_FIELD_TYPES: types, CHART_SPEC_DEFAULTS: defaults } = facts;
  const rules = fieldRules(facts.CHART_SPEC_RULES);
  const unused = new Set([...Object.keys(types), ...Object.keys(defaults), ...Object.keys(rules)]);

  /** The facts about the field at `path`. */
  const factsAt = (path) => {
    unused.delete(path);
    return {
      ...(types[path] ? { "x-chart-types": [...types[path]] } : {}),
      ...(path in defaults ? { default: defaults[path] } : {}),
      ...rules[path],
    };
  };
  /** One node of chart-spec-schema.mjs → JSON Schema. Alternatives share their field's path. */
  const convert = (node, path) => {
    const out = {};
    if (node.description) out.description = node.description;
    if (node.deprecated) out.deprecated = true;
    if (node.$ref) return { ...out, $ref: `#/$defs/${node.$ref}` };
    if (node.anyOf) return { ...out, anyOf: node.anyOf.map((one) => convert(one, path)) };
    if (node.type !== "any") out.type = node.type;
    for (const key of ["enum", "pattern", "minItems", "maxItems"])
      if (node[key] !== undefined) out[key] = node[key];
    if (node.items) out.items = field(node.items, `${path}[]`);
    if (node.type !== "object") return out;
    if (node.properties) {
      out.properties = Object.fromEntries(
        Object.entries(node.properties).map(([name, child]) => [
          name,
          field(child, path ? `${path}.${name}` : name),
        ]),
      );
    }
    if (node.requiredProperties?.length) out.required = node.requiredProperties;
    out.additionalProperties = node.additionalProperties
      ? convert(node.additionalProperties, `${path}{}`)
      : false;
    return out;
  };
  const field = (node, path) => ({ ...convert(node, path), ...factsAt(path) });

  const $defs = {};
  for (const alternative of source.anyOf) {
    const [only, ...more] = alternative.properties.type.enum;
    const structured = more.length === 0;
    $defs[alternative.name] = {
      ...convert(alternative, structured ? only : ""),
      ...(structured ? {} : { allOf: flatRules(facts.CHART_SPEC_RULES) }),
      ...(only === "network" && structured ? { allOf: networkRules(facts.CHART_SPEC_RULES) } : {}),
    };
  }
  const specs = Object.keys($defs);
  for (const [name, definition] of Object.entries(source.definitions ?? {}))
    $defs[name] = convert(definition, `${name}:`);
  if (unused.size)
    throw new Error(
      `gen-chart-spec-schema: no field of AnyChartSpec is called ${[...unused].join(", ")}`,
    );
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: `https://github.com/mreimitz/elabs-components/${CHART_SPEC_SCHEMA_PATH}`,
    title: "ChartSpec",
    description:
      "A chart as data, drawn by AutoChart. `x-chart-types` on a field lists the chart types that read it; a field without that list says in its description where it applies.",
    "x-package-version": version,
    anyOf: specs.map((name) => ({ $ref: `#/$defs/${name}` })),
    $defs,
  };
}

async function format(value, file) {
  const config = (await prettier.resolveConfig(join(REPO_ROOT, file))) ?? {};
  return prettier.format(JSON.stringify(value), { ...config, filepath: join(REPO_ROOT, file) });
}

/** Both files as `{ path: content }`, computed without touching the tree. */
export async function renderChartSpecArtifacts() {
  const { version } = readJson("packages/charts/package.json");
  const schema = buildChartSpecSchema(
    chartSpecSchema({ annotated: true }),
    await loadFacts(),
    version,
  );
  const byKind = { chart: {}, part: {}, surface: {} };
  for (const [id, { module: _module, kind, ...definition }] of Object.entries(
    readJson(DEFINITIONS_PATH)[CHARTS],
  ))
    byKind[kind][id] = definition;
  const definitions = {
    version,
    charts: byKind.chart,
    parts: byKind.part,
    surfaces: byKind.surface,
  };
  return {
    [CHART_SPEC_SCHEMA_PATH]: await format(schema, CHART_SPEC_SCHEMA_PATH),
    [CHART_DEFINITIONS_PATH]: await format(definitions, CHART_DEFINITIONS_PATH),
  };
}

export async function main(argv = process.argv.slice(2)) {
  const stale = [];
  for (const [file, content] of Object.entries(await renderChartSpecArtifacts())) {
    const abs = join(REPO_ROOT, file);
    if (existsSync(abs) && readFileSync(abs, "utf8") === content) continue;
    if (argv.includes("--check")) {
      stale.push(file);
      continue;
    }
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    console.log(`gen-chart-spec-schema: wrote ${file}`);
  }
  if (stale.length) {
    console.error(`gen-chart-spec-schema: stale — ${stale.join(", ")}. Run \`pnpm gen\`.`);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
