import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { act, render, screen, within } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import profile101 from "../../schemas/profiles/site-safe.1.0.1.json";
import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import { A2uiSurface, type A2uiSurfaceProps } from "./a2ui-surface";
import {
  type A2uiLinkResolver,
  type A2uiProfile,
  type A2uiSurfaceSpec,
  diffA2uiProfiles,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/** The frame around every page of a stored site (#640). */
const SITE = SITE_SAFE_PROFILE.components;
const { profile, profileVersion } = SITE_SAFE_PROFILE;
const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE,
);
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);

const surface = (root: unknown) =>
  ({ a2ui: "1", profile, profileVersion, root }) as unknown as A2uiSurfaceSpec;
const link = (label: string, to: object) => ({ label, to });

const ITEMS = [
  link("Pricing", { page: "pricing" }),
  {
    label: "Resources",
    items: [
      link("Documentation", { external: "https://example.com/docs" }),
      link("Customers", { page: "customers" }),
    ],
  },
];
const frame = (header: object = {}, footer: object = {}) =>
  surface({
    type: "SiteFrame",
    props: {
      header: {
        type: "SiteHeader",
        props: {
          brand: { name: "Harbourline", to: { page: "home" } },
          items: ITEMS,
          actions: [link("Start free", { page: "sign-up" })],
          ...header,
        },
      },
      footer: {
        type: "SiteFooter",
        props: {
          brand: { name: "Harbourline", tagline: "Arrival times you can plan with." },
          columns: [{ title: "Product", links: [link("Plans", { page: "pricing" })] }],
          legal: [link("Privacy", { page: "privacy" })],
          note: "© 2027 Harbourline",
          ...footer,
        },
      },
    },
  });
const page = (title: string) =>
  surface({ type: "Page", children: [{ type: "Section", id: "top", props: { title } }] });

const resolveLink: A2uiLinkResolver = (to) =>
  "page" in to && to.page !== "deleted" ? { href: to.page === "home" ? "/" : `/${to.page}` } : null;

const site = (title = "Plans", props: Partial<A2uiSurfaceProps> = {}) => (
  <A2uiSurface
    surface={frame()}
    catalog={catalog}
    resolveLink={resolveLink}
    currentPage="pricing"
    page={<A2uiSurface surface={page(title)} catalog={catalog} resolveLink={resolveLink} />}
    {...props}
  />
);
const problems = (tree: unknown, context?: Parameters<typeof validateA2uiSurface>[2]) =>
  validateA2uiSurface(tree, SITE, context).errors.map((e) => `${e.code}@${e.path}`);

describe("the stored frame", () => {
  it("is a root beside Page, and sits nowhere else", () => {
    expect(problems(frame())).toEqual([]);
    expect(accepts(frame())).toBe(true);
    expect(accepts(surface({ type: "SiteFrame" }))).toBe(true);
    const inPage = surface({ type: "Page", children: [{ type: "SiteFrame" }] });
    expect(problems(inPage)).toEqual(["parent-violation@root.children[0]"]);
    expect(accepts(inPage)).toBe(false);
    const { header } = (frame().root as { props: Record<string, object> }).props;
    for (const wrong of [
      surface(header),
      surface({ type: "Page", children: [header] }),
      surface({ type: "SiteFrame", props: { footer: header } }),
      surface({ type: "SiteFrame", children: [{ type: "Section" }] }),
    ]) {
      expect(problems(wrong)).toHaveLength(1);
      expect(accepts(wrong)).toBe(false);
    }
  });

  it.each<[string, object]>([
    ["a raw href in an entry", { items: [{ label: "x", href: "https://example.com" }] }],
    ["a target that is a string", { items: [{ label: "x", to: "/pricing" }] }],
    ["an unsafe scheme", { items: [link("x", { external: "javascript:alert(1)" })] }],
    ["a blank label", { items: [link(" ", { page: "home" })] }],
    ["a group in a group", { items: [{ label: "x", items: [{ label: "y", items: ITEMS }] }] }],
    ["an empty group", { items: [{ label: "x", items: [] }] }],
    ["three actions", { actions: [ITEMS[0], ITEMS[0], ITEMS[0]] }],
    ["a class", { className: "x" }],
  ])("refuses %s", (_label, header) => {
    expect(problems(frame(header))).not.toEqual([]);
    expect(accepts(frame(header))).toBe(false);
  });

  it("a deleted page is reported with its path, in groups and columns too", () => {
    const tree = frame({}, { legal: [link("x", { page: "deleted" })] });
    const pages = ["home", "pricing", "sign-up"].map((id) => ({ id, anchors: [] }));
    expect(problems(tree, { context: { pages, assets: {} } })).toEqual([
      "unknown-page@root.props.header.props.items[1].items[1].to.page",
      "unknown-page@root.props.footer.props.legal[0].to.page",
    ]);
  });

  it("breaks no tree stored under 1.0.1", () => {
    const diff = diffA2uiProfiles(profile101 as unknown as A2uiProfile, SITE_SAFE_PROFILE);
    expect(diff.changes.filter((change) => change.breaking)).toEqual([]);
    expect(diff.changes.map((c) => `${c.kind} ${c.type}`)).toEqual(
      expect.arrayContaining(
        ["Section", "SiteFooter", "SiteFrame", "SiteHeader"].map((type) => `type-added ${type}`),
      ),
    );
  });
});

/** The bar of the navigation. The phone menu has the same links, and jsdom no CSS to hide it. */
const bar = () => within(document.querySelector<HTMLElement>("[data-slot=site-nav-list]")!);

describe("the drawn frame", () => {
  it("has each landmark once and one skip link, which leads to the page", () => {
    render(site());
    expect(screen.getByRole("banner")).toContainElement(
      screen.getByRole("navigation", { name: "Main" }),
    );
    const main = screen.getByRole("main");
    expect(main).toContainElement(screen.getByRole("heading", { name: "Plans" }));
    expect(screen.getByRole("contentinfo")).toHaveTextContent("© 2027 Harbourline");
    const skip = screen.getAllByRole("link", { name: /^skip/i });
    expect(skip).toHaveLength(1);
    expect(skip[0]).toHaveAttribute("href", `#${main.id}`);
  });

  it("marks the current page in the navigation, and follows it", () => {
    const { rerender } = render(site());
    expect(bar().getByRole("link", { name: "Pricing" })).toHaveAttribute("aria-current", "page");
    expect(document.querySelectorAll("[aria-current]")).toHaveLength(2); // And in the phone menu.
    rerender(site("Plans", { currentPage: "sign-up" }));
    expect(bar().getByRole("link", { name: "Pricing" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Start free" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    rerender(site("Plans", { currentPage: undefined }));
    expect(document.querySelector("[aria-current]")).toBeNull();
  });

  it("marks a page inside a group, and one that is only a place on the page is not it", () => {
    render(
      site("Plans", {
        currentPage: "customers",
        surface: frame({
          items: [link("Stories", { page: "customers", anchor: "stories" }), ITEMS[1]],
        }),
      }),
    );
    expect(bar().getByRole("link", { name: "Stories" })).not.toHaveAttribute("aria-current");
    expect(bar().getByRole("link", { name: "Customers" })).toHaveAttribute("aria-current", "page");
    const outside = bar().getByRole("link", { name: /^Documentation .*new tab/ });
    expect(outside).toHaveAttribute("target", "_blank");
    expect(outside).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("one change of the stored frame changes every page", () => {
    const html = (tree: A2uiSurfaceSpec) =>
      ["home", "pricing", "customers"].map((currentPage) =>
        renderToStaticMarkup(site(currentPage, { surface: tree, currentPage })),
      );
    const next = frame({ items: [...ITEMS, link("Careers", { page: "careers" })] });
    for (const before of html(frame())) expect(before).not.toContain('href="/careers"');
    for (const after of html(next)) expect(after).toContain('href="/careers"');
  });

  it("is in static HTML: landmarks, links, page and footer", () => {
    const html = renderToStaticMarkup(site());
    for (const part of ["<header", "<main", "<footer", 'href="/pricing"', 'href="/privacy"'])
      expect(html).toContain(part);
    expect(html.match(/<main/g)).toHaveLength(1);
    expect(html).toMatch(/<main[^>]*>.*Plans.*<\/main>/s);
  });

  it("an unknown target is plain text and is reported once, with its path", () => {
    const onError = vi.fn();
    const gone = () => link("Spring offer", { page: "deleted" });
    const tree = frame({ items: [gone()] }, { legal: [gone()] });
    const { rerender } = render(site("Plans", { surface: tree, onError }));
    expect(screen.queryByRole("link", { name: "Spring offer" })).toBeNull();
    expect(screen.getAllByText("Spring offer")).toHaveLength(3); // The bar, the menu, the footer.
    rerender(site("Other", { surface: tree, onError }));
    expect(onError.mock.calls.flat(2)).toEqual([
      expect.objectContaining({
        code: "unresolved-link",
        path: "root.props.header.props.items[0].to",
      }),
      expect.objectContaining({
        code: "unresolved-link",
        path: "root.props.footer.props.legal[0].to",
      }),
    ]);
  });

  it("a frame that cannot be drawn does not take the page with it", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(site("Plans", { surface: frame({ items: "broken" }), onError: () => {} }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("main")).toContainElement(
      screen.getByRole("heading", { name: "Plans" }),
    );
    expect(screen.getAllByRole("link", { name: /^skip/i })).toHaveLength(1);
  });

  it("the page stays mounted while the reader uses the menu", async () => {
    render(site());
    const heading = screen.getByRole("heading", { name: "Plans" });
    const details = document.querySelector<HTMLDetailsElement>("[data-slot=site-nav-menu]")!;
    await act(async () => details.querySelector("summary")!.click());
    expect(details.open).toBe(true);
    const menu = within(details);
    expect(menu.getByRole("link", { name: "Pricing" })).toHaveAttribute("aria-current", "page");
    expect(heading).toBeInTheDocument();
  });

  it("a section holds running text and images (#642)", () => {
    const text = "Every plan has the [hourly forecast](page:pricing).";
    const tree = surface({
      type: "Page",
      children: [
        {
          type: "Section",
          props: { title: "Plans", tone: "brand" },
          children: [
            { type: "RichText", props: { subset: "site-markdown-1", text } },
            {
              type: "Image",
              props: { src: { asset: "quay" }, alt: "A quay", aspectRatio: 1.5 },
            },
          ],
        },
      ],
    });
    expect(validateA2uiSurface(tree, SITE).errors).toEqual([]);
    expect(accepts(tree)).toBe(true);
    const resolve: A2uiLinkResolver = (to) => ({ href: "page" in to ? "/pricing" : "/quay.png" });
    render(<A2uiSurface surface={tree} catalog={catalog} resolveLink={resolve} />);
    const section = within(screen.getByText("Plans").closest("section")!);
    expect(section.getByRole("link", { name: "hourly forecast" })).toHaveAttribute(
      "href",
      "/pricing",
    );
    expect(section.getByRole("img", { name: "A quay" })).toHaveAttribute("src", "/quay.png");
  });
});
