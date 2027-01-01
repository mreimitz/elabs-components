import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { LocaleProvider } from "@elabs-ai/components-ui";
import { render, screen } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { StrictMode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import { A2uiSurface } from "./a2ui-surface";
import {
  a2uiElementId,
  A2UI_LINK_TARGET_SCHEMA,
  type A2uiLinkResolver,
  type A2uiLinkTarget,
  type A2uiSurfaceSpec,
  defineSiteProfile,
  diffA2uiProfiles,
  resolveA2uiLink,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { SiteLink } from "./site-link";
import { createA2uiCatalog } from "./ui-catalog";

/** Links of a stored page (#639). */
const SITE = SITE_SAFE_PROFILE.components;
const { profile, profileVersion } = SITE_SAFE_PROFILE;

const page = (...children: unknown[]) =>
  ({
    a2ui: "1",
    profile,
    profileVersion,
    root: { type: "Page", children },
  }) as unknown as A2uiSurfaceSpec;
const link = (to: unknown, props: object = {}) => ({
  type: "SiteLink",
  props: { to, label: "See pricing", ...props },
});
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);
const problems = (tree: unknown, context?: Parameters<typeof validateA2uiSurface>[2]) =>
  validateA2uiSurface(tree, SITE, context).errors.map((e) => `${e.code}@${e.path}`);
const TO = "root.children[0].props.to";

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE,
);
const ROUTES: Record<string, string> = { home: "/", pricing: "/pricing" };
const resolveLink: A2uiLinkResolver = (to) => {
  const href = "page" in to ? ROUTES[to.page] : `https://cdn.example.com/${to.asset}.pdf`;
  return href === undefined ? null : { href };
};

describe("the target in a stored tree", () => {
  it.each<[string, unknown]>([
    ["a page", { page: "pricing" }],
    ["a page in a folder", { page: "docs/start" }],
    ["a place on a page", { page: "pricing", anchor: "plans" }],
    ["an asset", { asset: "ws/price-list" }],
    ["an outside address", { external: "https://example.com/a?b=1&c=2#d" }],
    ["an address with letters of any language", { external: "https://example.com/straße" }],
    ["an encoded host name", { external: "https://xn--mnchen-3ya.de" }],
    ["an e-mail address", { mailto: "first.last+web@mail.example.com" }],
  ])("accepts %s", (_label, to) => {
    expect(problems(page(link(to)))).toEqual([]);
    expect(accepts(page(link(to)))).toBe(true);
    expect(resolveA2uiLink(to, () => ({ href: "/x" })).ok).toBe(true);
  });

  const REFUSED: [string, unknown][] = [
    ["nothing", {}],
    ["a string", "https://example.com"],
    ["a list", [{ page: "pricing" }]],
    ["two targets", { page: "pricing", external: "https://example.com" }],
    ["an anchor alone", { anchor: "plans" }],
    ["an anchor on an asset", { asset: "ws/a", anchor: "b" }],
    ["a raw href", { href: "https://example.com" }],
    ["a raw href beside a page", { page: "pricing", href: "/x" }],
    ["an event", { page: "pricing", onClick: "alert(1)" }],
    ...[
      "/etc",
      "//evil.example",
      "../up",
      "a/../b",
      "javascript:alert(1)",
      "a#b",
      "a?b",
      "a b",
      "__proto__",
      "",
    ].map((id): [string, unknown] => [`the page ${JSON.stringify(id)}`, { page: id }]),
    ["the asset javascript:", { asset: "javascript:alert(1)" }],
    ["the anchor with a quote", { page: "pricing", anchor: 'x" onclick="y' }],
    ...[
      "http://example.com",
      "HTTPS://example.com",
      "//example.com",
      "https:example.com",
      "https:/example.com",
      "https:///example.com",
      "https:\\\\example.com",
      "https://example.com\\@evil.example",
      "https://user:pass@example.com",
      "https://user@example.com",
      "https://example.com:8443/",
      "https://localhost/",
      "https://10.0.0.1/",
      "https://0x7f.1/",
      "https://[::1]/",
      "https://example.com/a b",
      "https://example.com/a\nb",
      "https://example.com/\u0000",
      " https://example.com",
      "https://example.com ",
      "https://xn--a.example",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      " javascript:alert(1)",
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "javascript://https://example.com/%0aalert(1)",
      "data:text/html,<script>alert(1)</script>",
      "DATA:text/html;base64,PHM+",
      "vbscript:msgbox(1)",
      "blob:https://example.com/1",
      "file:///etc/passwd",
      `https://example.com/${"a".repeat(2048)}`,
      "",
    ].map((url): [string, unknown] => [
      `the address ${JSON.stringify(url).slice(0, 60)}`,
      { external: url },
    ]),
    ...[
      "mailto:a@example.com",
      "a@example.com?bcc=b@example.com",
      "a@example.com&subject=x",
      "a@example.com%0D%0ABcc:b@example.com",
      "a@example.com\r\nBcc: b@example.com",
      "a@example.com\n",
      "a@example.com,b@example.com",
      "a@example.com;b@example.com",
      "a b@example.com",
      "<a@example.com>",
      "a@localhost",
      "example.com",
      "",
    ].map((address): [string, unknown] => [
      `the mail address ${JSON.stringify(address)}`,
      { mailto: address },
    ]),
  ];

  // What is refused in a tree gives no `href` either: a tree may be drawn without validation.
  it.each(REFUSED)("refuses %s, and resolves it to nothing", (_label, to) => {
    const found = problems(page(link(to)));
    expect(found).not.toEqual([]);
    for (const problem of found) expect(problem).toContain(`@${TO}`);
    // JSON Schema has no URL parser, so a host name that only the parser refuses gets through.
    if (!JSON.stringify(to).includes("xn--a.")) expect(accepts(page(link(to)))).toBe(false);
    expect(resolveA2uiLink(to, () => ({ href: "/x" })).ok).toBe(false);
  });

  it("refuses an `href` beside `to`, and every other way around it", () => {
    for (const key of ["href", "target", "rel", "onClick", "className", "style", "download"])
      expect(problems(page(link({ page: "home" }, { [key]: "javascript:alert(1)" })))).toEqual([
        `unknown-prop@root.children[0].props.${key}`,
      ]);
    expect(problems(page({ ...link({ page: "home" }), on: { click: { name: "go" } } }))).toEqual([
      "unknown-event@root.children[0].on.click",
    ]);
  });

  it("says in words what an address needs", () => {
    const { errors } = validateA2uiSurface(page(link({ external: "http://a.example" })), SITE);
    expect(errors).toEqual([
      {
        path: `${TO}.external`,
        node: "root.children[0]",
        code: "invalid-value",
        message:
          'must be a full https:// address, without credentials, a port or spaces; got "http://a.example"',
      },
    ]);
  });

  it("reports a page, an anchor or an asset that does not exist, with its path", () => {
    const context = {
      pages: [
        { id: "home", anchors: [] },
        { id: "pricing", anchors: ["plans"] },
      ],
      assets: { "ws/a": {} },
      currentPage: "home",
    };
    const check = (...to: unknown[]) => problems(page(...to.map((t) => link(t))), { context });
    expect(
      check({ page: "pricing", anchor: "plans" }, { asset: "ws/a" }, { mailto: "a@example.com" }),
    ).toEqual([]);
    expect(check({ page: "nope" })).toEqual([`unknown-page@${TO}.page`]);
    expect(check({ page: "pricing", anchor: "x" })).toEqual([`unknown-anchor@${TO}.anchor`]);
    expect(check({ asset: "ws/b" })).toEqual([`unknown-asset@${TO}.asset`]);
  });
});

describe("the label", () => {
  it.each([
    "",
    " ",
    "\t\n",
    "\u00a0",
    "\u200b",
    "\u00ad\u2060",
    "\ufeff",
    "\u202e",
    "\u3164",
    "\uffa0\u1160",
    "\u2800",
    "\u034f\ufe0f",
    "\u061c\u180e",
  ])("refuses %j, which nobody can see", (label) => {
    const tree = page(link({ page: "home" }, { label }));
    expect(problems(tree)).toEqual(["invalid-value@root.children[0].props.label"]);
    expect(accepts(tree)).toBe(false);
    const { container } = render(<SiteLink to={{ mailto: "a@example.com" }} label={label} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is required", () => {
    expect(problems(page({ type: "SiteLink", props: { to: { page: "home" } } }))).toEqual([
      "missing-prop@root.children[0].props.label",
    ]);
  });
});

describe("what the resolver answers", () => {
  const answer = (href: unknown, to: A2uiLinkTarget = { page: "pricing" }) =>
    resolveA2uiLink(to, () => ({ href }) as { href: string });

  it.each([
    "/pricing",
    "/",
    "pricing.html",
    "../pricing/",
    "?p=2",
    "#plans",
    "https://example.com:8443/pricing",
  ])("%j is used as it is", (href) => {
    expect(answer(href)).toEqual({ ok: true, href, kind: "page" });
  });

  it.each([
    "",
    " ",
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "\u0001javascript:alert(1)",
    "data:text/html,x",
    "http://example.com",
    "mailto:a@example.com",
    "//evil.example",
    "//site.invalid/",
    "/\\evil.example",
    "/\t/evil.example",
    "\\\\evil.example",
    "https:evil.example",
    "https://user:pass@example.com",
    "https://",
    42,
    null,
    undefined,
    { toString: () => "javascript:alert(1)" },
  ])("%j is refused", (href) => {
    expect(answer(href).ok).toBe(false);
  });

  it("gets a copy of the target, and only for a page or an asset", () => {
    const to = Object.freeze({ page: "pricing", anchor: "plans" });
    const resolve = vi.fn<A2uiLinkResolver>(() => ({ href: "/pricing" }));
    expect(resolveA2uiLink(to, resolve)).toMatchObject({ href: "/pricing#site-plans" });
    expect(resolve).toHaveBeenCalledWith(to, "link");
    expect(resolve.mock.calls[0]![0]).not.toBe(to);
    resolveA2uiLink({ external: "https://example.com" }, resolve);
    resolveA2uiLink({ mailto: "a@example.com" }, resolve);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it("keeps a fragment of its own", () => {
    expect(answer("/#/pricing?at=plans", { page: "pricing", anchor: "plans" })).toMatchObject({
      href: "/#/pricing?at=plans",
    });
  });

  it("may throw or know nothing: a reason, no exception", () => {
    const reason = (resolve?: A2uiLinkResolver) => {
      const result = resolveA2uiLink({ page: "x" }, resolve);
      return result.ok ? "" : result.reason;
    };
    expect(reason()).toBe('no "resolveLink" was given to look up the page "x"');
    expect(reason(() => null)).toBe('"resolveLink" does not know the page "x"');
    expect(
      reason(() => {
        throw new Error("offline");
      }),
    ).toBe('"resolveLink" threw for the page "x": offline');
  });
});

describe("rendering", () => {
  const ALL = page(
    link({ page: "pricing", anchor: "plans" }, { variant: "default" }),
    link({ asset: "ws/price-list" }, { label: "Price list" }),
    link({ external: "https://example.com/docs" }, { label: "Docs" }),
    link({ external: "https://example.com/docs" }, { label: "Docs as a button", variant: "ghost" }),
    link({ mailto: "sales@example.com" }, { label: "Write to us", variant: "outline" }),
  );

  it("static HTML has real links, complete without JavaScript", () => {
    const html = renderToStaticMarkup(
      <A2uiSurface surface={ALL} catalog={catalog} resolveLink={resolveLink} />,
    );
    const body = new DOMParser().parseFromString(html, "text/html").body;
    const links = [...body.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/pricing#site-plans",
      "https://cdn.example.com/ws/price-list.pdf",
      "https://example.com/docs",
      "https://example.com/docs",
      "mailto:sales@example.com",
    ]);
    expect(body.querySelector("button, [role='button'], [type]")).toBeNull();
    for (const a of links) expect(a.className).toMatch(/\bfocus-ring\b/);
  });

  it("only an outside link opens a new tab, without a handle on this one, and says so", () => {
    render(<A2uiSurface surface={ALL} catalog={catalog} resolveLink={resolveLink} />);
    for (const label of ["Docs", "Docs as a button"]) {
      const outside = screen.getByRole("link", {
        name: `${label} (external link, opens in a new tab)`,
      });
      expect(outside).toHaveAttribute("target", "_blank");
      expect(outside).toHaveAttribute("rel", "noopener noreferrer");
      expect(outside.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
    for (const name of ["See pricing", "Price list", "Write to us"]) {
      const inside = screen.getByRole("link", { name });
      expect(inside).not.toHaveAttribute("target");
      expect(inside).not.toHaveAttribute("rel");
    }
  });

  it("the words of the marker can be translated", () => {
    render(
      <LocaleProvider
        locale="de"
        messages={{ "ai.siteLink.external": "(externer Link, neuer Tab)" }}
      >
        <SiteLink to={{ external: "https://example.com" }} label="Doku" />
      </LocaleProvider>,
    );
    expect(screen.getByRole("link")).toHaveAccessibleName("Doku (externer Link, neuer Tab)");
  });

  it("keeps its own address, whatever else an unchecked tree spreads on it", () => {
    const loose = { href: "javascript:alert(1)", target: "_top", rel: "opener" };
    render(
      <>
        <SiteLink {...loose} to={{ mailto: "a@example.com" }} label="Text" />
        <SiteLink {...loose} to={{ mailto: "a@example.com" }} label="Button" variant="default" />
        <SiteLink {...loose} to={{ external: "javascript:alert(1)" }} label="Nothing" />
      </>,
    );
    for (const a of screen.getAllByRole("link")) {
      expect(a).toHaveAttribute("href", "mailto:a@example.com");
      expect(a).not.toHaveAttribute("target");
    }
    expect(screen.getByText("Nothing").outerHTML).not.toContain("javascript");
  });

  it("an anchor lands on its element, and the plain id never reaches the document", () => {
    const { container, rerender } = render(
      <A2uiSurface
        surface={page(link({ page: "home", anchor: "root" }, { label: "Jump" }), {
          ...link({ mailto: "a@example.com" }, { label: "Target" }),
          id: "root",
        })}
        catalog={catalog}
        resolveLink={resolveLink}
      />,
    );
    const { hash } = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: "Jump" }).href);
    expect(document.getElementById(hash.slice(1))).toHaveTextContent("Target");
    expect(hash).toBe(`#${a2uiElementId("root")}`);
    expect(document.getElementById("root")).toBeNull();
    expect(container.querySelector("[data-a2ui-id='root']")).toHaveTextContent("Target");
    // A screen of an agent in a chat keeps its ids to itself: two may be on one page.
    rerender(<A2uiSurface surface={{ a2ui: "1", root: { type: "Stack", id: "contact" } }} />);
    expect(container.querySelector("[data-a2ui-id='contact']")).not.toHaveAttribute("id");
  });
});

describe("a target the resolver does not know", () => {
  const broken = () =>
    page(
      link({ page: "pricing" }, { label: "Known" }),
      link({ page: "gone" }, { label: "Gone", variant: "default" }),
    );
  const show = (props: object) => (
    <StrictMode>
      <A2uiSurface surface={broken()} catalog={catalog} resolveLink={resolveLink} {...props} />
    </StrictMode>
  );

  it("is drawn as its text, and reported once with its path", () => {
    const onError = vi.fn();
    const { rerender } = render(show({ onError }));
    // An equal tree and a new handler are no new failure.
    rerender(show({ onError: (errors: unknown) => onError(errors) }));
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("Gone").tagName).toBe("SPAN");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onError.mock.calls).toEqual([
      [
        [
          {
            path: "root.children[1].props.to",
            node: "root.children[1]",
            code: "unresolved-link",
            message: '"resolveLink" does not know the page "gone"',
          },
        ],
      ],
    ]);
  });

  it("is not reported while the page still arrives", () => {
    const onError = vi.fn();
    const { rerender } = render(show({ onError, isStreaming: true }));
    expect(screen.getByText("Gone")).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
    rerender(show({ onError }));
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("becomes a link when the resolver learns about it", () => {
    const { rerender } = render(show({}));
    rerender(show({ resolveLink: () => ({ href: "/found" }) }));
    expect(screen.getByRole("link", { name: "Gone" })).toHaveAttribute("href", "/found");
  });
});

describe("the profile", () => {
  it("gains a block: a minor step, and every stored page stays valid", () => {
    const { SiteLink: _link, ...rest } = SITE;
    const childTypes = SITE.Page!.childTypes!.filter((type) => type !== "SiteLink");
    const before = {
      ...SITE_SAFE_PROFILE,
      components: { ...rest, Page: { ...SITE.Page!, childTypes } },
    };
    const { requiredStep, breaking } = diffA2uiProfiles(before, SITE_SAFE_PROFILE);
    expect({ requiredStep, breaking }).toEqual({ requiredStep: "minor", breaking: false });
  });

  it("lends its target schema to a host's own type, in a list too", () => {
    const own = defineSiteProfile(SITE_SAFE_PROFILE, {
      hostNamespace: "atlas:",
      hostTypes: {
        "atlas:Menu": {
          props: {
            items: {
              type: "array",
              maxItems: 5,
              items: {
                type: "object",
                properties: { to: A2UI_LINK_TARGET_SCHEMA },
                requiredProperties: ["to"],
              },
            },
          },
          parents: ["Page"],
          rendering: "server",
          guidance: { use: "A menu.", avoid: ["One link"] },
        },
      },
    });
    const tree = page({
      type: "atlas:Menu",
      props: { items: [{ to: { page: "home" } }, { to: { page: "gone" } }] },
    });
    const context = { pages: [{ id: "home", anchors: [] }], assets: {} };
    const { errors } = validateA2uiSurface(tree, own.components, { context });
    expect(errors.map((e) => `${e.code}@${e.path}`)).toEqual([
      "unknown-page@root.children[0].props.items[1].to.page",
    ]);

    const onError = vi.fn();
    const Menu = ({ items }: { items: { to: A2uiLinkTarget }[] }) =>
      items.map(({ to }, i) => <SiteLink key={i} to={to} label={`Item ${i}`} />);
    render(
      <A2uiSurface
        surface={tree}
        catalog={createA2uiCatalog(
          {
            ...SITE_SAFE_UI_BINDINGS,
            ...MARKETING_A2UI_BINDINGS,
            AutoChart: () => null,
            "atlas:Menu": Menu,
          },
          own.components,
        )}
        resolveLink={resolveLink}
        onError={onError}
      />,
    );
    expect(onError.mock.calls[0]![0][0].path).toBe("root.children[0].props.items[1].to");
  });
});
