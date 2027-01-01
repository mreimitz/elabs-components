import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { render, screen } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import { A2uiSurface } from "./a2ui-surface";
import {
  A2UI_RICH_TEXT_SCHEMA,
  A2UI_RICH_TEXT_SUBSET,
  type A2uiLinkResolver,
  type A2uiLinkTarget,
  type A2uiRichTextInline,
  type A2uiSurfaceSpec,
  parseA2uiRichText,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import { RichText } from "./rich-text";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/** The text of a stored page (#642): untrusted, so most of this file tries to get markup in. */
const SITE = SITE_SAFE_PROFILE.components;
const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE,
);
const subset = A2UI_RICH_TEXT_SUBSET;

const page = (...texts: string[]) =>
  ({
    a2ui: "1",
    profile: SITE_SAFE_PROFILE.profile,
    profileVersion: SITE_SAFE_PROFILE.profileVersion,
    root: {
      type: "Page",
      children: texts.map((text) => ({ type: "RichText", props: { subset, text } })),
    },
  }) as unknown as A2uiSurfaceSpec;
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);
const errorsOf = (text: string) => validateA2uiSurface(page(text), SITE).errors;

/** What a browser makes of the drawn text, without the validator in front. */
function draw(text: string) {
  const html = renderToStaticMarkup(<RichText subset={subset} text={text} />);
  return { html, body: new DOMParser().parseFromString(html, "text/html").body };
}
const ALLOWED = new Set(["DIV", "P", "UL", "OL", "LI", "EM", "STRONG", "A", "SPAN", "SVG", "PATH"]);
/** Independent of the parser: only known elements, no handler, and every address is one of four. */
function unsafe(body: HTMLElement): string[] {
  return [...body.querySelectorAll("*")].flatMap((element) => [
    ...(ALLOWED.has(element.tagName.toUpperCase()) ? [] : [element.tagName]),
    ...[...element.attributes]
      .filter(
        ({ name, value }) =>
          /^(on|src|style|xlink)/i.test(name) ||
          (name === "href" && !/^(https:\/\/[a-z]|mailto:[^?&]+$)/.test(value)),
      )
      .map(({ name, value }) => `${name}=${value}`),
  ]);
}

const inline = (text: string): A2uiRichTextInline[] => {
  const { blocks, problems } = parseA2uiRichText(text);
  expect(problems, text).toEqual([]);
  expect(blocks).toHaveLength(1);
  const [block] = blocks;
  return block!.type === "paragraph" ? block!.children : [];
};
const em = (...children: A2uiRichTextInline[]) => ({ type: "em" as const, children });
const strong = (...children: A2uiRichTextInline[]) => ({
  type: "strong" as const,
  children,
});

describe("the subset", () => {
  it.each<[string, unknown[]]>([
    ["plain", ["plain"]],
    ["one\ntwo\r\nthree", ["one two three"]],
    ["an *em* and a _second_", ["an ", em("em"), " and a ", em("second")]],
    ["**bold** and __bold__", [strong("bold"), " and ", strong("bold")]],
    ["***both***", [em(strong("both"))]],
    ["***a* b**", [strong(em("a"), " b")]],
    ["***a** b*", [em(strong("a"), " b")]],
    ["a *b **c** d*", ["a ", em("b ", strong("c"), " d")]],
    ["snake_case_name", ["snake_case_name"]],
    ["2 * 3 * 4, **open, * alone", ["2 * 3 * 4, **open, * alone"]],
    ["a < b, a<3 and R&D &amp; 5 > 4", ["a < b, a<3 and R&D &amp; 5 > 4"]],
    ["\\*plain\\* \\<b> \\[x\\](y) \\`z\\`", ["*plain* <b> [x](y) `z`"]],
    ["see https://example.com", ["see https://example.com"]],
    ["[text][ref] and [x]", ["[text][ref] and [x]"]],
  ])("reads %j", (text, nodes) => {
    expect(inline(text)).toEqual(nodes);
    expect(accepts(page(text))).toBe(true);
    expect(errorsOf(text)).toEqual([]);
  });

  it.each<[string, object]>([
    ["page:pricing", { page: "pricing" }],
    ["page:docs/start#top", { page: "docs/start", anchor: "top" }],
    ["asset:ws/price-list", { asset: "ws/price-list" }],
    ["https://example.com/a?b=1&c#d", { external: "https://example.com/a?b=1&c#d" }],
    ["mailto:sales@example.com", { mailto: "sales@example.com" }],
  ])("a link to %s", (destination, to) => {
    expect(inline(`go **[there](${destination})**`)).toEqual([
      "go ",
      strong({ type: "link", to: to as A2uiLinkTarget, label: "there" }),
    ]);
    expect(accepts(page(`[there](${destination})`))).toBe(true);
  });

  it("lists of one level, and paragraphs", () => {
    expect(parseA2uiRichText("Intro:\n- a\n- *b*\n  more\n\n3. x\n4) y\n\nEnd")).toEqual({
      problems: [],
      blocks: [
        { type: "paragraph", children: ["Intro:"] },
        { type: "list", ordered: false, start: 1, items: [["a"], [em("b"), " more"]] },
        { type: "list", ordered: true, start: 3, items: [["x"], ["y"]] },
        { type: "paragraph", children: ["End"] },
      ],
    });
    // A year at the start of a line is no list.
    expect(inline("It was\n2027. Then")).toEqual(["It was 2027. Then"]);
  });
});

/** Refused by the validator and by the published schema, and drawn as the text it is. */
const HOSTILE: [string, string][] = [
  ["a script", "<script>alert(1)</script>"],
  ["a script in capitals", "<ScRiPt src=//evil.example></sCrIpT>"],
  ["an unclosed script", "a <script"],
  ["an event handler", "<img src=x onerror=alert(1)>"],
  ["an event handler without spaces", "<svg/onload=alert(1)>"],
  ["inline SVG", "<svg><script>alert(1)</script></svg>"],
  ["an iframe", '<iframe srcdoc="<script>alert(1)</script>">'],
  ["a style", "<style>*{display:none}</style>"],
  ["a plain tag", "a <b>bold</b> word"],
  ["a closing tag", "</div></div>"],
  ["a comment", "<!-- x --><b>"],
  ["a declaration", "<!DOCTYPE html>"],
  ["an instruction", "<?xml version='1.0'?>"],
  ["nested, broken tags", "<<script>script>alert(1)<</script>/script>"],
  ["a tag inside emphasis", "*<b onclick=alert(1)>x</b>*"],
  ["a tag as the text of a link", "[<img src=x onerror=alert(1)>](page:home)"],
  ["an autolink", "<https://example.com>"],
  ["a script autolink", "<javascript:alert(1)>"],
  ["an image", "![alt](https://evil.example/pixel.png)"],
  ["an image of an asset", "![alt](asset:ws/logo)"],
  ["an image by reference", "![alt][ref]"],
  ["an image in a link", "[![x](https://evil.example/p.png)](page:home)"],
  ["a link definition", "[ref]: javascript:alert(1)"],
  ["a reference and its definition", "[x][ref]\n\n[ref]: javascript:alert(1)"],
  ["inline code", "`x`"],
  ["a code fence", "```html\n<script>alert(1)</script>\n```"],
  ["a heading", "# Title"],
  ["a heading with a line under it", "Title\n==="],
  ["a quote", "> said"],
  ["a dividing line", "---"],
  ["a list in a list", "- a\n  - b"],
  ...[
    "javascript:alert(1)",
    "JaVaScRiPt:alert`1`",
    "java\nscript:alert",
    "java\tscript:alert",
    "\u0001javascript:alert",
    " javascript:alert",
    "&#106;avascript:alert",
    "&#x6A;avascript&colon;alert",
    "javascript&#58;alert",
    "%6Aavascript:alert",
    "\\javascript:alert",
    "data:text/html,x",
    "data:text/html;base64,PHNjcmlwdD4=",
    "vbscript:x",
    "blob:https://example.com/1",
    "file:///etc/passwd",
    "//evil.example",
    "/path",
    "#anchor",
    "pricing",
    "",
    "http://example.com",
    "HTTPS://example.com",
    "https://user:pass@example.com",
    "https://localhost/",
    "https://example.com:8443/",
    "https://example.com/a b",
    "https://example.com/(a)",
    "https://example.com\\@evil.example",
    "<https://example.com>",
    "<javascript:alert>",
    "page:home 'title'",
    'page:home "title"',
    "page:../up",
    "page:javascript:alert",
    "page:home#",
    "page:home#a b",
    "asset:a#b",
    "mailto:a@example.com?bcc=b@example.com",
    "mailto:a@example.com%0ABcc:b@example.com",
    "MAILTO:a@example.com",
  ].map((to): [string, string] => [`a link to ${JSON.stringify(to)}`, `[x](${to})`]),
];

describe("what an attacker would write", () => {
  it.each(HOSTILE)("%s is refused, and is only text when it is drawn", (_label, text) => {
    const errors = errorsOf(text);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      path: "root.children[0].props.text",
      code: "invalid-value",
      message: expect.stringMatching(/^rich text: /),
    });
    expect(accepts(page(text))).toBe(false);

    const { body } = draw(text);
    expect(unsafe(body)).toEqual([]);
    expect(body.querySelector("a[href]")).toBeNull();
  });

  it("the words of a refused text are still there to read", () => {
    const { html, body } = draw("<img src=x onerror=alert(1)> [x](javascript:alert) `y`");
    expect(body.textContent).toBe("<img src=x onerror=alert(1)> [x](javascript:alert) `y`");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("is stopped before the surface draws anything of the page", () => {
    const { container } = render(
      <A2uiSurface surface={page("Hello", "<b>x</b>")} catalog={catalog} />,
    );
    expect(container.querySelector("[data-slot='rich-text']")).toBeNull();
  });

  it("says in words what to write instead", () => {
    expect(errorsOf("<b>x</b>")[0]!.message).toBe(
      'rich text: HTML and <address> links are not allowed; write \\< for the character "<"',
    );
    expect(errorsOf("[*a*](page:x)")[0]!.message).toMatch(/put emphasis around the link/);
  });

  it.each(["", " \n\t", "\u200b", "\u3164", "- \u200b"])(
    "%j shows nothing, so it is refused",
    (text) => {
      expect(errorsOf(text)[0]!.message).toContain("needs text a reader can see");
      expect(accepts(page(text))).toBe(text.startsWith("-"));
    },
  );
});

describe("the validator, the published schema and the drawing agree", () => {
  const PARTS =
    "a|b c| |\n|\n\n|\r|*|**|***|_|__|[|]|(|)|](|[x](page:home)|[y](https://example.com)|](page:a)|](javascript:x)|<|<b>|</|<!--|>|!|![|`|\\|\\\\|#|# |- |1. |  - |\t|---|===|[r]: |&lt;|\u200b|\u0000|https://x.example|page:|é|🙂|\ud800".split(
      "|",
    );
  const pattern = new RegExp(A2UI_RICH_TEXT_SCHEMA.pattern!, "u");
  const LABEL_OR_TEXT = /text of a link is plain|needs text/;

  it("on 20,000 random texts", () => {
    let state = 7;
    const next = (n: number) => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return Math.floor((state / 0x80000000) * n);
    };
    const seen = { taken: 0, refused: 0 };
    for (let run = 0; run < 20_000; run++) {
      const text = Array.from({ length: 1 + next(9) }, () => PARTS[next(PARTS.length)]!).join("");
      const { problems } = parseA2uiRichText(text);
      const shown = JSON.stringify(text);
      // Never looser than the schema, and stricter only in the documented cases.
      if (!pattern.test(text)) expect(problems, shown).not.toEqual([]);
      else for (const problem of problems) expect(problem, shown).toMatch(LABEL_OR_TEXT);
      seen[problems.length ? "refused" : "taken"]++;
      if (run % 10 === 0) expect(unsafe(draw(text).body), shown).toEqual([]);
    }
    expect(seen.taken).toBeGreaterThan(1000);
    expect(seen.refused).toBeGreaterThan(1000);
  });
});

describe("very long and very deep text", () => {
  const REPEATED = [
    "a ",
    "*",
    "* ",
    "*a ",
    "**a ",
    "*a **b ",
    "_a*b",
    "***a",
    "[",
    "[a",
    "[a](",
    "](",
    "[a](page:x)",
    "[a](page:x ",
    "[*a](page:x)",
    "[a](https://example.com/",
    "![a](",
    "<",
    "<b ",
    "<b>",
    "`",
    "\\",
    "\\[",
    "- a\n",
    "  - a\n",
    "\n",
    " ",
    "\t\n",
    "#",
    "---",
    "--- ",
    "[a\n",
  ];

  // Ten times the text may take about ten times as long; quadratic would be a hundred.
  it.each(REPEATED)("%j repeated takes linear time", (part) => {
    const time = (size: number) => {
      const text = part.repeat(Math.ceil(size / part.length));
      const from = performance.now();
      parseA2uiRichText(text);
      return performance.now() - from;
    };
    time(20_000);
    const small = Math.min(time(40_000), time(40_000), time(40_000));
    const large = Math.min(time(400_000), time(400_000));
    expect(large).toBeLessThan(Math.max(small * 40, 400));
  });

  it("a text over the limit is refused, and the pattern takes one that is just within it", () => {
    for (const part of REPEATED) {
      const text = part.repeat(2500).slice(0, 4999);
      const from = performance.now();
      accepts(page(`x${text}`));
      expect(performance.now() - from, part).toBeLessThan(500);
    }
    expect(errorsOf("a".repeat(5001)).map((e) => e.message)).toEqual([
      "at most 5000 characters; got 5001",
    ]);
  });

  it("nesting stays bounded, so drawing it cannot run out of stack", () => {
    const { body } = draw("*a **b ".repeat(20_000) + "c** d* ".repeat(20_000));
    expect(unsafe(body)).toEqual([]);
    expect(body.querySelector("em em em, strong strong strong")).toBeNull();
    expect(draw("- a\n".repeat(20_000)).html).toMatch(/<\/li><\/ul><\/div>$/);
  });
});

describe("drawing", () => {
  const ROUTES: Record<string, string> = { pricing: "/pricing" };
  const resolveLink: A2uiLinkResolver = (to) => {
    const href = "page" in to ? ROUTES[to.page] : `/files/${to.asset}`;
    return href === undefined ? null : { href };
  };
  const TEXT =
    "Plans start **free**. See [pricing](page:pricing#plans).\n\n- [List](asset:ws/list)\n- [Docs](https://example.com/docs)\n\n2. [Mail](mailto:a@example.com)";

  it("static HTML is complete: real elements, and links with the host's addresses", () => {
    const html = renderToStaticMarkup(
      <A2uiSurface surface={page(TEXT)} catalog={catalog} resolveLink={resolveLink} />,
    );
    const body = new DOMParser().parseFromString(html, "text/html").body;
    expect([...body.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      "/pricing#site-plans",
      "/files/ws/list",
      "https://example.com/docs",
      "mailto:a@example.com",
    ]);
    expect(body.querySelector("strong")!.textContent).toBe("free");
    expect(body.querySelectorAll("ul > li")).toHaveLength(2);
    expect(body.querySelector("ol")!.getAttribute("start")).toBe("2");
  });

  it("a link without an address is its text, and is reported once with the path", () => {
    const onError = vi.fn();
    const surface = page("fine", "To [nowhere](page:gone).");
    const show = () => (
      <A2uiSurface
        surface={surface}
        catalog={catalog}
        resolveLink={resolveLink}
        onError={(errors) => onError(errors)}
      />
    );
    const { rerender } = render(show());
    rerender(show());
    expect(screen.getByText("nowhere").tagName).toBe("SPAN");
    expect(onError.mock.calls).toEqual([
      [
        [
          {
            path: "root.children[1].props.text",
            node: "root.children[1]",
            code: "unresolved-link",
            message: '"resolveLink" does not know the page "gone"',
          },
        ],
      ],
    ]);
  });

  it("the address a resolver gives is checked here too", () => {
    render(
      <A2uiSurface
        surface={page("[x](page:pricing)")}
        catalog={catalog}
        resolveLink={() => ({ href: "javascript:alert(1)" })}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("the validator's `context` looks up what the links name", () => {
    const context = {
      pages: [{ id: "pricing", anchors: ["plans"] }],
      assets: { "ws/list": {} },
    };
    const codes = (text: string) =>
      validateA2uiSurface(page(text), SITE, { context }).errors.map((e) => `${e.code}@${e.path}`);
    const at = "root.children[0].props.text";
    expect(codes(TEXT)).toEqual([]);
    expect(codes("[a](page:gone)")).toEqual([`unknown-page@${at}`]);
    expect(codes("- *[a](page:pricing#gone)*")).toEqual([`unknown-anchor@${at}`]);
    expect(codes("[a](asset:gone)")).toEqual([`unknown-asset@${at}`]);
  });
});
