/**
 * chart-spec-schema.mjs (#637) — the CLOSED catalog schema of `AnyChartSpec`, read off the
 * TypeScript type itself (`packages/charts/src/auto-chart/chart-spec.ts`), so the schema a
 * stored chart is checked against and the type `AutoChart` renders cannot drift: a new
 * field appears here on the next `pnpm gen`, and `pnpm gen --check` fails until it does.
 *
 * `AnyChartSpec` is a union (#681): the flat spec, plus one closed alternative per spec made
 * of connections, told apart by its `type`.
 *
 * Closed at every depth: every object lists its keys, every array types its items. Only
 * keys that are DATA stay open (a row's columns, a map feature's properties), and their
 * values are plain scalars.
 *
 * Paint fails closed. A property whose name says colour (`PAINT_NAME`) and whose value is
 * free text stops the build until `PAINT_POLICY` says what a stored tree may put there, so
 * a colour field added to the component can never reach the catalog unnoticed.
 *
 * `annotated` (#677) reads the same type for a person: each property keeps its JSDoc as
 * `description`, each object its type's `name`, and a type that holds itself becomes a
 * `$ref` into `definitions` where the catalog, which has no references, unrolls it.
 * `gen-chart-spec-schema.mjs` publishes that reading.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { hasFreeText, PAINT_NAME } from "./profile-rules.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const CHART_SPEC_PATH = "packages/charts/src/auto-chart/chart-spec.ts";

/** A reference to a theme token — on theme by construction. No fallback part, so no literal. */
export const THEME_TOKEN_PATTERN = "^var\\(--[a-z][a-z0-9-]*\\)$";

/** The only token a series paints: AutoChart draws any other one in the palette (`isChartSeriesToken`). */
export const SERIES_TOKEN_PATTERN = "^var\\(--chart-(?:[1-9]|1[0-2])\\)$";

const themeToken = (instead, pattern = THEME_TOKEN_PATTERN) => ({
  type: "string",
  pattern,
  deprecated: true,
  description: `Deprecated — ${instead} Until 7.0.0 a theme token such as \`var(--chart-2)\` is still read; a colour value is refused.`,
});

/** What a stored tree may put in each field that names a colour, by path inside the spec. */
const PAINT_POLICY = {
  "series[].color": themeToken(
    'name a theme role in `tone` ("series-3", "positive"), or leave it out: series take the theme\'s chart colours in order.',
    SERIES_TOKEN_PATTERN,
  ),
  "colorBy.colors": {
    type: "object",
    additionalProperties: { type: "string", pattern: THEME_TOKEN_PATTERN },
    deprecated: true,
    description:
      "Deprecated — leave it out: categories take the theme's chart colours in order. Until 7.0.0 a theme token such as `var(--chart-2)` is still read; a colour value is refused.",
  },
  "annotations[].color": {
    type: "string",
    anyOf: [
      { type: "string", pattern: "^(muted|series:.+)$" },
      themeToken('use "muted" or "series:<key>".'),
    ],
  },
  "shapes[].style.color": themeToken("leave it out: a shape takes the theme's muted ink."),
  // Not paint: the row field whose number picks a step of the theme's ramp.
  "symbols.colorBy": { type: "string" },
};

/** A value a data cell may hold. */
const SCALAR = {
  type: "any",
  anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }, { type: "null" }],
};

/** How often a self-referencing type is unrolled: deeper than any chart draws. */
const DEFAULT_UNROLL = 2;
const UNROLL = { TreemapNode: 8 };

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** References of this repository (an issue, a decision) that mean nothing to an app author. */
const INTERNAL_REF = String.raw`(?:RM-\d+|ADR \d+(?: §[\d–-]+)?|#\d+)`;

/** A JSDoc text as plain sentences: links by name, one line per paragraph or list item. */
export function plainDoc(text) {
  return text
    .replace(
      /\{@link\s+([^\s}|]+)(?:[|\s]+([^}]+))?\}/g,
      (_, name, label) => label ?? `\`${name}\``,
    )
    .replace(new RegExp(`\\s*\\(${INTERNAL_REF}(?:\\s*[/,]\\s*${INTERNAL_REF})*\\)`, "g"), "")
    .replace(new RegExp(`(?:,| —| ×)\\s*${INTERNAL_REF}`, "g"), "")
    .replace(new RegExp(`${INTERNAL_REF}[,:]\\s*`, "g"), "")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*(?!\s*- )/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

const schemaCache = new Map();

/**
 * The closed schema of `typeName` in `file`. Memoised: the type program costs seconds and
 * one gen asks more than once.
 */
export function chartSpecSchema({
  file = CHART_SPEC_PATH,
  typeName = "AnyChartSpec",
  annotated = false,
} = {}) {
  const cacheKey = `${file}#${typeName}#${annotated}`;
  if (!schemaCache.has(cacheKey)) schemaCache.set(cacheKey, readSchema(file, typeName, annotated));
  return structuredClone(schemaCache.get(cacheKey));
}

function readSchema(file, typeName, annotated) {
  const abs = join(REPO_ROOT, file);
  const program = ts.createProgram([abs], {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(abs);
  const symbol =
    source &&
    checker
      .getExportsOfModule(checker.getSymbolAtLocation(source))
      .find((s) => s.name === typeName);
  if (!symbol) throw new Error(`chart-spec-schema: ${file} does not export "${typeName}"`);

  const usedPolicies = new Set();
  const refuse = (path, why) => {
    throw new Error(`chart-spec-schema: ${typeName}.${path || "(root)"} ${why}`);
  };

  /** `annotated`: the types that hold themselves, and the schema of each, by name. */
  const recursive = new Set();
  const definitions = {};

  /** `annotated`: what the JSDoc of a property or a type says. */
  function docs(symbol) {
    if (!annotated || !symbol) return {};
    const text = ts.displayPartsToString(symbol.getDocumentationComment(checker));
    const tag = symbol.getJsDocTags(checker).find((t) => t.name === "deprecated");
    const note = tag ? `Deprecated. ${ts.displayPartsToString(tag.text)}` : "";
    const description = plainDoc([text, note].filter(Boolean).join("\n\n"));
    return { ...(description ? { description } : {}), ...(tag ? { deprecated: true } : {}) };
  }

  /**
   * `annotated`: the text of a field. What the field says comes first, then what its type says:
   * the schema's own text, or that of the alias a union was declared by (the checker drops it).
   */
  function fieldDocs(prop, schema) {
    if (!annotated) return {};
    const own = docs(prop);
    const declared = prop.valueDeclaration?.type;
    let alias;
    if (declared && ts.isTypeReferenceNode(declared) && schema.anyOf) {
      alias = checker.getSymbolAtLocation(declared.typeName);
      if (alias && alias.flags & ts.SymbolFlags.Alias) alias = checker.getAliasedSymbol(alias);
      if (alias?.declarations?.some((d) => d.getSourceFile().isDeclarationFile)) alias = undefined;
    }
    const ofType = schema.description ?? docs(alias).description;
    const description = [...new Set([own.description, ofType].filter(Boolean))].join("\n\n");
    return { ...own, ...(description ? { description } : {}) };
  }

  /** A type → its schema, or `null` when JSON cannot carry it (a function, a `Date`, `never`). */
  function toSchema(type, path, seen) {
    if (type.isUnion()) return unionSchema(type, path, seen);
    const { flags } = type;
    if (flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Never)) return null;
    if (flags & ts.TypeFlags.Null) return { type: "null" };
    if (type.isStringLiteral()) return { type: "string", enum: [type.value] };
    if (type.isNumberLiteral()) return { type: "number", enum: [type.value] };
    if (flags & ts.TypeFlags.BooleanLike) return { type: "boolean" };
    if (flags & ts.TypeFlags.TemplateLiteral) {
      const body = type.types
        .map(
          (t, i) =>
            (t.flags & ts.TypeFlags.Number ? "\\d+" : ".*") + escapeRegExp(type.texts[i + 1]),
        )
        .join("");
      return { type: "string", pattern: `^${escapeRegExp(type.texts[0])}${body}$` };
    }
    if (flags & ts.TypeFlags.StringLike) return { type: "string" };
    if (flags & ts.TypeFlags.NumberLike) return { type: "number" };
    // `string & {}` — the "any string, but keep the suggestions" idiom.
    if (type.isIntersection() && type.types.some((t) => t.flags & ts.TypeFlags.StringLike))
      return { type: "string" };
    if (flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))
      refuse(path, "is untyped, so its schema would be open — give the field a real type");
    if (type.getCallSignatures().length) return null;
    if (type.symbol?.name === "Date") return null;
    return objectSchema(type, path, seen);
  }

  function unionSchema(type, path, seen) {
    // `ReactNode`: all a serialised spec can carry of it is text.
    if (type.types.some((t) => /^React(Element|Portal)$/.test(t.symbol?.name ?? "")))
      return { type: "string" };
    const alternatives = [];
    const add = (schema) => {
      if (schema && !alternatives.some((a) => JSON.stringify(a) === JSON.stringify(schema)))
        alternatives.push(schema);
    };
    const literals = { string: [], number: [] };
    for (const member of type.types) {
      const schema = toSchema(member, path, seen);
      if (schema?.enum && (member.isStringLiteral() || member.isNumberLiteral()))
        literals[schema.type].push(...schema.enum);
      else add(schema);
    }
    for (const kind of ["number", "string"]) {
      if (literals[kind].length && !alternatives.some((a) => a.type === kind && !a.pattern))
        alternatives.unshift({ type: kind, enum: literals[kind].sort() });
    }
    if (!alternatives.length) return null;
    if (alternatives.length === 1) return alternatives[0];
    const kinds = new Set(alternatives.map((a) => a.type));
    return { type: kinds.size === 1 ? [...kinds][0] : "any", anyOf: alternatives };
  }

  function objectSchema(type, path, seen) {
    if (checker.isTupleType(type)) {
      const members = checker.getTypeArguments(type);
      const items = members.map((m) => toSchema(m, `${path}[]`, seen));
      const distinct = [...new Map(items.map((s) => [JSON.stringify(s), s])).values()];
      return {
        type: "array",
        items: distinct.length === 1 ? distinct[0] : { type: "any", anyOf: distinct },
        minItems: type.target.minLength,
        ...(type.target.hasRestElement ? {} : { maxItems: members.length }),
      };
    }
    if (checker.isArrayType(type)) {
      const items = toSchema(checker.getTypeArguments(type)[0], `${path}[]`, seen);
      return items ? { type: "array", items } : null;
    }

    const name = type.symbol?.name ?? "";
    if (annotated && seen.includes(type)) {
      recursive.add(type);
      return { type: "object", $ref: name };
    }
    const depth = seen.filter((t) => t === type).length;
    if (depth >= (UNROLL[name] ?? DEFAULT_UNROLL)) return null;
    const inner = [...seen, type];

    const index = checker
      .getIndexInfosOfType(type)
      .find((i) => i.keyType.flags & ts.TypeFlags.String);
    let additionalProperties;
    if (index) {
      additionalProperties =
        index.type.flags & (ts.TypeFlags.Unknown | ts.TypeFlags.Any)
          ? structuredClone(SCALAR)
          : toSchema(index.type, `${path}{}`, inner);
    }

    const properties = {};
    const requiredProperties = [];
    for (const prop of checker.getPropertiesOfType(type)) {
      const propPath = path ? `${path}.${prop.name}` : prop.name;
      let schema;
      if (PAINT_POLICY[propPath]) {
        usedPolicies.add(propPath);
        schema = structuredClone(PAINT_POLICY[propPath]);
      } else {
        schema = toSchema(checker.getTypeOfSymbol(prop), propPath, inner);
        if (schema && PAINT_NAME.test(prop.name) && hasFreeText(schema))
          refuse(
            propPath,
            "is named like paint and takes free text — say in PAINT_POLICY what a stored tree may put there",
          );
      }
      if (!schema) continue;
      properties[prop.name] = PAINT_POLICY[propPath]
        ? { ...docs(prop), ...schema }
        : { ...schema, ...fieldDocs(prop, schema) };
      if (!(prop.flags & ts.SymbolFlags.Optional)) requiredProperties.push(prop.name);
    }
    if (!Object.keys(properties).length && !additionalProperties)
      refuse(path, `is an object with no readable keys (${checker.typeToString(type)})`);
    const schema = {
      ...(annotated && name && !name.startsWith("__") ? { name, ...docs(type.symbol) } : {}),
      type: "object",
      ...(Object.keys(properties).length ? { properties } : {}),
      ...(requiredProperties.length ? { requiredProperties } : {}),
      ...(additionalProperties ? { additionalProperties } : {}),
    };
    if (!recursive.has(type)) return schema;
    if (definitions[name] && JSON.stringify(definitions[name]) !== JSON.stringify(schema))
      refuse(path, `meets two different types called "${name}" that hold themselves`);
    definitions[name] = schema;
    return { type: "object", $ref: name };
  }

  const schema = toSchema(checker.getDeclaredTypeOfSymbol(symbol), "", []);
  const unused = Object.keys(PAINT_POLICY).filter((path) => !usedPolicies.has(path));
  if (typeName === "AnyChartSpec" && unused.length)
    throw new Error(
      `chart-spec-schema: PAINT_POLICY names ${unused.join(", ")}, which AnyChartSpec no longer has`,
    );
  // A missing `data` / `x` / `series` is `validateChartSpec`'s question, not the shape's:
  // a treemap carries `hierarchy` instead, and AutoChart draws its own empty state.
  // The one thing kept is a one-value `type`: it is how the validator knows which
  // alternative of the union a spec meant.
  // `annotated` keeps what a spec made of connections needs: it has no such other shape.
  for (const alternative of schema.anyOf ?? [schema]) {
    if (annotated && alternative.properties?.type?.enum?.length === 1) continue;
    if (alternative.properties?.type?.enum?.length === 1) alternative.requiredProperties = ["type"];
    else delete alternative.requiredProperties;
  }
  if (Object.keys(definitions).length) schema.definitions = definitions;
  return schema;
}
