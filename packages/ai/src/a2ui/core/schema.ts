/**
 * schema.ts — the A2UI surface as a JSON Schema (draft 2020-12), built from the
 * catalog so editors, structured-output modes and JSON-Schema validators see the
 * SAME contract `validateA2uiSurface` enforces. Published as
 * `@elabs-ai/components-ai/a2ui/schema.json` and printed by `brand-ui a2ui schema`.
 */
import { bindingKeywords } from "./binding";
import {
  A2UI_COMMON_PROPS,
  A2UI_VERSION,
  type A2uiCatalogSchema,
  type A2uiCatalogTypeSchema,
  type A2uiProfile,
  A2UI_TEXT_CHILD,
  a2uiReadableVersionPattern,
  a2uiRequiredStamp,
  a2uiRootTypes,
  a2uiTitleMaxLength,
  type A2uiPropSchema,
  type A2uiSlotSchema,
} from "./spec";

export const A2UI_SURFACE_SCHEMA_ID =
  "https://github.com/mreimitz/elabs-components/packages/ai/schemas/a2ui-surface.v1.schema.json";

type JsonSchema = Record<string, unknown>;

function propSchema(p: A2uiPropSchema): JsonSchema {
  const base: JsonSchema = {};
  if (p.description) base.description = p.description;
  if (p.default !== undefined) base.default = p.default;
  // JSON Schema draft 2020-12's own `deprecated` keyword — kept in the catalog until
  // 7.0.0 (ADR 0042 §8); the replacement name lives in `description`.
  if (p.deprecated) base.deprecated = true;
  if (p.enum) return { ...base, enum: p.enum };
  // `anyOf`, never `oneOf`: a published `oneOf` over overlapping object alternatives
  // (e.g. `{ aspect }` vs `{ base, medium?, narrow? }`) rejects a value that legitimately
  // matches only one of them, because ajv still has to try every branch and any structural
  // ambiguity between them trips "should match exactly one" — see `spec.ts`'s `anyOf` doc.
  if (p.anyOf) return { ...base, anyOf: p.anyOf.map(propSchema) };
  switch (p.type) {
    case "string":
    case "text":
      return {
        ...base,
        type: "string",
        ...(p.pattern ? { pattern: p.pattern } : {}),
        ...(p.maxLength !== undefined ? { maxLength: p.maxLength } : {}),
      };
    case "number":
      return {
        ...base,
        type: "number",
        ...(p.minimum !== undefined ? { minimum: p.minimum } : {}),
        ...(p.maximum !== undefined ? { maximum: p.maximum } : {}),
      };
    case "boolean":
    case "null":
      return { ...base, type: p.type };
    case "array":
      return {
        ...base,
        type: "array",
        ...(p.items ? { items: propSchema(p.items) } : {}),
        ...(p.minItems !== undefined ? { minItems: p.minItems } : {}),
        ...(p.maxItems !== undefined ? { maxItems: p.maxItems } : {}),
      };
    case "object":
      return {
        ...base,
        type: "object",
        ...(p.properties
          ? {
              properties: Object.fromEntries(
                Object.entries(p.properties).map(([n, sub]) => [n, propSchema(sub)]),
              ),
              ...(p.requiredProperties?.length ? { required: p.requiredProperties } : {}),
            }
          : {}),
        ...(p.additionalProperties
          ? { additionalProperties: propSchema(p.additionalProperties) }
          : p.properties
            ? { additionalProperties: false }
            : {}),
      };
    case "node":
      return {
        ...base,
        anyOf: [
          { type: "string" },
          { type: "number" },
          { $ref: "#/$defs/element" },
          { type: "array", items: { $ref: "#/$defs/node" } },
        ],
      };
    default:
      return base;
  }
}

/** Does `type` declare its parents, without `parent` among them? */
const refusesParent = (type: string, parent: string, catalog: A2uiCatalogSchema): boolean =>
  catalog[type]?.parents?.includes(parent) === false;

/**
 * One node out of `accepts`, inside `parent` (absent: as the root). A type the catalog lacks
 * (a host narrowed the profile) is left out: the validator refuses it as unknown, and a `$ref`
 * to it would break the document. So is a type that does not sit in `parent`.
 *
 * A `$ref` is a URI fragment: the colon of a host type (`atlas:AtlasChart`) is allowed there
 * as it is, and `defineSiteProfile` lets no other special character into a name.
 */
function nodeOf(
  accepts: string[],
  catalog: A2uiCatalogSchema,
  parent?: string,
  maxLength?: number,
): JsonSchema {
  const alternatives = accepts.flatMap((t): JsonSchema[] => {
    if (t === A2UI_TEXT_CHILD)
      return [{ type: "string", ...(maxLength !== undefined ? { maxLength } : {}) }];
    if (!Object.hasOwn(catalog, t)) return [];
    if (parent !== undefined && refusesParent(t, parent, catalog)) return [];
    return [{ $ref: `#/$defs/${t}` }];
  });
  // `anyOf` may not be empty; `not: {}` is the schema nothing matches.
  return alternatives.length ? { anyOf: alternatives } : { not: {} };
}

/** What `children` holds: the listed types, or else every type that sits in `parent`. */
function childSchema(
  parent: string,
  { childTypes }: A2uiCatalogTypeSchema,
  catalog: A2uiCatalogSchema,
): JsonSchema {
  if (childTypes) return nodeOf(childTypes, catalog, parent);
  const types = Object.keys(catalog).sort();
  return types.some((t) => refusesParent(t, parent, catalog))
    ? nodeOf([A2UI_TEXT_CHILD, ...types], catalog, parent)
    : { $ref: "#/$defs/node" };
}

function slotSchema(slot: A2uiSlotSchema, parent: string, catalog: A2uiCatalogSchema): JsonSchema {
  const one = nodeOf(slot.accepts, catalog, parent, slot.maxLength);
  return {
    ...(slot.description ? { description: slot.description } : {}),
    anyOf: [
      one,
      { type: "array", items: one, ...(slot.max !== undefined ? { maxItems: slot.max } : {}) },
    ],
  };
}

/** `requiredUnless` as keywords of the `props` object: the prop is there, or the other is true. */
const requiredUnlessKeywords = (props: Record<string, A2uiPropSchema>): JsonSchema[] =>
  Object.entries(props).flatMap(([name, { requiredUnless: unless }]) =>
    unless === undefined
      ? []
      : [
          {
            anyOf: [
              { required: [name] },
              { required: [unless], properties: { [unless]: { const: true } } },
            ],
          },
        ],
  );

function elementSchema(
  type: string,
  entry: A2uiCatalogTypeSchema,
  catalog: A2uiCatalogSchema,
): JsonSchema {
  const props =
    entry.builtin || entry.commonProps === false
      ? entry.props
      : { ...A2UI_COMMON_PROPS, ...entry.props };
  const slots = entry.slots ?? {};
  const required = [...Object.entries(entry.props), ...Object.entries(slots)]
    .filter(([, p]) => p.required)
    .map(([name]) => name);
  const between = [
    ...((bindingKeywords(entry.binding).allOf as JsonSchema[] | undefined) ?? []),
    ...requiredUnlessKeywords(entry.props),
  ];
  // A nested data field is missed only when the prop around it is there.
  const needsProps =
    required.length > 0 ||
    Object.values(entry.props).some((p) => p.requiredUnless !== undefined) ||
    entry.binding?.required?.some((path) => !path.includes("."));
  const properties: JsonSchema = {
    type: { const: type },
    id: {
      type: "string",
      ...(entry.idMaxLength !== undefined ? { maxLength: entry.idMaxLength } : {}),
    },
    props: {
      type: "object",
      properties: Object.fromEntries([
        ...Object.entries(props).map(([n, p]) => [n, propSchema(p)]),
        ...Object.entries(slots).map(([n, s]) => [n, slotSchema(s, type, catalog)]),
      ]),
      ...(required.length ? { required } : {}),
      ...(between.length ? { allOf: between } : {}),
      additionalProperties: false,
    },
    on: {
      type: "object",
      properties: Object.fromEntries(
        Object.keys(entry.events).map((ev) => [ev, { $ref: "#/$defs/action" }]),
      ),
      additionalProperties: false,
    },
  };
  if (entry.children) {
    properties.children = {
      type: "array",
      items: childSchema(type, entry, catalog),
    };
  }
  return {
    type: "object",
    ...(entry.summary ? { description: entry.summary } : {}),
    ...(entry.status === "deprecated" ? { deprecated: true } : {}),
    properties,
    required: needsProps ? ["type", "props"] : ["type"],
    additionalProperties: false,
  };
}

/** What names a published schema document. */
export interface A2uiSchemaMeta {
  id?: string;
  title?: string;
  description?: string;
}

/**
 * The JSON Schema document of a profile (`site-safe`). A host that publishes a profile of its
 * own (`defineSiteProfile`) gives the document its own `id` in `meta`: the default is the
 * address of the shipped one.
 */
export function buildA2uiProfileSchema(
  { profile, profileVersion, components }: A2uiProfile,
  meta: A2uiSchemaMeta = {},
): JsonSchema {
  return buildA2uiSurfaceSchema(components, {
    id: A2UI_SURFACE_SCHEMA_ID.replace("a2ui-surface.v1", `a2ui-surface.${profile}.v1`),
    title: `A2UI surface v1, ${profile} profile ${profileVersion} (brand-ui)`,
    description: `A stored page as data, under the ${profile} profile: every type, prop, slot and parent is listed, and nothing else is accepted.`,
    ...meta,
  });
}

/**
 * Build the JSON Schema document for `catalog`. Deterministic: sorted types.
 *
 * Only `validateA2uiSurface` enforces what JSON Schema cannot express. It cannot limit how
 * deep a recursive structure nests (`A2UI_MAX_DEPTH`): a host that checks untrusted trees
 * with the published schema alone needs its own depth limit first. Nor can it see a repeated
 * element `id`, or whether a page, an anchor, an asset, a table or a view exists (`refersTo`).
 * It sees rich text through one pattern, which lets a few texts pass that the parser refuses
 * (`rich-text.ts`).
 */
export function buildA2uiSurfaceSchema(
  catalog: A2uiCatalogSchema,
  meta: A2uiSchemaMeta = {},
): JsonSchema {
  const types = Object.keys(catalog).sort();
  const roots = a2uiRootTypes(catalog);
  const titleMaxLength = a2uiTitleMaxLength(catalog);
  const stamp = a2uiRequiredStamp(catalog);
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: meta.id ?? A2UI_SURFACE_SCHEMA_ID,
    title: meta.title ?? "A2UI surface v1 (brand-ui)",
    description:
      meta.description ??
      "An agent-designed screen as data: a tree of brand-ui catalog nodes. Every `type` is a catalog entry, props are checked per type, and `on` binds catalog events to host actions. Text is a plain string child.",
    type: "object",
    properties: {
      a2ui: { const: A2UI_VERSION },
      profile: {
        ...(stamp ? { const: stamp.profile } : {}),
        description: "The profile the tree was written against.",
      },
      profileVersion: {
        ...(stamp
          ? { type: "string", pattern: a2uiReadableVersionPattern(stamp.profileVersion) }
          : {}),
        description: stamp
          ? `The version of the profile's rules, MAJOR.MINOR.PATCH. Write "${stamp.profileVersion}"; a newer major version is refused.`
          : "The version of that profile's rules, MAJOR.MINOR.PATCH.",
      },
      title: {
        type: "string",
        description: roots?.some((type) => catalog[type]!.page)
          ? "The title of the page, for its tab and for search results. Every page should have one."
          : "Accessible name of the surface region.",
        ...(titleMaxLength !== undefined ? { maxLength: titleMaxLength } : {}),
      },
      root: roots ? nodeOf(roots.sort(), catalog) : { $ref: "#/$defs/node" },
    },
    required: ["a2ui", ...(stamp ? ["profile", "profileVersion"] : []), "root"],
    // Closed for a catalog that declares its roots; otherwise the validator ignores unknown
    // keys of the envelope, and so does the schema.
    ...(roots ? { additionalProperties: false } : {}),
    $defs: {
      action: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 1, description: "The host-side verb." },
          payload: { description: "Free JSON attached to the action." },
        },
        required: ["name"],
        additionalProperties: false,
      },
      node: { anyOf: [{ type: "string" }, { $ref: "#/$defs/element" }] },
      element: { oneOf: types.map((t) => ({ $ref: `#/$defs/${t}` })) },
      ...Object.fromEntries(types.map((t) => [t, elementSchema(t, catalog[t]!, catalog)])),
    },
  };
}
