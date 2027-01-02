import { describe, expect, it } from "vitest";

import { DATA_PROFILE } from "../binding.fixtures";
import { ATLAS_PROFILE, ATLAS_TYPES } from "../host-profile.fixtures";
import { defineSiteProfile } from "./host-profile";
import { diffA2uiProfiles, isProfileVersionStepEnough } from "./profile-diff";
import { SITE_SAFE_PROFILE } from "./site-safe.generated";
import {
  type A2uiBindingRule,
  A2UI_MAX_DEPTH,
  type A2uiCatalogSchema,
  type A2uiCatalogTypeSchema,
  type A2uiProfile,
  type A2uiPropSchema,
  a2uiRootTypes,
} from "./spec";
import { type A2uiSiteContext, validateA2uiSurface } from "./validate";

// ---------------------------------------------------------------------------
// A small profile to change one thing in
// ---------------------------------------------------------------------------

const block = { commonProps: false as const, parents: ["Page"], events: {}, source: "test" };
const object = (properties: Record<string, A2uiPropSchema>, ...required: string[]) =>
  ({ type: "object", properties, requiredProperties: required }) satisfies A2uiPropSchema;

const base = (): A2uiCatalogSchema => ({
  Page: {
    builtin: true,
    children: true,
    childTypes: ["Card", "Hero", "atlas:Embed"],
    parents: [],
    titleMaxLength: 200,
    stamp: { profile: "test", profileVersion: "1.0.0" },
    props: {},
    events: {},
    source: "builtin",
  },
  Hero: {
    ...block,
    children: false,
    idMaxLength: 64,
    summary: "The top.",
    props: {
      title: { type: "text", required: true, maxLength: 80 },
      tone: { type: "string", enum: ["plain", "brand"] },
      ratio: { type: "number", minimum: 1, maximum: 10 },
      slug: { type: "string", pattern: "^[a-z]+$" },
      points: { type: "array", maxItems: 5, items: object({ y: { type: "number" } }, "y") },
      size: {
        type: "number",
        anyOf: [{ type: "number", minimum: 40 }, object({ aspect: { type: "number" } }, "aspect")],
      },
    },
    slots: { media: { accepts: ["Card", "text"], max: 2, maxLength: 90 } },
  },
  Card: {
    ...block,
    children: true,
    childTypes: ["text"],
    parents: ["Page", "Hero"],
    props: {},
  },
  // A type of the host (#657): the name carries a colon.
  "atlas:Embed": { ...block, children: false, props: { ref: { type: "text", maxLength: 40 } } },
});

const profile = (components: A2uiCatalogSchema, profileVersion = "1.0.0"): A2uiProfile => ({
  profile: "test",
  profileVersion,
  components,
});

/** What changes when `edit` is made, as `kind type.prop=value`, and the step it needs. */
function changes(edit: (c: A2uiCatalogSchema) => void, from = base()) {
  const to = structuredClone(from);
  edit(to);
  const diff = diffA2uiProfiles(profile(from), profile(to));
  const lines = diff.changes.map(
    (c) =>
      `${c.kind} ${c.type ?? ""}${c.prop ? `.${c.prop}` : ""}${c.value !== undefined ? `=${c.value}` : ""}`,
  );
  return [diff.requiredStep, ...lines];
}
const hero = (c: A2uiCatalogSchema) => c.Hero!;
const prop = (c: A2uiCatalogSchema, name: string) => hero(c).props[name]!;

describe("diffA2uiProfiles", () => {
  it("finds nothing between equal profiles, whatever the version says", () => {
    const diff = diffA2uiProfiles(profile(base()), profile(base(), "1.2.0"));
    expect(diff).toEqual({
      profile: "test",
      from: "1.0.0",
      to: "1.2.0",
      changes: [],
      breaking: false,
      requiredStep: "none",
      versionStep: "minor",
    });
  });

  it.each<[string, (c: A2uiCatalogSchema) => void, string[]]>([
    ["a removed type", (c) => delete c["atlas:Embed"], ["type-removed atlas:Embed"]],
    ["a removed prop", (c) => delete hero(c).props.ratio, ["prop-removed Hero.ratio"]],
    [
      "a removed enum value",
      (c) => (prop(c, "tone").enum = ["plain"]),
      ["enum-value-removed Hero.tone=brand"],
    ],
    ["a new enum", (c) => (prop(c, "slug").enum = ["a"]), ["enum-added Hero.slug"]],
    [
      "a new required prop",
      (c) => (hero(c).props.lead = { type: "text", required: true }),
      ["prop-added Hero.lead"],
    ],
    [
      "a new prop that is required on a condition",
      (c) => {
        hero(c).props.plain = { type: "boolean" };
        hero(c).props.alt = { type: "text", requiredUnless: "plain" };
      },
      ["prop-added Hero.plain", "prop-added Hero.alt"],
    ],
    [
      "a prop made required",
      (c) => (prop(c, "tone").required = true),
      ["required-added Hero.tone"],
    ],
    ["another type", (c) => (prop(c, "ratio").type = "text"), ["value-type-changed Hero.ratio"]],
    [
      "a shorter text",
      (c) => (prop(c, "title").maxLength = 79),
      ["limit-tightened Hero.title=maxLength"],
    ],
    [
      "a higher minimum",
      (c) => (prop(c, "ratio").minimum = 2),
      ["limit-tightened Hero.ratio=minimum"],
    ],
    [
      "a lower maximum",
      (c) => (prop(c, "ratio").maximum = 9),
      ["limit-tightened Hero.ratio=maximum"],
    ],
    [
      "fewer items",
      (c) => (prop(c, "points").maxItems = 4),
      ["limit-tightened Hero.points=maxItems"],
    ],
    [
      "a limit inside an item",
      (c) => (prop(c, "points").items!.properties!.y!.maximum = 9),
      ["limit-tightened Hero.points[].y=maximum"],
    ],
    [
      "a limit inside an alternative",
      (c) => (prop(c, "size").anyOf![0]!.minimum = 50),
      ["limit-tightened Hero.size=minimum"],
    ],
    [
      "a removed alternative",
      (c) => prop(c, "size").anyOf!.pop(),
      ["alternative-removed Hero.size"],
    ],
    [
      "an unproved pattern",
      (c) => (prop(c, "slug").pattern = "^[a-z]*$"),
      ["pattern-changed Hero.slug"],
    ],
    ["a smaller slot", (c) => (hero(c).slots!.media!.max = 1), ["limit-tightened Hero.media=max"]],
    [
      "a shorter slot text",
      (c) => (hero(c).slots!.media!.maxLength = 9),
      ["limit-tightened Hero.media=maxLength"],
    ],
    [
      "a slot that refuses a type",
      (c) => (hero(c).slots!.media!.accepts = ["text"]),
      ["child-removed Hero.media=Card"],
    ],
    ["fewer parents", (c) => (c.Card!.parents = ["Hero"]), ["child-removed Page=Card"]],
    ["no children", (c) => (c.Card!.children = false), ["children-removed Card"]],
    ["another root", (c) => (c.Page!.parents = ["Hero"]), ["root-removed =Page"]],
    ["a shorter id", (c) => (hero(c).idMaxLength = 63), ["limit-tightened Hero=idMaxLength"]],
    ["a shorter title", (c) => (c.Page!.titleMaxLength = 9), ["limit-tightened =titleMaxLength"]],
    ["another profile", (c) => (c.Page!.stamp!.profile = "x"), ["stamp-changed "]],
    [
      "a reference that is looked up",
      (c) => (prop(c, "slug").refersTo = "page"),
      ["reference-changed Hero.slug"],
    ],
    [
      "a field from the future",
      (c) => Object.assign(prop(c, "ratio"), { multipleOf: 2 }),
      ["unknown-rule Hero.ratio=multipleOf"],
    ],
  ])("major: %s", (_, edit, expected) => {
    expect(changes(edit)).toEqual(expect.arrayContaining(["major", ...expected]));
  });

  it.each<[string, (c: A2uiCatalogSchema) => void, string[]]>([
    [
      "a new type",
      (c) => {
        c["atlas:Map"] = { ...block, children: false, props: {} };
        c.Page!.childTypes!.push("atlas:Map");
      },
      ["type-added atlas:Map"],
    ],
    [
      "a new optional prop",
      (c) => (hero(c).props.lead = { type: "text" }),
      ["prop-added Hero.lead"],
    ],
    [
      "a new enum value",
      (c) => prop(c, "tone").enum!.push("quiet"),
      ["enum-value-added Hero.tone=quiet"],
    ],
    [
      "an enum opened to a pattern that takes every old value",
      (c) => (hero(c).props.tone = { type: "string", pattern: "^[a-z]+$" }),
      ["enum-removed Hero.tone"],
    ],
    [
      "a looser limit",
      (c) => delete prop(c, "title").maxLength,
      ["limit-loosened Hero.title=maxLength"],
    ],
    [
      "a new alternative",
      (c) => prop(c, "size").anyOf!.push({ type: "string", enum: ["auto"] }),
      ["alternative-added Hero.size"],
    ],
    [
      "alternatives instead of one shape",
      (c) => {
        const { required, ...ratio } = prop(c, "ratio");
        hero(c).props.ratio = { type: "number", anyOf: [{ type: "boolean" }, ratio], required };
      },
      ["alternative-added Hero.ratio"],
    ],
    [
      "a slot that takes more",
      (c) => {
        hero(c).slots!.media!.accepts.push("atlas:Embed");
        c["atlas:Embed"]!.parents!.push("Hero");
      },
      ["child-added Hero.media=atlas:Embed"],
    ],
  ])("minor: %s", (_, edit, expected) => {
    expect(changes(edit)).toEqual(["minor", ...expected]);
  });

  describe("a binding in place of inline data (#651)", () => {
    const rows = { type: "array", items: { type: "array", items: { type: "number" } } } as const;
    const ref = object(
      {
        table: { type: "string", pattern: "^[a-z]+$", refersTo: "table" },
        view: { type: "string", pattern: "^[a-z]+$", refersTo: "view" },
      },
      "table",
    );
    /** `base` with a block that has required rows, top level and nested. */
    const inline = () => {
      const c = base();
      c.Data = {
        ...block,
        children: false,
        props: {
          rows: { ...rows, required: true },
          head: rows,
          spec: object({ rows }, "rows"),
        },
      };
      c.Page!.childTypes!.push("Data");
      return c;
    };
    const data = (c: A2uiCatalogSchema) => c.Data!;
    /** The same block when it takes a binding, as `closedBinding` writes it. */
    const bind = (c: A2uiCatalogSchema) => {
      data(c).props.rows = rows;
      data(c).props.binding = ref;
      data(c).binding = { rows: "rows", fields: ["a", "b"], required: ["rows"] };
    };
    const bound = () => {
      const c = inline();
      bind(c);
      return c;
    };

    it("added to a block with required data: minor, and the message says why", () => {
      expect(changes(bind, inline())).toEqual([
        "minor",
        "required-removed Data.rows",
        "prop-added Data.binding",
      ]);
      const { changes: found } = diffA2uiProfiles(profile(inline()), profile(bound()));
      expect(found[0]!.message).toBe('a "binding" may now stand in for it');
    });

    it("added to a field of a prop: minor", () => {
      const edit = (c: A2uiCatalogSchema) => {
        data(c).props.spec = object({ rows });
        data(c).props.binding = ref;
        data(c).binding = { rows: "spec.rows", required: ["spec.rows"] };
      };
      expect(changes(edit, inline())).toEqual([
        "minor",
        "required-removed Data.spec.rows",
        "prop-added Data.binding",
      ]);
    });

    it.each<[string, (c: A2uiCatalogSchema) => void, string[]]>([
      [
        "major: removed",
        (c) => Object.assign(c, { Data: inline().Data }),
        ["major", "required-added Data.rows", "prop-removed Data.binding"],
      ],
      [
        "major: the data is required beside no binding",
        (c) => data(c).binding!.required!.push("head"),
        ["major", "required-added Data.head"],
      ],
      [
        "minor: the data is not required any more",
        (c) => delete data(c).binding!.required,
        ["minor", "required-removed Data.rows"],
      ],
      [
        "major: another prop is excluded",
        (c) => (data(c).binding!.columns = "head"),
        ["major", "binding-conflict-added Data.head"],
      ],
      [
        "major: the rows go elsewhere",
        (c) => (data(c).binding!.rows = "head"),
        ["major", "binding-conflict-added Data.head", "binding-conflict-removed Data.rows"],
      ],
      [
        "major: the fields in another order",
        (c) => data(c).binding!.fields!.reverse(),
        ["major", "binding-fields-changed Data.binding"],
      ],
      [
        "minor: one more field at the end",
        (c) => data(c).binding!.fields!.push("c"),
        ["minor", "binding-fields-changed Data.binding"],
      ],
      [
        "major: a field of the rule from the future",
        (c) => Object.assign(data(c).binding!, { join: "x" }),
        ["major", "unknown-rule Data.binding=join"],
      ],
      [
        "major: the table no longer names what the view belongs to",
        (c) => delete data(c).props.binding!.properties!.table!.refersTo,
        ["major", "reference-changed Data.binding.table", "reference-changed Data.binding.table"],
      ],
    ])("%s", (_, edit, expected) => {
      expect(changes(edit, bound())).toEqual(expected);
    });

    it("a prop that now names a table says so", () => {
      const to = base();
      prop(to, "slug").refersTo = "table";
      expect(diffA2uiProfiles(profile(base()), profile(to)).changes[0]!.message).toMatch(
        /the name of a table, which may not exist/,
      );
    });
  });

  it("patch: words, a deprecation, and a list in another order", () => {
    expect(changes((c) => (hero(c).summary = "The top of a page."))).toEqual([
      "patch",
      "description-changed Hero",
    ]);
    expect(changes((c) => prop(c, "size").anyOf!.reverse())[0]).toBe("patch");
    expect(
      changes((c) =>
        Object.assign(prop(c, "tone"), {
          deprecated: true,
          description: "Deprecated — use `mood`.",
        }),
      ),
    ).toEqual(["patch", "prop-deprecated Hero.tone"]);
  });

  it("names the replacement when a type is deprecated, and again when it is removed", () => {
    const old = base();
    const deprecated = base();
    Object.assign(hero(deprecated), { status: "deprecated", replacedBy: "Card" });
    const removed = base();
    delete removed.Hero;
    expect(diffA2uiProfiles(profile(old), profile(deprecated)).changes).toEqual([
      {
        kind: "type-deprecated",
        type: "Hero",
        replacedBy: "Card",
        step: "patch",
        breaking: false,
        message: 'still valid, with a warning; use "Card"',
      },
    ]);
    expect(diffA2uiProfiles(profile(deprecated), profile(removed)).changes[0]).toMatchObject({
      kind: "type-removed",
      type: "Hero",
      replacedBy: "Card",
      breaking: true,
    });
  });

  it("compares a profile that a host extended or narrowed", () => {
    const lines = (from: A2uiProfile, to: A2uiProfile) =>
      diffA2uiProfiles(from, to).changes.map((c) => `${c.kind} ${c.type}`);
    const added = Object.keys(ATLAS_TYPES).sort();
    expect(lines(SITE_SAFE_PROFILE, ATLAS_PROFILE)).toEqual(added.map((t) => `type-added ${t}`));
    const narrow = defineSiteProfile(ATLAS_PROFILE, { allow: ["AssetFrame", "atlas:AtlasChart"] });
    expect(lines(ATLAS_PROFILE, narrow)).toEqual([
      "type-removed Alert",
      "type-removed AutoChart",
      "type-removed Breadcrumb",
      "type-removed CTASection",
      "type-removed Card",
      "type-removed Faq",
      "type-removed FeatureGrid",
      "type-removed Grid",
      "type-removed Heading",
      "type-removed Hero",
      "type-removed Image",
      "type-removed PricingTable",
      "type-removed RichText",
      "type-removed Section",
      "type-removed SiteFooter",
      "type-removed SiteHeader",
      "type-removed SiteLink",
      "type-removed Stack",
      "type-removed StatsBand",
      "type-removed TableOfContents",
      "type-removed Testimonial",
      "type-removed Text",
      "type-removed atlas:AtlasGallery",
      "type-removed atlas:AtlasStory",
      "type-removed atlas:AtlasTile",
    ]);
    expect(diffA2uiProfiles(narrow, ATLAS_PROFILE).breaking).toBe(false);

    // The stamp does not move with a host's own types, so only the diff shows the break.
    const edited = structuredClone(ATLAS_PROFILE);
    edited.components["atlas:AtlasChart"]!.props.ref!.properties!.revision!.enum = ["pinned"];
    expect(diffA2uiProfiles(ATLAS_PROFILE, edited)).toMatchObject({
      requiredStep: "major",
      versionStep: "none",
      changes: [
        {
          kind: "enum-value-removed",
          type: "atlas:AtlasChart",
          prop: "ref.revision",
          value: "following",
        },
      ],
    });
  });

  it("says whether the version went up far enough", () => {
    const narrower = base();
    delete narrower.Hero;
    const step = (from: string, to: string) => {
      const diff = diffA2uiProfiles(profile(base(), from), profile(narrower, to));
      return [diff.versionStep, isProfileVersionStepEnough(diff)];
    };
    expect(step("1.0.0", "2.0.0")).toEqual(["major", true]);
    expect(step("1.9.0", "1.10.0")).toEqual(["minor", false]);
    expect(step("1.0.0", "1.0.0")).toEqual(["none", false]);
    expect(step("2.0.0", "1.9.9")).toEqual(["backward", false]);
  });
});

// ---------------------------------------------------------------------------
// A stored site, before the upgrade
// ---------------------------------------------------------------------------

describe("a stored tree under a newer profile", () => {
  const tree = {
    a2ui: "1",
    profile: "test",
    profileVersion: "1.0.0",
    root: { type: "Page", children: [{ type: "Hero", props: { title: "Hi" } }] },
  };
  const version = (edit: (c: A2uiCatalogSchema) => void, profileVersion: string) => {
    const components = base();
    edit(components);
    components.Page!.stamp!.profileVersion = profileVersion;
    return profile(components, profileVersion);
  };

  it("a deprecated block stays valid, with a warning that names its replacement", () => {
    const to = version((c) => {
      Object.assign(hero(c), { status: "deprecated", replacedBy: "Card" });
    }, "1.0.1");
    const result = validateA2uiSurface(tree, to.components);
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([
      {
        path: "root.children[0].type",
        node: "root.children[0]",
        code: "deprecated-type",
        message: '"Hero" is deprecated — use "Card"',
      },
    ]);
  });

  it("a removed block is an error at its path; the older stamp does not hide it", () => {
    const to = version((c) => delete c.Hero, "2.0.0");
    expect(diffA2uiProfiles(profile(base()), to)).toMatchObject({
      breaking: true,
      versionStep: "major",
    });
    const result = validateA2uiSurface(tree, to.components);
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => `${e.code}@${e.path}`)).toEqual([
      "unknown-type@root.children[0].type",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Soundness: change a profile at random, then look for a tree that breaks unreported
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

/** A small seeded generator, so a failure names a seed that reproduces it. */
function random(seed: number) {
  let s = seed;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const chance = (p: number) => next() < p;
  const int = (max: number) => Math.floor(next() * (max + 1));
  const pick = <T>(list: readonly T[]): T => list[int(list.length - 1)]!;
  return { chance, int, pick };
}
type Random = ReturnType<typeof random>;

const WORDS = ["", "a", "ab", "abc", "home", "plans", "B1"];
const PATTERNS = ["^[a-z]+$", "^[a-z]*$", "^a", "^(home|plans)$"];
const KINDS = ["page", "anchor", "asset", "table", "view"] as const;
const NAMES = ["a", "b", "page", "to"];

/** A random value schema; `refersTo` is frequent, since its rules are the subtle ones. */
function schema(r: Random, depth = 2): A2uiPropSchema {
  const maybe = <T extends object>(p: number, part: T) => (r.chance(p) ? part : {});
  const kind = r.int(depth > 0 ? 9 : 5);
  if (kind === 0) return { type: "string", enum: ["a", "ab", "home"].slice(r.int(2)) };
  if (kind === 1) return { type: "number", enum: [1, 2, 3].slice(r.int(2)) };
  if (kind <= 3)
    return {
      type: r.pick(["string", "text"]),
      ...maybe(0.3, { pattern: r.pick(PATTERNS) }),
      ...maybe(0.4, { maxLength: r.int(4) }),
      ...maybe(0.4, { refersTo: r.pick(KINDS) }),
    };
  if (kind === 4)
    return { type: "number", ...maybe(0.5, { minimum: r.int(2) }), ...maybe(0.5, { maximum: 3 }) };
  if (kind === 5) return { type: r.pick(["boolean", "null", "any", "node"]) };
  if (kind === 6)
    return {
      type: "array",
      ...maybe(0.8, { items: schema(r, depth - 1) }),
      ...maybe(0.3, { minItems: r.int(2) }),
      ...maybe(0.3, { maxItems: 1 + r.int(2) }),
    };
  if (kind === 7)
    return {
      type: "string",
      anyOf: Array.from({ length: 1 + r.int(2) }, () => schema(r, depth - 1)),
    };
  const names = NAMES.filter(() => r.chance(0.5));
  return {
    type: "object",
    ...maybe(0.9, {
      properties: Object.fromEntries(names.map((name) => [name, schema(r, depth - 1)])),
      requiredProperties: names.filter(() => r.chance(0.3)),
    }),
    ...maybe(0.3, { additionalProperties: schema(r, depth - 1) }),
  };
}

/** A prop or a field of one, whether or not the type has it. */
const path = (r: Random) => (r.chance(0.6) ? r.pick(NAMES) : `${r.pick(NAMES)}.${r.pick(NAMES)}`);

function bindingRule(r: Random): A2uiBindingRule {
  const rows = path(r);
  return {
    rows,
    ...(r.chance(0.4) ? { columns: path(r) } : {}),
    ...(r.chance(0.4) ? { fields: NAMES.slice(r.int(2)) } : {}),
    ...(r.chance(0.6) ? { required: r.chance(0.7) ? [rows] : [rows, path(r)] } : {}),
  };
}

const TYPES = ["Page", "Card", "Hero", "atlas:Embed"];
const some = (r: Random, p = 0.6) => TYPES.slice(1).filter(() => r.chance(p));

function randomProfile(r: Random): A2uiProfile {
  // Without composition rules the same code compares general catalogs.
  const composed = r.chance(0.85);
  const components: A2uiCatalogSchema = {};
  for (const type of TYPES) {
    const page = type === "Page";
    const entry: A2uiCatalogTypeSchema = {
      children: page || r.chance(0.5),
      props: Object.fromEntries(
        NAMES.filter(() => r.chance(page ? 0.1 : 0.5)).map((name) => [
          name,
          { ...schema(r), ...(r.chance(0.2) ? { required: true } : {}) },
        ]),
      ),
      events: r.chance(0.2) ? { click: "onClick" } : {},
      source: "test",
      ...(r.chance(0.8) ? { commonProps: false as const } : {}),
      ...(r.chance(0.3) ? { idMaxLength: r.int(3) } : {}),
    };
    if (r.chance(0.5)) {
      entry.binding = bindingRule(r);
      if (r.chance(0.9)) entry.props.binding = r.chance(0.5) ? { type: "any" } : schema(r, 1);
    }
    if (composed) {
      entry.parents = page ? [] : ["Page", ...some(r, 0.4)];
      if (entry.children && r.chance(0.8)) entry.childTypes = ["text", ...some(r)];
      if (r.chance(0.4))
        entry.slots = {
          media: {
            accepts: ["text", ...some(r)],
            ...(r.chance(0.5) ? { max: 1 + r.int(1) } : {}),
            ...(r.chance(0.5) ? { maxLength: r.int(3) } : {}),
            ...(r.chance(0.2) ? { required: true } : {}),
          },
        };
      if (page) {
        entry.titleMaxLength = 1 + r.int(3);
        if (r.chance(0.8)) entry.stamp = { profile: "test", profileVersion: "1.0.0" };
      }
    }
    components[type] = entry;
  }
  return profile(components);
}

/** Another value of the same kind: a limit stays a number, a type name stays a string. */
function other(r: Random, old: unknown): unknown {
  if (typeof old === "object") return schema(r, 1);
  if (typeof old === "number") return r.int(4);
  if (typeof old === "boolean") return !old;
  return r.pick([...WORDS, ...PATTERNS, ...KINDS, ...TYPES, "text", "number", "node", "any"]);
}

/** Fields a schema or an entry may gain. */
const GAINS: Record<string, (r: Random) => unknown> = {
  required: () => true,
  maxLength: (r) => r.int(4),
  minimum: (r) => r.int(3),
  maximum: (r) => r.int(3),
  minItems: (r) => r.int(2),
  maxItems: (r) => r.int(2),
  max: (r) => 1 + r.int(1),
  pattern: (r) => r.pick(PATTERNS),
  refersTo: (r) => r.pick(KINDS),
  enum: (r) => ["a", "ab"].slice(r.int(1)),
  anyOf: (r) => [schema(r, 1), schema(r, 1)],
  items: (r) => schema(r, 1),
  additionalProperties: (r) => schema(r, 1),
  requiredProperties: (r) => [r.pick(NAMES)],
  parents: (r) => some(r),
  childTypes: (r) => ["text", ...some(r)],
  idMaxLength: (r) => r.int(3),
  titleMaxLength: (r) => r.int(3),
  binding: bindingRule,
};

/** What a binding rule may gain or swap. */
const RULE_GAINS: Record<string, (r: Random) => unknown> = {
  rows: path,
  columns: path,
  required: (r) => [path(r), path(r)],
  fields: (r) => NAMES.slice(r.int(2)),
};

/** Without these an entry, a schema or a slot is none. */
const STRUCTURE = ["type", "props", "events", "accepts", "rows"];

/**
 * Changes one random place of the profile as JSON: a key goes, a value or an order changes, a
 * field appears. It knows nothing about what the diff compares.
 */
function mutate(r: Random, { components }: A2uiProfile): void {
  /** `names`: the keys are names, and this is what one may hold. */
  type Names = (() => unknown) | undefined;
  const places: { at: Json | unknown[]; names: Names }[] = [];
  const NAMED: Record<string, Names> = {
    props: () => schema(r, 1),
    properties: () => schema(r, 1),
    slots: () => ({ accepts: ["text", ...some(r)] }),
    events: () => "onPress",
  };
  const walk = (at: unknown, names: Names) => {
    if (typeof at !== "object" || at === null) return;
    places.push({ at: at as Json, names });
    for (const [key, sub] of Object.entries(at)) walk(sub, names ? undefined : NAMED[key]);
  };
  walk(components, () => structuredClone(r.pick(Object.values(components))));
  const { at, names } = r.pick(places);
  const roll = r.int(3);
  if (Array.isArray(at)) {
    const i = r.int(Math.max(0, at.length - 1));
    if (!at.length) return;
    if (roll === 0) at.splice(i, 1);
    else if (roll === 1) at.reverse();
    else at.splice(i, roll === 2 ? 0 : 1, other(r, at[i]));
    return;
  }
  const key = r.pick(Object.keys(at).length ? Object.keys(at) : ["a"]);
  if (roll === 0) {
    if (names || !STRUCTURE.includes(key)) delete at[key];
  } else if (roll === 1) {
    // The same keys in another order.
    const entries = Object.entries(at).reverse();
    for (const [name] of entries) delete at[name];
    Object.assign(at, Object.fromEntries(entries));
  } else if (names) at[r.pick([...NAMES, "click", "binding"])] = names();
  else if (roll === 2 || typeof at.rows === "string") {
    const gains = typeof at.rows === "string" ? RULE_GAINS : GAINS;
    const gain = r.pick(Object.keys(gains));
    at[gain] = gains[gain]!(r);
  } else if (key in at && typeof at[key] !== "object") at[key] = other(r, at[key]);
}

/** A value that fits `s` most of the time, close to its limits. */
function value(r: Random, s: A2uiPropSchema): unknown {
  if (r.chance(0.04)) return r.pick<unknown>(["a", 1, null, true, [], {}]);
  if (s.enum) return s.enum.length ? r.pick(s.enum) : "a";
  if (s.anyOf) return s.anyOf.length ? value(r, r.pick(s.anyOf)) : "a";
  switch (s.type) {
    case "string":
    case "text": {
      const fits = WORDS.filter(
        (w) => (!s.pattern || new RegExp(s.pattern, "u").test(w)) && w.length <= (s.maxLength ?? 9),
      );
      return fits.length ? r.pick(fits) : "a";
    }
    case "number":
      return r.pick([s.minimum ?? -5, s.maximum ?? 9, 1, 2]);
    case "boolean":
      return r.chance(0.5);
    case "null":
      return null;
    case "array":
      return Array.from({ length: r.int(3) }, () => value(r, s.items ?? { type: "any" }));
    case "object": {
      const known = [...new Set([...NAMES, ...Object.keys(s.properties ?? {})])];
      // A chart has dozens of fields: a few at a time, or no tree would be valid.
      const names = known.filter(
        (n) => s.requiredProperties?.includes(n) || r.chance(Math.min(0.5, 3 / known.length)),
      );
      return Object.fromEntries(
        names.flatMap((name) => {
          const sub = s.properties?.[name] ?? s.additionalProperties;
          return sub ? [[name, value(r, sub)]] : [];
        }),
      );
    }
    case "node":
      return r.chance(0.5) ? "a" : [{ type: r.pick(TYPES) }, "b"];
    default:
      return r.pick<unknown>(["abc", 7, { a: [1] }, null]);
  }
}

function element(r: Random, type: string, catalog: A2uiCatalogSchema, depth = 3): unknown {
  const entry = catalog[type];
  if (!entry) return { type };
  const props: Json = {};
  for (const [name, s] of Object.entries(entry.props))
    if (s.required || r.chance(0.5)) props[name] = value(r, s);
  // Mostly a binding or inline data, not both: together they are refused.
  if (entry.binding && "binding" in props && r.chance(0.7))
    for (const target of [entry.binding.rows, entry.binding.columns])
      if (target !== undefined) delete props[target.split(".")[0]!];
  const nodes = (accepted: string[] | undefined, max: number) =>
    Array.from({ length: r.int(max) }, () => {
      const child = r.pick(accepted?.length ? accepted : ["text", ...TYPES]);
      if (child === "text") return r.pick(WORDS);
      return depth ? element(r, child, catalog, depth - 1) : { type: child };
    });
  for (const [name, slot] of Object.entries(entry.slots ?? {}))
    if (slot.required || r.chance(0.5)) props[name] = nodes(slot.accepts, slot.max ?? 3);
  if (entry.commonProps !== false && !entry.builtin && r.chance(0.3)) props.role = "a";
  const id = r.chance(0.3) ? r.pick(WORDS) : undefined;
  return {
    type,
    ...(id !== undefined ? { id } : {}),
    ...(Object.keys(props).length ? { props } : {}),
    ...(entry.children && r.chance(0.7) ? { children: nodes(entry.childTypes, 3) } : {}),
    ...(entry.events.click && r.chance(0.5) ? { on: { click: { name: "go" } } } : {}),
  };
}

function surface(r: Random, { components, ...stamp }: A2uiProfile): unknown {
  return {
    a2ui: "1",
    ...(r.chance(0.9) ? stamp : {}),
    ...(r.chance(0.3) ? { title: r.pick(WORDS) } : {}),
    root: element(r, r.pick(a2uiRootTypes(components) ?? TYPES), components),
  };
}

const CONTEXT: A2uiSiteContext = {
  currentPage: "plans",
  pages: [
    { id: "home", anchors: ["ab", "plans"] },
    { id: "plans", anchors: [] },
    { id: "a", anchors: ["a"] },
  ],
  assets: { a: {}, home: {}, abc: {} },
  tables: { a: { views: ["a", "ab"] }, home: { views: ["plans"] }, plans: {} },
};

/** Trees that validate under one profile and not the other, or `null` for a broken profile. */
function compare(r: Random, from: A2uiProfile, to: A2uiProfile, trees: number) {
  let [broke, opened]: unknown[] = [];
  try {
    for (let i = 0; i < trees; i++) {
      const tree = surface(r, i % 2 ? from : to);
      for (const context of [undefined, CONTEXT]) {
        const [before, after] = [from, to].map(
          (p) => validateA2uiSurface(tree, p.components, { context }).ok,
        );
        if (before && !after) broke ??= tree;
        if (!before && after) opened ??= tree;
      }
    }
  } catch {
    // The change left no profile: `props` gone, or a pattern that is no expression.
    return null;
  }
  return { broke, opened };
}

describe("soundness", () => {
  it("a tree that stops validating was reported as breaking; one that starts to, as minor", () => {
    const seen = { broke: 0, opened: 0, safe: 0 };
    for (let seed = 1; seed <= 6000; seed++) {
      const r = random(seed);
      // Now and then the shipped blocks with the types of a host.
      const from = seed % 20 ? randomProfile(r) : r.pick([ATLAS_PROFILE, DATA_PROFILE]);
      const to = structuredClone(from);
      for (let n = r.int(2); n >= 0; n--) mutate(r, to);
      const found = compare(r, from, to, 12);
      if (!found) continue;
      const diff = diffA2uiProfiles(from, to);
      const detail = () => `seed ${seed}: ${JSON.stringify({ ...found, from, to, diff })}`;
      if (found.broke) {
        seen.broke++;
        if (!diff.breaking) expect.fail(detail());
      }
      if (found.opened) {
        seen.opened++;
        if (diff.requiredStep === "none" || diff.requiredStep === "patch") expect.fail(detail());
      }
      if (!diff.breaking) seen.safe++;
    }
    // Enough of each, or the loop above proves nothing.
    expect(seen.broke).toBeGreaterThan(300);
    expect(seen.opened).toBeGreaterThan(300);
    expect(seen.safe).toBeGreaterThan(300);
  }, 60_000);

  it("holds at the depth limit: a value that was not walked may hold more levels", () => {
    let deep: unknown = 1;
    for (let i = 0; i < A2UI_MAX_DEPTH; i++) deep = [deep];
    const from = base();
    hero(from).props.extra = { type: "array" };
    const to = structuredClone(from);
    hero(to).props.extra = { type: "array", items: { type: "array" } };
    expect(diffA2uiProfiles(profile(from), profile(to)).breaking).toBe(true);
  });

  it("compares the shipped profile with itself, and sees one field deep in a chart change", () => {
    expect(diffA2uiProfiles(SITE_SAFE_PROFILE, SITE_SAFE_PROFILE).changes).toEqual([]);
    const to = structuredClone(SITE_SAFE_PROFILE);
    delete to.components.AutoChart!.props.spec!.properties!.title;
    expect(diffA2uiProfiles(SITE_SAFE_PROFILE, to).changes).toMatchObject([
      { kind: "prop-removed", type: "AutoChart", prop: "spec.title", breaking: true },
    ]);
  });
});
