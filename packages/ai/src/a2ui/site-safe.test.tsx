import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { render, screen } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import generalSchema from "../../schemas/a2ui-surface.v1.schema.json";
import { A2uiSurface } from "./a2ui-surface";
import { DATA_PROFILE } from "./binding.fixtures";
import {
  A2UI_MAX_DEPTH,
  type A2uiCatalogSchema,
  type A2uiPropSchema,
  buildA2uiSurfaceSchema,
  SITE_SAFE_PROFILE,
  stampProfileVersion,
  validateA2uiSurface,
} from "./core-entry";
import { A2UI_CATALOG_SCHEMA, a2uiRootTypes, type A2uiSurfaceSpec } from "./core";
import { ATLAS_PROFILE } from "./host-profile.fixtures";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { ENVELOPES } from "./surface-envelopes.fixtures.json";
import { createA2uiCatalog, defineA2uiType } from "./ui-catalog";

/**
 * The `site-safe` profile (#638): a stored page holds only listed blocks, props, slots and
 * parents. The property test below generates trees from every catalog in `PROFILES`, a host's
 * own types (#657) included.
 */
const SITE = SITE_SAFE_PROFILE.components;

/** Slots, text children and a slot-only type, which the first entries use little of. */
const SLOTS: A2uiCatalogSchema = {
  Page: {
    builtin: true,
    children: true,
    childTypes: ["Hero"],
    parents: [],
    props: {},
    events: {},
    source: "builtin",
  },
  Hero: {
    children: false,
    parents: ["Page"],
    commonProps: false,
    props: { title: { type: "text", required: true, maxLength: 40 } },
    slots: {
      actions: { accepts: ["Link"], max: 2 },
      note: { accepts: ["text", "Link"], required: true },
    },
    events: {},
    source: "test",
  },
  Link: {
    children: true,
    childTypes: ["text"],
    parents: ["Hero"],
    commonProps: false,
    props: { to: { type: "string", pattern: "^page:[a-z]+$", required: true } },
    events: {},
    source: "test",
  },
};

const PROFILES: [string, A2uiCatalogSchema][] = [
  ["site-safe", SITE],
  ["a profile with slots", SLOTS],
  ["site-safe with host types", ATLAS_PROFILE.components],
  ["blocks that take a binding", DATA_PROFILE.components],
];

/** The stamp of the first release, which every later version must still read. */
const ENVELOPE = { a2ui: "1", profile: "site-safe", profileVersion: "1.0.0" };
const page = (...children: unknown[]) => ({ ...ENVELOPE, root: { type: "Page", children } });
const problems = (tree: unknown, catalog = SITE) =>
  validateA2uiSurface(tree, catalog).errors.map((e) => `${e.code}@${e.path}`);
const compile = (catalog: A2uiCatalogSchema) =>
  new Ajv2020({ strict: false }).compile(buildA2uiSurfaceSchema(catalog));

// ---------------------------------------------------------------------------
// Random trees
// ---------------------------------------------------------------------------
type Obj = Record<string, unknown>;

/** A small seeded generator, so a failure names a seed that reproduces it. */
function random(seed: number) {
  let s = seed;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return {
    chance: (p: number) => next() < p,
    int: (max: number) => Math.floor(next() * (max + 1)),
    pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!,
  };
}
type Random = ReturnType<typeof random>;

const COLOURS = ["#ff0000", "#f00", "red", "rgb(255,0,0)", "oklch(0.7 0.2 20)", "var(--chart-2)"];
/** Text may read like a colour: it is shown, never drawn with. */
const WORDS = ["Pass rate", "team", "v", "", "#ff0000", "<b>x</b>", "Ünïcode 🙂"];
const PATTERN_WORDS = [
  "muted",
  "series:v",
  "page:pricing",
  "1:2",
  "50%",
  "7d",
  "ws/a-1",
  "currency:EUR",
  "https://example.com/a?b=1#c",
  "sales@example.com",
];

/** Every place a mutation can break a tree, collected while the tree is drawn. */
interface Places {
  /** Objects with a closed set of keys. */
  closed: Obj[];
  /** Values that are not text: enums, numbers, booleans, patterned strings. */
  strict: { owner: Obj; key: string }[];
}

const takesText = (s: A2uiPropSchema): boolean =>
  s.anyOf ? s.anyOf.some(takesText) : !s.enum && s.type === "text";

function value(s: A2uiPropSchema, r: Random, places: Places, depth: number): unknown {
  if (s.enum) return r.pick(s.enum);
  if (s.anyOf) return value(r.pick(s.anyOf), r, places, depth);
  switch (s.type) {
    case "text":
      return r
        .pick(WORDS.filter((w) => !s.pattern || new RegExp(s.pattern, "u").test(w)))
        .slice(0, s.maxLength ?? Infinity);
    case "string":
      return PATTERN_WORDS.find((w) => new RegExp(s.pattern!, "u").test(w));
    case "number":
      return s.minimum === undefined
        ? r.int(100) / 4
        : s.minimum + (r.int(100) / 100) * (s.maximum! - s.minimum);
    case "boolean":
      return r.chance(0.5);
    case "null":
      return null;
    case "array": {
      const min = s.minItems ?? 0;
      const length = min + r.int(Math.max(0, Math.min(s.maxItems ?? 2, 2) - min));
      const items = Array.from({ length }, () => value(s.items!, r, places, depth + 1));
      return items.filter((item) => item !== undefined);
    }
    case "object": {
      const out = fields(s.properties ?? {}, new Set(s.requiredProperties), r, places, depth);
      if (s.additionalProperties) out.team = value(s.additionalProperties, r, places, depth + 1);
      else places.closed.push(out);
      return out;
    }
    default:
      throw new Error(`an open prop schema: ${JSON.stringify(s)}`);
  }
}

function fields(
  schemas: Record<string, A2uiPropSchema>,
  required: Set<string>,
  r: Random,
  places: Places,
  depth: number,
): Obj {
  const out: Obj = {};
  for (const [key, s] of Object.entries(schemas)) {
    if (!required.has(key) && !r.chance(depth > 4 ? 0.05 : 0.2)) continue;
    const v = value(s, r, places, depth + 1);
    if (v === undefined) continue;
    out[key] = v;
    // The id of a host's column may be the word "red": it names data and paints nothing.
    const takesWord = s.pattern !== undefined && new RegExp(s.pattern, "u").test("red");
    if (!takesText(s) && !takesWord && (typeof v !== "object" || v === null))
      places.strict.push({ owner: out, key });
  }
  return out;
}

function element(type: string, catalog: A2uiCatalogSchema, r: Random, places: Places): Obj {
  const entry = catalog[type]!;
  const node = (accepts: string[]) => {
    const t = r.pick(accepts);
    return t === "text" ? r.pick(WORDS) : element(t, catalog, r, places);
  };
  // A binding stands in for the inline data: one of the two, never both (#651).
  const bound = entry.binding !== undefined && r.chance(0.5);
  const needed = bound ? ["binding"] : (entry.binding?.required ?? []);
  const schemas = Object.fromEntries(
    Object.entries(entry.props).flatMap(([name, s]) => {
      const inline = [entry.binding?.rows, entry.binding?.columns].flatMap((p) => p ?? []);
      if (name === "binding" ? !bound : bound && inline.includes(name)) return [];
      const field = inline.find((p) => p.startsWith(`${name}.`))?.split(".")[1];
      if (field === undefined) return [[name, s]];
      const { [field]: data, ...rest } = s.properties!;
      const must = [...(s.requiredProperties ?? []), ...(needed.length ? [field] : [])];
      return [
        [
          name,
          bound
            ? { ...s, properties: rest }
            : { ...s, properties: { ...rest, [field]: data! }, requiredProperties: must },
        ],
      ];
    }),
  );
  const required = Object.keys(schemas).filter(
    (name) => schemas[name]!.required || schemas[name]!.requiredUnless || needed.includes(name),
  );
  const props = fields(schemas, new Set(required), r, places, 0);
  for (const [name, slot] of Object.entries(entry.slots ?? {})) {
    if (!slot.required && r.chance(0.5)) continue;
    props[name] = r.chance(0.5)
      ? node(slot.accepts)
      : Array.from({ length: r.int(slot.max ?? 3) }, () => node(slot.accepts));
  }
  const out: Obj = { type, props };
  if (entry.children)
    out.children = Array.from({ length: r.int(3) }, () => node(entry.childTypes!));
  places.closed.push(out, props);
  return out;
}

/** One change that must turn any valid tree into a refused one. */
const MUTATIONS: Record<string, (tree: Obj, places: Places, r: Random) => boolean> = {
  "an extra key": (_tree, { closed }, r) => {
    const key = r.pick(["className", "style", "css", "onClick", "href", "anyUnknownKey"]);
    r.pick(closed)[key] = r.pick([...COLOURS, { background: "#f00" }]);
    return true;
  },
  "a colour in place of a value that is not text": (_tree, { strict }, r) => {
    if (!strict.length) return false;
    const { owner, key } = r.pick(strict);
    owner[key] = r.pick(COLOURS);
    return true;
  },
  "a page inside a page": (tree) => {
    ((tree.root as Obj).children as unknown[]).push({ type: "Page" });
    return true;
  },
  "text where only blocks go": (tree) => {
    ((tree.root as Obj).children as unknown[]).push("#ff0000");
    return true;
  },
  "a block from the general catalog": (tree) => {
    ((tree.root as Obj).children as unknown[]).push({ type: "Slider", props: {} });
    return true;
  },
};

/** A chart's `style` is one of these words (a number format, a marker, a line), never CSS. */
const STYLE_WORDS = "number currency percent filled hollow solid dashed dotted".split(" ");

/** Written without the schemas: what an accepted tree may never hold, whatever they say. */
function forbidden(v: unknown, path = "", inData = false): string[] {
  if (Array.isArray(v)) return v.flatMap((item, i) => forbidden(item, `${path}[${i}]`, inData));
  if (typeof v !== "object" || v === null) return [];
  return Object.entries(v).flatMap(([key, item]) => {
    const here = `${path}.${key}`;
    const bad =
      !inData &&
      (/^(className|css|on[A-Z].*|href|url)$/.test(key) ||
        // An image names its asset in an object, never an address (#642).
        (key === "src" && typeof item === "string") ||
        (key === "style" && !STYLE_WORDS.includes(item as string)) ||
        (/colou?r$|fill$|stroke$|background/i.test(key) && COLOURS.includes(item as string)));
    // A data row's columns are the author's own names, not props.
    return [...(bad ? [here] : []), ...forbidden(item, here, inData || /^\.?data$/.test(key))];
  });
}

describe.each(PROFILES)("random trees: %s", (_name, catalog) => {
  const accepts = compile(catalog);
  const draw = (seed: number, root = "Page") => {
    const r = random(seed);
    const places: Places = { closed: [], strict: [] };
    const tree: Obj = { ...ENVELOPE, title: "T", root: element(root, catalog, r, places) };
    places.closed.push(tree);
    return { r, places, tree };
  };

  it("accepts every tree drawn from the profile, and none carries paint or an unknown key", () => {
    const roots = a2uiRootTypes(catalog)!;
    for (let seed = 1; seed <= 300 * roots.length; seed++) {
      const { tree } = draw(seed, roots[seed % roots.length]);
      const result = validateA2uiSurface(tree, catalog);
      expect(result.errors, `seed ${seed}`).toEqual([]);
      expect(forbidden(tree), `seed ${seed}`).toEqual([]);
      expect(accepts(tree), `published schema, seed ${seed}`).toBe(true);
    }
  });

  it.each(Object.keys(MUTATIONS))("refuses %s, at any depth", (mutation) => {
    let applied = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { r, places, tree } = draw(seed);
      if (!MUTATIONS[mutation]!(tree, places, r)) continue;
      applied++;
      const at = `seed ${seed}: ${JSON.stringify(tree)}`;
      expect(validateA2uiSurface(tree, catalog).ok, at).toBe(false);
      expect(accepts(tree), `published schema, ${at}`).toBe(false);
    }
    expect(applied).toBeGreaterThan(50);
  });
});

// ---------------------------------------------------------------------------
// Known attacks and composition
// ---------------------------------------------------------------------------
const chart = (spec: Obj) => ({
  type: "AutoChart",
  props: { spec: { data: [{ team: "A", v: 1 }], x: "team", series: ["v"], ...spec } },
});

describe("the known custom-colour routes (#637)", () => {
  const inSpec = (path: string) => `invalid-value@root.children[0].props.spec.${path}`;
  it.each<[string, unknown, string]>([
    [
      "Slider.thumbProps",
      { type: "Slider", props: { thumbProps: [{ style: { background: "#ff0000" } }] } },
      "unknown-type@root.children[0].type",
    ],
    [
      "Gauge fills",
      { type: "Gauge", props: { value: 1, centerValue: 1, activeFill: "#ff00ff" } },
      "unknown-type@root.children[0].type",
    ],
    [
      "Card.interactive",
      { type: "Section", children: [{ type: "Card", props: { interactive: "true" } }] },
      "unknown-prop@root.children[0].children[0].props.interactive",
    ],
    ["an open chart spec key", chart({ fill: "#00ff00" }), inSpec("fill")],
    [
      "pinned category colours",
      chart({ colorBy: { key: "team", colors: { A: "#ff0000" } } }),
      inSpec("colorBy.colors"),
    ],
    [
      "a theme token as a series colour",
      chart({ series: [{ key: "v", color: "var(--chart-2)" }] }),
      inSpec("series[0].color"),
    ],
    [
      "a script link in a chart's source line",
      chart({ source: { name: "x", href: "javascript:alert(1)" } }),
      inSpec("source.href"),
    ],
  ])("%s is refused, with its path", (_label, node, problem) => {
    expect(problems(page(node))).toEqual([problem]);
    expect(compile(SITE)(page(node))).toBe(false);
  });

  it("a chart without paint, and with a source name, is accepted", () => {
    expect(problems(page(chart({ source: { name: "Quality" }, palette: "mono" })))).toEqual([]);
  });
});

describe("composition", () => {
  it("the root is a Page, alone, in a closed envelope", () => {
    expect(problems({ ...ENVELOPE, root: chart({}) })).toEqual(["invalid-root@root"]);
    expect(problems({ ...ENVELOPE, root: "text" })).toEqual(["invalid-root@root"]);
    expect(problems({ ...page(), className: "x" })).toEqual(["invalid-root@className"]);
    expect(problems(page({ type: "Page" }))).toEqual(["parent-violation@root.children[0]"]);
    expect(problems(page("text"))).toEqual(["parent-violation@root.children[0]"]);
  });

  it("a slot takes only what it accepts, and only so many", () => {
    const link = { type: "Link", props: { to: "page:home" }, children: ["Home"] };
    const hero = (props: Obj) => page({ type: "Hero", props: { title: "T", note: "n", ...props } });
    const at = "root.children[0].props";
    expect(problems(hero({ actions: [link, link], note: ["a", link] }), SLOTS)).toEqual([]);
    expect(problems(hero({ actions: link }), SLOTS)).toEqual([]);
    expect(problems(hero({ actions: [link, link, link] }), SLOTS)).toEqual([
      `too-many-in-slot@${at}.actions`,
    ]);
    expect(problems(hero({ actions: ["text"] }), SLOTS)).toEqual([
      `slot-violation@${at}.actions[0]`,
    ]);
    expect(
      problems(hero({ actions: { type: "Hero", props: { title: "x", note: "n" } } }), SLOTS),
    ).toEqual([`slot-violation@${at}.actions`]);
    expect(problems(hero({ note: undefined }), SLOTS)).toEqual([`missing-prop@${at}.note`]);
    expect(problems(page(link), SLOTS)).toEqual(["parent-violation@root.children[0]"]);
  });

  it("text is counted in characters, as the published schema counts it", () => {
    const hero = (title: string) => page({ type: "Hero", props: { title, note: "n" } });
    expect(problems(hero("🙂".repeat(40)), SLOTS)).toEqual([]);
    expect(compile(SLOTS)(hero("🙂".repeat(40)))).toBe(true);
    expect(problems(hero("a".repeat(41)), SLOTS)).toEqual([
      "invalid-value@root.children[0].props.title",
    ]);
  });
});

/** The same fixtures run through the CLI in `packages/cli/test/a2ui-site-safe.test.mjs`. */
describe("the envelope: the validator and the published schema agree", () => {
  const ajv = new Ajv2020({ strict: false });
  const site = ajv.compile(siteSafeSchema);
  const general = ajv.compile(generalSchema);

  it.each(ENVELOPES)("site-safe: $name", ({ envelope, siteSafe }) => {
    const tree = { ...envelope, root: { type: "Page" } };
    expect(problems(tree)).toEqual(siteSafe);
    expect(site(tree)).toBe(!siteSafe.length);
  });

  it.each(ENVELOPES)("general: $name", ({ envelope, general: expected }) => {
    const tree = { ...envelope, root: { type: "Stack" } };
    expect(problems(tree, A2UI_CATALOG_SCHEMA)).toEqual(expected);
    expect(general(tree)).toBe(!expected.length);
  });

  it("names both versions when the stamp is too new", () => {
    const { errors } = validateA2uiSurface({ ...page(), profileVersion: "2.1.0" }, SITE);
    expect(errors[0]!.message).toBe(
      `the tree was written against site-safe 2.1.0, a newer major version than this library knows (${SITE_SAFE_PROFILE.profileVersion}); update the library`,
    );
  });

  it("an older major version is checked against the current rules", () => {
    const stamp = { profile: "site-safe", profileVersion: "12.0.0" };
    const v12 = { ...SITE, Page: { ...SITE.Page!, stamp } };
    const accepts = compile(v12);
    for (const [profileVersion, ok] of [
      ["1.0.0", true],
      ["9.9.9", true],
      ["12.3.0", true],
      ["13.0.0", false],
      ["120.0.0", false],
    ] as const) {
      const tree = { ...page(), profileVersion };
      expect(validateA2uiSurface(tree, v12).ok, profileVersion).toBe(ok);
      expect(accepts(tree), profileVersion).toBe(ok);
      const broken = { ...page({ type: "Slider" }), profileVersion };
      expect(problems(broken, v12)).toContain("unknown-type@root.children[0].type");
    }
  });
});

describe("stampProfileVersion", () => {
  const stamp = (tree: unknown, profile = SITE_SAFE_PROFILE) => stampProfileVersion(tree, profile);

  it("turns an unstamped tree into a valid one and leaves the input alone", () => {
    const tree = Object.freeze({ a2ui: "1", title: "T", root: { type: "Page" } });
    const stamped = stamp(tree);
    const { profileVersion } = SITE_SAFE_PROFILE;
    expect(stamped).toEqual({ ...ENVELOPE, profileVersion, title: "T", root: { type: "Page" } });
    expect(problems(stamped)).toEqual([]);
    expect(tree).toEqual({ a2ui: "1", title: "T", root: { type: "Page" } });
  });

  it("brings an older stamp up to date", () => {
    const next = { ...SITE_SAFE_PROFILE, profileVersion: "2.1.0" };
    expect(stamp(page(), next)).toEqual({ ...page(), profileVersion: "2.1.0" });
  });

  it.each([
    { profile: "other" },
    { profile: null },
    { profileVersion: "2.0.0" },
    { profileVersion: "v1" },
    { profileVersion: 1 },
  ])("keeps a stamp the profile refuses: %j", (wrong) => {
    const tree = { ...page(), ...wrong };
    expect(stamp(tree)).toEqual(tree);
    expect(validateA2uiSurface(stamp(tree), SITE).ok).toBe(false);
  });

  it.each([null, "text", 1, [[]]])("returns %j, which is no tree, as it is", (value) => {
    expect(stamp(value)).toBe(value);
  });
});

describe("sizes", () => {
  const frame = (props: Obj, extra: Obj = {}) => ({
    type: "AssetFrame",
    props: { caption: "c", state: "ready", ...props },
    ...extra,
  });
  const sized = (plotHeight: unknown) => ({
    type: "AutoChart",
    props: { ...chart({}).props, plotHeight },
  });
  const accepts = compile(SITE);
  const at = (path: string) => [`invalid-value@root.children[0].${path}`];

  it.each<[string, unknown, string[]]>([
    ["the longest id", frame({}, { id: "x".repeat(128) }), []],
    ["an id that is too long", frame({}, { id: "x".repeat(129) }), at("id")],
    ["the longest source line", frame({ source: "x".repeat(200) }), []],
    ["a source line that is too long", frame({ source: "x".repeat(201) }), at("props.source")],
    [
      "a listed source line that is too long",
      frame({ source: ["x".repeat(201)] }),
      at("props.source[0]"),
    ],
    ["a usual aspect ratio", frame({ aspectRatio: 1.5 }), []],
    ["an aspect ratio of 0", frame({ aspectRatio: 0 }), at("props.aspectRatio")],
    ["a negative aspect ratio", frame({ aspectRatio: -1 }), at("props.aspectRatio")],
    ["a huge aspect ratio", frame({ aspectRatio: 1e300 }), at("props.aspectRatio")],
    ["a usual plot height", sized({ base: 320, narrow: { aspect: 1 } }), []],
  ])("%s", (_label, node, expected) => {
    expect(problems(page(node))).toEqual(expected);
    expect(accepts(page(node))).toBe(!expected.length);
  });

  it.each([0, -5, 1e6, { aspect: 0 }, { base: 1e6 }, { base: { aspect: 1e6 } }])(
    "a plot height of %j is refused",
    (plotHeight) => {
      expect(validateA2uiSurface(page(sized(plotHeight)), SITE).ok).toBe(false);
      expect(accepts(page(sized(plotHeight)))).toBe(false);
    },
  );

  it("the page title has a limit; the general catalog's does not", () => {
    const titled = (length: number) => ({ ...page(), title: "x".repeat(length) });
    expect(problems(titled(200))).toEqual([]);
    expect(accepts(titled(200))).toBe(true);
    expect(problems(titled(201))).toEqual(["invalid-value@title"]);
    expect(accepts(titled(201))).toBe(false);
    const long = {
      a2ui: "1",
      title: "x".repeat(9999),
      root: { type: "Stack", id: "x".repeat(999) },
    };
    expect(validateA2uiSurface(long, A2UI_CATALOG_SCHEMA).ok).toBe(true);
  });
});

describe("a profile a host narrowed", () => {
  const without = (...types: string[]) =>
    Object.fromEntries(Object.entries(SITE).filter(([name]) => !types.includes(name)));

  it("without its root types, refuses every tree", () => {
    const narrowed = without("Page", "SiteFrame");
    const accepts = compile(narrowed);
    for (const root of ["text", { type: "AssetFrame", props: { caption: "c", state: "ready" } }]) {
      const tree = { a2ui: "1", root };
      expect(problems(tree, narrowed)).toEqual(["invalid-root@root"]);
      expect(accepts(tree)).toBe(false);
    }
    expect(validateA2uiSurface({ ...page(), extra: 1 }, narrowed).ok).toBe(false);
  });

  it("without a child type, refuses that type and still publishes a schema", () => {
    const narrowed = without("AutoChart");
    const accepts = compile(narrowed);
    expect(accepts(page())).toBe(true);
    expect(problems(page(), narrowed)).toEqual([]);
    expect(accepts(page(chart({})))).toBe(false);
    expect(problems(page(chart({})), narrowed)).toEqual(["unknown-type@root.children[0].type"]);
  });

  it("a host type keeps the rules it declares", () => {
    const Host = defineA2uiType({ parents: ["Page"], commonProps: false, phase: "v1" });
    expect(Host).toEqual({
      children: false,
      props: {},
      events: {},
      source: "app",
      parents: ["Page"],
      commonProps: false,
      phase: "v1",
    });
    const wide = {
      ...SITE,
      Page: { ...SITE.Page!, childTypes: [...SITE.Page!.childTypes!, "Host"] },
      AssetFrame: { ...SITE.AssetFrame!, childTypes: ["Host"] },
      Host,
    };
    expect(problems(page({ type: "Host" }), wide)).toEqual([]);
    expect(problems(page({ type: "Host", props: { role: "main" } }), wide)).toEqual([
      "unknown-prop@root.children[0].props.role",
    ]);
    const framed = {
      type: "AssetFrame",
      props: { caption: "c", state: "ready" },
      children: [{ type: "Host" }],
    };
    expect(problems(page(framed), wide)).toEqual(["parent-violation@root.children[0].children[0]"]);
  });
});

describe("a tree that is too deep", () => {
  const LEVELS = 20_000;
  const nest = (wrap: (inner: unknown) => unknown, inner: unknown = {}) => {
    let tree = inner;
    for (let i = 0; i < LEVELS; i++) tree = wrap(tree);
    return tree;
  };
  const open = (props: A2uiCatalogSchema[string]["props"], extra = {}): A2uiCatalogSchema => ({
    Box: { children: true, props, events: {}, source: "test", ...extra },
  });
  let list: A2uiPropSchema = { type: "text" };
  for (let i = 0; i < A2UI_MAX_DEPTH + 10; i++) list = { type: "array", items: list };

  it.each<[string, unknown, A2uiCatalogSchema]>([
    ["children", nest((n) => ({ type: "Page", children: [n] })), SITE],
    [
      "slots",
      nest((n) => ({ type: "Box", props: { media: n } })),
      open({}, { slots: { media: { accepts: ["Box"] } } }),
    ],
    [
      "node props",
      nest((n) => ({ type: "Box", props: { title: [n] } })),
      open({ title: { type: "node" } }),
    ],
    ["a list in a prop", { type: "Box", props: { list: nest((n) => [n]) } }, open({ list })],
    [
      "a value where a word goes",
      { type: "Box", props: { size: nest((n) => ({ n })) } },
      open({ size: { type: "string", enum: ["s"] } }),
    ],
  ])("through %s: a typed error, no throw", (label, root, catalog) => {
    const { ok, errors } = validateA2uiSurface({ a2ui: "1", root }, catalog);
    expect(ok).toBe(false);
    const deep = errors.filter((e) => e.code === "too-deep");
    expect(deep).toHaveLength(label === "a value where a word goes" ? 0 : 1);
  });

  it("the limit itself is fine", () => {
    const boxes = (levels: number) => {
      let root: unknown = { type: "Box" };
      for (let i = 1; i < levels; i++) root = { type: "Box", children: [root] };
      return problems({ a2ui: "1", root }, open({}));
    };
    expect(boxes(A2UI_MAX_DEPTH)).toEqual([]);
    expect(boxes(A2UI_MAX_DEPTH + 1)).toHaveLength(1);
  });

  it("an object that contains itself, twice: a typed error at once", () => {
    const loop: Obj = { type: "Box" };
    loop.children = [loop, loop];
    expect(problems({ a2ui: "1", root: loop }, open({}))).toEqual([
      "too-deep@root.children[0]",
      "too-deep@root.children[1]",
    ]);
    const version: Obj = {};
    version.self = version;
    expect(problems({ a2ui: version, root: { type: "Box" } }, open({}))).toEqual([
      "unsupported-version@a2ui",
    ]);
  });

  it.each([true, false])("A2uiSurface survives a deep string (isStreaming=%s)", (isStreaming) => {
    const text =
      '{"a2ui":"1","root":' +
      '{"type":"Stack","children":['.repeat(LEVELS) +
      "]}".repeat(LEVELS) +
      "}";
    const { container, rerender } = render(
      <A2uiSurface surface={text} isStreaming={isStreaming} onError={() => {}} />,
    );
    expect(container.querySelector("[data-slot='a2ui-surface']")).toBeInTheDocument();
    if (!isStreaming) expect(screen.getByRole("alert")).toHaveTextContent("levels deep");
    // A cut-off one goes through the completer.
    rerender(<A2uiSurface surface={text.slice(0, -LEVELS)} isStreaming={isStreaming} />);
    expect(container.querySelector("[data-slot='a2ui-surface']")).toBeInTheDocument();
  });
});

it("a value with thousands of unknown keys is refused in linear time", () => {
  const keys = Object.fromEntries(Array.from({ length: 16_000 }, (_, i) => [`k${i}`, 1]));
  const node = { type: "AutoChart", props: { ...chart({}).props, plotHeight: keys } };
  const started = performance.now();
  const { errors } = validateA2uiSurface(page(node), SITE);
  // The pairwise comparison took 1,800 ms on a fast laptop; a map takes about 20.
  expect(performance.now() - started).toBeLessThan(900);
  expect(errors.length).toBeGreaterThanOrEqual(16_000);
  expect(errors[0]!.message).toMatch(/^not accepted here — expected a number/);
});

describe("rendering", () => {
  const siteCatalog = () =>
    createA2uiCatalog(
      {
        ...SITE_SAFE_UI_BINDINGS,
        ...MARKETING_A2UI_BINDINGS,
        AutoChart: () => <svg data-testid="chart" />,
      },
      SITE,
    );

  it("a refused block stays out while the next frame is pending", () => {
    const frame = (caption: string, extra: Obj = {}) => ({
      type: "AssetFrame",
      props: { caption, state: "ready", ...extra },
    });
    const full = JSON.stringify(
      page(
        frame("Kept"),
        frame("Refused", {
          className: "refused-class",
          style: { position: "fixed" },
          dangerouslySetInnerHTML: { __html: "<mark>refused</mark>" },
        }),
        frame("Text in the wrong place", { source: ["x".repeat(201)] }),
      ),
    );
    const catalog = siteCatalog();
    const first = full.slice(0, -1);
    const { container, rerender } = render(<A2uiSurface catalog={catalog} surface={first} />);
    const check = () => {
      expect(screen.getByRole("figure", { name: "Kept" })).toBeInTheDocument();
      expect(container.querySelector("mark, .refused-class, [style*='fixed']")).toBeNull();
      expect(screen.queryByText("Refused")).toBeNull();
      expect(screen.queryByText(/xxx/)).toBeNull();
    };
    check();
    for (const next of [
      { surface: `${full}}` },
      { surface: `${full}}`, isStreaming: false },
      { surface: `${full} Done.`, isStreaming: true },
      { surface: first, loading: true },
      { surface: null, isStreaming: true },
      { surface: '{"a2ui":"1","root":"text"}', isStreaming: true },
    ]) {
      rerender(<A2uiSurface catalog={catalog} {...next} />);
      check();
    }
  });

  it("every block of the profile has a component", () => {
    const catalog = createA2uiCatalog(
      { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, ...CHARTS_A2UI_BINDINGS },
      SITE,
    );
    expect(Object.keys(catalog)).toEqual(Object.keys(SITE));
    const uiTypes = Object.keys(SITE).filter((t) => /components-(ui|ai)$/.test(SITE[t]!.source));
    expect(Object.keys(SITE_SAFE_UI_BINDINGS).sort()).toEqual(uiTypes.sort());
  });

  it("draws a page: children in place, slots as nodes", () => {
    render(
      <A2uiSurface
        catalog={siteCatalog()}
        surface={
          page({
            type: "AssetFrame",
            props: { caption: "Pass rate", state: "ready", source: "Quality dashboard" },
            children: [chart({})],
          }) as A2uiSurfaceSpec
        }
      />,
    );
    const figure = screen.getByRole("figure", { name: "Pass rate" });
    expect(figure).toContainElement(screen.getByTestId("chart"));
    expect(figure).toHaveTextContent("Quality dashboard");
  });

  it("draws the elements inside a slot", () => {
    const Hero = ({ title, actions }: { title: string; actions?: ReactNode }) => (
      <section>
        <h1>{title}</h1>
        <nav>{actions}</nav>
      </section>
    );
    const Link = ({ children }: { children?: ReactNode }) => <b>{children}</b>;
    const link = (text: string) => ({ type: "Link", props: { to: "page:home" }, children: [text] });
    render(
      <A2uiSurface
        catalog={createA2uiCatalog({ Hero, Link }, SLOTS)}
        surface={
          page({
            type: "Hero",
            props: { title: "T", note: "n", actions: [link("One"), link("Two")] },
          }) as A2uiSurfaceSpec
        }
      />,
    );
    expect(screen.getByRole("navigation")).toHaveTextContent("OneTwo");
  });
});
