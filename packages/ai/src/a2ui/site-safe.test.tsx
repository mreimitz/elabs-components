import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
import { render, screen } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { A2uiSurface } from "./a2ui-surface";
import {
  type A2uiCatalogSchema,
  type A2uiPropSchema,
  buildA2uiSurfaceSchema,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import type { A2uiSurfaceSpec } from "./core";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * The `site-safe` profile (#638): a stored page holds only listed blocks, props, slots and
 * parents. The property test below generates trees from a profile; a host's own types go
 * through it by adding their catalog to `PROFILES`.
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
];

const page = (...children: unknown[]) => ({ a2ui: "1", root: { type: "Page", children } });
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
const PATTERN_WORDS = ["muted", "series:v", "page:pricing", "1:2", "50%", "7d"];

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
      return r.pick(WORDS).slice(0, s.maxLength ?? Infinity);
    case "string":
      return PATTERN_WORDS.find((w) => new RegExp(s.pattern!, "u").test(w));
    case "number":
      return r.int(100) / 4;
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
    if (!takesText(s) && (typeof v !== "object" || v === null))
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
  const required = Object.keys(entry.props).filter((name) => entry.props[name]!.required);
  const props = fields(entry.props, new Set(required), r, places, 0);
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
      (/^(className|css|on[A-Z].*|href|src|url)$/.test(key) ||
        (key === "style" && !STYLE_WORDS.includes(item as string)) ||
        (/colou?r$|fill$|stroke$|background/i.test(key) && COLOURS.includes(item as string)));
    // A data row's columns are the author's own names, not props.
    return [...(bad ? [here] : []), ...forbidden(item, here, inData || /^\.?data$/.test(key))];
  });
}

describe.each(PROFILES)("random trees: %s", (_name, catalog) => {
  const accepts = compile(catalog);
  const draw = (seed: number) => {
    const r = random(seed);
    const places: Places = { closed: [], strict: [] };
    const tree: Obj = { a2ui: "1", title: "T", root: element("Page", catalog, r, places) };
    places.closed.push(tree);
    return { r, places, tree };
  };

  it("accepts every tree drawn from the profile, and none carries paint or an unknown key", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { tree } = draw(seed);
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
      { type: "Card", props: { interactive: "true" } },
      "unknown-type@root.children[0].type",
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
    expect(problems({ a2ui: "1", root: chart({}) })).toEqual(["invalid-root@root"]);
    expect(problems({ a2ui: "1", root: "text" })).toEqual(["invalid-root@root"]);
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

describe("rendering", () => {
  it("every block of the profile has a component", () => {
    const catalog = createA2uiCatalog({ ...SITE_SAFE_UI_BINDINGS, ...CHARTS_A2UI_BINDINGS }, SITE);
    expect(Object.keys(catalog)).toEqual(Object.keys(SITE));
    const uiTypes = Object.keys(SITE).filter((t) => SITE[t]!.source.endsWith("components-ui"));
    expect(Object.keys(SITE_SAFE_UI_BINDINGS).sort()).toEqual(uiTypes.sort());
  });

  it("draws a page: children in place, slots as nodes", () => {
    const catalog = createA2uiCatalog(
      { ...SITE_SAFE_UI_BINDINGS, AutoChart: () => <svg data-testid="chart" /> },
      SITE,
    );
    render(
      <A2uiSurface
        catalog={catalog}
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
