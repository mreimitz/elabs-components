import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { render, screen, within } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import profile101 from "../../schemas/profiles/site-safe.1.0.1.json";
import { A2uiSurface } from "./a2ui-surface";
import {
  type A2uiLinkResolver,
  type A2uiProfile,
  diffA2uiProfiles,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import { a2uiHeadings } from "./core/page";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import {
  CTA,
  FEATURES,
  HERO,
  inSection,
  sitePage,
  STATS,
  WHOLE_PAGE,
} from "./site-sections.fixtures";
import { createA2uiCatalog } from "./ui-catalog";

/** The marketing sections of a stored page (#641). */
const SITE = SITE_SAFE_PROFILE.components;
const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE,
);
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);
type Block = { type: string; id?: string; props: Record<string, unknown> };

/** The problems of one block where it belongs; validator and schema must agree. */
function problems(block: Block, extra: object = {}) {
  const node = { ...block, props: { ...block.props, ...extra } };
  const tree = sitePage(block.type === "Hero" ? node : inSection(node));
  const { ok, errors } = validateA2uiSurface(tree, SITE);
  expect(accepts(tree)).toBe(ok);
  return errors.map((e) => `${e.code}@${e.path.slice(e.path.lastIndexOf(".props") + 7)}`);
}
const link = { type: "SiteLink", props: { to: { page: "p" }, label: "l" } };
const chart = { type: "AutoChart", props: { spec: { series: ["a"], data: [{ a: 1 }] } } };

describe("the rules", () => {
  it("accept the whole page, without a warning", () => {
    const { errors, warnings } = validateA2uiSurface(WHOLE_PAGE, SITE);
    expect([...errors, ...(warnings ?? [])]).toEqual([]);
    expect(accepts(WHOLE_PAGE)).toBe(true);
  });

  it.each([HERO, FEATURES, STATS, CTA])(
    "$type refuses className, animate and every colour",
    (block) => {
      for (const key of ["className", "animate", "style", "color", "background", "tone"])
        expect(problems(block, { [key]: "#ff0000" }), key).toEqual([`unknown-prop@${key}`]);
    },
  );

  it("an icon is one of the names, not a colour, a node or an address", () => {
    for (const icon of ["#ff0000", "https://example.com/i.svg", "Clock", link, null])
      expect(
        problems(FEATURES, { features: [{ title: "t", description: "d", icon }] }),
      ).toHaveLength(1);
  });

  it("an item of a list is closed", () => {
    expect(
      problems(FEATURES, { features: [{ title: "t", description: "d", color: "red" }] }),
    ).toHaveLength(1);
    expect(problems(FEATURES, { features: [{ title: " ", description: "d" }] })).toHaveLength(1);
    expect(problems(STATS, { stats: [{ value: "1", label: "l", color: "red" }] })).toHaveLength(1);
    expect(problems(STATS, { stats: [] })).toHaveLength(1);
    expect(problems(FEATURES, { columns: 5 })).toHaveLength(1);
  });

  it.each([HERO, CTA])("the actions of $type are at most two links", (block) => {
    expect(problems(block, { actions: [link, link] })).toEqual([]);
    expect(problems(block, { actions: [link, link, link] })).toHaveLength(1);
    for (const other of ["text", chart, STATS])
      expect(problems(block, { actions: [other] })).not.toEqual([]);
  });

  it("the media of Hero is one image or one framed asset", () => {
    const framed = {
      type: "AssetFrame",
      props: { caption: "c", state: "ready" },
      children: [chart],
    };
    expect(problems(HERO, { media: framed })).toEqual([]);
    for (const other of [chart, link, "text", FEATURES, [framed, framed]])
      expect(problems(HERO, { media: other })).not.toEqual([]);
  });

  it("a full-width band sits on the page, and a panel in a section", () => {
    const ok = (tree: object) => validateA2uiSurface(tree, SITE).ok;
    expect(ok(sitePage(inSection(HERO)))).toBe(false);
    for (const panel of [FEATURES, STATS, CTA]) {
      expect(ok(sitePage(inSection(panel)))).toBe(true);
      expect(ok(sitePage(panel))).toBe(false);
    }
  });

  it("warn about points without a heading above them: their section needs a title", () => {
    const warned = (...blocks: object[]) =>
      (validateA2uiSurface(sitePage(...blocks), SITE).warnings ?? []).map((w) => w.code);
    expect(warned(HERO, inSection(FEATURES))).toEqual([]);
    expect(warned(HERO, { type: "Section", children: [FEATURES] })).toEqual(["skipped-heading"]);
  });

  it("break no tree stored under 1.0.1", () => {
    const diff = diffA2uiProfiles(profile101 as unknown as A2uiProfile, SITE_SAFE_PROFILE);
    expect(diff.changes.filter((change) => change.breaking)).toEqual([]);
  });
});

describe("the bindings of @elabs-ai/components-marketing", () => {
  it("are one for each of its types in the profile", () => {
    const types = Object.keys(SITE).filter(
      (type) => SITE[type]!.source === "@elabs-ai/components-marketing",
    );
    expect(Object.keys(MARKETING_A2UI_BINDINGS).sort()).toEqual(types.sort());
  });

  it("are missed by name when an app does not add them", () => {
    expect(() =>
      createA2uiCatalog({ ...SITE_SAFE_UI_BINDINGS, AutoChart: () => null }, SITE),
    ).toThrow(/no component binding — add the bindings of @elabs-ai\/components-marketing/);
  });

  it("draw every icon of the closed list, each another one", () => {
    const names = SITE.FeatureGrid!.props.features!.items!.properties!.icon!.enum as string[];
    const Grid = MARKETING_A2UI_BINDINGS.FeatureGrid!;
    const drawn = names.map((icon) => {
      const html = renderToStaticMarkup(
        <Grid features={[{ title: "t", description: "d", icon }]} />,
      );
      return /<svg.*<\/svg>/.exec(html)?.[0];
    });
    expect(drawn).not.toContain(undefined);
    expect(new Set(drawn).size).toBe(names.length);
  });
});

describe("the drawn page", () => {
  const resolveLink: A2uiLinkResolver = (to) =>
    "page" in to ? { href: `/${to.page}` } : "asset" in to ? { href: "/landscape.svg" } : null;

  it("has the headings in order, the links and the image", () => {
    const onError = vi.fn();
    const { container } = render(
      <A2uiSurface
        surface={WHOLE_PAGE}
        catalog={catalog}
        resolveLink={resolveLink}
        onError={onError}
      />,
    );
    const drawn = screen.getAllByRole("heading").map((h) => [h.tagName, h.textContent]);
    expect(drawn.map(([tag]) => tag)).toEqual(["H1", "H2", "H3", "H3", "H3", "H2"]);
    // The profile's `headings` say what the components draw.
    const declared = a2uiHeadings(WHOLE_PAGE.root, SITE);
    expect(declared.map(({ level, text }) => [`H${level}`, text])).toEqual(drawn);
    const hero = within(container.querySelector<HTMLElement>("#site-top")!);
    expect(hero.getByRole("link", { name: "Start free" })).toHaveAttribute("href", "/sign-up");
    expect(hero.getByRole("img", { name: "Hills under a low sun" })).toBeInTheDocument();
    for (const id of ["figures", "features", "start"])
      expect(container.querySelector(`#site-${id}`), id).not.toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });
});
