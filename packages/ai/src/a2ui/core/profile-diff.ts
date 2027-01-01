/**
 * profile-diff.ts — what a new version of a profile does to the trees stored under an old one.
 *
 * A change is BREAKING when some tree that validated before no longer does, which is what a
 * major `profileVersion` means (`A2uiProfileStamp`). The comparison is made of rules, not of
 * trees, so a few changes cannot be proved harmless, such as one regular expression replaced by
 * another. Those count as breaking too, and the message says why. It never errs the other way:
 * `profile-diff.test.ts` changes profiles at random and looks for a tree that breaks unreported.
 *
 * It follows `validate.ts` rule by rule. A rule added there needs its comparison here; until it
 * has one, a difference in a field this file does not know is reported as breaking.
 */
import {
  A2UI_COMMON_PROPS,
  A2UI_TEXT_CHILD,
  A2UI_VERSION,
  a2uiReadableVersionPattern,
  a2uiRequiredStamp,
  a2uiRootTypes,
  a2uiTitleMaxLength,
  type A2uiBindingRule,
  type A2uiCatalogSchema,
  type A2uiCatalogTypeSchema,
  type A2uiProfile,
  type A2uiPropSchema,
  type A2uiReferenceKind,
  type A2uiSlotSchema,
} from "./spec";
import { validateA2uiSurface } from "./validate";

/** Which part of a semver version goes up. */
export type A2uiVersionStep = "none" | "patch" | "minor" | "major";

export type A2uiProfileChangeKind =
  // The surface around the tree.
  | "stamp-changed"
  | "composition-rules-added"
  | "composition-rules-removed"
  | "root-added"
  | "root-removed"
  // A type.
  | "type-added"
  | "type-removed"
  | "type-deprecated"
  | "children-added"
  | "children-removed"
  | "child-added"
  | "child-removed"
  | "event-added"
  | "event-removed"
  /** Only what people read, or where the component comes from. */
  | "description-changed"
  // A prop, a slot or a nested field.
  | "prop-added"
  | "prop-removed"
  | "prop-deprecated"
  | "required-added"
  | "required-removed"
  | "open-keys-added"
  | "open-keys-removed"
  | "value-type-changed"
  | "enum-added"
  | "enum-removed"
  | "enum-value-added"
  | "enum-value-removed"
  | "pattern-changed"
  | "limit-tightened"
  | "limit-loosened"
  | "alternative-added"
  | "alternative-removed"
  | "alternatives-changed"
  | "reference-changed"
  // A `binding` in place of inline data.
  | "binding-conflict-added"
  | "binding-conflict-removed"
  | "binding-fields-changed"
  /** A field this version of the library does not know. */
  | "unknown-rule";

export interface A2uiProfileChange {
  kind: A2uiProfileChangeKind;
  /** The catalog type. Absent when the change is about the surface itself. */
  type?: string;
  /** The prop or slot, with the path below it: `"title"`, `"spec.series[].color"`. */
  prop?: string;
  /** The value, child type, event or field name that came or went. */
  value?: string | number;
  /** A limit or a pattern before and after. Absent: there was, or is, none. */
  from?: string | number;
  to?: string | number;
  /** The type to use instead of a deprecated or removed one. */
  replacedBy?: string;
  /** The version step this change needs on its own. */
  step: Exclude<A2uiVersionStep, "none">;
  /** Some stored tree may no longer validate. The same as `step === "major"`. */
  breaking: boolean;
  message: string;
}

export interface A2uiProfileDiff {
  profile: string;
  from: string;
  to: string;
  changes: A2uiProfileChange[];
  breaking: boolean;
  /** The version step the changes need: the largest `step` among them. */
  requiredStep: A2uiVersionStep;
  /** The step from `from` to `to`. `"backward"`: `to` is the older version. */
  versionStep: A2uiVersionStep | "backward";
}

const STEPS: A2uiVersionStep[] = ["none", "patch", "minor", "major"];

/** Is the version step of `diff` large enough for its changes? */
export function isProfileVersionStepEnough({
  versionStep,
  requiredStep,
}: Pick<A2uiProfileDiff, "versionStep" | "requiredStep">): boolean {
  return versionStep !== "backward" && STEPS.indexOf(versionStep) >= STEPS.indexOf(requiredStep);
}

type Finding = Omit<A2uiProfileChange, "breaking" | "type">;
type Found = Finding[];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const own = <T>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;
const union = (...lists: Iterable<string>[]) => new Set(lists.flatMap((list) => [...list]));
const q = (value: unknown) => JSON.stringify(value);
/** A reference kind as a message names it. */
const aKind = (kind: A2uiReferenceKind) => `${/^a/.test(kind) ? "an" : "a"} ${kind}`;

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

const PROP_KEYS = new Set<string>([
  "type",
  "enum",
  "required",
  "default",
  "description",
  "deprecated",
  "anyOf",
  "properties",
  "requiredProperties",
  "additionalProperties",
  "items",
  "minItems",
  "maxItems",
  "pattern",
  "maxLength",
  "refersTo",
  "minimum",
  "maximum",
] satisfies (keyof A2uiPropSchema)[]);

/** Reports a field that `known` lacks and that differs: nothing here can judge it. */
function compareUnknown(a: object, b: object, known: Set<string>, prop: string, out: Found): void {
  const [x, y] = [a, b] as Record<string, unknown>[];
  for (const key of union(Object.keys(a), Object.keys(b))) {
    if (known.has(key) || same(x![key], y![key])) continue;
    out.push({
      kind: "unknown-rule",
      step: "major",
      ...(prop ? { prop } : {}),
      value: key,
      message: `the field ${q(key)} changed, and this version of the library does not know what it does`,
    });
  }
}

/** `bound`: which side `name` limits. An absent limit is no limit. */
function compareLimit(
  name: string,
  bound: "least" | "most",
  from: number | undefined,
  to: number | undefined,
  prop: string | undefined,
  out: Found,
): void {
  const none = bound === "least" ? -Infinity : Infinity;
  const [before, after] = [from ?? none, to ?? none];
  if (before === after) return;
  const tighter = bound === "least" ? !(after <= before) : !(after >= before);
  out.push({
    kind: tighter ? "limit-tightened" : "limit-loosened",
    step: tighter ? "major" : "minor",
    ...(prop ? { prop } : {}),
    value: name,
    ...(from !== undefined ? { from } : {}),
    ...(to !== undefined ? { to } : {}),
    message: `${name} goes from ${from ?? "no limit"} to ${to ?? "no limit"}`,
  });
}

/** Does `value` validate under `schema`? Asks the validator itself. */
function accepts(schema: A2uiPropSchema, value: string | number): boolean {
  const catalog: A2uiCatalogSchema = {
    Probe: { children: false, props: { value: schema }, events: {}, source: "builtin" },
  };
  const root = { type: "Probe", props: { value } };
  return validateA2uiSurface({ a2ui: A2UI_VERSION, root }, catalog).ok;
}

/** Does a value under `schema` name something a `context` looks up, at any depth? */
function refers(schema: A2uiPropSchema, kind?: A2uiReferenceKind): boolean {
  return (
    (schema.refersTo !== undefined && (!kind || schema.refersTo === kind)) ||
    [
      ...(schema.anyOf ?? []),
      ...Object.values(schema.properties ?? {}),
      ...(schema.items ? [schema.items] : []),
      ...(schema.additionalProperties ? [schema.additionalProperties] : []),
    ].some((sub) => refers(sub, kind))
  );
}

/** The alternatives of a value that has some. An `enum` comes first in the validator. */
const alternativesOf = (s: A2uiPropSchema) => (s.enum ? undefined : s.anyOf);

/** `text` is a `string` that people read; the validator treats them alike. */
const valueType = (s: A2uiPropSchema) => (s.type === "text" ? "string" : s.type);

function compareValue(a: A2uiPropSchema, b: A2uiPropSchema, prop: string, out: Found): void {
  if (same(a, b)) return;
  compareUnknown(a, b, PROP_KEYS, prop, out);
  if (b.deprecated && !a.deprecated) {
    const note = (b.description ?? "").replace(/^Deprecated\s*[—-]\s*/i, "").trim();
    out.push({
      kind: "prop-deprecated",
      step: "patch",
      prop,
      message: `still valid, with a warning${note ? `: ${note}` : ""}`,
    });
  }
  if (alternativesOf(a) || alternativesOf(b)) return compareAlternatives(a, b, prop, out);
  if (a.refersTo !== b.refersTo) {
    out.push({
      kind: "reference-changed",
      step: b.refersTo ? "major" : "minor",
      prop,
      ...(a.refersTo ? { from: a.refersTo } : {}),
      ...(b.refersTo ? { to: b.refersTo } : {}),
      message: b.refersTo
        ? `a stored value is now looked up as the name of ${aKind(b.refersTo)}, which may not exist`
        : "the value is no longer looked up",
    });
  }
  if (a.enum || b.enum) return compareEnum(a, b, prop, out);
  if (valueType(a) !== valueType(b)) {
    const wider =
      b.type === "any" || (b.type === "node" && ["string", "number"].includes(valueType(a)));
    out.push({
      kind: "value-type-changed",
      step: wider ? "minor" : "major",
      prop,
      from: a.type,
      to: b.type,
      message: `the value goes from ${a.type} to ${b.type}`,
    });
    return;
  }
  switch (valueType(a)) {
    case "string":
      if (a.pattern !== b.pattern)
        out.push({
          kind: "pattern-changed",
          step: b.pattern === undefined ? "minor" : "major",
          prop,
          ...(a.pattern !== undefined ? { from: a.pattern } : {}),
          ...(b.pattern !== undefined ? { to: b.pattern } : {}),
          message:
            b.pattern === undefined
              ? "the value no longer has to match a pattern"
              : a.pattern === undefined
                ? "the value now has to match a pattern"
                : "the pattern changed; nothing proves that the new one matches every old value",
        });
      compareLimit("maxLength", "most", a.maxLength, b.maxLength, prop, out);
      return;
    case "number":
      compareLimit("minimum", "least", a.minimum, b.minimum, prop, out);
      compareLimit("maximum", "most", a.maximum, b.maximum, prop, out);
      return;
    case "array":
      compareLimit("minItems", "least", a.minItems ?? 0, b.minItems ?? 0, prop, out);
      compareLimit("maxItems", "most", a.maxItems, b.maxItems, prop, out);
      if (a.items && b.items) compareValue(a.items, b.items, `${prop}[]`, out);
      else if (a.items || b.items) compareOpening(Boolean(b.items), "items", prop, out);
      return;
    case "object": {
      const [x, y] = [fieldsOf(a), fieldsOf(b)];
      if (x && y) compareMembers(x, y, `${prop}.`, out);
      else if (x || y) compareOpening(Boolean(y), "fields", prop, out);
    }
  }
}

/** An untyped array or object got rules for what is inside, or lost them. */
function compareOpening(closed: boolean, what: string, prop: string, out: Found): void {
  out.push({
    kind: "value-type-changed",
    step: closed ? "major" : "minor",
    prop,
    message: closed ? `its ${what} are now checked` : `its ${what} are no longer checked`,
  });
}

function compareEnum(a: A2uiPropSchema, b: A2uiPropSchema, prop: string, out: Found): void {
  if (!a.enum) {
    out.push({
      kind: "enum-added",
      step: "major",
      prop,
      message: `only these values are left: ${b.enum?.map(q).join(", ")}`,
    });
    return;
  }
  for (const value of a.enum)
    if (!accepts(b, value))
      out.push({
        kind: "enum-value-removed",
        step: "major",
        prop,
        value,
        message: `${q(value)} is no longer accepted`,
      });
  if (!b.enum) {
    out.push({
      kind: "enum-removed",
      step: "minor",
      prop,
      message: "the value is no longer one of a closed list",
    });
    return;
  }
  for (const value of b.enum)
    if (!a.enum.includes(value))
      out.push({
        kind: "enum-value-added",
        step: "minor",
        prop,
        value,
        message: `${q(value)} is new`,
      });
}

const isBreaking = (found: Found) => found.some((f) => f.step === "major");

function differences(a: A2uiPropSchema, b: A2uiPropSchema, prop: string): Found {
  const out: Found = [];
  compareValue(a, b, prop, out);
  return out;
}

/** Do `a` and `b` carry the same one-value tag (`kind: "line"`) with another value? */
const otherTag = (a: A2uiPropSchema, b: A2uiPropSchema) =>
  (a.requiredProperties ?? []).some((name) => {
    const [x, y] = [a.properties?.[name]?.enum, b.properties?.[name]?.enum];
    return x?.length === 1 && y?.length === 1 && x[0] !== y[0];
  });

/** An alternative as a message names it. */
function shapeOf(s: A2uiPropSchema): string {
  if (s.enum) return s.enum.map(q).join(" | ");
  return s.properties ? `{ ${Object.keys(s.properties).join(", ")} }` : s.type;
}

/** Every old alternative must fit inside ONE new alternative; otherwise nothing is proved. */
function compareAlternatives(a: A2uiPropSchema, b: A2uiPropSchema, prop: string, out: Found): void {
  const before = alternativesOf(a) ?? [a];
  const after = alternativesOf(b) ?? [b];
  const added = (alternatives: A2uiPropSchema[]) => {
    for (const alt of alternatives)
      out.push({
        kind: "alternative-added",
        step: "minor",
        prop,
        message: `a new alternative: ${shapeOf(alt)}`,
      });
  };
  if (refers(b)) {
    // The validator looks up what the FIRST matching alternative marks, so here their order
    // counts: safe is only the same list with more at the end.
    const outer = (s: A2uiPropSchema) => (alternativesOf(s) ? s.refersTo : undefined);
    const found = before.map((alt, i) => after[i] && differences(alt, after[i], prop));
    if (outer(a) === outer(b) && found.every((f) => f?.every(({ step }) => step === "patch"))) {
      out.push(...found.flatMap((f) => f ?? []));
      return added(after.slice(before.length));
    }
    out.push({
      kind: "alternatives-changed",
      step: "major",
      prop,
      message:
        "the alternatives changed, and some name something that is looked up, such as a page or a table; nothing proves that an old value is still looked up as the same thing",
    });
    return;
  }
  if (alternativesOf(a) && a.refersTo)
    out.push({
      kind: "reference-changed",
      step: "minor",
      prop,
      from: a.refersTo,
      message: "the value is no longer looked up",
    });
  const used = new Set<A2uiPropSchema>();
  before.forEach((alt, i) => {
    let best: { to: A2uiPropSchema; found: Found } | undefined;
    const majors = (found: Found) => found.filter((f) => f.step === "major").length;
    // The one at the same place first: in a tie it is the one the author edited.
    for (const to of [...after.slice(i, i + 1), ...after.slice(0, i), ...after.slice(i + 1)]) {
      if (valueType(to) !== valueType(alt) && to.type !== "any" && to.type !== "node") continue;
      const found = differences(alt, to, prop);
      const [x, y] = [majors(found), best ? majors(best.found) : Infinity];
      if (x < y || (x === y && found.length < best!.found.length)) best = { to, found };
      if (!found.length) break;
    }
    if (best && isBreaking(best.found)) {
      // The values of a closed list may be spread over several alternatives.
      if (alt.enum?.every((value) => accepts(b, value))) return;
      if (otherTag(alt, best.to)) best = undefined;
    }
    if (best) {
      used.add(best.to);
      out.push(...best.found);
    } else if (!alt.enum?.every((value) => accepts(b, value))) {
      out.push({
        kind: "alternative-removed",
        step: "major",
        prop,
        message: `no alternative is left that takes every value of: ${shapeOf(alt)}`,
      });
    }
  });
  added(after.filter((alt) => !used.has(alt)));
}

// ---------------------------------------------------------------------------
// Names: the props and slots of a type, the fields of an object
// ---------------------------------------------------------------------------

/** A reference that others, beside it, belong to. */
type Owner = "page" | "table";
const BELONGS = [
  ["page", "anchor"],
  ["table", "view"],
] as const;

interface Member {
  value?: A2uiPropSchema;
  slot?: A2uiSlotSchema;
}

interface Members {
  known: Record<string, Member>;
  /** What a name that `known` lacks may hold. Absent: nothing. */
  open?: Member;
  required: Set<string>;
  /** The props whose values name what the anchors and the views beside them belong to. */
  owners: Record<Owner, string | undefined>;
}

/** Builds a record that is safe for a key such as `"__proto__"`. */
const membersFrom = (entries: [string, Member][]): Record<string, Member> =>
  Object.assign(Object.create(null) as Record<string, Member>, Object.fromEntries(entries));

const values = (schemas: Record<string, A2uiPropSchema>) =>
  Object.entries(schemas).map(([name, value]): [string, Member] => [name, { value }]);

/** The first prop that names a page, and a table, as `namedBeside` in `validate.ts` picks them. */
function ownersIn(schemas: Record<string, A2uiPropSchema>): Members["owners"] {
  const first = (kind: Owner) =>
    Object.keys(schemas).find((name) => schemas[name]?.refersTo === kind);
  return { page: first("page"), table: first("table") };
}

/** The fields of an object, or nothing when the validator does not look inside. */
function fieldsOf(s: A2uiPropSchema): Members | undefined {
  if (!s.properties && !s.additionalProperties) return undefined;
  return {
    known: membersFrom(values(s.properties ?? {})),
    ...(s.additionalProperties ? { open: { value: s.additionalProperties } } : {}),
    required: new Set(s.requiredProperties),
    owners: ownersIn(s.properties ?? {}),
  };
}

function propsOf(entry: A2uiCatalogTypeSchema): Members {
  const common = entry.builtin || entry.commonProps === false ? {} : A2UI_COMMON_PROPS;
  const slots = Object.entries(entry.slots ?? {});
  return {
    known: membersFrom([
      ...values(common),
      ...values(entry.props),
      ...slots.map(([name, slot]): [string, Member] => [name, { slot }]),
    ]),
    required: new Set(
      // With a condition counts as required: an old tree may meet neither half.
      [...Object.entries(entry.props), ...slots]
        .filter(([, s]) => s.required || ("requiredUnless" in s && s.requiredUnless))
        .map(([n]) => n),
    ),
    owners: ownersIn(entry.props),
  };
}

const SLOT_KEYS = new Set<string>([
  "accepts",
  "max",
  "maxLength",
  "required",
  "description",
] satisfies (keyof A2uiSlotSchema)[]);

function compareMember(a: Member, b: Member, prop: string, out: Found): void {
  if (a.value && b.value) return compareValue(a.value, b.value, prop, out);
  if (a.slot && b.slot) {
    // What it accepts is compared in `comparePlace`, together with the parents.
    compareUnknown(a.slot, b.slot, SLOT_KEYS, prop, out);
    compareLimit("max", "most", a.slot.max, b.slot.max, prop, out);
    compareLimit("maxLength", "most", a.slot.maxLength, b.slot.maxLength, prop, out);
    return;
  }
  const [from, to] = a.slot ? ["slot", "prop"] : ["prop", "slot"];
  out.push({
    kind: "value-type-changed",
    step: "major",
    prop,
    from,
    to,
    message: `a ${from} became a ${to}; nothing proves that the old content fits`,
  });
}

function compareMembers(a: Members, b: Members, prefix: string, out: Found): void {
  for (const name of union(Object.keys(a.known), Object.keys(b.known), a.required, b.required)) {
    const prop = prefix + name;
    const before = a.known[name] ?? a.open;
    const after = b.known[name] ?? b.open;
    const needed = b.required.has(name) && !a.required.has(name);
    if (before && !after) {
      out.push({ kind: "prop-removed", step: "major", prop, message: "no longer accepted" });
      continue;
    }
    if (!before && after) {
      out.push({
        kind: "prop-added",
        step: needed ? "major" : "minor",
        prop,
        message: needed ? "new and required, so an old tree lacks it" : "new and optional",
      });
      continue;
    }
    if (needed)
      out.push({ kind: "required-added", step: "major", prop, message: "is now required" });
    else if (a.required.has(name) && !b.required.has(name))
      out.push({ kind: "required-removed", step: "minor", prop, message: "is now optional" });
    if (before && after) compareMember(before, after, prop, out);
  }
  if (a.open && b.open) compareMember(a.open, b.open, `${prefix}*`, out);
  else if (a.open)
    out.push({
      kind: "open-keys-removed",
      step: "major",
      prop: `${prefix}*`,
      message: "only listed names are accepted now",
    });
  else if (b.open)
    out.push({
      kind: "open-keys-added",
      step: "minor",
      prop: `${prefix}*`,
      message: "names that are not listed are accepted now",
    });
  for (const [owner, member] of BELONGS) {
    const before = a.owners[owner];
    if (before === undefined || before === b.owners[owner] || !(b.known[before] ?? b.open))
      continue;
    if (!Object.values(b.known).some((m) => m.value && refers(m.value, member))) continue;
    out.push({
      kind: "reference-changed",
      step: "major",
      prop: prefix + before,
      message: `no longer names the ${owner} that the ${member}s beside it ${owner === "page" ? "are on" : "belong to"}`,
    });
  }
}

// ---------------------------------------------------------------------------
// A binding in place of inline data
// ---------------------------------------------------------------------------

const BINDING_KEYS = new Set<string>([
  "rows",
  "columns",
  "fields",
  "required",
] satisfies (keyof A2uiBindingRule)[]);

/** The props of a rule that a binding excludes. */
const targetsOf = (rule: A2uiBindingRule | undefined) =>
  new Set(rule ? [rule.rows, ...(rule.columns !== undefined ? [rule.columns] : [])] : []);

/** Was the prop, or the field of a prop, required whether or not there is a binding? */
function alwaysRequired(entry: A2uiCatalogTypeSchema, members: Members, path: string): boolean {
  const [name, field] = path.split(".") as [string, string?];
  if (field === undefined) return members.required.has(name);
  // Without the prop around it, a field is not missed.
  if (!members.known[name]) return true;
  const around = own(entry.props, name);
  return Boolean(
    around?.type === "object" &&
    !around.enum &&
    !around.anyOf &&
    (around.properties || around.additionalProperties) &&
    around.requiredProperties?.includes(field),
  );
}

/**
 * The rules between `binding` and the inline data, as `checkBinding` applies them. The `binding`
 * prop itself, and a data prop that is no longer required, are compared with the other props.
 */
function compareBinding(
  a: A2uiCatalogTypeSchema,
  b: A2uiCatalogTypeSchema,
  before: Members,
  after: Members,
  out: Found,
): void {
  const [x, y] = [a.binding, b.binding];
  if (x && y) compareUnknown(x, y, BINDING_KEYS, "binding", out);

  // Inline data and a binding on one node. Without the prop before, no old tree has a binding.
  const couldBind = before.known.binding !== undefined;
  const canBind = after.known.binding !== undefined;
  const [excluded, excludes] = [targetsOf(x), targetsOf(y)];
  for (const prop of excludes)
    if (!excluded.has(prop) && couldBind && before.known[prop.split(".")[0]!])
      out.push({
        kind: "binding-conflict-added",
        step: "major",
        prop,
        message: 'may no longer be set beside a "binding"',
      });
  for (const prop of excluded)
    if (!excludes.has(prop) && couldBind && canBind && after.known[prop.split(".")[0]!])
      out.push({
        kind: "binding-conflict-removed",
        step: "minor",
        prop,
        message: 'may now be set beside a "binding"',
      });

  // One of the two is needed.
  const [needed, needs] = [new Set(x?.required), new Set(y?.required)];
  for (const prop of needs) {
    if (needed.has(prop)) continue;
    if (!alwaysRequired(a, before, prop)) {
      out.push({
        kind: "required-added",
        step: "major",
        prop,
        message: 'is now required, unless there is a "binding"',
      });
      continue;
    }
    for (const found of out)
      if (found.kind === "required-removed" && found.prop === prop)
        found.message = 'a "binding" may now stand in for it';
  }
  for (const prop of needed)
    if (!needs.has(prop) && !alwaysRequired(b, after, prop))
      out.push({
        kind: "required-removed",
        step: "minor",
        prop,
        message: 'is now optional, with or without a "binding"',
      });

  // A stored binding lists its columns by place: another order puts them into other fields.
  if (!x || !y || !couldBind || same(x.fields, y.fields)) return;
  const appended = x.fields && y.fields && same(x.fields, y.fields.slice(0, x.fields.length));
  out.push({
    kind: "binding-fields-changed",
    step: appended ? "minor" : "major",
    prop: "binding",
    message: appended
      ? `a further column fills ${y.fields!.slice(x.fields!.length).map(q).join(", ")}`
      : "the columns of a stored binding now fill other fields",
  });
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const TYPE_KEYS = new Set<string>([
  "binding",
  "summary",
  "guidance",
  "phase",
  "rendering",
  "status",
  "replacedBy",
  "builtin",
  "children",
  "props",
  "events",
  "source",
  "slots",
  "childTypes",
  "parents",
  "commonProps",
  "idMaxLength",
  "titleMaxLength",
  "stamp",
  // Both only lead to warnings: the same trees validate.
  "page",
  "headings",
] satisfies (keyof A2uiCatalogTypeSchema)[]);

/** What may sit in a place of `parent`: the place and the child both have a say. */
function welcome(catalog: A2uiCatalogSchema, parent: string, accepted?: string[]): Set<string> {
  return new Set(
    [A2UI_TEXT_CHILD, ...Object.keys(catalog)].filter(
      (type) =>
        (!accepted || accepted.includes(type)) &&
        (own(catalog, type)?.parents?.includes(parent) ?? true),
    ),
  );
}

interface Pair<T> {
  from: T;
  to: T;
}

function comparePlace(
  catalogs: Pair<A2uiCatalogSchema>,
  parent: string,
  accepted: Pair<string[] | undefined>,
  slot: string | undefined,
  out: Found,
): void {
  const before = welcome(catalogs.from, parent, accepted.from);
  const after = welcome(catalogs.to, parent, accepted.to);
  // A type that came or went is a change of its own.
  const inBoth = (type: string) =>
    type === A2UI_TEXT_CHILD ||
    (Object.hasOwn(catalogs.from, type) && Object.hasOwn(catalogs.to, type));
  const where = slot ? `the "${slot}" slot` : "it";
  const what = (type: string) => (type === A2UI_TEXT_CHILD ? "plain text" : q(type));
  const place = slot ? { prop: slot } : {};
  for (const value of before)
    if (!after.has(value) && inBoth(value))
      out.push({
        kind: "child-removed",
        step: "major",
        ...place,
        value,
        message: `${what(value)} may no longer sit in ${where}`,
      });
  for (const value of after)
    if (!before.has(value) && inBoth(value))
      out.push({
        kind: "child-added",
        step: "minor",
        ...place,
        value,
        message: `${what(value)} may now sit in ${where}`,
      });
}

/**
 * `entry` without what is compared somewhere else: the stamp and the title on the surface, and
 * the lists of who sits where, which also differ when another type came or went.
 */
function wordsOf(entry: A2uiCatalogTypeSchema): Record<string, unknown> {
  const elsewhere = { stamp: undefined, titleMaxLength: undefined, childTypes: undefined };
  const slots = Object.entries(entry.slots ?? {}).map(([name, slot]) => [
    name,
    { ...slot, accepts: undefined },
  ]);
  return {
    ...entry,
    ...elsewhere,
    parents: undefined,
    slots: Object.fromEntries(slots) as unknown,
  };
}

function compareType(type: string, catalogs: Pair<A2uiCatalogSchema>, out: Found): void {
  const a = catalogs.from[type]!;
  const b = catalogs.to[type]!;
  compareUnknown(a, b, TYPE_KEYS, "", out);
  if (b.status === "deprecated" && a.status !== "deprecated")
    out.push({
      kind: "type-deprecated",
      step: "patch",
      ...(b.replacedBy ? { replacedBy: b.replacedBy } : {}),
      message: `still valid, with a warning${b.replacedBy ? `; use ${q(b.replacedBy)}` : ""}`,
    });
  compareLimit("idMaxLength", "most", a.idMaxLength, b.idMaxLength, undefined, out);
  const [before, after] = [propsOf(a), propsOf(b)];
  compareMembers(before, after, "", out);
  compareBinding(a, b, before, after, out);
  for (const name of Object.keys(a.slots ?? {})) {
    const [x, y] = [before.known[name]?.slot, after.known[name]?.slot];
    if (x && y) comparePlace(catalogs, type, { from: x.accepts, to: y.accepts }, name, out);
  }
  if (a.children && b.children)
    comparePlace(catalogs, type, { from: a.childTypes, to: b.childTypes }, undefined, out);
  else if (a.children)
    out.push({ kind: "children-removed", step: "major", message: "no longer takes children" });
  else if (b.children)
    out.push({ kind: "children-added", step: "minor", message: "now takes children" });
  for (const value of union(Object.keys(a.events), Object.keys(b.events))) {
    const [x, y] = [own(a.events, value), own(b.events, value)];
    if (x && !y)
      out.push({
        kind: "event-removed",
        step: "major",
        value,
        message: `the event ${q(value)} is no longer accepted`,
      });
    else if (!x && y)
      out.push({
        kind: "event-added",
        step: "minor",
        value,
        message: `the event ${q(value)} is new`,
      });
  }
  if (out.length) return;
  // The same trees validate.
  const [x, y] = [wordsOf(a), wordsOf(b)];
  const differing = [...union(Object.keys(x), Object.keys(y))].filter((k) => !same(x[k], y[k]));
  if (differing.length)
    out.push({
      kind: "description-changed",
      step: "patch",
      message: `the same trees validate; what changed is in: ${differing.join(", ")}`,
    });
}

// ---------------------------------------------------------------------------
// The surface, and the whole
// ---------------------------------------------------------------------------

function compareSurface({ from, to }: Pair<A2uiCatalogSchema>, out: Found): void {
  const [stampA, stampB] = [a2uiRequiredStamp(from), a2uiRequiredStamp(to)];
  const stamp = (step: "major" | "minor", message: string) =>
    out.push({ kind: "stamp-changed", step, message });
  if (stampA && stampB) {
    if (stampA.profile !== stampB.profile)
      stamp("major", `a tree of ${q(stampA.profile)} is refused by ${q(stampB.profile)}`);
    else if (
      !new RegExp(a2uiReadableVersionPattern(stampB.profileVersion)).test(stampA.profileVersion)
    )
      stamp("major", `a tree stamped ${stampA.profileVersion} is too new for these rules`);
  } else if (stampB) stamp("major", "every tree must now name its profile and version");
  else if (stampA) stamp("minor", "a tree need not name its profile and version");

  const title = [from, to].map(a2uiTitleMaxLength);
  compareLimit("titleMaxLength", "most", title[0], title[1], undefined, out);

  const [rootsA, rootsB] = [a2uiRootTypes(from), a2uiRootTypes(to)];
  if (rootsA && rootsB) {
    for (const value of union(rootsA, rootsB)) {
      // A type that came or went is a change of its own.
      if (!Object.hasOwn(from, value) || !Object.hasOwn(to, value)) continue;
      if (!rootsB.includes(value))
        out.push({
          kind: "root-removed",
          step: "major",
          value,
          message: `${q(value)} may no longer be the root`,
        });
      else if (!rootsA.includes(value))
        out.push({
          kind: "root-added",
          step: "minor",
          value,
          message: `${q(value)} may now be the root`,
        });
    }
  } else if (rootsB)
    out.push({
      kind: "composition-rules-added",
      step: "major",
      message:
        "the root, unknown keys beside it and repeated ids are now checked; before, they were not",
    });
  else if (rootsA)
    out.push({
      kind: "composition-rules-removed",
      step: "minor",
      message: "the root, unknown keys beside it and repeated ids are no longer checked",
    });
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

function versionStep(from: string, to: string): A2uiProfileDiff["versionStep"] {
  const [a, b] = [from, to].map((v) => (SEMVER.exec(v) ?? []).slice(1).map(Number));
  for (const [i, step] of (["major", "minor", "patch"] as const).entries()) {
    const [x = 0, y = 0] = [a?.[i], b?.[i]];
    if (x !== y) return y > x ? step : "backward";
  }
  return "none";
}

/**
 * Everything in `to` that differs from `from` for a stored tree, and the version step it needs.
 * Pure. `breaking: false` is a promise: every tree that validated under `from` validates under
 * `to`, with the same `context` if there is one.
 *
 * The version numbers are not judged against the changes; `isProfileVersionStepEnough` does that.
 */
export function diffA2uiProfiles(from: A2uiProfile, to: A2uiProfile): A2uiProfileDiff {
  const changes: A2uiProfileChange[] = [];
  const add = (found: Found, type?: string) => {
    for (const finding of found)
      changes.push({
        ...(type !== undefined ? { type } : {}),
        ...finding,
        breaking: finding.step === "major",
      });
  };
  const catalogs = { from: from.components, to: to.components };
  const surface: Found = [];
  compareSurface(catalogs, surface);
  add(surface);
  for (const type of [...union(Object.keys(from.components), Object.keys(to.components))].sort()) {
    const before = own(from.components, type);
    if (!Object.hasOwn(to.components, type)) {
      const { replacedBy } = before ?? {};
      const message = `no longer in the profile${replacedBy ? `; use ${q(replacedBy)}` : ""}`;
      add(
        [{ kind: "type-removed", step: "major", message, ...(replacedBy ? { replacedBy } : {}) }],
        type,
      );
    } else if (!before) {
      add([{ kind: "type-added", step: "minor", message: "new" }], type);
    } else {
      const found: Found = [];
      compareType(type, catalogs, found);
      add(found, type);
    }
  }
  const requiredStep = STEPS[Math.max(0, ...changes.map((c) => STEPS.indexOf(c.step)))]!;
  return {
    profile: to.profile,
    from: from.profileVersion,
    to: to.profileVersion,
    changes,
    breaking: requiredStep === "major",
    requiredStep,
    versionStep: versionStep(from.profileVersion, to.profileVersion),
  };
}
