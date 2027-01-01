import { CHARTS_A2UI_STATIC_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import {
  checkDrawnColors,
  collectDrawnColors,
  type DrawnColorReport,
  THEME_COLORS,
} from "@elabs-ai/components-tokens/drawn-colors";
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
/** HTML that is fine: every way a colour comes from a token. */
const FINE: Record<string, string> = {
  "an opacity step": `<p class="bg-info/10 text-foreground">A</p>`,
  "color-mix() with transparent": `<p style="background:color-mix(in oklab, var(--info) 15%, transparent)">A</p>`,
  "the same in oklch and srgb": `<p style="background:color-mix(in oklch, var(--info) 15%, transparent);border:1px solid color-mix(in srgb, var(--info) 15%, transparent)">A</p>`,
  transparent: `<p style="background:transparent;border:1px solid transparent">A</p>`,
  currentColor: `<p style="border:1px solid currentColor;box-shadow:0 0 1px currentColor">A</p>`,
  "a gradient of tokens": `<p style="background:linear-gradient(90deg, var(--card), transparent, var(--background))">A</p>`,
  "the shadows of the library": `<p class="bg-card shadow-lg">A</p><p class="shadow-ring-md">B</p>`,
  "a colour no one sees": `<p style="display:none;color:${RED}">A</p><p>B</p>`,
  "a border of no width": `<p style="border:0 solid ${RED}">A</p>`,
  "the label of a series": `<p style="color:color-mix(in oklab, var(--chart-1) 41%, var(--chart-label))" class="bg-card">A</p>`,
  "a control that is off": `<button disabled style="color:var(--border)">A</button>`,
  "a picture behind a ground of its own": `<div style="position:relative;width:200px;height:60px"><img src="${picture}" alt="" style="position:absolute;inset:0;width:200px;height:60px"><p class="bg-card" style="position:relative">A</p></div>`,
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
      test(name, html, (r) => r.notChecked.some((n) => n.reason === reason));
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
