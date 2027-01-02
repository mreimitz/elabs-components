// @vitest-environment node
import { CHARTS_A2UI_BINDINGS, CHARTS_A2UI_STATIC_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { LocaleProvider } from "@elabs-ai/components-ui";
import type { ComponentType, ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { defineSiteProfile, SITE_SAFE_PROFILE } from "./core-entry";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { HERO, inSection, SECOND_PAGE, sitePage } from "./site-sections.fixtures";
import { type RenderSurfaceOptions, renderSurfaceToHtml } from "./static";
import { STATIC_FRAME, STATIC_PAGE } from "./static.fixtures";
import { createA2uiCatalog } from "./ui-catalog";

/** `renderSurfaceToHtml` in Node, with no DOM at all (#644). */
const BINDINGS = {
  ...SITE_SAFE_UI_BINDINGS,
  ...MARKETING_A2UI_BINDINGS,
  ...CHARTS_A2UI_STATIC_BINDINGS,
};
const catalog = createA2uiCatalog(BINDINGS, SITE_SAFE_PROFILE.components);
const resolveLink: RenderSurfaceOptions["resolveLink"] = (to) =>
  "asset" in to ? { href: `/files/${to.asset}.svg` } : { href: `/${to.page}` };
const OPTIONS: RenderSurfaceOptions = {
  catalog,
  resolveLink,
  site: { title: "Harbourline", lang: "en", noindex: false },
};
const write = (page: unknown, options: Partial<RenderSurfaceOptions> = {}) =>
  renderSurfaceToHtml(page, { ...OPTIONS, ...options });
const withProps = (props: object, title = "Arrival times") => {
  const page = sitePage(HERO);
  return { ...page, title, root: { ...(page.root as object), props: { lang: "en", ...props } } };
};
const codes = (result: { errors: { source: string; code: string; path: string }[] }) =>
  result.errors.map(({ source, code, path }) => `${source} ${code} ${path}`);
const CHART = {
  type: "AutoChart",
  props: {
    spec: {
      type: "bar",
      x: "plan",
      series: [{ key: "users", label: "Users" }],
      data: [{ plan: "Free", users: 120 }],
    },
  },
};
/** Anything in HTML that runs, loads from elsewhere or opens an element of the attacker. */
const expectHarmless = (html: string) => {
  expect(html).not.toMatch(/<(script|iframe|object|embed|base|form|marquee|b)[\s>]/i);
  const tags = html.match(/<[a-z][^>]*>/gi) ?? [];
  for (const tag of tags) {
    const names = tag.replace(/"[^"]*"/g, '""');
    expect(names, tag).not.toMatch(/\son[a-z]+\s*=/i);
    expect(tag).not.toMatch(/\s(href|src|action|formaction)="\s*(javascript|data|vbscript):/i);
  }
};
const EVIL = `"><script>alert(1)</script><b onclick='x'>&`;

describe("a page written as HTML", () => {
  const result = write(STATIC_PAGE, { frame: STATIC_FRAME, currentPage: "plans", theme: "dark" });

  it("has every text, image, link and chart", () => {
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    for (const part of [
      "Arrival times you can plan with",
      "412",
      "Hourly forecasts",
      "<strong>middle plan</strong>",
      "Start with a free month",
      "© 2027 Harbourline",
      'src="/files/ws/landscape.svg"',
      'href="/customers"',
      'href="https://example.com/docs"',
      'href="mailto:hello@example.com"',
      'id="site-sizes"',
      "Under 100",
    ])
      expect(result.html).toContain(part);
    expect(result.html).toMatch(/<svg[^>]* width="288"/);
    expect(result.html).not.toMatch(/<canvas|<script|<!--\$/);
    expect(result.html!.match(/<main/g)).toHaveLength(1);
  });

  it("is a whole document with the head of the page", () => {
    const { document, head, html } = result;
    expect(head).toMatchObject({ title: "Arrival times", lang: "en", noindex: false });
    expect(document).toMatch(/^<!DOCTYPE html><html lang="en" data-theme="dark"><head>/);
    expect(document).toContain("<title>Arrival times</title>");
    expect(document).not.toContain("noindex");
    expect(document).toContain(`<body>${html}</body></html>`);
  });

  it("is the same bytes each time", () => {
    const again = write(structuredClone(STATIC_PAGE), {
      frame: structuredClone(STATIC_FRAME),
      currentPage: "plans",
      theme: "dark",
    });
    expect(again.document).toBe(result.document);
  });

  it("draws every server block of the profile from its own example", () => {
    const examples = Object.entries(SITE_SAFE_PROFILE.components).flatMap(([type, entry]) =>
      entry.guidance?.example && SITE_SAFE_PROFILE.components.Section!.childTypes!.includes(type)
        ? [[type, entry] as const]
        : [],
    );
    expect(examples.length).toBeGreaterThan(5);
    for (const [type, entry] of examples) {
      const out = write(sitePage(inSection(entry.guidance!.example!)));
      expect(codes(out), type).toEqual([]);
      expect(out.html, type).toContain(`data-a2ui-type="${type}"`);
    }
  });

  it("has the plans, the quotes and every answer, also the closed ones", () => {
    const { html, errors } = write(SECOND_PAGE);
    expect(errors).toEqual([]);
    expect(html!.match(/<details/g)).toHaveLength(3);
    for (const part of ["Only the people you invite.", "<strong>numbers</strong>", "<blockquote"])
      expect(html).toContain(part);
    expect(html!.match(/€40/g)).toHaveLength(2); // the table, and the cards of a phone
  });

  it("speaks the language of the wrapper", () => {
    const out = write(STATIC_PAGE, {
      frame: STATIC_FRAME,
      wrapper: ({ children }) => (
        <LocaleProvider locale="de" messages={{ "ui.siteNav.openMenu": "Menü öffnen" }}>
          {children}
        </LocaleProvider>
      ),
    });
    expect(out.html).toContain('aria-label="Menü öffnen"');
  });
});

describe("what is wrong is said, not hidden", () => {
  it("an invalid page or frame gives no HTML", () => {
    const broken = write(sitePage({ type: "Script" }), { frame: STATIC_FRAME });
    expect(broken).toMatchObject({ ok: false, html: null, document: null });
    expect(broken.errors[0]).toMatchObject({ source: "page", code: "unknown-type" });
    for (const junk of [null, undefined, "x", 3, [], {}]) expect(write(junk).html).toBeNull();
    expect(codes(write(STATIC_FRAME))).toEqual(["page invalid-root root"]);
    expect(codes(write(STATIC_PAGE, { frame: STATIC_PAGE }))).toEqual(["frame invalid-root root"]);
  });

  it("links and images without an address: page, frame, group and rich text, each once", () => {
    const out = write(STATIC_PAGE, {
      frame: STATIC_FRAME,
      resolveLink: (to, use) =>
        use === "image" || ("page" in to && to.page === "customers") ? null : resolveLink!(to, use),
    });
    expect(out.ok).toBe(false);
    expect(codes(out).sort()).toEqual([
      "frame unresolved-link root.props.header.props.items[2].items[1].to",
      "page unresolved-image root.children[0].props.media.props.src",
      "page unresolved-link root.children[3].children[0].props.text",
    ]);
    expect(out.html).toContain("every delay");
    expect(out.html).not.toContain('href="/customers"');
  });

  it("what the context does not know is said once, and a frame has no page of its own", () => {
    const context = { pages: [{ id: "plans", anchors: [] }], assets: {}, tables: {} };
    const out = write(STATIC_PAGE, { context, currentPage: "plans", resolveLink: () => null });
    expect(out.html).not.toBeNull();
    const links = codes(out).filter((line) => line.includes("root.children[0].props.actions[0]"));
    expect(links).toEqual(["page unknown-page root.children[0].props.actions[0].props.to.page"]);
  });

  it("a block that still has its binding", () => {
    const bound = {
      type: "AutoChart",
      props: {
        spec: { type: "bar", x: "port", series: [{ key: "delay", label: "Delay" }] },
        binding: { table: "delays", columns: ["port", "delay"] },
      },
    };
    expect(codes(write(sitePage(inSection(bound))))).toEqual([
      "page unresolved-binding root.children[0].children[0].props.binding",
    ]);
  });

  it("a chart drawn for a browser, and a map whose shapes are not passed in", () => {
    const live = createA2uiCatalog(
      { ...BINDINGS, ...CHARTS_A2UI_BINDINGS },
      SITE_SAFE_PROFILE.components,
    );
    const at = "page not-static root.children[0].children[0]";
    expect(codes(write(sitePage(inSection(CHART)), { catalog: live }))).toEqual([at]);
    const map = {
      type: "AutoChart",
      props: {
        spec: {
          type: "choropleth",
          geo: "world",
          x: "country",
          series: [{ key: "n", label: "N" }],
          data: [{ country: "Germany", n: 3 }],
        },
      },
    };
    expect(codes(write(sitePage(inSection(map))))).toEqual([at]);
  });

  it("a host's block that paints on a canvas, shows nothing, or throws", () => {
    const host = (component: ComponentType<Record<string, unknown>>) => {
      const profile = defineSiteProfile(SITE_SAFE_PROFILE, {
        hostNamespace: "atlas:",
        hostTypes: {
          "atlas:Plot": {
            rendering: "client",
            parents: ["Section"],
            guidance: { use: "A plot.", avoid: ["Text."] },
          } as never,
        },
      });
      return write(sitePage(inSection({ type: "atlas:Plot" })), {
        catalog: createA2uiCatalog({ ...BINDINGS, "atlas:Plot": component }, profile.components),
      });
    };
    const at = "page not-static root.children[0].children[0]";
    expect(codes(host(() => <canvas />))).toEqual([at]);
    expect(codes(host(() => <div />))).toEqual([at]);
    expect(host(() => <p>Words</p>).ok).toBe(true);
    const thrown = host(() => {
      throw new Error("window is not defined");
    });
    expect(thrown.html).toBeNull();
    expect(codes(thrown)).toEqual([at]);
    expect(thrown.errors[0]!.message).toContain("window is not defined");
  });

  it("a wrapper that throws is a bug of the host, and is thrown", () => {
    const wrapper = (_props: { children: ReactNode }): ReactNode => {
      throw new Error("no provider");
    };
    expect(() => write(STATIC_PAGE, { wrapper })).toThrow("no provider");
  });
});

describe("hostile values", () => {
  it("in the head: title, description, language, image, theme and stylesheets", () => {
    const out = write(withProps({ description: EVIL, image: { asset: "card" } }, EVIL), {
      theme: EVIL,
      stylesheets: [EVIL],
      resolveLink: () => ({ href: `/x?a="><script>alert(1)</script>` }),
      site: { title: EVIL, lang: EVIL, noindex: true },
    });
    expect(out.document).not.toBeNull();
    expectHarmless(out.document!);
    expect(out.document).toContain('<meta name="robots" content="noindex"/>');
    expect(write(withProps({ lang: EVIL })).html).toBeNull();

    const bare = sitePage(HERO);
    const untitled = write(
      { ...bare, title: undefined, root: { type: "Page", children: [HERO] } },
      {
        site: { title: EVIL, lang: EVIL, noindex: false },
      },
    );
    expect(untitled.head).toMatchObject({ title: EVIL, lang: EVIL });
    expectHarmless(untitled.document!);
  });

  it("in tokens: a value cannot leave its declaration or load anything", () => {
    const refused = [
      "red;}body{display:none",
      "red}</style><script>alert(1)</script>",
      "url(https://evil.example/x)",
      "URL(x)",
      "image-set(x)",
      "expression(alert)",
      "red/*",
      "var(--a",
      "a)(",
      "\\75rl(x)",
      "red\n;",
      "",
      " ",
      3,
      null,
    ];
    for (const value of refused) {
      const out = write(STATIC_PAGE, { tokens: { "--primary": value as string } });
      expect(out.css, String(value)).toBe("");
      expect(codes(out), String(value)).toEqual(["options invalid-value tokens.--primary"]);
    }
    const named = write(STATIC_PAGE, { tokens: { "--x}html{--primary": "red" } as never });
    expect(named.css).toBe("");
    expect(named.ok).toBe(false);
  });

  it("valid tokens are in the stylesheet and in the document", () => {
    const tokens = {
      "--primary": "oklch(0.62 0.19 260 / 90%)",
      "--ring": "color-mix(in oklch, var(--primary), transparent 20%)",
      "--shadow-strength": "0.5",
    } as const;
    const out = write(STATIC_PAGE, { tokens });
    expect(out.ok).toBe(true);
    for (const [name, value] of Object.entries(tokens))
      expect(out.css).toContain(`${name}:${value};`);
    expect(out.document).toContain(`<style>${out.css}</style>`);
  });

  it("in the blocks: labels, rich text, chart labels and alt text", () => {
    const chart = structuredClone(CHART);
    Object.assign(chart.props.spec, { title: EVIL, description: EVIL, altText: EVIL });
    chart.props.spec.series[0]!.label = EVIL;
    chart.props.spec.data[0]!.plan = EVIL;
    const out = write(
      sitePage(
        { ...HERO, props: { ...HERO.props, title: EVIL, media: undefined } },
        inSection({
          type: "RichText",
          props: {
            subset: "site-markdown-1",
            text: '">\\<script>alert(1)\\</script>\\<img src=x onerror=alert(1)> **&lt;b&gt;**',
          },
        }),
        inSection({
          type: "Image",
          props: { src: { asset: "a" }, alt: EVIL, aspectRatio: 1 },
        }),
        inSection(chart),
      ),
    );
    expect(out.errors).toEqual([]);
    expectHarmless(out.html!);
    expect(out.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("in rich text: HTML and other schemes are refused before anything is drawn", () => {
    for (const text of ["<img src=x onerror=alert(1)>", "[a](javascript:alert(1))", "[b](data:x)"])
      expect(
        write(sitePage(inSection({ type: "RichText", props: { subset: "site-markdown-1", text } })))
          .html,
        text,
      ).toBeNull();
  });

  it("in link targets and in what the host answers", () => {
    for (const to of [
      { external: "javascript:alert(1)" },
      { external: 'https://example.com/"onclick="x' },
      { page: "javascript:alert(1)" },
      { mailto: "a@example.com?bcc=b@example.com" },
      { href: "/x" },
    ])
      expect(
        write(sitePage(inSection({ type: "SiteLink", props: { to, label: "Go" } }))).html,
        JSON.stringify(to),
      ).toBeNull();
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,x",
      "//evil.example",
      "\tjavascript:x",
    ]) {
      const out = write(STATIC_PAGE, { frame: STATIC_FRAME, resolveLink: () => ({ href }) });
      expect(out.ok).toBe(false);
      expectHarmless(out.document!);
      expect(out.html).not.toContain(href);
    }
  });
});
