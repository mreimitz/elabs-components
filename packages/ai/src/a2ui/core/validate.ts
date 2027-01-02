/**
 * validate.ts — `validateA2uiSurface`: is this JSON a surface the catalog can
 * render? Never throws on data (a tree past `A2UI_MAX_DEPTH`, or one that contains itself, is
 * reported as `too-deep`), never repairs; every problem is a typed `A2uiError` with
 * a path, so an agent can fix its own output from the message and a host can
 * prune the failing subtree while streaming (`invalidNodePaths`).
 */
import {
  A2UI_COMMON_PROPS,
  A2UI_MAX_DEPTH,
  A2UI_PROFILE_VERSION_PATTERN,
  A2UI_TEXT_CHILD,
  A2UI_VERSION,
  a2uiReadableVersionPattern,
  a2uiRequiredStamp,
  a2uiRootTypes,
  a2uiTitleMaxLength,
  type A2uiAction,
  type A2uiCatalogSchema,
  type A2uiCatalogTypeSchema,
  type A2uiElement,
  type A2uiError,
  type A2uiNode,
  type A2uiProfileStamp,
  type A2uiPropSchema,
  type A2uiReferenceKind,
  type A2uiSlotSchema,
  type A2uiSurfaceSpec,
} from "./spec";
import { checkBinding } from "./binding";
import { A2UI_VISIBLE_TEXT_PATTERN, isA2uiHttpsUrl } from "./link";
import { A2UI_LANGUAGE_TAG_PATTERN, pageFindings } from "./page";
import { PAINT_NAME } from "./profile-rules";
import { type A2uiRichTextInline, parseA2uiRichText } from "./rich-text";

/**
 * What exists around the tree, as plain data: what a stored page may refer to. It says what
 * EXISTS, not what a reader may see; permission stays with the host.
 */
export interface A2uiSiteContext {
  /** Every page of the site, the one being checked included. */
  pages: readonly {
    id: string;
    /** For the host's own use; not checked. */
    route?: string;
    /** The element ids on the page that a link may point at. */
    anchors: readonly string[];
  }[];
  /** Every asset the tree may refer to, by id. `kind` is for the host's own use; not checked. */
  assets: Readonly<Record<string, { kind?: string }>>;
  /** Every table a `binding` may name, by id, with the ids of its views. Absent: there is none. */
  tables?: Readonly<Record<string, { views?: readonly string[] }>>;
  /**
   * The `id` of the page being checked. Its anchors are read from the tree, not from `pages`,
   * so a link from a page to itself sees the ids it has now.
   */
  currentPage?: string;
}

export interface A2uiValidateOptions {
  /** Turns on the reference checks. */
  context?: A2uiSiteContext;
}

/** `"checked"`: every prop marked `refersTo` was looked up. `"not-run"`: none was. */
export type A2uiReferenceStatus = "checked" | "not-run";

export type A2uiValidation =
  // `errors` means exactly what it always meant — blocking issues only, so
  // `errors.length === 0` ⇔ `ok`. Non-blocking issues (`deprecated-prop`, `deprecated-type`, and
  // what a page lacks for its readers, `page.ts`) live in `warnings` (ADR 0042 §8). A surface naming a deprecated prop is still `ok: true` with
  // one entry in `warnings` — never in `errors`.
  //
  // `warnings` is typed optional so a caller that constructs this type itself (a typed test
  // double, a wrapper) doesn't break on the new field — `validateA2uiSurface` itself ALWAYS
  // sets it (empty array when there are none). A result read straight from `validateA2uiSurface`
  // may keep reading `.warnings` directly; anything else should read `result.warnings ?? []`.
  (
    | { ok: true; spec: A2uiSurfaceSpec; errors: []; warnings?: A2uiError[] }
    | { ok: false; spec: A2uiSurfaceSpec | null; errors: A2uiError[]; warnings?: A2uiError[] }
  ) & {
    /**
     * Did the reference checks run? Without a `context` a profile says `"not-run"`: `ok` then
     * means well formed, not that its links and assets exist. Absent for the general catalog
     * checked without a context, which promises nothing about links.
     */
    references?: A2uiReferenceStatus;
  };

type Report = (e: Omit<A2uiError, "node">) => void;

/** `" from 40 to 4000"`, or nothing for a number without limits. */
function rangeText({ minimum, maximum }: A2uiPropSchema): string {
  if (minimum !== undefined && maximum !== undefined) return ` from ${minimum} to ${maximum}`;
  if (minimum !== undefined) return ` at least ${minimum}`;
  return maximum !== undefined ? ` at most ${maximum}` : "";
}

/** A short, human name for one alternative shape — `describeShape({type:"number"})` → `"a number"`. */
function describeShape(s: A2uiPropSchema): string {
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join("|");
  if (s.properties) {
    const parts = Object.keys(s.properties).map((k) =>
      s.requiredProperties?.includes(k) ? k : `${k}?`,
    );
    return `{ ${parts.join(", ")} }`;
  }
  switch (s.type) {
    case "string":
      return s.pattern ? `a string matching ${s.pattern}` : "a string";
    case "text":
      return "text";
    case "number":
      return `a number${rangeText(s)}`;
    case "boolean":
      return "a boolean";
    case "array":
      return "an array";
    case "object":
      return "an object";
    case "node":
      return "a node";
    default:
      return s.type;
  }
}

/** "a number, { aspect }, or { base, medium?, narrow? }" — an Oxford-comma'd shape list. */
function describeShapes(alts: A2uiPropSchema[]): string {
  const shapes = alts.map(describeShape);
  if (shapes.length < 2) return shapes.join("");
  if (shapes.length === 2) return shapes.join(" or ");
  return `${shapes.slice(0, -1).join(", ")}, or ${shapes[shapes.length - 1]}`;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** An element-shaped value: an object with a string `type`. */
export const isA2uiElement = (v: unknown): v is A2uiElement =>
  isRecord(v) && typeof v.type === "string";

/** Reserved keys on an element — anything else is a typo, not a prop. */
const ELEMENT_KEYS = new Set(["type", "id", "props", "children", "on"]);

/**
 * `table[key]`, own keys only. A surface is untrusted JSON: a plain lookup answers
 * `"constructor"` or `"__proto__"` from `Object.prototype`, and an unknown key would pass.
 */
function own<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

/** The keys of the surface document itself. */
const ENVELOPE_KEYS = new Set(["a2ui", "profile", "profileVersion", "title", "root"]);

/** The message keys of Google's public A2UI (1.0 and 0.9), a format this library does not read. */
const PUBLIC_A2UI_KEYS = [
  "createSurface",
  "updateComponents",
  "updateDataModel",
  "deleteSurface",
  "callRendererFunction",
  "agentFunctionResponse",
] as const;

const PUBLIC_A2UI_NOTE =
  "This looks like Google's public A2UI: brand-ui's own format is not wire-compatible with it " +
  "(see “Generative UI (A2UI)” in the brand-ui docs).";

/** A public A2UI message: a `version` beside one of its message keys. */
const isPublicA2uiMessage = (v: unknown): boolean =>
  isRecord(v) && typeof v.version === "string" && PUBLIC_A2UI_KEYS.some((k) => isRecord(v[k]));

/** `value` as a message shows it. `JSON.stringify` throws on a cyclic or very deep value. */
function show(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return Array.isArray(value) ? "an array" : `a ${typeof value}`;
  }
}

/** Reports a string over `max` characters: code points, as JSON Schema counts `maxLength`. */
function checkLength(value: string, max: number | undefined, path: string, report: Report): void {
  if (max === undefined || value.length <= max) return;
  const length = [...value].length;
  if (length <= max) return;
  report({ path, code: "invalid-value", message: `at most ${max} characters; got ${length}` });
}

/** Rich text: what the subset refuses in it, and the pages and assets its links name. */
function checkRichText(value: string, path: string, { found, node }: Sink, report: Report): void {
  const { blocks, problems } = parseA2uiRichText(value);
  if (problems.length)
    report({ path, code: "invalid-value", message: `rich text: ${problems.join("; ")}` });
  const collect = (item: A2uiRichTextInline): void => {
    if (typeof item === "string") return;
    if (item.type !== "link") return item.children.forEach(collect);
    const { page, anchor, asset } = item.to as Record<string, string | undefined>;
    for (const [kind, name] of [
      ["page", page],
      ["anchor", anchor],
      ["asset", asset],
    ] as const)
      if (name !== undefined) found.refs.push({ kind, value: name, beside: { page }, path, node });
  };
  for (const block of blocks)
    (block.type === "list" ? block.items.flat() : block.children).forEach(collect);
}

/** The containers around the value being checked, innermost first. */
interface Trail {
  value: unknown;
  depth: number;
  up?: Trail;
}

const below = (value: unknown, up?: Trail): Trail => ({ value, depth: (up?.depth ?? 0) + 1, up });

/** May the walk not enter `value`? Reported once, at `path`; its siblings go on. */
function tooDeep(value: unknown, up: Trail | undefined, path: string, report: Report): boolean {
  if (typeof value !== "object" || value === null) return false;
  let message = "";
  if ((up?.depth ?? 0) >= A2UI_MAX_DEPTH)
    message = `nested more than ${A2UI_MAX_DEPTH} levels deep; nothing below was checked`;
  // Parsed JSON cannot contain itself, an object handed over in memory can.
  for (let at = up; at && !message; at = at.up) if (at.value === value) message = "contains itself";
  if (message) report({ path, code: "too-deep", message });
  return Boolean(message);
}

/** The references an anchor and a view belong to, out of the same object. */
interface Beside {
  page?: unknown;
  table?: unknown;
}

/**
 * What to use instead of a prop or key that is named like paint: the closed lists of `entry`
 * that choose a look, or the theme when it has none. Empty for any other name.
 */
function lookInstead(name: string, entry: A2uiCatalogTypeSchema | undefined): string {
  if (!PAINT_NAME.test(name)) return "";
  const choices: string[] = [];
  const collect = (props: Record<string, A2uiPropSchema>, names: RegExp, before = "") => {
    for (const [prop, schema] of Object.entries(props)) {
      if (schema.enum && names.test(prop))
        choices.push(`"${before}${prop}" (${schema.enum.join(", ")})`);
      // A chart's `spec` has its palette one level down; its `variant` is no matter of colour.
      if (!before && schema.properties) collect(schema.properties, /^(tone|palette)$/, `${prop}.`);
    }
  };
  collect(entry?.props ?? {}, /^(tone|variant|palette)$/);
  return choices.length
    ? `; choose the look with ${choices.join(" or ")}`
    : "; leave it out: the theme decides the look";
}

/** What the walk collects, to check once the whole tree is known. */
interface Found {
  ids: { id: string; path: string; node: string }[];
  refs: {
    kind: A2uiReferenceKind;
    value: string;
    beside: Beside;
    path: string;
    node: string;
  }[];
}

/** Where a value's findings go, plus what a nested node needs. */
interface Sink {
  /** The path of the node that owns the value. */
  node: string;
  /** The catalog type of that node. */
  type: string;
  found: Found;
  beside: Beside;
  report: Report;
  warn: Report;
  errors: A2uiError[];
  warnings: A2uiError[];
  catalog: A2uiCatalogSchema;
}

/** A deprecated name still validates — `warnings`, never `errors` (ADR 0042 §8). */
function warnDeprecated(name: string, schema: A2uiPropSchema, path: string, warn: Report): void {
  const note = (schema.description ?? "").replace(/^Deprecated\s*[—-]\s*/i, "").trim();
  warn({
    path,
    code: "deprecated-prop",
    message: `"${name}" is deprecated${note ? ` — ${note}` : ""}`,
  });
}

/** Findings gathered for one alternative; an empty `node` means "the node being checked". */
interface Trial {
  alt: A2uiPropSchema;
  found: Found;
  errors: A2uiError[];
  warnings: A2uiError[];
}

function tryAlternative(
  value: unknown,
  alt: A2uiPropSchema,
  path: string,
  outer: Sink,
  up?: Trail,
): Trial {
  const errors: A2uiError[] = [];
  const warnings: A2uiError[] = [];
  const found: Found = { ids: [], refs: [] };
  const sink: Sink = {
    ...outer,
    found,
    report: (e) => errors.push({ ...e, node: "" }),
    warn: (e) => warnings.push({ ...e, node: "" }),
    errors,
    warnings,
  };
  checkValue(value, alt, path, sink, up);
  return { alt, found, errors, warnings };
}

/** Does `alt` carry a one-value tag (`kind: "line"`) that `value` contradicts? */
function tagMismatch(value: unknown, alt: A2uiPropSchema): boolean {
  if (!isRecord(value) || !alt.properties) return false;
  return (alt.requiredProperties ?? []).some((name) => {
    const tag = alt.properties?.[name]?.enum;
    return tag?.length === 1 && value[name] !== tag[0];
  });
}

const sameContainer = (value: unknown, alt: A2uiPropSchema): boolean =>
  (Array.isArray(value) && alt.type === "array") || (isRecord(value) && alt.type === "object");

/**
 * What to say when no alternative matched. "Expected A, B or C" at the whole value hides
 * the one bad key of a deep object, so the alternative the author most plausibly meant —
 * the same container shape with the fewest problems — speaks for itself. When several
 * tie, only the paths they all refuse are named; with none in common, the shape list is.
 */
function noMatchErrors(
  value: unknown,
  alternatives: A2uiPropSchema[],
  trials: Trial[],
  path: string,
): A2uiError[] {
  const expected = `expected ${describeShapes(alternatives)}`;
  const generic: A2uiError[] = [
    {
      path,
      node: "",
      code: "invalid-value",
      message: `${expected}; got ${Array.isArray(value) ? "array" : typeof value}`,
    },
  ];
  const plausible = trials.filter((t) => sameContainer(value, t.alt));
  if (!plausible.length) return generic;
  const fewest = Math.min(...plausible.map((t) => t.errors.length));
  const [first, ...rest] = plausible.filter((t) => t.errors.length === fewest);
  if (!first) return generic;
  if (!rest.length) return first.errors;
  // Path → messages per other alternative: a value may carry thousands of bad keys.
  const others = rest.map((t) => {
    const byPath = new Map<string, Set<string>>();
    for (const e of t.errors) {
      const messages = byPath.get(e.path);
      if (messages) messages.add(e.message);
      else byPath.set(e.path, new Set([e.message]));
    }
    return byPath;
  });
  const shared = first.errors.filter((e) => others.every((byPath) => byPath.has(e.path)));
  if (!shared.length) return generic;
  return shared.map((e) =>
    others.every((byPath) => byPath.get(e.path)?.has(e.message))
      ? e
      : { ...e, message: `not accepted here — ${expected}` },
  );
}

/** The values of the props in `schemas` that name a page and a table. */
function namedBeside(
  schemas: Record<string, A2uiPropSchema>,
  values: Record<string, unknown>,
): Beside {
  const named = (kind: A2uiReferenceKind) => {
    const name = Object.keys(schemas).find((key) => schemas[key]?.refersTo === kind);
    return name === undefined ? undefined : own(values, name);
  };
  return { page: named("page"), table: named("table") };
}

function checkValue(
  value: unknown,
  schema: A2uiPropSchema,
  path: string,
  sink: Sink,
  up?: Trail,
): void {
  const { report, warn, errors, warnings, catalog, found } = sink;
  if (tooDeep(value, up, path, report)) return;
  if (schema.refersTo && typeof value === "string") {
    found.refs.push({ kind: schema.refersTo, value, beside: sink.beside, path, node: sink.node });
  }
  if (schema.enum) {
    if (!schema.enum.includes(value as string | number)) {
      report({
        path,
        code: "invalid-value",
        message: `must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}; got ${show(value)}`,
      });
    }
    return;
  }
  // A closed set of alternative shapes (e.g. `Responsive<T>`): valid against ANY one of
  // them — `anyOf`, never `oneOf` (a JSON Schema `oneOf` misfires the moment two
  // alternatives are structurally similar). Each alternative is tried in an isolated
  // trial list so a failing attempt never leaks its own sub-errors into the real result.
  if (schema.anyOf) {
    const tagged = schema.anyOf.filter((alt) => !tagMismatch(value, alt));
    const trials: Trial[] = [];
    for (const alt of tagged) {
      const trial = tryAlternative(value, alt, path, sink, up);
      trials.push(trial);
      if (trial.errors.length) continue;
      if (alt.deprecated) warnDeprecated(path.slice(path.lastIndexOf(".") + 1), alt, path, warn);
      for (const w of trial.warnings) {
        if (w.node) warnings.push(w);
        else warn(w);
      }
      for (const id of trial.found.ids) found.ids.push(id);
      for (const ref of trial.found.refs) found.refs.push(ref);
      return;
    }
    for (const e of noMatchErrors(value, schema.anyOf, trials, path)) {
      if (e.node) errors.push(e);
      else report(e);
    }
    return;
  }
  const t = schema.type;
  const bad = (expected: string) =>
    report({
      path,
      code: "invalid-value",
      message: `expected ${expected}; got ${value === null ? "null" : Array.isArray(value) ? "array" : typeof value}`,
    });
  switch (t) {
    case "string":
    case "text":
      if (typeof value !== "string") bad("a string");
      else if (schema.format === "site-markdown-1") {
        checkLength(value, schema.maxLength, path, report);
        checkRichText(value, path, sink, report);
      } else if (
        (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) ||
        (schema.format === "https-url" && !isA2uiHttpsUrl(value))
      ) {
        const wanted =
          schema.format === "https-url"
            ? "must be a full https:// address, without credentials, a port or spaces"
            : schema.pattern === A2UI_VISIBLE_TEXT_PATTERN
              ? "needs text a reader can see"
              : schema.pattern === A2UI_LANGUAGE_TAG_PATTERN
                ? 'needs a language tag such as "en" or "pt-BR"'
                : `must match ${schema.pattern}`;
        report({
          path,
          code: "invalid-value",
          message: `${wanted}; got ${JSON.stringify(value)}`,
        });
      } else checkLength(value, schema.maxLength, path, report);
      break;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) bad("a number");
      else if (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity)) {
        report({
          path,
          code: "invalid-value",
          message: `must be${rangeText(schema)}; got ${value}`,
        });
      }
      break;
    case "boolean":
      if (typeof value !== "boolean") bad("a boolean");
      break;
    case "null":
      if (value !== null) bad("null");
      break;
    case "array": {
      if (!Array.isArray(value)) {
        bad("an array");
        break;
      }
      const { items, minItems = 0, maxItems = Infinity } = schema;
      if (value.length < minItems || value.length > maxItems) {
        const count = minItems === maxItems ? minItems : `${minItems} to ${maxItems}`;
        report({
          path,
          code: "invalid-value",
          message: `expected ${count} items; got ${value.length}`,
        });
      }
      if (items)
        value.forEach((item, i) =>
          checkValue(item, items, `${path}[${i}]`, sink, below(value, up)),
        );
      break;
    }
    case "object": {
      if (!isRecord(value)) {
        bad("an object");
        break;
      }
      const { properties, additionalProperties } = schema;
      if (!properties && !additionalProperties) break;
      const fields: Sink = { ...sink, beside: namedBeside(properties ?? {}, value) };
      // A closed set of named sub-fields (e.g. `{ aspect }` / `{ base, medium?, narrow? }`)
      // — an unlisted key is refused, same as the surface's own
      // `additionalProperties: false` — unless the schema types its open keys.
      for (const [key, item] of Object.entries(value)) {
        if (item === undefined) continue;
        const sub = own(properties ?? {}, key);
        const keyPath = `${path}.${key}`;
        if (sub) {
          if (sub.deprecated) warnDeprecated(key, sub, keyPath, warn);
          checkValue(item, sub, keyPath, fields, below(value, up));
        } else if (additionalProperties) {
          checkValue(item, additionalProperties, keyPath, fields, below(value, up));
        } else {
          report({
            path: keyPath,
            code: "invalid-value",
            message: `unknown key "${key}" (allowed: ${Object.keys(properties ?? {}).join(", ") || "none"})${lookInstead(key, own(sink.catalog, sink.type))}`,
          });
        }
      }
      for (const req of schema.requiredProperties || []) {
        if (value[req] === undefined) {
          report({
            path: `${path}.${req}`,
            code: "invalid-value",
            message: `"${req}" is required`,
          });
        }
      }
      break;
    }
    case "node": {
      // Text, a number, one element, or a list of nodes — each element validated.
      const items = Array.isArray(value) ? value : [value];
      const around = Array.isArray(value) ? below(value, up) : up;
      items.forEach((item, i) => {
        const p = Array.isArray(value) ? `${path}[${i}]` : path;
        if (typeof item === "string" || typeof item === "number") return;
        if (isA2uiElement(item))
          return checkNode(item, p, errors, warnings, catalog, found, around);
        report({
          path: p,
          code: "invalid-value",
          message: "expected text or a node ({ type, … })",
        });
      });
      break;
    }
    case "any":
      break;
  }
}

function checkAction(value: unknown, path: string, report: Report): value is A2uiAction {
  if (!isRecord(value) || typeof value.name !== "string" || !value.name.trim()) {
    report({
      path,
      code: "invalid-action",
      message: 'an action is { "name": "<host verb>", "payload"?: <json> }',
    });
    return false;
  }
  return true;
}

/** Where a node sits: its parent, and the slot when it is not in `children`. */
interface Place {
  parent: string;
  accepts?: string[];
  slot?: string;
  /** The most characters of a plain string here. */
  maxLength?: number;
}

/** Is `type` (or `"text"`) welcome in `place`? A catalog without composition rules allows all. */
function checkPlace(
  type: string,
  { parent, accepts, slot }: Place,
  path: string,
  catalog: A2uiCatalogSchema,
  report: Report,
): void {
  const parents = own(catalog, type)?.parents;
  if ((!accepts || accepts.includes(type)) && (!parents || parents.includes(parent))) return;
  const what = type === A2UI_TEXT_CHILD ? "plain text" : `"${type}"`;
  const where = slot ? `the "${slot}" slot of "${parent}"` : `"${parent}"`;
  report({
    path,
    code: slot ? "slot-violation" : "parent-violation",
    message:
      `${what} may not sit in ${where}` +
      (accepts ? ` (accepted: ${accepts.join(", ") || "none"})` : "") +
      (parents ? `; "${type}" sits in: ${parents.join(", ") || "the root only"}` : ""),
  });
}

/** A slot's content: one node or a list, each of an accepted type. */
function checkSlot(
  value: unknown,
  slot: A2uiSlotSchema,
  path: string,
  place: Place,
  sink: Sink,
  up?: Trail,
): void {
  const { report, errors, warnings, catalog, found } = sink;
  const items = Array.isArray(value) ? value : [value];
  if (slot.max !== undefined && items.length > slot.max) {
    report({
      path,
      code: "too-many-in-slot",
      message: `the "${place.slot}" slot of "${place.parent}" takes at most ${slot.max}; got ${items.length}`,
    });
  }
  items.forEach((item, i) =>
    checkNode(
      item,
      Array.isArray(value) ? `${path}[${i}]` : path,
      errors,
      warnings,
      catalog,
      found,
      up,
      place,
    ),
  );
}

/** The landmarks of a document that occur once. They belong to its frame, never to a block. */
const FRAME_ROLES = ["banner", "navigation", "main", "contentinfo"];

function checkNode(
  node: unknown,
  path: string,
  errors: A2uiError[],
  warnings: A2uiError[],
  catalog: A2uiCatalogSchema,
  found: Found,
  up?: Trail,
  place?: Place,
): void {
  const report: Report = (e) => errors.push({ ...e, node: path });
  const warn: Report = (e) => warnings.push({ ...e, node: path });
  if (typeof node === "string") {
    if (!place) return;
    checkPlace(A2UI_TEXT_CHILD, place, path, catalog, report);
    checkLength(node, place.maxLength, path, report);
    return;
  }
  if (tooDeep(node, up, path, report)) return;
  const inside = below(node, up);
  if (!isA2uiElement(node)) {
    report({
      path,
      code: "invalid-node",
      message: 'a node is a string or { "type": "<catalog type>", … }',
    });
    return;
  }
  if (typeof node.id === "string") found.ids.push({ id: node.id, path: `${path}.id`, node: path });
  const entry: A2uiCatalogTypeSchema | undefined = own(catalog, node.type);
  if (!entry) {
    // A catalog with composition rules knows what fits here; the general one is a long list.
    const accepted = place ? place.accepts : a2uiRootTypes(catalog);
    const instead = accepted
      ? `allowed here: ${accepted.join(", ") || "none"}`
      : "run `brand-ui a2ui catalog`";
    report({
      path: `${path}.type`,
      code: "unknown-type",
      message: `"${node.type}" is not in the catalog (${instead})`,
    });
    return;
  }
  if (entry.status === "deprecated") {
    warn({
      path: `${path}.type`,
      code: "deprecated-type",
      message: `"${node.type}" is deprecated${entry.replacedBy ? ` — use "${entry.replacedBy}"` : ""}`,
    });
  }
  if (place) checkPlace(node.type, place, path, catalog, report);
  for (const key of Object.keys(node)) {
    if (!ELEMENT_KEYS.has(key)) {
      report({
        path: `${path}.${key}`,
        code: "invalid-node",
        message: `unknown key "${key}" — a node has type, id, props, children, on${lookInstead(key, entry)}`,
      });
    }
  }
  if (node.id !== undefined && typeof node.id !== "string") {
    report({ path: `${path}.id`, code: "invalid-value", message: "id must be a string" });
  } else if (node.id !== undefined) checkLength(node.id, entry.idMaxLength, `${path}.id`, report);
  const props = node.props;
  const slots = entry.slots ?? {};
  const allowed: Record<string, A2uiPropSchema> =
    entry.builtin || entry.commonProps === false
      ? entry.props
      : { ...A2UI_COMMON_PROPS, ...entry.props };
  if (props !== undefined && !isRecord(props)) {
    report({ path: `${path}.props`, code: "invalid-value", message: "props must be an object" });
  } else {
    for (const [name, schema] of [...Object.entries(entry.props), ...Object.entries(slots)]) {
      if (schema.required && (props === undefined || props[name] === undefined)) {
        report({
          path: `${path}.props.${name}`,
          code: "missing-prop",
          message: `"${node.type}" requires "${name}"`,
        });
      }
    }
    for (const [name, { requiredUnless: unless }] of Object.entries(entry.props)) {
      if (unless === undefined || props?.[name] !== undefined || props?.[unless] === true) continue;
      report({
        path: `${path}.props.${name}`,
        code: "missing-prop",
        message: `"${node.type}" requires "${name}", unless "${unless}" is true`,
      });
    }
    if (entry.binding) checkBinding(node.type, entry.binding, props ?? {}, path, report);
    if (props) {
      const beside = namedBeside(entry.props, props);
      const sink: Sink = {
        report,
        warn,
        errors,
        warnings,
        catalog,
        node: path,
        type: node.type,
        found,
        beside,
      };
      for (const [name, value] of Object.entries(props)) {
        const slot = own(slots, name);
        if (slot) {
          if (value === undefined) continue;
          checkSlot(
            value,
            slot,
            `${path}.props.${name}`,
            { parent: node.type, accepts: slot.accepts, slot: name, maxLength: slot.maxLength },
            sink,
            inside,
          );
          continue;
        }
        const schema = own(allowed, name);
        if (!schema) {
          report({
            path: `${path}.props.${name}`,
            code: "unknown-prop",
            message: `"${name}" is not a prop of "${node.type}" (allowed: ${[...Object.keys(allowed), ...Object.keys(slots)].join(", ") || "none"})${lookInstead(name, entry)}`,
          });
          continue;
        }
        if (schema.deprecated) warnDeprecated(name, schema, `${path}.props.${name}`, warn);
        if (name === "role" && typeof value === "string") {
          const landmark = value.split(/\s+/).find((role) => FRAME_ROLES.includes(role));
          if (landmark !== undefined)
            warn({
              path: `${path}.props.role`,
              code: "stray-landmark",
              message: `"${landmark}" is a landmark of the whole document: leave it to the frame around the content`,
            });
        }
        checkValue(value, schema, `${path}.props.${name}`, sink, inside);
      }
    }
  }
  if (node.children !== undefined) {
    if (!entry.children) {
      report({
        path: `${path}.children`,
        code: "children-not-allowed",
        message: `"${node.type}" does not take children; its content goes in its props (${
          [...Object.keys(entry.props), ...Object.keys(slots)].join(", ") || "none"
        })`,
      });
    } else if (!Array.isArray(node.children)) {
      report({
        path: `${path}.children`,
        code: "invalid-value",
        message: "children must be an array of nodes",
      });
    } else {
      node.children.forEach((child, i) =>
        checkNode(child, `${path}.children[${i}]`, errors, warnings, catalog, found, inside, {
          parent: node.type,
          accepts: entry.childTypes,
        }),
      );
    }
  }
  if (node.on !== undefined) {
    if (!isRecord(node.on)) {
      report({ path: `${path}.on`, code: "invalid-value", message: "on must be an object" });
    } else {
      for (const [event, action] of Object.entries(node.on)) {
        if (!own(entry.events, event)) {
          report({
            path: `${path}.on.${event}`,
            code: "unknown-event",
            message: `"${node.type}" has no "${event}" event (allowed: ${Object.keys(entry.events).join(", ") || 'none; leave "on" out'})`,
          });
          continue;
        }
        checkAction(action, `${path}.on.${event}`, report);
      }
    }
  }
}

/** An `id` names one element of a page; every later use is reported. */
function checkIds({ ids }: Found, errors: A2uiError[]): void {
  const first = new Map<string, string>();
  for (const { id, path, node } of ids) {
    const before = first.get(id);
    if (before === undefined) {
      first.set(id, node);
      continue;
    }
    const message = `${show(id)} is already the id of ${before}`;
    errors.push({ path, node, code: "duplicate-id", message });
  }
}

/** Looks up every reference. One whose value was refused already is left at that. */
function checkReferences(
  { ids, refs }: Found,
  context: A2uiSiteContext,
  errors: A2uiError[],
): void {
  const refused = new Set(errors.map((e) => e.path));
  const pages = new Map(context.pages.map((page) => [page.id, page]));
  const here = new Set(ids.map(({ id }) => id));
  for (const { kind, value, beside, path, node } of refs) {
    const { page, table } = beside;
    if (refused.has(path)) continue;
    const name = show(value);
    const missing = (message: string) =>
      errors.push({ path, node, code: `unknown-${kind}`, message });
    if (kind === "page") {
      if (!pages.has(value))
        missing(`the site has no page ${name}; use an id from "pages" in the context`);
    } else if (kind === "asset") {
      if (!own(context.assets, value))
        missing(`there is no asset ${name}; use an id from "assets" in the context`);
    } else if (kind === "table") {
      if (!own(context.tables ?? {}, value))
        missing(`there is no table ${name}; use an id from "tables" in the context`);
    } else if (kind === "view") {
      // Like an anchor: a table that does not exist is reported itself.
      const target = typeof table === "string" ? own(context.tables ?? {}, table) : undefined;
      if (table === undefined || (target && !target.views?.includes(value)))
        missing(
          table === undefined
            ? `the view ${name} needs a table beside it`
            : `table ${show(table)} has no view ${name}; use one of its "views" in the context`,
        );
    } else if (page === undefined || page === context.currentPage) {
      if (!here.has(value))
        missing(`no element on this page has the id ${name}; use the id of one that is here`);
    } else {
      // A page that does not exist is reported itself; its anchors say nothing new.
      const target = typeof page === "string" ? pages.get(page) : undefined;
      if (target && !target.anchors.includes(value))
        missing(
          `page ${show(page)} has no anchor ${name}; use one of its "anchors" in the context`,
        );
    }
  }
}

/** Does the envelope carry the stamp of `wanted`, at a version these rules can judge? */
function checkStamp(
  input: Record<string, unknown>,
  wanted: A2uiProfileStamp,
  report: Report,
): void {
  for (const key of ["profile", "profileVersion"] as const) {
    if (input[key] !== undefined) continue;
    report({
      path: key,
      code: "missing-stamp",
      message: `"${key}" is required: a stored tree names the rules it was written against ("profile": "${wanted.profile}", "profileVersion": "${wanted.profileVersion}"; \`stampProfileVersion\` adds both)`,
    });
  }
  const { profile, profileVersion: version } = input;
  if (profile !== undefined && profile !== wanted.profile) {
    report({
      path: "profile",
      code: "wrong-profile",
      message: `expected "profile": "${wanted.profile}"; got ${show(profile)}`,
    });
    // Another profile's version says nothing here.
    return;
  }
  if (version === undefined) return;
  if (typeof version !== "string" || !new RegExp(A2UI_PROFILE_VERSION_PATTERN).test(version)) {
    report({
      path: "profileVersion",
      code: "invalid-value",
      message: `expected a version such as "${wanted.profileVersion}" (MAJOR.MINOR.PATCH); got ${show(version)}`,
    });
  } else if (!new RegExp(a2uiReadableVersionPattern(wanted.profileVersion)).test(version)) {
    report({
      path: "profileVersion",
      code: "unsupported-version",
      message: `the tree was written against ${wanted.profile} ${version}, a newer major version than this library knows (${wanted.profileVersion}); update the library`,
    });
  }
}

/**
 * Validate an untrusted value (a parsed tool result, a streamed JSON prefix)
 * against `catalog`. `ok: false` carries every problem found, in document order; repeated
 * ids and references to things that do not exist follow, as they need the whole tree.
 *
 * `options.context` turns on the reference checks; `references` on the result says whether
 * they ran.
 */
export function validateA2uiSurface(
  input: unknown,
  catalog: A2uiCatalogSchema,
  { context }: A2uiValidateOptions = {},
): A2uiValidation {
  const roots = a2uiRootTypes(catalog);
  const status = (ran: boolean): { references?: A2uiReferenceStatus } =>
    context || roots ? { references: ran ? "checked" : "not-run" } : {};
  const found: Found = { ids: [], refs: [] };
  const errors: A2uiError[] = [];
  const warnings: A2uiError[] = [];
  const report: Report = (e) => errors.push({ ...e, node: "root" });
  if (!isRecord(input)) {
    // A public A2UI exchange is often a list of messages.
    const note =
      Array.isArray(input) && input.some(isPublicA2uiMessage) ? `. ${PUBLIC_A2UI_NOTE}` : "";
    return {
      ok: false,
      spec: null,
      errors: [
        {
          path: "",
          node: "root",
          code: "invalid-root",
          message: `expected { "a2ui": "1", "root": … }${note}`,
        },
      ],
      warnings: [],
      ...status(false),
    };
  }
  if (input.a2ui !== A2UI_VERSION) {
    const note =
      input.a2ui === undefined && isPublicA2uiMessage(input) ? `. ${PUBLIC_A2UI_NOTE}` : "";
    report({
      path: "a2ui",
      code: "unsupported-version",
      message: `expected "a2ui": "${A2UI_VERSION}"; got ${show(input.a2ui)}${note}`,
    });
  }
  if (input.title !== undefined && typeof input.title !== "string") {
    report({ path: "title", code: "invalid-value", message: "title must be a string" });
  } else if (input.title !== undefined) {
    checkLength(input.title, a2uiTitleMaxLength(catalog), "title", report);
  }
  const stamp = a2uiRequiredStamp(catalog);
  if (stamp) checkStamp(input, stamp, report);
  if (roots) {
    // A catalog that declares its roots is closed at the envelope too. Any other catalog
    // ignores keys it does not know, and its published schema says the same.
    for (const key of Object.keys(input)) {
      if (ENVELOPE_KEYS.has(key)) continue;
      report({
        path: key,
        code: "invalid-root",
        message: `unknown key "${key}" (allowed: ${[...ENVELOPE_KEYS].join(", ")})`,
      });
    }
  }
  if (input.root === undefined) {
    report({ path: "root", code: "invalid-root", message: "root is required" });
  } else {
    const rootType = isA2uiElement(input.root) ? input.root.type : null;
    // An unknown type is reported as that, once, by `checkNode`.
    const known = rootType === null || own(catalog, rootType);
    if (roots && known && !(rootType !== null && roots.includes(rootType))) {
      report({
        path: "root",
        code: "invalid-root",
        message: roots.length
          ? `the root must be one of ${roots.join(", ")}; got ${rootType ?? "a value that is no element"}`
          : "this catalog has no root type, so it accepts no surface",
      });
    }
    checkNode(input.root, "root", errors, warnings, catalog, found);
  }
  if (roots) checkIds(found, errors);
  if (context) checkReferences(found, context, errors);
  // A tree that is too deep, or contains itself, may not be walked again.
  if (!errors.some((e) => e.code === "too-deep")) warnings.push(...pageFindings(input, catalog));
  const references = status(Boolean(context));
  const spec = input as unknown as A2uiSurfaceSpec;
  return errors.length
    ? { ok: false, spec, errors, warnings, ...references }
    : { ok: true, spec, errors: [], warnings, ...references };
}

/**
 * The set of NODE paths (`root`, `root.children[1]`, …) that own at least one
 * error — the renderer drops exactly those subtrees while a surface is still
 * streaming, so a half-arrived node never blanks its finished siblings.
 */
export function invalidNodePaths(errors: A2uiError[]): Set<string> {
  return new Set(errors.map((e) => e.node));
}

/** Re-export for hosts that want the version without importing the whole spec module. */
export { A2UI_VERSION };
export type { A2uiNode };
