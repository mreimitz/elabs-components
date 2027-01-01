import { render, screen } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";

import { A2uiSurface } from "./a2ui-surface";
import {
  type A2uiCatalogSchema,
  type A2uiHostType,
  type A2uiPropSchema,
  type A2uiSiteProfileOptions,
  buildA2uiProfileSchema,
  buildA2uiSurfaceSchema,
  defineSiteProfile,
  SITE_SAFE_PROFILE,
  stampProfileVersion,
  validateA2uiSurface,
} from "./core-entry";
import { A2UI_CATALOG_SCHEMA, type A2uiSurfaceSpec } from "./core";
import { ATLAS_PROFILE, ATLAS_TYPES } from "./host-profile.fixtures";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog, defineA2uiType } from "./ui-catalog";

/**
 * A host's own block types (#657). Random trees over `ATLAS_PROFILE` run in
 * `site-safe.test.tsx`, through the same property test as the shipped blocks.
 */
const SHIPPED = SITE_SAFE_PROFILE.components;
const HOSTED = ATLAS_PROFILE.components;

const compile = (catalog: A2uiCatalogSchema) =>
  new Ajv2020({ strict: false }).compile(buildA2uiSurfaceSchema(catalog));
const page = (...children: unknown[]) =>
  stampProfileVersion({ a2ui: "1", root: { type: "Page", children } }, SITE_SAFE_PROFILE);
const problems = (tree: unknown, catalog = HOSTED) =>
  validateA2uiSurface(tree, catalog).errors.map((e) => `${e.code}@${e.path}`);

const chart = (props: object = {}) => ({
  type: "atlas:AtlasChart",
  props: { ref: { asset: "ws/pass-rate", revision: "pinned" }, alt: "Pass rate", ...props },
});
const frame = (...children: unknown[]) => ({
  type: "AssetFrame",
  props: { caption: "c", state: "ready" },
  children,
});

const block: A2uiHostType = {
  parents: ["Page"],
  rendering: "server",
  guidance: { use: "Use it.", avoid: ["Overuse"] },
};
const define = (hostTypes: unknown, rest: A2uiSiteProfileOptions = {}) =>
  defineSiteProfile(SITE_SAFE_PROFILE, {
    hostNamespace: "atlas:",
    hostTypes: hostTypes as Record<string, A2uiHostType>,
    ...rest,
  });
const withBlock = (extra: object) => () => define({ "atlas:X": { ...block, ...extra } });

describe("what a host may add", () => {
  it("a type in its namespace, as a child of the parents it names, and nothing else", () => {
    expect(HOSTED.Page).toEqual({
      ...SHIPPED.Page,
      childTypes: [
        "Alert",
        "AssetFrame",
        "AutoChart",
        "Grid",
        "Heading",
        "Hero",
        "Image",
        "RichText",
        "Section",
        "SiteLink",
        "Stack",
        "Text",
        "atlas:AtlasChart",
        "atlas:AtlasGallery",
      ],
    });
    expect(HOSTED.AssetFrame).toEqual({
      ...SHIPPED.AssetFrame,
      childTypes: ["AutoChart", "Image", "atlas:AtlasChart"],
    });
    expect(HOSTED.AutoChart).toEqual(SHIPPED.AutoChart);
    expect(Object.keys(HOSTED).sort()).toEqual(
      [...Object.keys(SHIPPED), ...Object.keys(ATLAS_TYPES)].sort(),
    );
    expect(HOSTED["atlas:AtlasChart"]).toMatchObject({
      source: "atlas",
      summary: "Show a chart the workspace owns.",
      commonProps: false,
      idMaxLength: SHIPPED.Page!.idMaxLength,
      events: {},
    });
  });

  it("guidance with rules and an example, which must have the right shape", () => {
    const guidance = { ...block.guidance, rules: ["One a page."], example: { type: "atlas:X" } };
    expect(withBlock({ guidance })().components["atlas:X"]!.guidance).toEqual(guidance);
    expect(withBlock({ guidance: { ...guidance, rules: "One" } })).toThrow(/"guidance.rules"/);
    expect(withBlock({ guidance: { ...guidance, example: "X" } })).toThrow(/"guidance.example"/);
  });

  it("a block with a heading counts in the outline of the page (#645)", () => {
    const { components } = define({
      "atlas:Intro": {
        ...block,
        props: {
          title: { type: "text", maxLength: 80 },
          rank: { type: "number", enum: [1, 2], default: 1 },
        },
        headings: [{ from: "title", level: "rank" }],
      },
    });
    const intro = (props: object) => ({ type: "atlas:Intro", props });
    const found = (...blocks: object[]) =>
      validateA2uiSurface(page(...blocks), components)
        .warnings!.filter((w) => w.code === "second-h1")
        .map((w) => w.path);
    expect(found(intro({ title: "a" }), intro({ title: "b" }))).toEqual([
      "root.children[1].props.title",
    ]);
    expect(found(intro({ title: "a" }), intro({ title: "b", rank: 2 }))).toEqual([]);
  });

  it("the shipped profile is not touched, even when it is frozen", () => {
    const freeze = (v: unknown): unknown => {
      if (typeof v === "object" && v !== null) Object.values(Object.freeze(v)).forEach(freeze);
      return v;
    };
    const before = JSON.stringify(SITE_SAFE_PROFILE);
    const frozen = freeze(structuredClone(SITE_SAFE_PROFILE)) as typeof SITE_SAFE_PROFILE;
    const options = { hostNamespace: "atlas:", hostTypes: ATLAS_TYPES, allow: ["AssetFrame"] };
    defineSiteProfile(frozen, freeze(structuredClone(options)) as A2uiSiteProfileOptions);
    define(ATLAS_TYPES, { allow: [] });
    expect(JSON.stringify(SITE_SAFE_PROFILE)).toBe(before);
  });

  it("the validator and the schema agree on where a host type sits", () => {
    const accepts = compile(HOSTED);
    const tile = { type: "atlas:AtlasTile" };
    const gallery = (props: object, ...children: unknown[]) =>
      page({ type: "atlas:AtlasGallery", props, children });
    const auto = { type: "AutoChart", props: { spec: { data: [] } } };
    const at = "root.children[0]";
    for (const [tree, expected] of [
      [page(chart(), frame(chart())), []],
      [gallery({ lead: tile, note: "n" }, { type: "atlas:AtlasStory" }), []],
      [page(tile), [`parent-violation@${at}`]],
      // As in a shipped block, a type that a slot accepts is not a child as well.
      [gallery({ lead: tile }, tile), [`parent-violation@${at}.children[0]`]],
      [gallery({ lead: { type: "atlas:AtlasStory" } }), [`slot-violation@${at}.props.lead`]],
      [gallery({ lead: tile }, auto), [`parent-violation@${at}.children[0]`]],
      [gallery({ lead: auto }), [`slot-violation@${at}.props.lead`]],
      [
        page({ ...frame(), props: { caption: "c", state: "ready", source: chart() } }),
        [`slot-violation@${at}.props.source`],
      ],
      [page({ type: "atlas:Unknown" }), [`unknown-type@${at}.type`]],
      [page({ type: "AtlasChart" }), [`unknown-type@${at}.type`]],
      [page({ type: "constructor" }), [`unknown-type@${at}.type`]],
      [page({ type: "__proto__" }), [`unknown-type@${at}.type`]],
      [page(chart({ constructor: "x" })), [`unknown-prop@${at}.props.constructor`]],
      [page(chart(JSON.parse('{"__proto__":"x"}'))), [`unknown-prop@${at}.props.__proto__`]],
      [{ ...page(), root: chart() }, ["invalid-root@root"]],
    ] as const) {
      expect(problems(tree), JSON.stringify(tree)).toEqual(expected);
      expect(accepts(tree), JSON.stringify(tree)).toBe(!expected.length);
    }
  });

  it("the stamp stays the library's, references are checked, and the schema takes an id", () => {
    expect(ATLAS_PROFILE).toMatchObject({
      profile: SITE_SAFE_PROFILE.profile,
      profileVersion: SITE_SAFE_PROFILE.profileVersion,
    });
    const context = { pages: [], assets: {} };
    expect(validateA2uiSurface(page(chart()), HOSTED, { context }).errors[0]).toMatchObject({
      code: "unknown-asset",
      path: "root.children[0].props.ref.asset",
    });
    const id = "https://atlas.example/page.schema.json";
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(buildA2uiProfileSchema(SITE_SAFE_PROFILE));
    expect(ajv.compile(buildA2uiProfileSchema(ATLAS_PROFILE, { id }))(page(chart()))).toBe(true);
  });

  it("another host beside the first, which may sit in its containers", () => {
    const both = defineSiteProfile(ATLAS_PROFILE, {
      hostNamespace: "crm-2:",
      hostTypes: { "crm-2:Deal": { ...block, parents: ["Page", "atlas:AtlasGallery"] } },
    });
    expect(problems(page({ type: "crm-2:Deal" }), both.components)).toEqual([]);
    expect(both.components["atlas:AtlasGallery"]!.slots).toEqual(
      HOSTED["atlas:AtlasGallery"]!.slots,
    );
  });
});

describe("what a host may not do", () => {
  it.each<[string, () => unknown, RegExp]>([
    [
      "no namespace",
      () => define({ "atlas:X": block }, { hostNamespace: undefined }),
      /"atlas:X" needs a "hostNamespace"/,
    ],
    ["no prefix", () => define({ X: block }), /"X" must be named "atlas:<Type>"/],
    ["another prefix", () => define({ "crm:X": block }), /"crm:X" must be named "atlas:<Type>"/],
    ["a name with a slash", () => define({ "atlas:X/Y": block }), /"atlas:X\/Y" must be named/],
    ["a second colon", () => define({ "atlas:x:Y": block }), /"atlas:x:Y" must be named/],
    [
      "__proto__ as a type",
      () => define(JSON.parse('{"__proto__":{}}')),
      /"__proto__" must be named/,
    ],
    [
      "a shipped type",
      () => define({ Page: { ...block, children: true } }),
      /"Page" is already in the profile; a host cannot change it/,
    ],
    [
      "a type of its own, twice",
      () =>
        defineSiteProfile(ATLAS_PROFILE, {
          hostNamespace: "atlas:",
          hostTypes: { "atlas:AtlasTile": block },
        }),
      /"atlas:AtlasTile" is already in the profile/,
    ],
    ["a second root", withBlock({ parents: [] }), /"atlas:X" needs at least one of "parents"/],
    ["no parents", withBlock({ parents: undefined }), /"atlas:X" needs "parents"/],
    [
      "an unknown parent",
      withBlock({ parents: ["Nope"] }),
      /"atlas:X" names the parent "Nope", which has no entry/,
    ],
    [
      "constructor as a parent",
      withBlock({ parents: ["constructor"] }),
      /names the parent "constructor", which has no entry/,
    ],
    [
      "a parent without children",
      withBlock({ parents: ["AutoChart"] }),
      /names the parent "AutoChart", which takes no children/,
    ],
    ["no rendering", withBlock({ rendering: undefined }), /"atlas:X" needs "rendering"/],
    ["no guidance", withBlock({ guidance: undefined }), /"atlas:X" needs "guidance"/],
    [
      "no reason to avoid it",
      withBlock({ guidance: { use: "x", avoid: [] } }),
      /"atlas:X" needs "guidance"/,
    ],
    ["an event", withBlock({ events: { click: "onClick" } }), /"atlas:X" has unknown key "events"/],
    ["the common props", withBlock({ commonProps: true }), /unknown key "commonProps"/],
    [
      "text children, which have no limit",
      withBlock({ children: "text" }),
      /"children" must be true or false/,
    ],
    [
      "children nobody can be",
      withBlock({ children: true }),
      /takes children, but no entry names it/,
    ],
    [
      "a shipped block in a slot",
      withBlock({ slots: { a: { accepts: ["AutoChart"] } } }),
      /slot for "AutoChart", which does not list it in "parents"/,
    ],
    [
      "a slot for text without a limit",
      withBlock({ slots: { a: { accepts: ["text"] } } }),
      /"atlas:X\.a" takes text without a "maxLength"/,
    ],
    [
      "a slot called style",
      withBlock({ slots: { style: { accepts: ["text"], maxLength: 9 } } }),
      /"atlas:X\.style" may not be in a stored tree/,
    ],
    [
      "an allowed type that is not there",
      () => define({}, { allow: ["AssetFrame", "Slider"] }),
      /"Slider" is in "allow", but not in the profile/,
    ],
    [
      "constructor as an allowed type",
      () => define({}, { allow: ["constructor"] }),
      /"constructor" is in "allow"/,
    ],
    [
      "a catalog without rules",
      () => defineSiteProfile({ ...SITE_SAFE_PROFILE, components: A2UI_CATALOG_SCHEMA }),
      /needs a profile with a root type/,
    ],
  ])("%s", (_label, run, message) => {
    expect(run).toThrow(message);
    expect(run).toThrow(/^defineSiteProfile: /);
  });

  it.each([
    "atlas",
    "Atlas:",
    ":",
    "a/b:",
    "a:b:",
    " atlas:",
    "atlas: ",
    "1a:",
    `${"a".repeat(33)}:`,
  ])("the namespace %j", (hostNamespace) => {
    expect(() => define({}, { hostNamespace })).toThrow(/"hostNamespace" must look like/);
  });

  const text: A2uiPropSchema = { type: "text", maxLength: 9 };
  const PROPS: [string, string, unknown, RegExp][] = [
    ["any", "p", { type: "any" }, /is open \(any\)/],
    ["a node", "p", { type: "node" }, /is open \(node\)/],
    ["a mistyped type", "p", { type: "strng" }, /is open \(strng\)/],
    ["no type", "p", {}, /is open \(undefined\)/],
    ["an array without items", "p", { type: "array" }, /is an array without an item schema/],
    ["an object without keys", "p", { type: "object" }, /is an object without a list of keys/],
    [
      "an object with free keys",
      "p",
      { type: "object", additionalProperties: text },
      /is an object with free keys/,
    ],
    ["text without a limit", "p", { type: "text" }, /is text without a "maxLength"/],
    [
      "a string without a pattern",
      "p",
      { type: "string", maxLength: 9 },
      /is a string without a "pattern"/,
    ],
    [
      "a pattern that takes anything",
      "p",
      { type: "string", pattern: ".*" },
      /has a "pattern" that lets "#f00" through/,
    ],
    [
      "a colour pattern",
      "p",
      { type: "string", pattern: "^var\\(--[a-z0-9-]+\\)$" },
      /lets "var\(--chart-1\)" through/,
    ],
    ["a broken pattern", "p", { type: "string", pattern: "(" }, /is no regular expression/],
    [
      "a colour in a list",
      "p",
      { type: "string", enum: ["plain", "#FF0000"] },
      /lists "#FF0000", which is paint/,
    ],
    ["an empty list", "p", { type: "string", enum: [] }, /needs an "enum" of words or numbers/],
    ["an unknown key", "p", { ...text, maxlength: 3 }, /has unknown key "maxlength"/],
    ["className", "className", text, /may not be in a stored tree/],
    [
      "className as a list",
      "className",
      { type: "string", enum: ["a"] },
      /may not be in a stored tree/,
    ],
    ["style", "style", { type: "object", properties: {} }, /may not be in a stored tree/],
    ["a handler", "onClick", text, /may not be in a stored tree/],
    ["a colour", "accentColor", text, /is named like paint/],
    ["a second style", "wrapperStyle", text, /is named like paint/],
    ["a free link", "href", text, /is a link that takes free text/],
    ["a prop of every object", "constructor", text, /is a name every object already has/],
  ];
  const HOST_PROPS = { children: text, key: text };

  it.each(PROPS)("a prop that is %s, at any depth", (_label, name, schema, message) => {
    const deep = { type: "object", properties: { [name]: schema } };
    const key = name === "p" ? "p" : name;
    for (const [props, path] of [
      [{ [name]: schema }, key],
      [{ a: deep }, `a.${key}`],
      [{ a: { type: "array", items: deep } }, `a[].${key}`],
      [{ a: { type: "string", anyOf: [{ type: "boolean" }, deep] } }, `a.${key}`],
    ] as const) {
      expect(withBlock({ props })).toThrow(message);
      expect(withBlock({ props })).toThrow(`"atlas:X.${path}"`);
    }
  });

  it("a condition that no tree could meet (#642)", () => {
    const alt = { type: "text", maxLength: 9, requiredUnless: "plain" };
    expect(withBlock({ props: { alt } })).toThrow(/"requiredUnless" that names no boolean prop/);
    expect(withBlock({ props: { alt, plain: { type: "text", maxLength: 9 } } })).toThrow(
      /names no boolean prop: "plain"/,
    );
    const plain = { type: "boolean" };
    expect(withBlock({ props: { alt: { ...alt, required: true }, plain } })).toThrow(
      /both "required" and "requiredUnless"/,
    );
    expect(withBlock({ props: { alt, plain } })).not.toThrow();
  });

  it("a prop React keeps, and `required` where it would be ignored", () => {
    for (const [name, schema] of Object.entries(HOST_PROPS))
      expect(withBlock({ props: { [name]: schema } })).toThrow(/is a prop React keeps/);
    const nested = { type: "object", properties: { b: { ...text, required: true } } };
    expect(withBlock({ props: { a: nested } })).toThrow(/"atlas:X\.a\.b" has "required"/);
    const typo = { type: "object", properties: { b: text }, requiredProperties: ["c"] };
    expect(withBlock({ props: { a: typo } })).toThrow(/"atlas:X\.a" requires "c", which it lacks/);
  });
});

describe("an allow list", () => {
  it("leaves the roots and the listed types, and no mention of the others", () => {
    const { components } = define(ATLAS_TYPES, { allow: ["AssetFrame", "atlas:AtlasChart"] });
    expect(Object.keys(components).sort()).toEqual([
      "AssetFrame",
      "Page",
      "SiteFrame",
      "atlas:AtlasChart",
    ]);
    expect(components.Page!.childTypes).toEqual(["AssetFrame", "atlas:AtlasChart"]);
    const accepts = compile(components);
    expect(problems(page(frame(chart())), components)).toEqual([]);
    expect(accepts(page(frame(chart())))).toBe(true);
    const auto = page({ type: "AutoChart", props: { spec: {} } });
    expect(problems(auto, components)).toEqual(["unknown-type@root.children[0].type"]);
    expect(accepts(auto)).toBe(false);
  });

  it("a type whose parents are all left out does not become a root", () => {
    const { components } = define(ATLAS_TYPES, { allow: ["atlas:AtlasTile"] });
    const accepts = compile(components);
    for (const [tree, expected] of [
      [{ ...page(), root: { type: "atlas:AtlasTile" } }, "invalid-root@root"],
      [page({ type: "atlas:AtlasTile" }), "parent-violation@root.children[0]"],
    ] as const) {
      expect(problems(tree, components)).toEqual([expected]);
      expect(accepts(tree)).toBe(false);
    }
  });

  it("narrows an extended profile again, for one organization", () => {
    const org = defineSiteProfile(ATLAS_PROFILE, { allow: ["atlas:AtlasChart"] });
    expect(Object.keys(org.components).sort()).toEqual(["Page", "SiteFrame", "atlas:AtlasChart"]);
    // What one list left out cannot come back through a second one.
    expect(() => defineSiteProfile(org, { allow: ["AutoChart"] })).toThrow(/"AutoChart" is in/);
  });
});

describe("the syntax <host>:<Type>", () => {
  it("no shipped type uses it", () => {
    for (const type of [...Object.keys(SHIPPED), ...Object.keys(A2UI_CATALOG_SCHEMA)])
      expect(type).toMatch(/^[A-Z][A-Za-z0-9]*$/);
  });
});

describe("`parents` outside a profile", () => {
  it("the schema of a catalog without `childTypes` refuses a misplaced type too", () => {
    const catalog: A2uiCatalogSchema = {
      Stack: defineA2uiType({ children: true }),
      Card: defineA2uiType({ children: true }),
      Row: defineA2uiType({ parents: ["Card"] }),
    };
    const accepts = compile(catalog);
    const tree = (type: string, child: unknown) => ({
      a2ui: "1",
      root: { type, children: [child] },
    });
    for (const [t, ok] of [
      [tree("Card", { type: "Row" }), true],
      [tree("Stack", { type: "Row" }), false],
      [tree("Stack", { type: "Card", children: ["text", { type: "Row" }] }), true],
      [tree("Stack", "text"), true],
    ] as const) {
      expect(validateA2uiSurface(t, catalog).ok, JSON.stringify(t)).toBe(ok);
      expect(accepts(t), JSON.stringify(t)).toBe(ok);
    }
  });
});

describe("rendering", () => {
  // `ref` is the host's own data here, not a React ref.
  const AtlasChart = (props: { alt: string; caption?: string; ref: { asset: string } }) => (
    <div role="img" aria-label={props.alt} data-asset={props.ref.asset}>
      {props.caption}
    </div>
  );
  const catalog = createA2uiCatalog(
    { ...SITE_SAFE_UI_BINDINGS, "atlas:AtlasChart": AtlasChart },
    defineSiteProfile(ATLAS_PROFILE, { allow: ["AssetFrame", "atlas:AtlasChart"] }).components,
  );

  it("draws a host type with the host's component, inside a shipped frame", () => {
    render(
      <A2uiSurface
        catalog={catalog}
        surface={page(frame(chart({ caption: "Per run" }))) as unknown as A2uiSurfaceSpec}
      />,
    );
    const drawn = screen.getByRole("img", { name: "Pass rate" });
    expect(drawn).toHaveTextContent("Per run");
    expect(drawn).toHaveAttribute("data-asset", "ws/pass-rate");
    expect(screen.getByRole("figure", { name: "c" })).toContainElement(drawn);
  });

  it("refuses a page whose host type carries a class", () => {
    render(
      <A2uiSurface
        catalog={catalog}
        surface={page(chart({ className: "bg-red-500" })) as unknown as A2uiSurfaceSpec}
      />,
    );
    expect(screen.queryByRole("img", { name: "Pass rate" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent('"className" is not a prop');
  });

  it("a host type without a component is an error, not a blank", () => {
    expect(() => createA2uiCatalog(SITE_SAFE_UI_BINDINGS, catalogOf())).toThrow(
      /"atlas:AtlasChart" has no component binding/,
    );
  });
  const catalogOf = () =>
    defineSiteProfile(ATLAS_PROFILE, { allow: ["atlas:AtlasChart"] }).components;
});
