/**
 * profile-rules.ts — what makes a profile type closed: no open prop, no paint, a limit on
 * every free text, a place in the tree. `pnpm gen` applies these rules to the shipped blocks
 * (`packages/cli/scripts/profile-rules.mjs` loads this file) and `defineSiteProfile` to a
 * host's own types, so the two cannot drift. Internal: not part of the public core.
 */
import {
  A2UI_TEXT_CHILD,
  type A2uiCatalogSchema,
  type A2uiCatalogTypeSchema,
  type A2uiGuidance,
  type A2uiHeadingRule,
  type A2uiPropSchema,
  type A2uiSlotSchema,
} from "./spec";

export { closedBinding } from "./binding";
export {
  A2UI_IMAGE_SOURCE_SCHEMA,
  A2UI_LINK_TARGET_SCHEMA,
  A2UI_VISIBLE_TEXT_PATTERN,
} from "./link";
export { A2UI_LANGUAGE_TAG_SCHEMA } from "./page";
export { A2UI_RICH_TEXT_SCHEMA } from "./rich-text";

/** Throws, naming the type and the `path` inside it (`""`: the type itself). */
export type Refuse = (path: string, why: string) => never;

export interface ClosedOptions {
  /**
   * The schema was read from a TypeScript type that has its own paint policy
   * (`chart-spec-schema.mjs`): its texts need no length and its data may have free keys.
   */
  shape?: boolean;
}

/** A shipped type's name. A colon is left to host types: `<host>:<Type>`. */
export const TYPE_NAME = /^[A-Z][A-Za-z0-9]*$/;

/** A prop whose name says paint; it may not take free text. */
export const PAINT_NAME =
  /colou?r|fill|stroke|paint|background|gradient|shadow|^ink$|class|style$|^css|^vars$/i;

/** Keys no stored tree carries at any depth: a way to style or to run code. */
const NEVER_IN_PROFILE = /^(class|className|style|css|vars|on[A-Z].*|dangerously[A-Z].*)$/;
/** Keys that may name a target (`{ "asset": … }`), but never as a free string. */
const LINK_NAME = /^(href|src|url)$/i;
/**
 * Props that never reach a component as written. `ref` is not one of them: React 19 hands it
 * to a function component like any other prop (React 18 drops it, with a warning).
 */
const REACT_NAME = /^(children|key)$/;

/** A colour or a CSS function, where a closed list should hold words. */
const CSS_VALUE = /^\s*(#[0-9a-f]{3,8}\s*$|[a-z-]+\()/i;
/** No pattern may let one of these through; `.*` lets all of them. */
const NEVER_MATCHED = [
  "#f00",
  "#ff0000",
  "rgb(255,0,0)",
  "oklch(0.7 0.2 20)",
  "var(--chart-1)",
  "url(//example.com)",
  "javascript:alert(1)",
];

const REFERENCE_KINDS = ["page", "anchor", "asset", "table", "view"];
const VALUE_TYPES = ["string", "text", "number", "boolean", "null", "array", "object"];
const SCHEMA_KEYS = new Set(
  (
    "type enum required requiredUnless default description deprecated anyOf properties requiredProperties " +
    "additionalProperties items minItems maxItems pattern format maxLength refersTo minimum maximum"
  ).split(" "),
);

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Is there free text at this property itself (not under a deeper, separately named one)? */
export function hasFreeText(schema: A2uiPropSchema): boolean {
  if (schema.enum) return false;
  if (Array.isArray(schema.anyOf)) return schema.anyOf.some(hasFreeText);
  if (schema.type === "array") return !schema.items || hasFreeText(schema.items);
  if (schema.type === "object")
    return schema.additionalProperties
      ? hasFreeText(schema.additionalProperties)
      : !schema.properties;
  return ["string", "text", "any", "node"].includes(schema.type);
}

/** Refuse a prop or key that is a hole because of its name. */
function checkName(
  name: string,
  schema: A2uiPropSchema,
  path: string,
  refuse: Refuse,
  { shape }: ClosedOptions,
): void {
  if (name in {}) refuse(path, "is a name every object already has");
  // A closed list is a word, not CSS: a number format's `style` is "currency" or "percent".
  if (NEVER_IN_PROFILE.test(name) && !(name === "style" && schema.enum))
    refuse(path, "may not be in a stored tree");
  if (LINK_NAME.test(name) && hasFreeText(schema)) refuse(path, "is a link that takes free text");
  if (!shape && PAINT_NAME.test(name) && hasFreeText(schema))
    refuse(path, "is named like paint and takes free text");
}

/** Text may read like a colour or a link: it is shown. Any other string may not. */
function checkPattern(pattern: string, shown: boolean, path: string, refuse: Refuse): void {
  let regex: RegExp | undefined;
  try {
    // With `u`, as the validator and JSON Schema read it.
    regex = new RegExp(pattern, "u");
  } catch {
    refuse(path, `has a "pattern" that is no regular expression`);
  }
  if (shown) return;
  const through = NEVER_MATCHED.find((sample) => regex?.test(sample));
  if (through) refuse(path, `has a "pattern" that lets ${JSON.stringify(through)} through`);
}

/** Refuse a limit that is no number, and a key that would be ignored. */
function checkKeywords(schema: A2uiPropSchema, path: string, refuse: Refuse): void {
  for (const key of Object.keys(schema))
    if (!SCHEMA_KEYS.has(key)) refuse(path, `has unknown key "${key}"`);
  for (const key of ["maxLength", "minItems", "maxItems"] as const)
    if (schema[key] !== undefined && !(Number.isInteger(schema[key]) && schema[key] >= 0))
      refuse(path, `"${key}" must be a whole number`);
  for (const key of ["minimum", "maximum"] as const)
    if (schema[key] !== undefined && !Number.isFinite(schema[key]))
      refuse(path, `"${key}" must be a number`);
}

/** A copy of `schema`, or a refusal when it is open at any depth. */
export function closedSchema(
  schema: A2uiPropSchema,
  path: string,
  refuse: Refuse,
  opts: ClosedOptions = {},
): A2uiPropSchema {
  if (!isRecord(schema)) refuse(path, "needs a schema");
  checkKeywords(schema, path, refuse);
  const inner = (sub: A2uiPropSchema, at: string) => {
    for (const key of ["required", "requiredUnless"])
      if (isRecord(sub) && key in sub)
        refuse(at, `has "${key}", which only a prop may — name it in "requiredProperties"`);
    return closedSchema(sub, at, refuse, opts);
  };
  const out = { ...schema };
  if (schema.refersTo !== undefined) {
    if (!REFERENCE_KINDS.includes(schema.refersTo))
      refuse(path, `has an unknown "refersTo" — use ${REFERENCE_KINDS.join(", ")}`);
    if (schema.type !== "string" || !schema.pattern)
      refuse(path, 'has a "refersTo", so it needs "type": "string" and a "pattern"');
  }
  if (schema.enum !== undefined) {
    const { enum: values } = schema;
    if (
      !Array.isArray(values) ||
      !values.length ||
      !values.every((v) => typeof v === "string" || Number.isFinite(v))
    )
      refuse(path, 'needs an "enum" of words or numbers');
    const css = values.find((v) => CSS_VALUE.test(String(v)));
    if (css !== undefined) refuse(path, `lists ${JSON.stringify(css)}, which is paint`);
    out.enum = [...values];
    out.type ??= typeof values[0] as "string" | "number";
    return out;
  }
  if (schema.anyOf !== undefined) {
    if (!Array.isArray(schema.anyOf) || !schema.anyOf.length)
      refuse(path, 'needs a non-empty "anyOf"');
    out.anyOf = schema.anyOf.map((alt) => inner(alt, path));
    return out;
  }
  if (!VALUE_TYPES.includes(schema.type))
    refuse(path, `is open (${schema.type}) — give it a type, or make it a slot`);
  if (schema.pattern !== undefined)
    checkPattern(schema.pattern, schema.type === "text", path, refuse);
  if (
    schema.format !== undefined &&
    !(schema.format === "https-url" && schema.type === "string") &&
    !(schema.format === "site-markdown-1" && schema.type === "text")
  )
    refuse(
      path,
      'has a "format", which is "https-url" on a "string", "site-markdown-1" on a "text", or nothing',
    );
  if (schema.type === "string" && !schema.pattern)
    refuse(path, 'is a string without a "pattern" — text a reader sees has "type": "text"');
  if (schema.type === "text" && schema.maxLength === undefined && !opts.shape)
    refuse(path, 'is text without a "maxLength"');
  if (schema.type === "array") {
    if (!schema.items) refuse(path, "is an array without an item schema");
    out.items = inner(schema.items, `${path}[]`);
  }
  if (schema.type === "object") {
    const { properties, additionalProperties, requiredProperties = [] } = schema;
    if (!properties && !additionalProperties) refuse(path, "is an object without a list of keys");
    if (additionalProperties && !opts.shape)
      refuse(path, 'is an object with free keys ("additionalProperties") — use a list of pairs');
    if (properties) {
      if (!isRecord(properties)) refuse(path, 'needs "properties" by name');
      out.properties = Object.fromEntries(
        Object.entries(properties).map(([name, sub]) => {
          const at = `${path}.${name}`;
          if (isRecord(sub)) checkName(name, sub, at, refuse, opts);
          return [name, inner(sub, at)];
        }),
      );
    }
    for (const name of requiredProperties)
      if (!Object.hasOwn(properties ?? {}, name))
        refuse(path, `requires "${name}", which it lacks`);
    if (additionalProperties) out.additionalProperties = inner(additionalProperties, `${path}{}`);
  }
  return out;
}

/** One prop of a type: `closedSchema`, and a name that is safe on a component. */
export function closedProp(
  name: string,
  schema: A2uiPropSchema,
  refuse: Refuse,
  opts: ClosedOptions = {},
): A2uiPropSchema {
  if (REACT_NAME.test(name)) refuse(name, "is a prop React keeps for itself");
  if (isRecord(schema)) checkName(name, schema, name, refuse, opts);
  return closedSchema(schema, name, refuse, opts);
}

/** `requiredUnless` names a boolean prop beside it; anything else would never let a tree pass. */
export function checkConditions(props: Record<string, A2uiPropSchema>, refuse: Refuse): void {
  for (const [name, { requiredUnless: unless, required }] of Object.entries(props)) {
    if (unless === undefined) continue;
    if (required) refuse(name, 'has both "required" and "requiredUnless"');
    if (!Object.hasOwn(props, unless) || props[unless]!.type !== "boolean")
      refuse(name, `has a "requiredUnless" that names no boolean prop: "${unless}"`);
  }
}

/**
 * A copy of a type's `headings`, or a refusal when one names no text prop or no level: it would
 * silently be missing from the outline of a page.
 */
export function closedHeadings(
  headings: A2uiHeadingRule[],
  props: Record<string, A2uiPropSchema>,
  refuse: Refuse,
): A2uiHeadingRule[] {
  if (!Array.isArray(headings) || !headings.length)
    return refuse("headings", 'needs a list of { "from", "level" }');
  return headings.map((heading) => {
    if (!isRecord(heading) || Object.keys(heading).some((key) => key !== "from" && key !== "level"))
      refuse("headings", 'takes only { "from", "level" }');
    const { from, level } = heading;
    let at: A2uiPropSchema | undefined = { type: "object", properties: props };
    for (const step of typeof from === "string" ? from.split(".") : [""]) {
      const name = step.replace(/\[\]$/, "");
      const next: A2uiPropSchema | undefined = Object.hasOwn(at?.properties ?? {}, name)
        ? at!.properties![name]
        : undefined;
      at = name === step ? next : next?.items;
    }
    if (at?.type !== "text") refuse("headings", `names no text prop: ${JSON.stringify(from)}`);
    const levels =
      typeof level === "string" && Object.hasOwn(props, level)
        ? (props[level]!.enum ?? [])
        : [level];
    if (!levels.length || !levels.every((n) => Number.isInteger(n) && +n >= 1 && +n <= 6))
      refuse("headings", `needs a "level" from 1 to 6, or a prop that lists such numbers`);
    return { from, level };
  });
}

/** Copies of a type's slots, or a refusal. `props` are the type's other props. */
export function closedSlots(
  slots: Record<string, A2uiSlotSchema>,
  props: Record<string, unknown>,
  refuse: Refuse,
): Record<string, A2uiSlotSchema> {
  return Object.fromEntries(
    Object.entries(slots).map(([name, slot]) => {
      if (Object.hasOwn(props, name)) refuse(name, "is both a prop and a slot");
      if (REACT_NAME.test(name)) refuse(name, "is a prop React keeps for itself");
      checkName(name, { type: "text" }, name, refuse, {});
      if (!Array.isArray(slot?.accepts) || !slot.accepts.length)
        refuse(name, 'needs a non-empty "accepts"');
      for (const key of Object.keys(slot))
        if (!["accepts", "max", "maxLength", "required", "description"].includes(key))
          refuse(name, `has unknown key "${key}"`);
      for (const key of ["max", "maxLength"] as const)
        if (slot[key] !== undefined && !(Number.isInteger(slot[key]) && slot[key] > 0))
          refuse(name, `"${key}" must be a whole number above 0`);
      if (slot.accepts.includes(A2UI_TEXT_CHILD) && slot.maxLength === undefined)
        refuse(name, 'takes text without a "maxLength"');
      return [name, { ...slot, accepts: [...slot.accepts] }];
    }),
  );
}

/** Where a type sits, how it renders and when to use it: all three must be said. */
export function checkDeclaration(
  {
    parents,
    rendering,
    guidance,
  }: Partial<Pick<A2uiCatalogTypeSchema, "parents" | "rendering" | "guidance">>,
  refuse: Refuse,
): void {
  if (rendering !== "server" && rendering !== "client")
    refuse("", 'needs "rendering": "server" or "client"');
  if (!Array.isArray(parents)) refuse("", 'needs "parents" ([] for a root)');
  const said = (v: unknown) => typeof v === "string" && v.trim() !== "";
  const { use, avoid } = guidance ?? {};
  if (!said(use) || !Array.isArray(avoid) || !avoid.length || !avoid.every(said))
    refuse("", 'needs "guidance": { "use", "avoid": [at least one] }');
  const { rules, example } = guidance ?? {};
  if (rules !== undefined && !(Array.isArray(rules) && rules.every(said)))
    refuse("", 'has "guidance.rules" that are not a list of sentences');
  if (example !== undefined && !(isRecord(example) && typeof example.type === "string"))
    refuse("", 'has a "guidance.example" that is no element');
}

/** A copy of a checked `guidance`. */
export function copyGuidance({ use, avoid, rules, example }: A2uiGuidance): A2uiGuidance {
  return {
    use,
    avoid: [...avoid],
    ...(rules ? { rules: [...rules] } : {}),
    ...(example ? { example: structuredClone(example) } : {}),
  };
}

/**
 * Put the `added` types into the tree: check that each sits somewhere and that its slots hold
 * what they accept, then list it in `childTypes` of every parent that takes children. Writes
 * only `childTypes`; a slot is never widened.
 */
export function composeTypes(
  components: A2uiCatalogSchema,
  added: string[],
  refuseFor: (type: string) => Refuse,
): void {
  const find = (type: string) => (Object.hasOwn(components, type) ? components[type] : undefined);
  const slotTypes = (entry: A2uiCatalogTypeSchema) =>
    new Set(Object.values(entry.slots ?? {}).flatMap((slot) => slot.accepts));
  for (const type of added) {
    const refuse: Refuse = refuseFor(type);
    const entry = components[type]!;
    for (const accepted of slotTypes(entry)) {
      if (accepted === A2UI_TEXT_CHILD) continue;
      const child = find(accepted);
      if (!child) refuse("", `has a slot for "${accepted}", which has no entry`);
      if (!child.parents?.includes(type))
        refuse("", `has a slot for "${accepted}", which does not list it in "parents"`);
    }
    for (const name of entry.parents ?? []) {
      const parent = find(name);
      if (!parent) refuse("", `names the parent "${name}", which has no entry`);
      if (!parent.children && !slotTypes(parent).has(type))
        refuse("", `names the parent "${name}", which takes no children and has no slot for it`);
    }
  }
  for (const [type, entry] of Object.entries(components)) {
    if (!entry.children) continue;
    const inSlot = slotTypes(entry);
    const blocks = added.filter((t) => components[t]!.parents?.includes(type) && !inSlot.has(t));
    const before = entry.childTypes ?? [];
    if (blocks.length)
      entry.childTypes = [
        ...before.filter((t) => t === A2UI_TEXT_CHILD),
        ...new Set([...before.filter((t) => t !== A2UI_TEXT_CHILD), ...blocks].sort()),
      ];
    if (added.includes(type) && !entry.childTypes?.length)
      refuseFor(type)("", "takes children, but no entry names it as a parent");
  }
}
