import { CHARTS_A2UI_STATIC_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import {
  checkDrawnColors,
  collectDrawnColors,
  type DrawnColorReport,
  THEME_COLORS,
} from "@elabs-ai/components-tokens/drawn-colors";
import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@elabs-ai/components-ui";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import { SITE_BLOCK_FIXTURES, SITE_FRAME_FIXTURE, SITE_PAGE_FIXTURES } from "./site-fixtures";
import picture from "./site-image.fixture.svg?url&no-inline";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { renderSurfaceToHtml, type RenderSurfaceOptions } from "./static";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * The drawn proof (#648) in a real browser: what `collectDrawnColors` reads from a page, and what
 * `checkDrawnColors` says about it. Every block of a stored website page has to pass in both
 * themes, and each way to paint outside the theme has to fail.
 */
const meta = {
  title: "Internal/Site Drawn Colors",
  tags: ["!dev"],
  parameters: { layout: "fullscreen" },
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const BINDINGS = {
  ...SITE_SAFE_UI_BINDINGS,
  ...MARKETING_A2UI_BINDINGS,
  ...CHARTS_A2UI_STATIC_BINDINGS,
};
const OPTIONS: RenderSurfaceOptions = {
  catalog: createA2uiCatalog(BINDINGS, SITE_SAFE_PROFILE.components),
  resolveLink: (to, use) => ({
    href: use === "image" ? picture : "page" in to ? `#/${to.page}` : "#/file",
  }),
  site: { title: "Harbourline", lang: "en", noindex: false },
  currentPage: "plans",
};
/** The stored trees as the HTML a host would publish, by name. */
const PAGES: Record<string, string> = Object.fromEntries([
  ...Object.entries(SITE_BLOCK_FIXTURES).map(([type, tree]) => {
    const isFrame = (tree.root as { type: string }).type === "SiteFrame";
    const page = isFrame ? SITE_BLOCK_FIXTURES.Text : tree;
    const result = renderSurfaceToHtml(page, isFrame ? { ...OPTIONS, frame: tree } : OPTIONS);
    return [type, result.html];
  }),
  ...Object.entries(SITE_PAGE_FIXTURES).map(([name, tree]) => [
    `page-${name}`,
    renderSurfaceToHtml(tree, { ...OPTIONS, frame: SITE_FRAME_FIXTURE }).html,
  ]),
]);

/** The collector as a host's browser gets it: its source text, without the module around it. */
const collect = new Function(
  `return (${collectDrawnColors.toString()})`,
)() as typeof collectDrawnColors;
const look = (within?: string, colors = THEME_COLORS): DrawnColorReport =>
  checkDrawnColors(collect({ colors, within }));

const EveryBlock: Story = {
  render: () => (
    <>
      {Object.entries(PAGES).map(([name, html]) => (
        // The HTML of `renderSurfaceToHtml`, from the fixtures above.
        <div key={name} data-page={name} dangerouslySetInnerHTML={{ __html: html }} />
      ))}
    </>
  ),
  // Many whole pages on one canvas: each has its own landmarks and ids, which a real page
  // never repeats. Every page is checked by axe on its own in the stories of its blocks.
  parameters: { a11y: { test: "off" } },
  play: async ({ canvasElement }) => {
    await Promise.all([...canvasElement.querySelectorAll("img")].map((img) => img.decode()));
    // A message of `AssetFrame` fades in, and is still at opacity 0 when the story starts.
    const ends = (a: Animation) => Number.isFinite(a.effect?.getComputedTiming().endTime);
    await Promise.all(
      document
        .getAnimations()
        .filter(ends)
        .map((a) => a.finished),
    );
    const problems: string[] = [];
    for (const name of Object.keys(PAGES)) {
      const before = [scrollX, scrollY, canvasElement.innerHTML.length];
      const collected = collect({ colors: THEME_COLORS, within: `[data-page="${name}"]` });
      const report = checkDrawnColors(collected);
      await expect([scrollX, scrollY, canvasElement.innerHTML.length]).toEqual(before);
      // Something was looked at: the theme, the texts, and what is behind them.
      await expect(Object.keys(collected.colors).length).toBeGreaterThan(200);
      await expect(
        collected.drawn.filter((d) => d.kind && d.behind?.length).length,
        name,
      ).toBeGreaterThan(0);
      for (const f of [...report.offTheme, ...report.lowContrast])
        problems.push(`${name}: ${JSON.stringify(f)}`);
      // The only thing nobody can look at on these pages is the pixels of their pictures.
      for (const { selector, reason } of report.notChecked)
        if (reason !== "the pixels of an image")
          problems.push(`${name}: not checked: ${selector}: ${reason}`);
    }
    await expect(problems.join("\n")).toBe("");
  },
};
export const EveryBlockLight: Story = {
  ...EveryBlock,
  parameters: { ...EveryBlock.parameters, themes: { themeOverride: "light" } },
};
export const EveryBlockDark: Story = {
  ...EveryBlock,
  parameters: { ...EveryBlock.parameters, themes: { themeOverride: "dark" } },
};

const RED = "rgb(255, 0, 0)";
const INK = "var(--foreground)";
const GROUND = "var(--background)";
/** A field's name hides the property of the form with the same name. */
const SHADOWS = [
  ..."children childNodes parentElement id localName closest contains matches append".split(" "),
  ..."getAttribute getBoundingClientRect getClientRects querySelector scrollTo".split(" "),
].map((name) => `<input name="${name}" value="2">`);
const textless = (inner: string) =>
  `<button aria-label="Menu"><svg aria-hidden="true" width="16" height="16">${inner}</svg></button>`;
/** HTML that is fine: every way a colour comes from a token. */
const FINE: Record<string, string> = {
  "an opacity step": `<p class="bg-info/10 text-foreground">A</p>`,
  "color-mix() with transparent": `<p style="background:color-mix(in oklab, var(--info) 15%, transparent)">A</p>`,
  "the same in oklch and srgb": `<p style="background:color-mix(in oklch, var(--info) 15%, transparent);border:1px solid color-mix(in srgb, var(--info) 15%, transparent)">A</p>`,
  transparent: `<p style="background:transparent;border:1px solid transparent">A</p>`,
  // elevation-check-ignore -- a shadow the colour check has to read, not one of the library
  currentColor: `<p style="border:1px solid currentColor;box-shadow:0 0 1px currentColor">A</p>`,
  "a gradient of tokens": `<p style="background:linear-gradient(90deg, var(--card), transparent, var(--background))">A</p>`,
  "the shadows of the library": `<p class="bg-card shadow-lg">A</p><p class="shadow-ring-md">B</p>`,
  "a colour no one sees": `<p style="display:none;color:${RED}">A</p><p>B</p>`,
  "a border of no width": `<p style="border:0 solid ${RED}">A</p>`,
  "the label of a series": `<p style="color:color-mix(in oklab, var(--chart-1) 41%, var(--chart-label))" class="bg-card">A</p>`,
  "a control that is off": `<button disabled style="color:var(--border)">A</button>`,
  "a picture behind a ground of its own": `<div style="position:relative;width:200px;height:60px"><img src="${picture}" alt="" style="position:absolute;inset:0;width:200px;height:60px"><p class="bg-card" style="position:relative">A</p></div>`,
  "a line under the text, in a ::after": `<style>.t648{position:relative}.t648::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:${INK}}</style><p class="t648">Tab</p>`,
  "a badge in a ::after": `<style>.t648::after{content:"New";background:${INK};color:${GROUND}}</style><p class="t648">A</p>`,
  "a placed badge in a ::after": `<style>.t648{position:relative;width:200px}.t648::after{content:"New";position:absolute;right:4px;top:2px;background:${INK};color:${GROUND}}</style><p class="t648">A</p>`,
  "a dark part": `<section data-theme="dark" style="background:${GROUND};color:${INK}"><p class="text-muted-foreground">A</p></section>`,
  "a light part": `<section data-theme="light" style="background:${GROUND};color:${INK}"><p class="text-muted-foreground">A</p></section>`,
  "a form whose fields hide its properties": `<form>${SHADOWS.join("")}</form>`,
  "the same in a closed group": `<details name="n"><summary>A</summary><form>${SHADOWS.join("")}</form></details>`,
  "a select": `<select style="color:${INK};background:${GROUND}"><option>A</option></select>`,
  "a line that is cut short": `<div style="display:flex;width:200px"><p class="truncate" style="width:80px">A line that is far too long for its box</p><p style="background:${INK};color:${GROUND};width:120px">B</p></div>`,
  "a faint icon beside its text": `<a href="#a"><svg aria-hidden="true" width="16" height="16"><rect width="16" height="16" fill="var(--border)"/></svg> A</a>`,
};
/** One paint outside the theme each, with the element and the property the report must name. */
const OFF_THEME: [name: string, html: string, selector: string, property: string][] = [
  ["text", `<p style="color:${RED}">A</p>`, "p:nth-of-type(1)", "color"],
  ["a ground", `<p style="background:${RED}">A</p>`, "p:nth-of-type(1)", "background-color"],
  [
    "a mix of two tokens nobody listed",
    `<p style="background:color-mix(in oklab, var(--info) 50%, var(--destructive))">A</p>`,
    "p:nth-of-type(1)",
    "background-color",
  ],
  ["a border", `<p style="border-top:1px solid ${RED}">A</p>`, "p", "border-top-color"],
  [
    "a gradient",
    `<p style="background:linear-gradient(var(--card), ${RED})">A</p>`,
    "p",
    "background-image",
  ],
  // elevation-check-ignore -- a shadow the colour check has to read, not one of the library
  ["a shadow", `<p style="box-shadow:0 0 4px rgba(255, 0, 0, 0.1)">A</p>`, "p", "box-shadow"],
  ["a filter", `<p style="filter:drop-shadow(0 0 4px ${RED})">A</p>`, "p", "filter"],
  [
    "an underline",
    `<p style="text-decoration:underline ${RED}">A</p>`,
    "p",
    "text-decoration-color",
  ],
  [
    "currentColor",
    `<p style="color:${RED}"><b style="border:1px solid currentColor;color:inherit">A</b></p>`,
    "b",
    "border-left-color",
  ],
  [
    "an embedded SVG",
    `<svg width="40" height="40"><path d="M0 0h40v40H0z" fill="${RED}"/></svg>`,
    "path",
    "fill",
  ],
  [
    "a stroke",
    `<svg width="40" height="40"><path d="M0 0h40" stroke="#f00"/></svg>`,
    "path",
    "stroke",
  ],
  [
    "a gradient in an SVG",
    `<svg width="40" height="40"><defs><linearGradient id="g648"><stop stop-color="#f00"/></linearGradient></defs><rect width="40" height="40" fill="url(#g648)"/></svg>`,
    "stop",
    "stop-color",
  ],
  [
    "a ::before",
    `<style>.t648::before{content:"";display:block;height:4px;background:${RED}}</style><p class="t648">A</p>`,
    "p:nth-of-type(1)::before",
    "background-color",
  ],
  [
    "a closed group",
    `<details name="n"><summary>A</summary><p style="color:${RED}">B</p></details>`,
    "p",
    "color",
  ],
  [
    "a select",
    `<select style="color:${RED};background:${GROUND}"><option>A</option></select>`,
    "select",
    "color",
  ],
  [
    "a shadow on a shape in an SVG",
    `<svg width="40" height="40"><rect width="20" height="20" fill="${INK}" style="filter:drop-shadow(0 0 9px ${RED})"/></svg>`,
    "rect",
    "filter",
  ],
  [
    "an SVG filter",
    `<svg width="40" height="40"><filter id="f648"><feFlood flood-color="#f00"/></filter><rect width="20" height="20" fill="${INK}" filter="url(#f648)"/></svg>`,
    "feFlood",
    "flood-color",
  ],
  [
    "a border image",
    `<p style="border:4px solid ${INK};border-image:linear-gradient(${RED}, ${RED}) 1">A</p>`,
    "p",
    "border-image",
  ],
  [
    "a gradient from a hidden SVG",
    `<svg style="display:none"><linearGradient id="h648"><stop stop-color="#f00"/></linearGradient></svg><svg width="40" height="40"><rect width="40" height="40" fill="url(#h648)"/></svg>`,
    "stop",
    "stop-color",
  ],
  [
    "a dark or light part",
    `<section data-theme="dark" style="background:${GROUND}"><p style="color:${RED}">A</p></section>`,
    "p",
    "color",
  ],
  [
    "a form whose field hides its children",
    `<form><p style="color:${RED}">A</p><input name="children" value="2"></form>`,
    "p",
    "color",
  ],
  [
    "a first letter",
    `<style>.t648::first-letter{color:${RED}}</style><p class="t648">Abc</p>`,
    "p:nth-of-type(1)::first-letter",
    "color",
  ],
  [
    "a picture of a list",
    `<ul><li style="list-style-image:linear-gradient(${RED}, ${RED})">A</li></ul>`,
    "li",
    "list-style-image",
  ],
  [
    "a check box",
    `<input type="checkbox" checked style="accent-color:${RED}">`,
    "input",
    "accent-color",
  ],
  ["a link the stylesheet forgot", `<a href="#a" style="all:revert">A</a>`, "a", "color"],
];
/** The pair must be reported, with the ground the eye sees. Colours are tokens in both themes. */
const TOO_FAINT: [name: string, html: string, kind: string][] = [
  ["text in the colour of a border", `<p style="color:var(--border)">A</p>`, "text"],
  ["large text", `<p style="color:var(--border);font-size:30px">A</p>`, "large"],
  [
    "text on a half-clear ground over another one",
    `<div style="background:var(--foreground)"><p style="background:color-mix(in srgb, var(--background) 30%, transparent);color:var(--foreground)">A</p></div>`,
    "text",
  ],
  ["text under `opacity`", `<div style="opacity:0.3"><p>A</p></div>`, "text"],
  [
    "text over a sibling, not an ancestor",
    `<div style="position:relative;height:40px"><div style="position:absolute;inset:0;background:var(--foreground);pointer-events:none"></div><p style="position:relative;color:var(--foreground)">A</p></div>`,
    "text",
  ],
  [
    "a label on a bar of a chart",
    `<svg width="100" height="40"><rect width="100" height="40" fill="var(--foreground)"/><text x="40" y="25" fill="var(--foreground)">A</text></svg>`,
    "text",
  ],
  [
    "text in one corner of a gradient",
    `<p style="background:linear-gradient(90deg, var(--background), var(--foreground))">A</p>`,
    "text",
  ],
  [
    "the icon of a button without text",
    `<button aria-label="Menu"><svg aria-hidden="true" width="16" height="16"><rect width="16" height="16" fill="var(--border)"/></svg></button>`,
    "mark",
  ],
  [
    "the icon of a link whose words are for a screen reader only",
    `<a href="#a"><svg aria-hidden="true" width="16" height="16"><rect width="16" height="16" fill="var(--border)"/></svg><span class="sr-only">Menu</span></a>`,
    "mark",
  ],
  [
    "a select",
    `<select style="color:var(--border);background:${GROUND}"><option>A</option></select>`,
    "text",
  ],
  [
    "an icon with a faint shape",
    textless(`<rect width="16" height="16" fill="${INK}" opacity="0.05"/>`),
    "mark",
  ],
  [
    "an icon with a faint group",
    textless(`<g opacity="0.05"><rect width="16" height="16" fill="${INK}"/></g>`),
    "mark",
  ],
  [
    "a faint ::before",
    `<style>.t648::before{content:"Label";opacity:0.1}</style><p class="t648">A</p>`,
    "text",
  ],
  [
    "a ::before on a ground of its own",
    `<style>.t648::before{content:"Label";background:${INK};color:${INK}}</style><p class="t648">A</p>`,
    "text",
  ],
  [
    "a faint hint in a field",
    `<style>.t648::placeholder{color:${INK};opacity:0.1}</style><input class="t648" placeholder="Name">`,
    "text",
  ],
  [
    "the numbers of a list",
    `<style>.t648::marker{color:var(--border)}</style><ol style="list-style:decimal;padding:0 40px"><li class="t648">A</li></ol>`,
    "text",
  ],
  [
    "letters that are an outline",
    `<svg width="90" height="40"><text y="20" fill="none" stroke="var(--border)">Hi</text></svg>`,
    "text",
  ],
  [
    "a line across two grounds",
    `<div style="position:relative;width:300px"><div style="position:absolute;inset:0 200px 0 0;background:${INK}"></div><p style="position:relative">A single line of text across both grounds</p></div>`,
    "text",
  ],
  [
    "text far down a page",
    `<div style="height:5000px"></div><p style="color:var(--border)">A</p>`,
    "text",
  ],
];
const NOT_CHECKED: [name: string, html: string, reason: string][] = [
  [
    "a picture",
    `<img src="${picture}" alt="Hills" width="60" height="40">`,
    "the pixels of an image",
  ],
  [
    "text over a picture",
    `<div style="position:relative;width:200px;height:60px"><img src="${picture}" alt="" style="position:absolute;inset:0;width:200px;height:60px"><p style="position:relative">A</p></div>`,
    "contrast with the pixels of an image",
  ],
  [
    "a background picture",
    `<p style="background-image:url(&quot;${picture}&quot;)">A</p>`,
    "the pixels of a background image",
  ],
  ["a canvas", `<canvas width="20" height="20"></canvas>`, "the pixels of a canvas"],
  [
    "what fades in later",
    `<section style="opacity:0;color:${RED}">A</section>`,
    "hidden with opacity 0",
  ],
  [
    "a link parked off the screen",
    `<a href="#a" style="position:absolute;left:-9999px;color:var(--border)">Skip</a>`,
    "text that is cut off, or off the screen",
  ],
  [
    "an icon made with a mask",
    `<button aria-label="Menu"><span style="display:block;width:16px;height:16px;background:var(--border);mask-image:linear-gradient(#000, #000)"></span></button>`,
    "a control that shows no words and no picture",
  ],
  [
    "an icon with a gradient",
    textless(
      `<defs><linearGradient id="i648"><stop stop-color="var(--border)"/></linearGradient></defs><rect width="16" height="16" fill="url(#i648)"/>`,
    ),
    "contrast with an icon with a gradient or a pattern",
  ],
  [
    "text under an SVG",
    `<div style="position:relative;width:200px"><p>Text here</p><svg style="position:absolute;inset:0" width="200" height="60"><rect width="200" height="60" fill="${INK}"/></svg></div>`,
    "contrast with something drawn over it",
  ],
  [
    "a ::after that is moved",
    `<style>.t648{position:relative}.t648::after{content:"";position:absolute;inset:0;background:${INK};transform:translateY(90%)}</style><p class="t648">A</p>`,
    "contrast with a ::after whose place is not known",
  ],
  [
    "a shadow that fills the box",
    // elevation-check-ignore -- a shadow the colour check has to read, not one of the library
    `<p style="box-shadow:inset 0 0 0 99px ${INK}">A</p>`,
    "contrast with an inner shadow",
  ],
  ["a check box", `<input type="checkbox">`, "a control the browser draws"],
  ["a file input", `<input type="file">`, "the button of a file input"],
  [
    "an SVG filter",
    `<svg width="40" height="40"><filter id="b648"><feGaussianBlur stdDeviation="2"/></filter><rect width="20" height="20" fill="${INK}" filter="url(#b648)"/></svg>`,
    "an SVG filter",
  ],
  ["a blend mode", `<p style="mix-blend-mode:multiply">A</p>`, "contrast with a blend mode"],
];

const cases: Story = {
  render: () => <div data-case className="bg-background p-4 text-body text-foreground" />,
  parameters: { a11y: { test: "off" } }, // faulty on purpose
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector<HTMLElement>("[data-case]")!;
    const problems: string[] = [];
    const test = (name: string, html: string, judge: (report: DrawnColorReport) => unknown) => {
      host.innerHTML = html;
      const markup = host.innerHTML;
      const report = look("[data-case]");
      if (!judge(report) || host.innerHTML !== markup)
        problems.push(`${name}: ${JSON.stringify(report)}`);
    };
    for (const [name, html] of Object.entries(FINE))
      test(
        name,
        html,
        (r) => r.ok && r.notChecked.every((n) => n.reason === "the pixels of an image"),
      );
    for (const [name, html, selector, property] of OFF_THEME)
      test(name, html, (r) =>
        r.offTheme.some(
          (f) =>
            !r.ok &&
            f.property === property &&
            (f.selector.split(" > ").at(-1) === selector ||
              f.selector.split(" > ").at(-1) === `${selector}:nth-of-type(1)`) &&
            (f.selector.includes("::") || host.contains(document.querySelector(f.selector))),
        ),
      );
    for (const [name, html, kind] of TOO_FAINT)
      test(
        name,
        html,
        (r) =>
          !r.ok &&
          !r.offTheme.length &&
          r.lowContrast.length === 1 &&
          r.lowContrast[0]!.kind === kind,
      );
    for (const [name, html, reason] of NOT_CHECKED)
      test(name, html, (r) => r.ok && r.notChecked.some((n) => n.reason === reason));
    host.innerHTML = "";
    await expect(problems.join("\n")).toBe("");
  },
};
export const CasesLight: Story = {
  ...cases,
  parameters: { ...cases.parameters, themes: { themeOverride: "light" } },
};
export const CasesDark: Story = {
  ...cases,
  parameters: { ...cases.parameters, themes: { themeOverride: "dark" } },
};

/** The open entry of a menu: its mark is a `::before` in one corner, not the ground of its words. */
const activeEntry: Story = {
  render: () => (
    <SidebarProvider>
      <div data-case className="bg-background text-foreground">
        <Sidebar collapsible="none">
          <SidebarContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive>Overview</SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton>Plans</SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
        </Sidebar>
      </div>
    </SidebarProvider>
  ),
  play: async ({ canvasElement }) => {
    const button = canvasElement.querySelector("[data-active=true]")!;
    await expect(getComputedStyle(button, "::before").position).toBe("absolute");
    await expect(look("[data-case]")).toMatchObject({
      ok: true,
      offTheme: [],
      lowContrast: [],
      notChecked: [],
    });
  },
};
export const ActiveEntryLight: Story = {
  ...activeEntry,
  parameters: { themes: { themeOverride: "light" } },
};
export const ActiveEntryDark: Story = {
  ...activeEntry,
  parameters: { themes: { themeOverride: "dark" } },
};

/** When something in the page makes the collector fail, the page is left as it was. */
export const PutsThePageBack: Story = {
  render: () => (
    <div data-case>
      <details name="group">
        <summary>Question</summary>
        <p>Answer</p>
      </details>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const before = [canvasElement.innerHTML, document.adoptedStyleSheets.length];
    const original = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => {
      throw new Error("broken on purpose");
    };
    try {
      await expect(() => look("[data-case]")).toThrow("broken on purpose");
    } finally {
      Range.prototype.getClientRects = original;
    }
    await expect([canvasElement.innerHTML, document.adoptedStyleSheets.length]).toEqual(before);
  },
};

/**
 * A page that passes the validator and the renderer, drawn by a host's block with a colour of its
 * own. Only the drawn proof sees it, and it names the element.
 */
export const Backstop: Story = {
  render: () => {
    const { ok, html } = renderSurfaceToHtml(SITE_BLOCK_FIXTURES.Text, {
      ...OPTIONS,
      catalog: createA2uiCatalog(
        {
          ...BINDINGS,
          Text: ({ text }: { text?: string }) => <p style={{ color: RED }}>{text}</p>,
        },
        SITE_SAFE_PROFILE.components,
      ),
    });
    return <div data-case data-ok={ok} dangerouslySetInnerHTML={{ __html: html! }} />;
  },
  parameters: { a11y: { test: "off" } }, // faulty on purpose
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector<HTMLElement>("[data-case]")!;
    await expect(host.dataset.ok).toBe("true");
    const report = look("[data-case]");
    await expect(report.ok).toBe(false);
    await expect(report.page).toBe(location.href);
    await expect(report.offTheme).toHaveLength(2);
    for (const { selector, property, value } of report.offTheme) {
      await expect([property, value]).toEqual(["color", RED]);
      await expect(document.querySelector(selector)?.tagName).toBe("P");
    }
  },
};

/** The organization's own values are the theme: the page resolves them, and the old ones fail. */
export const OrganizationTokens: Story = {
  render: () => (
    <div data-case className="bg-background p-4 text-foreground">
      <p className="bg-primary text-primary-foreground">Ours</p>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector<HTMLElement>("[data-case]")!;
    const library = collect({ colors: THEME_COLORS, within: "[data-case]" }).colors;
    const style = document.createElement("style");
    style.textContent =
      "html:root{--primary:oklch(0.5 0.2 260);--primary-foreground:oklch(0.99 0 0)}";
    document.head.append(style);
    try {
      const page = collect({ colors: THEME_COLORS, within: "[data-case]" });
      await expect(checkDrawnColors(page)).toMatchObject({ ok: true, offTheme: [] });
      const old = checkDrawnColors(page, { colors: library });
      await expect(old.offTheme.map((f) => f.property)).toContain("background-color");
    } finally {
      style.remove();
    }
    await expect(host).toBeVisible();
  },
};
