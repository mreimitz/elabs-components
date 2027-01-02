import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { render, screen, within } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it, vi } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import { A2uiSurface } from "./a2ui-surface";
import { type A2uiLinkResolver, SITE_SAFE_PROFILE, validateA2uiSurface } from "./core-entry";
import { SITE_FRAME_FIXTURE, SITE_PAGE_FIXTURES } from "./site-fixtures";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { inSection, sitePage } from "./site-sections.fixtures";
import { renderSurfaceToHtml } from "./static";
import { createA2uiCatalog } from "./ui-catalog";

/** The path to a stored page and the menu of its parts (#650). */
const SITE = SITE_SAFE_PROFILE.components;
const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE,
);
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);
const resolveLink: A2uiLinkResolver = (to) =>
  "page" in to && to.page !== "deleted" ? { href: `/${to.page}` } : null;

const GUIDES = { label: "Guides", to: { page: "guides" } };
const trail = (props: object = {}) =>
  sitePage(
    inSection({ type: "Breadcrumb", props: { items: [GUIDES], current: "Fees", ...props } }),
  );
const entry = (anchor: string) => ({ label: `To ${anchor}`, anchor });
const menu = (props: object = {}) =>
  sitePage(
    inSection({
      type: "TableOfContents",
      id: "menu",
      props: { items: [entry("menu"), entry("help")], ...props },
    }),
    { type: "Heading", id: "help", props: { text: "Help", level: 3 } },
  );
const problems = (tree: unknown, pages: string[] = []) =>
  validateA2uiSurface(tree, SITE, {
    context: {
      currentPage: "here",
      pages: ["here", ...pages].map((id) => ({ id, anchors: ["elsewhere"] })),
      assets: {},
    },
  }).errors.map((e) => `${e.code}@${e.path}`);
const PROPS = "root.children[0].children[0].props";

describe("Breadcrumb of a stored page", () => {
  it("links the pages above and marks this one, which is no link", () => {
    render(<A2uiSurface surface={trail()} catalog={catalog} resolveLink={resolveLink} />);
    const nav = within(screen.getByRole("navigation", { name: "breadcrumb" }));
    expect(nav.getByRole("link", { name: "Guides" })).toHaveAttribute("href", "/guides");
    expect(nav.getByText("Fees")).toHaveAttribute("aria-current", "page");
    expect(nav.getByText("Fees")).not.toHaveAttribute("href");
    expect(nav.getAllByRole("listitem")).toHaveLength(2);
  });

  it("draws a page without an address as text, and reports it once with its path", () => {
    const onError = vi.fn();
    const tree = trail({ items: [{ label: "Gone", to: { page: "deleted" } }, GUIDES] });
    render(
      <A2uiSurface surface={tree} catalog={catalog} resolveLink={resolveLink} onError={onError} />,
    );
    expect(screen.getByText("Gone").closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: "Guides" })).toBeVisible();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]![0]).toMatchObject([
      { code: "unresolved-link", path: `${PROPS}.items[0].to` },
    ]);
    expect(problems(tree, ["guides"])).toEqual([`unknown-page@${PROPS}.items[0].to.page`]);
  });

  it.each<[string, object]>([
    ["no page above", { items: [] }],
    ["seven pages above", { items: Array(7).fill(GUIDES) }],
    ["a blank name of this page", { current: " " }],
    ["a raw address", { items: [{ label: "x", href: "/x" }] }],
  ])("refuses %s", (_, props) => {
    expect(problems(trail(props), ["guides"])).not.toEqual([]);
    expect(accepts(trail(props))).toBe(false);
  });
});

describe("TableOfContents of a stored page", () => {
  it("leads to elements of the page, and marks none as the current one", () => {
    const { container } = render(<A2uiSurface surface={menu()} catalog={catalog} />);
    const links = within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole(
      "link",
    );
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["#site-menu", "#site-help"]);
    for (const link of links)
      expect(container.querySelector(link.getAttribute("href")!)).not.toBeNull();
    expect(container.querySelector("[aria-current]")).toBeNull();
  });

  it("takes its name from `title`", () => {
    render(<A2uiSurface surface={menu({ title: "In this guide" })} catalog={catalog} />);
    expect(screen.getByRole("navigation", { name: "In this guide" })).toBeVisible();
  });

  it("an anchor that is not on this page is reported, also when another page has it", () => {
    expect(problems(menu())).toEqual([]);
    expect(problems(menu({ items: [entry("help"), entry("elsewhere")] }))).toEqual([
      `unknown-anchor@${PROPS}.items[1].anchor`,
    ]);
  });

  it.each<[string, object]>([
    ["one entry", { items: [entry("help")] }],
    ["an address as an anchor", { items: [entry("help"), entry("#help")] }],
    ["a page beside the anchor", { items: [entry("help"), { ...entry("help"), page: "here" }] }],
  ])("refuses %s", (_, props) => {
    expect(problems(menu(props))).not.toEqual([]);
    expect(accepts(menu(props))).toBe(false);
  });
});

it("a published page has each navigation under a name of its own", () => {
  const { html, errors } = renderSurfaceToHtml(SITE_PAGE_FIXTURES.guide, {
    catalog,
    frame: SITE_FRAME_FIXTURE,
    resolveLink: (to) => ({ href: "page" in to ? `/${to.page}` : "/file" }),
    site: { title: "Harbourline", lang: "en", noindex: false },
  });
  expect(errors).toEqual([]);
  const page = new DOMParser().parseFromString(html!, "text/html");
  const names = [...page.querySelectorAll("nav")].map((nav) => nav.getAttribute("aria-label"));
  expect(names).toEqual(expect.arrayContaining(["Main", "breadcrumb", "On this page"]));
  expect(new Set(names).size).toBe(names.length);
  for (const link of page.querySelectorAll('[data-slot="table-of-contents"] a'))
    expect(page.querySelector(link.getAttribute("href")!)).not.toBeNull();
});
