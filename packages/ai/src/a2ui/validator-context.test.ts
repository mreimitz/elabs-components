import { describe, expect, it } from "vitest";

import {
  type A2uiCatalogSchema,
  type A2uiPropSchema,
  type A2uiSiteContext,
  type A2uiValidation,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import { A2UI_CATALOG_SCHEMA } from "./core";

/**
 * References a tree makes to things outside it (#658). The checks run on a
 * test catalog that marks its props with `refersTo` in every place it can; `site-link.test.tsx`
 * has the shipped link block.
 */
const SITE = SITE_SAFE_PROFILE.components;

const id = (refersTo: A2uiPropSchema["refersTo"]): A2uiPropSchema => ({
  type: "string",
  pattern: "^[\\w/-]+$",
  refersTo,
});
const closed = (
  properties: Record<string, A2uiPropSchema>,
  ...requiredProperties: string[]
): A2uiPropSchema => ({ type: "object", properties, requiredProperties });

const block = { commonProps: false as const, parents: ["Page"], events: {}, source: "test" };
const CATALOG: A2uiCatalogSchema = {
  Page: {
    builtin: true,
    children: true,
    childTypes: ["Link", "Flat", "Gallery", "Section", "Nested"],
    parents: [],
    props: {},
    events: {},
    source: "builtin",
  },
  Link: {
    ...block,
    children: false,
    props: {
      to: {
        type: "object",
        required: true,
        anyOf: [
          closed({ page: id("page"), anchor: id("anchor") }, "page"),
          closed({ anchor: id("anchor") }, "anchor"),
          closed({ asset: id("asset") }, "asset"),
          closed({ external: { type: "string", pattern: "^https://" } }, "external"),
        ],
      },
    },
  },
  Flat: { ...block, children: false, props: { page: id("page"), anchor: id("anchor") } },
  Gallery: {
    ...block,
    children: false,
    props: { images: { type: "array", items: id("asset") } },
  },
  Section: { ...block, children: false, props: {} },
  Nested: {
    ...block,
    children: false,
    props: { page: id("page"), at: closed({ anchor: id("anchor") }, "anchor") },
  },
};

const context: A2uiSiteContext = {
  pages: [
    { id: "home", route: "/", anchors: ["old"] },
    { id: "pricing", route: "/pricing", anchors: ["plans"] },
  ],
  assets: { "ws/chart": { kind: "chart" } },
  currentPage: "home",
};

const { profile, profileVersion } = SITE_SAFE_PROFILE;
const page = (...children: unknown[]) => ({
  a2ui: "1",
  profile,
  profileVersion,
  root: { type: "Page", children },
});
const link = (to: unknown) => ({ type: "Link", props: { to } });
const found = (result: A2uiValidation) => result.errors.map((e) => `${e.code}@${e.path}`);
const check = (tree: unknown, over: Partial<A2uiSiteContext> = {}) =>
  found(validateA2uiSurface(tree, CATALOG, { context: { ...context, ...over } }));
const TO = "root.children[0].props.to";

describe("references", () => {
  it.each<[string, unknown, string[]]>([
    ["a page", { page: "pricing" }, []],
    ["an anchor on another page", { page: "pricing", anchor: "plans" }, []],
    ["an asset", { asset: "ws/chart" }, []],
    ["an outside link, which is not looked up", { external: "https://example.com" }, []],
    ["a missing page", { page: "nope" }, [`unknown-page@${TO}.page`]],
    ["a missing anchor", { page: "pricing", anchor: "x" }, [`unknown-anchor@${TO}.anchor`]],
    ["a missing asset", { asset: "ws/nope" }, [`unknown-asset@${TO}.asset`]],
    ["an anchor on a missing page", { page: "nope", anchor: "x" }, [`unknown-page@${TO}.page`]],
    ["a malformed page, once", { page: "no pe", anchor: "x" }, [`invalid-value@${TO}.page`]],
  ])("%s", (_label, to, expected) => {
    expect(check(page(link(to)))).toEqual(expected);
  });

  it("names the node, so a host can point at it", () => {
    const { errors } = validateA2uiSurface(page(link({ page: "nope" })), CATALOG, { context });
    expect(errors).toEqual([
      {
        path: `${TO}.page`,
        node: "root.children[0]",
        code: "unknown-page",
        message: 'the site has no page "nope"; use an id from "pages" in the context',
      },
    ]);
  });

  it("anchors on the page being checked come from the tree, not from the context", () => {
    const section = { type: "Section", id: "new" };
    // The target may come after the link.
    expect(check(page(link({ anchor: "new" }), section))).toEqual([]);
    expect(check(page(link({ page: "home", anchor: "new" }), section))).toEqual([]);
    const gone = [`unknown-anchor@${TO}.anchor`];
    expect(check(page(link({ anchor: "old" }), section))).toEqual(gone);
    expect(check(page(link({ page: "home", anchor: "old" }), section))).toEqual(gone);
  });

  it("finds marked props at the top level and in lists", () => {
    const flat = (props: unknown) => page({ type: "Flat", props });
    expect(check(flat({ page: "pricing", anchor: "plans" }))).toEqual([]);
    expect(check(flat({ page: "pricing", anchor: "x" }))).toEqual([
      "unknown-anchor@root.children[0].props.anchor",
    ]);
    expect(check(page({ type: "Gallery", props: { images: ["ws/chart", "ws/x"] } }))).toEqual([
      "unknown-asset@root.children[0].props.images[1]",
    ]);
  });

  it("an anchor belongs to the page prop in its own object, not to one further out", () => {
    const nested = (anchor: string) => ({
      type: "Nested",
      id: "here",
      props: { page: "pricing", at: { anchor } },
    });
    expect(check(page(nested("here")))).toEqual([]);
    expect(check(page(nested("plans")))).toEqual([
      "unknown-anchor@root.children[0].props.at.anchor",
    ]);
  });

  it.each(["__proto__", "constructor", "toString", "hasOwnProperty"])(
    "%s exists only when the context lists it",
    (name) => {
      const all = [
        link({ page: name }),
        link({ page: "pricing", anchor: name }),
        link({ anchor: name }),
        link({ asset: name }),
      ];
      expect(check(page(...all)).map((e) => e.split("@")[0])).toEqual([
        "unknown-page",
        "unknown-anchor",
        "unknown-anchor",
        "unknown-asset",
      ]);
      const assets = JSON.parse(`{"${name}":{}}`) as A2uiSiteContext["assets"];
      expect(check(page(link({ asset: name })), { assets })).toEqual([]);
    },
  );
});

describe("ids", () => {
  const twice = (type: string) =>
    page({ type, id: "a" }, { type, id: "b" }, { type, id: "a" }, { type, id: "a" });

  it("a repeated id is an error under a profile, with or without a context", () => {
    const expected = ["duplicate-id@root.children[2].id", "duplicate-id@root.children[3].id"];
    expect(check(twice("Section"))).toEqual(expected);
    expect(found(validateA2uiSurface(twice("Section"), CATALOG))).toEqual(expected);
    const frame = (frameId: string) => ({
      type: "AssetFrame",
      id: frameId,
      props: { caption: "c", state: "ready" },
    });
    expect(found(validateA2uiSurface(page(frame("a"), frame("a")), SITE))).toEqual([
      "duplicate-id@root.children[1].id",
    ]);
  });

  it("the general catalog still accepts one", () => {
    const tree = { a2ui: "1", root: { type: "Stack", children: twice("Grid").root.children } };
    expect(validateA2uiSurface(tree, A2UI_CATALOG_SCHEMA).ok).toBe(true);
  });
});

describe("`references` on the result", () => {
  it("a profile without a context says that the checks did not run", () => {
    const broken = page(link({ page: "nope" }));
    expect(validateA2uiSurface(broken, CATALOG)).toMatchObject({ ok: true, references: "not-run" });
    expect(validateA2uiSurface(page(), SITE)).toMatchObject({ ok: true, references: "not-run" });
    expect(validateA2uiSurface("x", SITE)).toMatchObject({ ok: false, references: "not-run" });
  });

  it("says so when they ran; a value that is no tree has nothing to check", () => {
    expect(validateA2uiSurface(page(), SITE, { context }).references).toBe("checked");
    expect(validateA2uiSurface("x", SITE, { context }).references).toBe("not-run");
  });

  it("the two-argument call on the general catalog returns what it always did", () => {
    const tree = { a2ui: "1", root: "text" };
    expect(validateA2uiSurface(tree, A2UI_CATALOG_SCHEMA)).toStrictEqual({
      ok: true,
      spec: tree,
      errors: [],
      warnings: [],
    });
  });
});
