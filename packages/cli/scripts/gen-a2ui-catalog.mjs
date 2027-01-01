#!/usr/bin/env node
/**
 * gen-a2ui-catalog.mjs (D2 — the generative-UI path) — the derived artifacts of
 * the A2UI catalog, emitted from TWO sources that must agree:
 *
 *   packages/ai/src/a2ui/catalog.source.json   (hand-authored: WHICH components an agent
 *                                               may name, children, events, prop overrides)
 *   brand-ui.manifest.json                     (generated: the real prop tables + cva
 *                                               variants of those components)
 *
 * Outputs:
 *   packages/ai/src/a2ui/core/catalog.generated.ts
 *       `A2UI_CATALOG_SCHEMA` — per type: props (manifest props ∪ cva axes ∪ source
 *       overrides), events, children, summary (source, else the manifest's intent purpose).
 *       Imported by the validator AND the React renderer, so a prop the agent may emit
 *       is exactly a prop the component has.
 *   packages/cli/lib/a2ui.generated.mjs
 *       esbuild bundle of the engine-free core (validate, schema, completeJson, catalog)
 *       so the dependency-free CLI's `brand-ui a2ui` verbs run the SAME code as
 *       `@elabs-ai/components-ai` (the same shape RM-086 set for a generated schema).
 *   packages/ai/schemas/a2ui-surface.v1.schema.json
 *       the JSON Schema (draft 2020-12), published as `@elabs-ai/components-ai/a2ui/schema.json`.
 *
 *   node packages/cli/scripts/gen-a2ui-catalog.mjs          write them all
 *   node packages/cli/scripts/gen-a2ui-catalog.mjs --check  exit 1 if any is stale
 *
 * Two source keys narrow an entry (#637):
 *   "propsMode": "listed"   the entry's `props` become the ALLOW LIST. Nothing the manifest
 *                           or a cva axis adds reaches the catalog unless it is named there,
 *                           and a nested field that is deprecated is dropped. A named prop
 *                           still inherits its type, default and description.
 *   "shape": "ChartSpec"    on a prop: its nested, closed schema comes from the TypeScript
 *                           type (chart-spec-schema.mjs), not from this file.
 *
 * PROFILES (#638). `packages/ai/src/a2ui/profiles/<name>.source.json` is a second, stricter
 * catalog over the same manifest: every entry is "listed", and also says where it may sit, what
 * it holds, how it renders and when to use it. `buildProfile` refuses an entry that leaves any
 * of that open. A profile lands in core/<name>.generated.ts, in the CLI bundle and in
 * packages/ai/schemas/a2ui-surface.<name>.v1.schema.json, and each version of it stays in
 * packages/ai/schemas/profiles/<name>.<profileVersion>.json (#655).
 *
 * Runs AFTER the `manifest` step of `pnpm gen` (it reads the manifest). Prettier-formatted
 * so a rerun on unchanged sources is byte-identical.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build } from "esbuild";
import prettier from "prettier";

import { chartSpecSchema, hasFreeText, PAINT_NAME } from "./chart-spec-schema.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CORE_DIR = join(REPO_ROOT, "packages/ai/src/a2ui/core");

export const SOURCE_PATH = "packages/ai/src/a2ui/catalog.source.json";
/** ADR 0042's definitions snapshot — the real field defaults/enums/responsive shapes,
 *  and each definition's `specTypes`, for the chart-type coverage check
 *  below — never `chart-spec.ts` itself. */
export const DEFINITIONS_PATH = "packages/cli/lib/definitions.generated.json";
export const CATALOG_TS_PATH = "packages/ai/src/a2ui/core/catalog.generated.ts";
/** Types with `"package": "@elabs-ai/components-charts"` land here (charts binds them). */
export const CHARTS_CATALOG_TS_PATH = "packages/charts/src/a2ui/catalog.generated.ts";
/** Types with `"package": "@elabs-ai/components-data"` land here (data binds them). */
export const DATA_CATALOG_TS_PATH = "packages/data/src/a2ui/catalog.generated.ts";
export const BUNDLE_PATH = "packages/cli/lib/a2ui.generated.mjs";
export const SCHEMA_PATH = "packages/ai/schemas/a2ui-surface.v1.schema.json";

/** The site page profile (#638). */
export const SITE_SAFE_SOURCE_PATH = "packages/ai/src/a2ui/profiles/site-safe.source.json";
export const SITE_SAFE_TS_PATH = "packages/ai/src/a2ui/core/site-safe.generated.ts";
export const SITE_SAFE_SCHEMA_PATH = "packages/ai/schemas/a2ui-surface.site-safe.v1.schema.json";
/**
 * The profile of ONE version as JSON, for `brand-ui a2ui diff`. Gen writes the file of the
 * current version and leaves the others alone, so the released ones stay when it goes up.
 */
export const profileVersionPath = ({ profile, profileVersion }) =>
  `packages/ai/schemas/profiles/${profile}.${profileVersion}.json`;

const UI = "@elabs-ai/components-ui";
const CHARTS = "@elabs-ai/components-charts";
const DATA = "@elabs-ai/components-data";

const ENTRY = [
  'export { A2UI_VERSION, A2UI_COMMON_PROPS } from "./spec";',
  'export { validateA2uiSurface, invalidNodePaths } from "./validate";',
  'export { completeJson, parseSurfaceJson } from "./complete-json";',
  'export { buildA2uiSurfaceSchema, buildA2uiProfileSchema, A2UI_SURFACE_SCHEMA_ID } from "./schema";',
  'export { diffA2uiProfiles, isProfileVersionStepEnough } from "./profile-diff";',
  'export { SITE_SAFE_PROFILE } from "./site-safe.generated";',
  'export { A2UI_CATALOG_SCHEMA, A2UI_CATALOG_VERSION } from "./catalog.generated";',
  'export { CHARTS_A2UI_CATALOG_SCHEMA } from "a2ui-charts-catalog";',
  'export { DATA_A2UI_CATALOG_SCHEMA } from "a2ui-data-catalog";',
  "",
].join("\n");

const BUNDLE_HEADER = `// GENERATED by packages/cli/scripts/gen-a2ui-catalog.mjs from
// packages/ai/src/a2ui/core (D2, A2UI) — do not edit; run \`pnpm gen\`.
/* eslint-disable */
`;

const TS_HEADER = `// GENERATED by packages/cli/scripts/gen-a2ui-catalog.mjs from
// packages/ai/src/a2ui/catalog.source.json + brand-ui.manifest.json — do not edit;
// edit the source file (or the component) and run \`pnpm gen\`.
import type { A2uiCatalogSchema } from "./spec";

`;

const SITE_SAFE_TS_HEADER = `// GENERATED by packages/cli/scripts/gen-a2ui-catalog.mjs from
// ${SITE_SAFE_SOURCE_PATH} + brand-ui.manifest.json — do not
// edit; edit the source file and run \`pnpm gen\`.
import type { A2uiProfile } from "./spec";

`;

const CHARTS_TS_HEADER = `// GENERATED by packages/cli/scripts/gen-a2ui-catalog.mjs from
// packages/ai/src/a2ui/catalog.source.json (the \`@elabs-ai/components-charts\` types) +
// brand-ui.manifest.json — do not edit; edit the source file and run \`pnpm gen\`.
import type { ChartsA2uiCatalogSchema } from "./types";

`;
const DATA_TS_HEADER = `// GENERATED by packages/cli/scripts/gen-a2ui-catalog.mjs from
// packages/ai/src/a2ui/catalog.source.json (the \`@elabs-ai/components-data\` types) +
// brand-ui.manifest.json — do not edit; edit the source file and run \`pnpm gen\`.
import type { DataA2uiCatalogSchema } from "./types";

`;

async function format(content, file) {
  const config = (await prettier.resolveConfig(join(REPO_ROOT, file))) ?? {};
  return prettier.format(content, { ...config, filepath: join(REPO_ROOT, file) });
}

/**
 * `Responsive<T>` (ADR 0039) → `T`, or the per-breakpoint `{ base, medium?, narrow? }` — a
 * real `anyOf`, never collapsed to `any`. A GENERIC fallback only, from the type text alone
 * (no hand-authored named-type map, deleted): the real per-breakpoint shape and
 * breakpoint list for a cataloged chart prop come from the definitions snapshot instead
 * (`responsiveSchemaFromField`, applied as an overlay in `buildCatalog`).
 */
function responsiveSchema(inner) {
  const alts = inner.anyOf ?? [inner];
  return {
    type: inner.type,
    anyOf: [
      ...alts,
      {
        type: "object",
        description:
          "Per breakpoint: { base, medium?, narrow? } — base's shape is the value above.",
      },
    ],
  };
}

/** Manifest prop TYPE string → catalog prop schema, or null when an agent cannot set it. */
export function propSchemaFromType(type) {
  const t = String(type).trim();
  if (!t || t.includes("=>") || /^\(/.test(t)) return null; // functions
  const responsive = /^Responsive<([\s\S]+)>$/.exec(t);
  if (responsive) {
    const innerType = responsive[1].trim();
    const inner = propSchemaFromType(innerType) ?? { type: "any" };
    return responsiveSchema(inner);
  }
  const parts = t.split("|").map((s) => s.trim());
  if (parts.length > 1 && parts.every((p) => /^"[^"]*"$/.test(p)))
    return { type: "string", enum: parts.map((p) => p.slice(1, -1)) };
  if (parts.length > 1 && parts.every((p) => /^-?\d+(\.\d+)?$/.test(p)))
    return { type: "number", enum: parts.map(Number) };
  if (t === "string") return { type: "string" };
  if (t === "number") return { type: "number" };
  if (t === "boolean") return { type: "boolean" };
  if (/^(React\.)?ReactNode$/.test(t)) return { type: "node" };
  if (/\[\]$/.test(t) || /^Array</.test(t)) return { type: "array" };
  if (/^\{/.test(t)) return { type: "object" };
  return { type: "any" };
}

/**
 * A prop's deprecation, from data — never a hand list of names. The manifest's own
 * `deprecated` field (joined from the ADR 0042 definitions snapshot's alias rows,
 * `core.mjs#joinDefinitions`) wins when present; otherwise the `@deprecated` JSDoc tag
 * every deprecation carries by policy (`DEPRECATION.md` §1) is read straight off the
 * description text — covers a prop outside the snapshot (no chart/part/surface
 * definition), e.g. `AutoChart.height`.
 */
const DEPRECATED_TAG = /@deprecated\b\s*(.*)/is;
export function deprecationFromProp(prop) {
  if (prop?.deprecated && typeof prop.deprecated === "object") {
    return { replacement: prop.deprecated.replacement };
  }
  const m = DEPRECATED_TAG.exec(String(prop?.description || ""));
  if (!m) return null;
  return { replacement: /`([^`]+)`/.exec(m[1])?.[1] };
}

/**
 * The agent-facing description: the manifest's own text (first line, ≤160 chars), same as
 * before. For a deprecated prop the `@deprecated …` note — naming the replacement — is
 * NEVER lost to truncation: it is split off first and the summary is shortened around it,
 * so a long description cannot push the replacement name past the 160-char budget. The raw
 * `@deprecated` JSDoc tag word itself is never echoed into agent-facing prose — only what
 * follows it (or, lacking that, the replacement name alone).
 */
export function propDescription(rawDescription, deprecated) {
  const desc = String(rawDescription || "")
    .split(/\n/)[0]
    .replace(/\s+/g, " ")
    .trim();
  if (!deprecated) return desc.length > 160 ? `${desc.slice(0, 157)}…` : desc;
  const idx = desc.search(/@deprecated\b/i);
  const tagText =
    idx === -1
      ? ""
      : desc
          .slice(idx)
          .replace(/^@deprecated\b\s*/i, "")
          .trim();
  let note = tagText
    ? `Deprecated — ${tagText.charAt(0).toLowerCase()}${tagText.slice(1)}`
    : deprecated.replacement
      ? `Deprecated — use \`${deprecated.replacement}\`.`
      : "Deprecated.";
  if (note.length > 160) note = `${note.slice(0, 157)}…`;
  const summary = (idx === -1 ? desc : desc.slice(0, idx)).trim();
  if (!summary) return note;
  const budget = Math.max(0, 160 - note.length - 1);
  const head = summary.length > budget ? `${summary.slice(0, Math.max(0, budget - 1))}…` : summary;
  return `${head} ${note}`;
}

/**
 * One definitions-snapshot `field.of` (`kind`: `number`/`string`/`boolean`/`color`/`array`/
 * `enum`/`object`/`union`) → a prop-schema alternative — data-driven, never a hand list.
 * `object` carries real `properties`/`requiredProperties` (never a bare shallow
 * `{ type: "object" }`), so `{ aspect: 2 }` and `{ foo: 1 }` are actually distinguishable.
 */
function ofSchema(of) {
  switch (of?.kind) {
    case "number":
      return { type: "number" };
    case "string":
    case "color":
      return { type: "string" };
    case "boolean":
      return { type: "boolean" };
    case "array":
      return { type: "array" };
    case "enum": {
      const values = of.values || [];
      return { type: typeof values[0] === "number" ? "number" : "string", enum: values };
    }
    case "object": {
      const fields = of.fields || {};
      const properties = Object.fromEntries(
        Object.entries(fields).map(([name, f]) => [name, ofSchema(f)]),
      );
      const requiredProperties = Object.entries(fields)
        .filter(([, f]) => f.required)
        .map(([name]) => name);
      return {
        type: "object",
        properties,
        ...(requiredProperties.length ? { requiredProperties } : {}),
      };
    }
    case "union": {
      const alts = (of.of || []).map(ofSchema);
      return { type: alts[0]?.type ?? "any", anyOf: alts };
    }
    default:
      return { type: "any" };
  }
}

/**
 * A snapshot `{ kind: "responsive", breakpoints, of }` field (ADR 0039/0042) → the real
 * `anyOf`: the value's own alternative(s), FLATTENED (never nested inside a second `anyOf`),
 * plus the per-breakpoint object (`base` required, one key per listed breakpoint,
 * each the value shape). Replaces the deleted hand-authored `NAMED_TYPE_SCHEMAS` map.
 */
export function responsiveSchemaFromField(field) {
  const valueSchema = ofSchema(field.of);
  const valueAlternatives = valueSchema.anyOf ?? [valueSchema];
  const breakpointProps = { base: valueSchema };
  for (const bp of field.breakpoints || []) breakpointProps[bp] = valueSchema;
  return {
    type: valueSchema.type,
    anyOf: [
      ...valueAlternatives,
      {
        type: "object",
        properties: breakpointProps,
        requiredProperties: ["base"],
        description: "Per breakpoint — base's shape is the value above.",
      },
    ],
  };
}

/**
 * Every `{ kind: "responsive" }` field tagged `group: "frame-size"` in the snapshot (8
 * definitions), indexed by PROP NAME — a cataloged type with no snapshot
 * entry of its own (AutoChart composes a chart family rather than being one; it has no
 * `definitions.generated.json` row) borrows the shape here for its `plotHeight`. `group`
 * marks the field as one of the shared frame-size family, not merely same-named — a chart
 * that legitimately overrides `plotHeight` with a different shape carries no `group` (or a
 * different one) and is excluded from both the fallback and its consistency check, so it can
 * never fail gen. Disagreement WITHIN the frame-size group still fails loudly instead of
 * silently picking one.
 */
function buildResponsiveFieldShapes(definitions) {
  const shapes = {};
  for (const components of Object.values(definitions)) {
    for (const def of Object.values(components)) {
      for (const [name, field] of Object.entries(def.fields || {})) {
        if (field.kind !== "responsive" || field.group !== "frame-size") continue;
        const of = JSON.stringify(field.of);
        if (shapes[name]) {
          if (shapes[name].of !== of) {
            throw new Error(
              `gen-a2ui-catalog: "${name}" frame-size responsive fields disagree in shape ` +
                `across components — the name-keyed fallback for a definition-less cataloged ` +
                `type (e.g. AutoChart) is no longer safe; give it its own override instead.`,
            );
          }
          continue;
        }
        shapes[name] = { field, of };
      }
    }
  }
  return Object.fromEntries(Object.entries(shapes).map(([name, v]) => [name, v.field]));
}

/**
 * The manifest's own `defaultValue` — raw JS SOURCE TEXT of a default expression (e.g.
 * `"40"`, `"\"ready\""`) — parsed to a real value. `undefined` for anything that is not a
 * safe JSON literal (a computed default like `Date.now()` never becomes a catalog default).
 */
function manifestDefault(p) {
  if (p?.defaultValue === undefined) return undefined;
  try {
    return JSON.parse(p.defaultValue);
  } catch {
    return undefined;
  }
}

/**
 * Every `specTypes` entry across the charts definitions snapshot, unioned — exactly
 * `ChartType` (`chart-spec.ts`), locked both ways by `registry.test-d.ts` under charts' own
 * `typecheck` (a lockstep type test; this script does not re-verify it). Reading the
 * snapshot the rest of this file already reads means gen never opens `chart-spec.ts`.
 */
function specTypeUnionMembers(definitions) {
  const union = new Set();
  for (const def of Object.values(definitions[CHARTS] || {})) {
    for (const t of def.specTypes || []) union.add(t);
  }
  return [...union];
}

/** The `type?: …` pipe-list inside AutoChart's `spec` prop prose (`catalog.source.json`) —
 *  the agent-facing mirror of `ChartType`. */
function proseChartTypes(source) {
  const desc = source.types.AutoChart?.props?.spec?.description || "";
  const m = /\btype\?:\s*([a-z0-9|-]+)/i.exec(desc);
  if (!m) {
    throw new Error('gen-a2ui-catalog: AutoChart\'s "spec" prose has no "type?: …" list');
  }
  return m[1].split("|");
}

/**
 * Every `ChartType` member must be named in the prose an agent actually reads — a chart
 * family added to `chart-spec.ts` without updating the AutoChart prose in
 * `catalog.source.json` fails gen instead of shipping an AutoChart an agent cannot address.
 * Deliberately in the gen script, not a `pnpm check` rule (no new gates).
 */
export function assertChartTypeCoverage(source, definitions) {
  const union = specTypeUnionMembers(definitions);
  const prose = new Set(proseChartTypes(source));
  const missing = union.filter((t) => !prose.has(t));
  if (missing.length) {
    throw new Error(
      `gen-a2ui-catalog: AutoChart's "spec" prose is missing type(s) ${missing.join(", ")} — ` +
        `add them to the "type?:" list in catalog.source.json (the charts definitions ` +
        `snapshot's "specTypes", unioned, is the source of truth — exactly ChartType).`,
    );
  }
}

/** Props an agent must never drive even when the component declares them. */
const NEVER =
  /^(on[A-Z]|render|as$|asChild$|children$|className$|style$|ref$|key$|dangerouslySetInnerHTML$)/;

/** The cva axes a `VariantProps<typeof xVariants>` (possibly inside `Omit<…, "a" | "b">`) contributes. */
export function variantAxes(extendsList, variants) {
  const out = {};
  for (const ext of extendsList || []) {
    const m = /VariantProps<typeof (\w+)>/.exec(ext);
    if (!m) continue;
    const omitted = new Set(
      [...(/Omit<[^,]+,\s*(.+)>\s*$/.exec(ext)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1]),
    );
    const v = Object.values(variants || {}).find((x) => x.source === m[1]);
    if (!v) continue;
    for (const [axis, values] of Object.entries(v.variants || {})) {
      if (omitted.has(axis)) continue;
      const enumValues = values.map((x) => (/^-?\d+$/.test(x) ? Number(x) : x));
      out[axis] = {
        type: typeof enumValues[0] === "number" ? "number" : "string",
        enum: enumValues,
        ...(v.defaultVariants?.[axis] !== undefined ? { default: v.defaultVariants[axis] } : {}),
      };
    }
  }
  return out;
}

/** What a prop's `"shape"` may name. */
const SHAPES = { ChartSpec: () => chartSpecSchema() };

/** `schema` without its deprecated fields, at every depth (never the schema itself). */
export function withoutDeprecated(schema) {
  const out = { ...schema };
  if (schema.properties) {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties)
        .filter(([, sub]) => !sub.deprecated)
        .map(([name, sub]) => [name, withoutDeprecated(sub)]),
    );
  }
  if (schema.anyOf) {
    out.anyOf = schema.anyOf.filter((alt) => !alt.deprecated).map(withoutDeprecated);
    if (out.anyOf.length === 1) {
      const { anyOf: only, ...rest } = out;
      return { ...rest, ...only[0] };
    }
  }
  if (schema.items) out.items = withoutDeprecated(schema.items);
  if (schema.additionalProperties)
    out.additionalProperties = withoutDeprecated(schema.additionalProperties);
  return out;
}

/** Props no allow list may name: they restyle the surface or carry code. */
const NEVER_LISTED = /^(className|style|dangerouslySetInnerHTML|on[A-Z].*)$/;

/**
 * `propsMode: "listed"`: keep only what the entry names. A name that nothing gives a type
 * (a typo, a prop the component dropped) stops the build — as an `any` it would be a hole.
 */
function listedProps(type, src, props) {
  if (src.omit)
    throw new Error(`catalog.source.json: "${type}" is "listed", so its "omit" does nothing`);
  const listed = {};
  for (const [name, override] of Object.entries(src.props || {})) {
    if (NEVER_LISTED.test(name))
      throw new Error(`catalog.source.json: "${type}" may not list "${name}"`);
    if (!props[name] && !override.type && !override.enum && !override.shape)
      throw new Error(
        `catalog.source.json: "${type}" lists "${name}", which the manifest cannot type — ` +
          `check the name, or give it a "type" or "enum"`,
      );
    if (props[name]) listed[name] = withoutDeprecated(props[name]);
  }
  return listed;
}

const sortKeys = (o) =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

/**
 * Coverage check (F03, RM-197): every `@elabs-ai/components-charts` catalog entry needs its
 * OWN agent-facing prose — a `summary` hand-authored in `catalog.source.json`, never just the
 * manifest's intent purpose (that fallback still lands in the catalog for display, but no
 * longer satisfies coverage — a type that only ever had the generic purpose text was exactly
 * the "shipping silently thin" case this check exists to catch). Runs on every `pnpm gen`/
 * `pnpm gen --check`. Deliberately in the gen script, not a `pnpm check` rule — the
 * maintainer wants no new gates for this track.
 */
export function assertProseCoverage(source) {
  const missing = Object.entries(source.types)
    .filter(([, src]) => src.package === CHARTS && !src.builtin)
    .map(([type]) => type)
    .filter((type) => !source.types[type]?.summary?.trim());
  if (missing.length) {
    throw new Error(
      `gen-a2ui-catalog: missing prose for ${missing.join(", ")} — add a "summary" in catalog.source.json.`,
    );
  }
}

/**
 * One source entry → its catalog entry, from the manifest and the definitions snapshot.
 * Throws on a type the manifest lacks.
 */
function buildEntry(type, src, { manifest, definitions, responsiveFieldShapes }) {
  if (src.propsMode !== undefined && src.propsMode !== "listed")
    throw new Error(
      `catalog.source.json: "${type}" has propsMode ${JSON.stringify(src.propsMode)} — the only value is "listed"`,
    );
  const listed = src.propsMode === "listed";
  const pkgName = src.package || UI;
  const pkg = manifest.packages?.[pkgName];
  if (!pkg) throw new Error(`manifest has no ${pkgName} package — run \`pnpm gen\` first`);
  const exported = new Set((pkg.components || []).map((c) => c.name));
  const entry = {
    ...(src.builtin ? { builtin: true } : {}),
    children: Boolean(src.children),
    props: {},
    events: src.events || {},
    source: src.builtin ? "builtin" : pkgName,
  };
  if (!src.builtin) {
    if (!exported.has(type))
      throw new Error(`catalog.source.json names "${type}", which ${pkgName} does not export`);
    const ui = pkg;
    const table = ui.props?.[type];
    const props = {};
    const omit = new Set(src.omit || []);
    // This type's own row in the definitions snapshot, when it has one (a base chart/part/
    // surface component does; a composite like AutoChart does not).
    const ownFields = definitions[pkgName]?.[type]?.fields || {};
    for (const p of table?.props || []) {
      if (NEVER.test(p.name) || omit.has(p.name)) continue;
      let schema = propSchemaFromType(p.type);
      const field = ownFields[p.name];
      // A snapshot `responsive` field — this type's own, or (AutoChart) the name-keyed
      // fallback for a `Responsive<…>`-typed prop with no snapshot row of its own — always
      // wins over the generic textual guess: it is the real breakpoint list and shape.
      const responsiveField =
        field?.kind === "responsive"
          ? field
          : /^Responsive</.test(String(p.type))
            ? responsiveFieldShapes[p.name]
            : undefined;
      if (responsiveField) {
        schema = responsiveSchemaFromField(responsiveField);
      } else if (field?.kind === "enum" && Array.isArray(field.values)) {
        // An enum whose manifest type is an unresolvable alias (`ChartPalette`,
        // `ChartStatus`) has no literal-union text to read the values off — the snapshot
        // does.
        schema = {
          type: typeof field.values[0] === "number" ? "number" : "string",
          enum: field.values,
        };
      }
      // A prop whose type the manifest cannot name (`any`) is unknowable to an agent too
      // — it enters the catalog only through an explicit source override. A prop wrapped
      // in `Responsive<…>` or resolved to a real enum above is never bare `any`, though.
      if (
        !schema ||
        (schema.type === "any" && !schema.anyOf && !schema.enum && !src.props?.[p.name])
      )
        continue;
      if (!p.optional) schema.required = true;
      // Deprecated names STAY (never dropped) until 6.0.0, flagged and still valid
      // (ADR 0042 §8) — never a hand list of names, always read off the data.
      const deprecated = deprecationFromProp(p);
      const desc = propDescription(p.description, deprecated);
      if (desc) schema.description = desc;
      if (deprecated) schema.deprecated = true;
      // Default: the snapshot field's own (a real JS value), else the manifest's
      // `defaultValue` (source text, safely parsed) — AutoChart, with no snapshot row,
      // always falls to the manifest tier.
      const defaultValue = field?.default !== undefined ? field.default : manifestDefault(p);
      if (defaultValue !== undefined) schema.default = defaultValue;
      props[p.name] = schema;
    }
    Object.assign(props, variantAxes(table?.extends, ui.variants));
    entry.props = listed ? listedProps(type, src, props) : props;
    const purpose = ui.intent?.[type]?.purpose;
    if (purpose) entry.summary = purpose;
  }
  // Source overrides win per prop (they are the curated, agent-facing truth).
  for (const [name, { shape, ...override }] of Object.entries(src.props || {})) {
    const base = entry.props[name] || {};
    if (shape !== undefined && !Object.hasOwn(SHAPES, shape))
      throw new Error(`catalog.source.json: "${type}.${name}" names unknown shape "${shape}"`);
    const nested = shape === undefined ? {} : SHAPES[shape]();
    entry.props[name] = {
      ...base,
      ...(listed ? withoutDeprecated(nested) : nested),
      ...override,
      type: override.type || (override.enum ? typeof override.enum[0] : base.type) || "any",
    };
  }
  if (src.summary) entry.summary = src.summary;
  entry.props = sortKeys(entry.props);
  return entry;
}

const buildContext = (manifest, definitions) => ({
  manifest,
  definitions,
  responsiveFieldShapes: buildResponsiveFieldShapes(definitions),
});

/**
 * Build the catalog schema object from the three sources (source, manifest, the ADR 0042
 * definitions snapshot). Throws on a type the manifest lacks, or on prose coverage (above).
 */
export function buildCatalog(source, manifest, definitions) {
  assertChartTypeCoverage(source, definitions);
  const context = buildContext(manifest, definitions);
  const catalog = Object.fromEntries(
    Object.entries(source.types).map(([type, src]) => [type, buildEntry(type, src, context)]),
  );
  assertProseCoverage(source);
  return sortKeys(catalog);
}

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

/** Every key a profile entry may use. A typo must not silently drop a rule. */
const PROFILE_ENTRY_KEYS = new Set(
  "package builtin status replacedBy phase summary props slots children parents rendering guidance".split(
    " ",
  ),
);

/** Keys no stored tree carries at any depth: a way to style or to run code. */
const NEVER_IN_PROFILE = /^(class|className|style|css|vars|on[A-Z].*|dangerouslySetInnerHTML)$/;
/** Keys that may name a target (`{ "asset": … }`), but never as a free string. */
const LINK_NAME = /^(href|src|url)$/i;

/** Stop the build when a profile prop called `name`, at any depth, is a hole. */
function refuseUnsafe(name, schema, path, refuse, { paintDecided }) {
  // A closed list is a word, not CSS: a number format's `style` is "currency" or "percent".
  if (NEVER_IN_PROFILE.test(name) && !(name === "style" && schema.enum))
    refuse(path, "may not be in a stored tree");
  if (LINK_NAME.test(name) && hasFreeText(schema)) refuse(path, "is a link that takes free text");
  if (!paintDecided && PAINT_NAME.test(name) && hasFreeText(schema))
    refuse(path, "is named like paint and takes free text");
}

/** `schema` without the field at `path` (`"source.href"`, `"shapes[].style"`), or null if absent. */
function withoutPath(schema, path) {
  const [head, ...rest] = path;
  let found = false;
  const out = { ...schema };
  if (schema.anyOf) {
    out.anyOf = schema.anyOf.map((alt) => {
      const next = withoutPath(alt, path);
      if (next) found = true;
      return next ?? alt;
    });
  } else if (head === "[]" && schema.items) {
    out.items = withoutPath(schema.items, rest);
    found = out.items !== null;
  } else if (schema.properties && Object.hasOwn(schema.properties, head)) {
    out.properties = { ...schema.properties };
    if (!rest.length) {
      delete out.properties[head];
      found = true;
    } else {
      out.properties[head] = withoutPath(schema.properties[head], rest);
      found = out.properties[head] !== null;
    }
  }
  return found ? out : null;
}

/**
 * `schema` with a minimum and maximum on every number. `ranges` is keyed by field name; a
 * number takes the range of the nearest field that has one, `""` being the value itself.
 */
function withRanges(schema, ranges, used, key = "") {
  if (schema.enum) return schema;
  const into = (sub, name) => {
    const next = Object.hasOwn(ranges, name) ? name : key;
    return withRanges(sub, ranges, used, next);
  };
  const out = { ...schema };
  if (schema.anyOf) out.anyOf = schema.anyOf.map((alt) => withRanges(alt, ranges, used, key));
  else if (schema.type === "number" && ranges[key]) {
    used.add(key);
    [out.minimum, out.maximum] = ranges[key];
  }
  if (schema.items) out.items = withRanges(schema.items, ranges, used, key);
  if (schema.properties)
    out.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([name, sub]) => [name, into(sub, name)]),
    );
  return out;
}

/** What a prop's `refersTo` may name (`A2uiReferenceKind` in spec.ts). */
const REFERENCE_KINDS = ["page", "anchor", "asset"];

/** A prop schema as a profile publishes it: closed at every depth, free strings are `text`. */
function closedSchema(schema, path, refuse, opts) {
  const out = { ...schema };
  if (schema.refersTo !== undefined) {
    if (!REFERENCE_KINDS.includes(schema.refersTo))
      refuse(path, `has an unknown "refersTo" — use ${REFERENCE_KINDS.join(", ")}`);
    if (schema.type !== "string" || !schema.pattern)
      refuse(path, 'has a "refersTo", so it needs "type": "string" and a "pattern"');
  }
  if (schema.enum) return out;
  if (schema.anyOf) {
    out.anyOf = schema.anyOf.map((alt) => closedSchema(alt, path, refuse, opts));
    return out;
  }
  if (schema.type === "any" || schema.type === "node")
    refuse(path, `is open (${schema.type}) — give it a type, or make it a slot`);
  if (schema.type === "string" && !schema.pattern) out.type = "text";
  if (schema.type === "array") {
    if (!schema.items) refuse(path, "is an array without an item schema");
    out.items = closedSchema(schema.items, `${path}[]`, refuse, opts);
  }
  if (schema.type === "object") {
    if (!schema.properties && !schema.additionalProperties)
      refuse(path, "is an object without a list of keys");
    if (schema.properties)
      out.properties = Object.fromEntries(
        Object.entries(schema.properties).map(([name, sub]) => {
          const at = `${path}.${name}`;
          refuseUnsafe(name, sub, at, refuse, opts);
          return [name, closedSchema(sub, at, refuse, opts)];
        }),
      );
    if (schema.additionalProperties)
      out.additionalProperties = closedSchema(
        schema.additionalProperties,
        `${path}{}`,
        refuse,
        opts,
      );
  }
  return out;
}

/**
 * Build a profile (`A2uiProfile`) from its source. Every entry must declare its props, what
 * it holds, its parents, its rendering mode and its guidance; anything missing, open or
 * contradictory stops the build with the type and prop named.
 *
 * `childTypes` is derived, never authored: a type that names `Page` as a parent becomes a
 * child type of `Page`, unless one of `Page`'s slots accepts it.
 */
export function buildProfile(source, manifest, definitions) {
  const context = buildContext(manifest, definitions);
  const where = `${source.profile}.source.json`;
  const components = {};
  const { id: idMaxLength, title: titleMaxLength } = source.limits ?? {};
  for (const [name, limit] of Object.entries({ id: idMaxLength, title: titleMaxLength }))
    if (!(Number.isInteger(limit) && limit > 0))
      throw new Error(`${where}: "limits.${name}" must be a whole number above 0`);
  const stamp = { profile: source.profile, profileVersion: source.profileVersion };
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(stamp.profileVersion))
    throw new Error(`${where}: "profileVersion" must be MAJOR.MINOR.PATCH`);
  for (const [type, src] of Object.entries(source.components)) {
    const refuse = (path, why) => {
      throw new Error(`${where}: "${type}${path ? `.${path}` : ""}" ${why}`);
    };
    for (const key of Object.keys(src))
      if (!PROFILE_ENTRY_KEYS.has(key)) refuse("", `has unknown key "${key}"`);
    if (!["approved", "deprecated"].includes(src.status))
      refuse("", 'needs "status": "approved" or "deprecated"');
    if (src.status === "deprecated") {
      if (source.components[src.replacedBy]?.status !== "approved")
        refuse("", 'is deprecated, so it needs "replacedBy": an approved entry');
    } else if (src.replacedBy !== undefined) refuse("", 'has "replacedBy" but is not deprecated');
    if (!["mvp", "v1"].includes(src.phase)) refuse("", 'needs "phase": "mvp" or "v1"');
    if (!["server", "client"].includes(src.rendering))
      refuse("", 'needs "rendering": "server" or "client"');
    if (!Array.isArray(src.parents)) refuse("", 'needs "parents" ([] for a root)');
    if (![false, true, "text"].includes(src.children))
      refuse("", 'needs "children": false, true or "text"');
    if (!src.guidance?.use?.trim() || !src.guidance.avoid?.length)
      refuse("", 'needs "guidance": { "use", "avoid": [at least one] }');

    const { slots = {}, ...rest } = src;
    const without = {};
    const ranges = {};
    const props = {};
    for (const [name, { without: paths = [], ranges: range, ...prop }] of Object.entries(
      rest.props ?? {},
    )) {
      without[name] = paths;
      ranges[name] = range;
      props[name] = prop;
    }
    const built = buildEntry(type, { ...rest, props, propsMode: "listed" }, context);
    const entryProps = {};
    for (const [name, raw] of Object.entries(built.props)) {
      let schema = raw;
      for (const path of without[name] ?? []) {
        schema = withoutPath(schema, path.replaceAll("[]", ".[]").split("."));
        if (!schema) refuse(name, `has no field "${path}" to leave out`);
      }
      if (ranges[name]) {
        const used = new Set();
        schema = withRanges(schema, ranges[name], used);
        for (const key of Object.keys(ranges[name]))
          if (!used.has(key)) refuse(name, `has a range for "${key}", which is no number`);
      }
      // A shape decides its own paint fields (PAINT_POLICY); a hand-written prop may not.
      const opts = { paintDecided: Boolean(props[name].shape) };
      refuseUnsafe(name, schema, name, refuse, opts);
      entryProps[name] = closedSchema(schema, name, refuse, opts);
    }

    const reactNodes = new Set(
      (manifest.packages[src.package ?? UI]?.props?.[type]?.props ?? [])
        .filter((p) => /^(React\.)?ReactNode$/.test(p.type))
        .map((p) => p.name),
    );
    for (const [name, slot] of Object.entries(slots)) {
      if (props[name]) refuse(name, "is both a prop and a slot");
      if (!src.builtin && !reactNodes.has(name))
        refuse(name, "is a slot, but the component takes no nodes there");
      if (!slot.accepts?.length) refuse(name, 'needs a non-empty "accepts"');
      if (slot.max !== undefined && !(Number.isInteger(slot.max) && slot.max > 0))
        refuse(name, '"max" must be a whole number above 0');
      for (const key of Object.keys(slot))
        if (!["accepts", "max", "maxLength", "required", "description"].includes(key))
          refuse(name, `has unknown key "${key}"`);
    }

    components[type] = {
      status: src.status,
      ...(src.replacedBy ? { replacedBy: src.replacedBy } : {}),
      phase: src.phase,
      ...(built.builtin ? { builtin: true } : {}),
      source: built.source,
      summary: built.summary,
      rendering: src.rendering,
      props: entryProps,
      commonProps: false,
      slots,
      children: src.children !== false,
      parents: src.parents,
      idMaxLength,
      ...(src.parents.length ? {} : { titleMaxLength, stamp }),
      events: {},
      guidance: { use: src.guidance.use, avoid: src.guidance.avoid },
    };
  }

  // The composition rules, over the finished set.
  for (const [type, entry] of Object.entries(components)) {
    const src = source.components[type];
    const refuse = (why) => {
      throw new Error(`${where}: "${type}" ${why}`);
    };
    const inSlot = new Set(Object.values(entry.slots).flatMap((slot) => slot.accepts));
    for (const accepted of inSlot) {
      if (accepted === "text") continue;
      if (!components[accepted]) refuse(`has a slot for "${accepted}", which has no entry`);
      if (!components[accepted].parents.includes(type))
        refuse(`has a slot for "${accepted}", which does not list it in "parents"`);
    }
    for (const parent of entry.parents) {
      if (!components[parent]) refuse(`names the parent "${parent}", which has no entry`);
      const slots = Object.values(components[parent].slots);
      const viaSlot = slots.some((slot) => slot.accepts.includes(type));
      if (!viaSlot && !components[parent].children)
        refuse(`names the parent "${parent}", which takes no children and has no slot for it`);
    }
    if (!entry.children) continue;
    entry.childTypes = [
      ...(src.children === true ? [] : ["text"]),
      ...Object.keys(components)
        .filter((child) => components[child].parents.includes(type) && !inSlot.has(child))
        .sort(),
    ];
    if (!entry.childTypes.length) refuse("takes children, but no entry names it as a parent");
  }
  if (!Object.values(components).some((entry) => entry.parents.length === 0))
    throw new Error(`${where}: no entry is a root ("parents": [])`);
  return {
    ...stamp,
    components: sortKeys(components),
  };
}

/** Split a built catalog by where it renders: the ai package (ui + builtins), charts, data. */
export function splitCatalog(catalog) {
  const ai = {};
  const charts = {};
  const data = {};
  for (const [type, entry] of Object.entries(catalog)) {
    (entry.source === CHARTS ? charts : entry.source === DATA ? data : ai)[type] = entry;
  }
  return { ai, charts, data };
}

/** All artifacts as `{ path: content }`, computed without touching the tree. */
export async function renderA2uiArtifacts() {
  const source = JSON.parse(readFileSync(join(REPO_ROOT, SOURCE_PATH), "utf8"));
  const manifest = JSON.parse(readFileSync(join(REPO_ROOT, "brand-ui.manifest.json"), "utf8"));
  const definitionsPath = join(REPO_ROOT, DEFINITIONS_PATH);
  const definitions = existsSync(definitionsPath)
    ? JSON.parse(readFileSync(definitionsPath, "utf8"))
    : {};
  const { ai: catalog, charts, data } = splitCatalog(buildCatalog(source, manifest, definitions));

  const siteSafe = buildProfile(
    JSON.parse(readFileSync(join(REPO_ROOT, SITE_SAFE_SOURCE_PATH), "utf8")),
    manifest,
    definitions,
  );

  const ts = await format(
    `${TS_HEADER}export const A2UI_CATALOG_VERSION = ${JSON.stringify(source.version)};\n\n` +
      `export const A2UI_CATALOG_SCHEMA: A2uiCatalogSchema = ${JSON.stringify(catalog, null, 2)};\n`,
    CATALOG_TS_PATH,
  );
  const chartsTs = await format(
    `${CHARTS_TS_HEADER}export const CHARTS_A2UI_CATALOG_SCHEMA: ChartsA2uiCatalogSchema = ${JSON.stringify(charts, null, 2)};\n`,
    CHARTS_CATALOG_TS_PATH,
  );

  const siteSafeTs = await format(
    `${SITE_SAFE_TS_HEADER}export const SITE_SAFE_PROFILE: A2uiProfile = ${JSON.stringify(siteSafe, null, 2)};\n`,
    SITE_SAFE_TS_PATH,
  );

  const dataTs = await format(
    `${DATA_TS_HEADER}export const DATA_A2UI_CATALOG_SCHEMA: DataA2uiCatalogSchema = ${JSON.stringify(data, null, 2)};\n`,
    DATA_CATALOG_TS_PATH,
  );

  // Bundle against the FRESH catalog: esbuild reads catalog.generated.ts from disk, so
  // hand it the rendered text through a plugin instead of the (possibly stale) file.
  const result = await build({
    stdin: { contents: ENTRY, resolveDir: CORE_DIR, loader: "ts", sourcefile: "entry.ts" },
    absWorkingDir: REPO_ROOT,
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    charset: "ascii",
    legalComments: "none",
    write: false,
    logLevel: "silent",
    plugins: [
      {
        name: "fresh-catalog",
        setup(b) {
          // A repo-relative virtual path: esbuild prints it in a comment inside the
          // bundle, and a machine-specific absolute path must never be committed.
          b.onResolve({ filter: /catalog\.generated$/ }, () => ({
            path: "packages/ai/src/a2ui/core/catalog.generated.ts",
            namespace: "fresh",
          }));
          b.onLoad({ filter: /.*/, namespace: "fresh" }, () => ({
            contents: ts,
            loader: "ts",
            resolveDir: CORE_DIR,
          }));
          // The profile, likewise.
          b.onResolve({ filter: /site-safe\.generated$/ }, () => ({
            path: SITE_SAFE_TS_PATH,
            namespace: "fresh-profile",
          }));
          b.onLoad({ filter: /.*/, namespace: "fresh-profile" }, () => ({
            contents: siteSafeTs,
            loader: "ts",
            resolveDir: CORE_DIR,
          }));
          // The charts half, as a virtual module (its `import type` line is erased by esbuild).
          b.onResolve({ filter: /^a2ui-charts-catalog$/ }, () => ({
            path: "packages/charts/src/a2ui/catalog.generated.ts",
            namespace: "fresh-charts",
          }));
          b.onLoad({ filter: /.*/, namespace: "fresh-charts" }, () => ({
            contents: chartsTs.replace(/^import type [^\n]*\n/m, ""),
            loader: "ts",
            resolveDir: CORE_DIR,
          }));
          // The data half, likewise.
          b.onResolve({ filter: /^a2ui-data-catalog$/ }, () => ({
            path: "packages/data/src/a2ui/catalog.generated.ts",
            namespace: "fresh-data",
          }));
          b.onLoad({ filter: /.*/, namespace: "fresh-data" }, () => ({
            contents: dataTs.replace(/^import type [^\n]*\n/m, ""),
            loader: "ts",
            resolveDir: CORE_DIR,
          }));
        },
      },
    ],
  });
  const bundleText = result.outputFiles[0].text;
  const bundle = await format(BUNDLE_HEADER + bundleText, BUNDLE_PATH);

  const mod = await import(
    `data:text/javascript;base64,${Buffer.from(bundleText).toString("base64")}`
  );
  // The published schema covers EVERY shipped catalog (ui + charts): an agent reads one
  // contract; the app binds the catalogs it installs and unknown types fail at render.
  const schema = await format(
    `${JSON.stringify(
      mod.buildA2uiSurfaceSchema({
        ...mod.A2UI_CATALOG_SCHEMA,
        ...mod.CHARTS_A2UI_CATALOG_SCHEMA,
        ...mod.DATA_A2UI_CATALOG_SCHEMA,
      }),
      null,
      2,
    )}\n`,
    SCHEMA_PATH,
  );
  const siteSafeSchema = await format(
    `${JSON.stringify(mod.buildA2uiProfileSchema(siteSafe), null, 2)}\n`,
    SITE_SAFE_SCHEMA_PATH,
  );
  return {
    [CATALOG_TS_PATH]: ts,
    [SITE_SAFE_TS_PATH]: siteSafeTs,
    [SITE_SAFE_SCHEMA_PATH]: siteSafeSchema,
    [profileVersionPath(siteSafe)]: await format(
      `${JSON.stringify(siteSafe, null, 2)}\n`,
      profileVersionPath(siteSafe),
    ),
    [CHARTS_CATALOG_TS_PATH]: chartsTs,
    [DATA_CATALOG_TS_PATH]: dataTs,
    [BUNDLE_PATH]: bundle,
    [SCHEMA_PATH]: schema,
  };
}

export async function main(argv = process.argv.slice(2)) {
  const check = argv.includes("--check");
  const artifacts = await renderA2uiArtifacts();
  const stale = [];
  for (const [file, content] of Object.entries(artifacts)) {
    const abs = join(REPO_ROOT, file);
    const current = existsSync(abs) ? readFileSync(abs, "utf8") : null;
    if (current === content) continue;
    if (check) {
      stale.push(file);
      continue;
    }
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    console.log(`gen-a2ui-catalog: wrote ${file}`);
  }
  if (stale.length) {
    console.error(`gen-a2ui-catalog: stale — ${stale.join(", ")}. Run \`pnpm gen\`.`);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
