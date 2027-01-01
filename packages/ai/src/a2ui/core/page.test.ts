import { describe, expect, it } from "vitest";

import profile100 from "../../../schemas/profiles/site-safe.1.0.0.json";
import profile101 from "../../../schemas/profiles/site-safe.1.0.1.json";
import { a2uiPageHead } from "./page";
import { diffA2uiProfiles } from "./profile-diff";
import { SITE_SAFE_PROFILE } from "./site-safe.generated";
import type { A2uiCatalogSchema, A2uiProfile, A2uiSurfaceSpec } from "./spec";
import { validateA2uiSurface } from "./validate";

const SITE = SITE_SAFE_PROFILE.components;
const text = { type: "text", maxLength: 80 } as const;
/** The shipped blocks, and the kinds of heading that later blocks bring. */
const CATALOG: A2uiCatalogSchema = {
  ...SITE,
  Page: { ...SITE.Page!, childTypes: [...SITE.Page!.childTypes!, "Top", "Cards", "Free", "Split"] },
  Top: { ...SITE.Section!, children: false, headings: [{ from: "title", level: 1 }] },
  Cards: {
    ...SITE.Section!,
    props: {
      cards: { type: "array", items: { type: "object", properties: { title: text } } },
    },
    headings: [{ from: "cards[].title", level: 3 }],
  },
  Free: {
    ...SITE.Section!,
    parents: ["Page", "Split"],
    props: { title: text, level: { type: "number", enum: [1, 2, 3, 4], default: 2 } },
    headings: [{ from: "title", level: "level" }],
  },
  Split: {
    ...SITE.Section!,
    props: {},
    slots: { aside: { accepts: ["Free"] } },
    childTypes: ["Free"],
    headings: undefined,
  },
};
const surface = (root: object, rest: object = { title: "Plans" }) => ({
  a2ui: "1",
  profile: "site-safe",
  profileVersion: SITE_SAFE_PROFILE.profileVersion,
  ...rest,
  root,
});
const page = (...children: object[]) => surface({ type: "Page", props: { lang: "en" }, children });
const warnings = (tree: unknown, catalog = CATALOG) => {
  const { ok, warnings } = validateA2uiSurface(tree, catalog);
  expect(ok).toBe(true);
  return (warnings ?? []).map((w) => `${w.code}@${w.path}`);
};
const top = { type: "Top", props: { title: "Plans" } };
const section = (title?: string, ...children: object[]) => ({
  type: "Section",
  props: title === undefined ? {} : { title },
  children,
});
const free = (level?: number) => ({ type: "Free", props: { title: "x", ...(level && { level }) } });

describe("the outline of a page", () => {
  it("is fine from level 1 down, back up, and without a level-1 heading", () => {
    const cards = { type: "Cards", props: { cards: [{ title: "a" }, { title: "b" }] } };
    expect(warnings(page(top, section("a"), cards, section("b"), section()))).toEqual([]);
    expect(warnings(page(section("a"), free(3), free(4), free()))).toEqual([]);
  });

  it("reports every level-1 heading after the first, with the block that has it", () => {
    const tree = page(top, section("a"), top, free(1));
    expect(warnings(tree)).toEqual([
      "second-h1@root.children[2].props.title",
      "second-h1@root.children[3].props.title",
    ]);
    expect(validateA2uiSurface(tree, CATALOG).warnings?.[0]?.node).toBe("root.children[2]");
  });

  it("reports a skipped level, once, where it happens", () => {
    expect(warnings(page(top, free(3), free(4)))).toEqual([
      "skipped-heading@root.children[1].props.title",
    ]);
    const cards = { type: "Cards", props: { cards: [{ title: " " }, { title: "b" }] } };
    expect(warnings(page(cards))).toEqual([
      "skipped-heading@root.children[0].props.cards[1].title",
    ]);
  });

  it("reads a block's own heading, then its slots, then its children", () => {
    const split = { type: "Split", props: { aside: free(2) }, children: [free(4)] };
    expect(warnings(page(top, split))).toEqual([
      "skipped-heading@root.children[1].children[0].props.title",
    ]);
    expect(warnings(page(top, { ...split, props: { aside: [free(4)] }, children: [] }))).toEqual([
      "skipped-heading@root.children[1].props.aside[0].props.title",
    ]);
  });

  it("survives a tree that is wrong, and one that contains itself", () => {
    const loop: Record<string, unknown> = { type: "Section" };
    loop.children = [loop];
    for (const children of [[null, 3, { type: "constructor" }], [loop], "no list"])
      expect(validateA2uiSurface(surface({ type: "Page", props: [], children }), CATALOG).ok).toBe(
        false,
      );
  });
});

describe("title and language", () => {
  it("are missed where they are absent or blank", () => {
    const both = ["missing-title@title", "missing-lang@root.props.lang"];
    expect(warnings(surface({ type: "Page" }, {}))).toEqual(both);
    expect(warnings(surface({ type: "Page", props: {} }, { title: " \u200b" }))).toEqual(both);
    expect(warnings(surface({ type: "SiteFrame" }, {}))).toEqual([]);
  });

  it("lang takes the shape of a BCP 47 tag", () => {
    const ok = (lang: unknown) =>
      validateA2uiSurface(surface({ type: "Page", props: { lang } }), SITE).ok;
    for (const lang of "en de pt-BR zh-Hant-TW es-419 de-CH-1996 sl-rozaj-biske en-u-ca-buddhist gsw en-x-app".split(
      " ",
    ))
      expect(ok(lang), lang).toBe(true);
    for (const lang of ["", "english", "en_US", "en-", "-en", "e", "en US", "en-u", 'en"', 1])
      expect(ok(lang), String(lang)).toBe(false);
  });

  it("the preview image is an asset that must exist, and a blank description is refused", () => {
    const check = (props: object) =>
      validateA2uiSurface(surface({ type: "Page", props }), SITE, {
        context: { pages: [], assets: { "covers/a": {} } },
      }).errors.map((e) => `${e.code}@${e.path}`);
    expect(check({ image: { asset: "covers/a" }, description: "x", noindex: true })).toEqual([]);
    expect(check({ image: { asset: "covers/b" } })).toEqual([
      "unknown-asset@root.props.image.asset",
    ]);
    expect(check({ description: "\u00a0" })).toHaveLength(1);
  });
});

describe("landmarks", () => {
  it("no block of a stored page takes a role, or hides itself", () => {
    for (const prop of [{ role: "main" }, { hidden: true }, { "aria-hidden": true }]) {
      const tree = surface({
        type: "Page",
        props: prop,
        children: [{ type: "Section", props: prop }],
      });
      const name = Object.keys(prop)[0];
      expect(validateA2uiSurface(tree, SITE).errors.map((e) => `${e.code}@${e.path}`)).toEqual([
        `unknown-prop@root.props.${name}`,
        `unknown-prop@root.children[0].props.${name}`,
      ]);
    }
  });

  it("where a catalog takes a role, one of the frame is reported", () => {
    const open = { ...SITE, Section: { ...SITE.Section!, commonProps: undefined } };
    const tree = (role: string) => page({ type: "Section", props: { role } });
    expect(warnings(tree("main"), open)).toEqual(["stray-landmark@root.children[0].props.role"]);
    expect(warnings(tree("group"), open)).toEqual([]);
  });
});

describe("pages stored under 1.0.x", () => {
  it("stay valid: the profile adds, and the findings are warnings", () => {
    for (const old of [profile100, profile101]) {
      const { breaking, changes } = diffA2uiProfiles(
        old as unknown as A2uiProfile,
        SITE_SAFE_PROFILE,
      );
      expect(breaking).toBe(false);
      expect(changes.filter((c) => c.kind === "unknown-rule")).toEqual([]);
    }
    const old = { ...surface({ type: "Page" }, {}), profileVersion: "1.0.0" };
    expect(validateA2uiSurface(old, SITE)).toMatchObject({ ok: true, errors: [] });
  });
});

describe("a2uiPageHead", () => {
  const site = { title: "Harbourline", lang: "en", noindex: false };
  const head = (props: object, title?: string, over = {}) =>
    a2uiPageHead(
      surface({ type: "Page", props }, title === undefined ? {} : { title }) as A2uiSurfaceSpec,
      { ...site, ...over },
    );

  it("takes the page's values, and the site's where there are none", () => {
    expect(head({})).toEqual(site);
    expect(
      head(
        { lang: "de", description: " Preise ", image: { asset: "a" }, noindex: true },
        " Tarife ",
      ),
    ).toEqual({
      title: "Tarife",
      lang: "de",
      description: "Preise",
      image: { asset: "a" },
      noindex: true,
    });
    expect(head({ description: " " }, " ")).toEqual(site);
  });

  it("a page cannot open what the host closed", () => {
    expect(head({ noindex: false }, "x", { noindex: true }).noindex).toBe(true);
  });
});
