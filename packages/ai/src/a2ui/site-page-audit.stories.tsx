import { CHARTS_A2UI_STATIC_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type axe from "axe-core";
import axeSource from "axe-core/axe.min.js?raw";
import { expect } from "storybook/test";

import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiElement, A2uiSurfaceSpec } from "./core/spec";
import { openSiteDocument, settled } from "./site-document";
import { SITE_BLOCK_FIXTURES, SITE_FRAME_FIXTURE, SITE_PAGE_FIXTURES } from "./site-fixtures";
import picture from "./site-image.fixture.svg?url&no-inline";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { renderSurfaceToHtml } from "./static";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * axe with the WCAG 2.2 A and AA tags on whole pages (#654): each stored page as the document
 * `renderSurfaceToHtml` writes, in a frame of its own, at a desktop and a phone width. CI runs the
 * stories in light and in dark.
 *
 * The axe of a story is not enough here. It sees the page as a part of Storybook, so not its
 * `<html lang>` and title, and it leaves out the size of targets (2.5.8), which axe has off.
 *
 * A new fixture in `site-fixtures.ts` is checked here without another line.
 */
const meta = {
  title: "Internal/Site Page Audit",
  tags: ["!dev"],
  parameters: { layout: "fullscreen" },
  render: () => <iframe title="A stored page" className="block h-screen border-0" />,
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const WIDTHS = { desktop: 1280, phone: 390 };

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, ...CHARTS_A2UI_STATIC_BINDINGS },
  SITE_SAFE_PROFILE.components,
);

/** The document a host would publish. A fixture that is a frame gets a whole page. */
function toDocument(tree: A2uiSurfaceSpec): string {
  const isFrame = (tree.root as A2uiElement).type === "SiteFrame";
  const { document: html, errors } = renderSurfaceToHtml(
    isFrame ? SITE_PAGE_FIXTURES.landing : tree,
    {
      catalog,
      frame: isFrame ? tree : SITE_FRAME_FIXTURE,
      currentPage: "plans",
      site: { title: "Harbourline", lang: "en", noindex: false },
      resolveLink: (to, use) => ({
        href: use === "image" ? picture : "page" in to ? `#/${to.page}` : "#/file",
      }),
    },
  );
  if (!html || errors.length) throw new Error(JSON.stringify(errors));
  return html;
}

/** axe runs inside the page, so what it says of the document is about the page's own. */
async function audit(page: Document) {
  await settled(page);
  const script = page.createElement("script");
  script.textContent = axeSource;
  page.head.append(script);
  script.remove();
  const own = page.defaultView as unknown as { axe: typeof axe };
  const { violations, passes } = await own.axe.run(page, {
    runOnly: { type: "tag", values: WCAG_22_AA },
  });
  return {
    passed: passes.map(({ id }) => id),
    failed: violations.map(({ id }) => id),
    findings: violations.flatMap(({ id, help, nodes }) =>
      nodes.map(({ target, html }) => `${id} (${help}) at ${target.join(" ")}: ${html}`),
    ),
  };
}

const auditEach = (fixtures: Record<string, A2uiSurfaceSpec>): Story => ({
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("iframe")!;
    const problems: string[] = [];
    for (const [name, tree] of Object.entries(fixtures)) {
      const page = await openSiteDocument(frame, toDocument(tree));
      for (const [width, px] of Object.entries(WIDTHS)) {
        frame.style.width = `${px}px`;
        const { passed, findings } = await audit(page);
        await expect(page.defaultView!.innerWidth).toBe(px);
        problems.push(...findings.map((finding) => `${name}, ${width}: ${finding}`));
        // Something was looked at: the document, its texts and its targets.
        await expect(passed, `${name}, ${width}`).toEqual(
          expect.arrayContaining([
            "document-title",
            "html-has-lang",
            "bypass",
            "color-contrast",
            "target-size",
          ]),
        );
      }
    }
    await expect(problems.join("\n")).toBe("");
  },
});

/** Whole pages, each in the frame of the site. */
export const Pages: Story = auditEach(SITE_PAGE_FIXTURES);

/** Every block of the profile, in every form it can take. */
export const Blocks: Story = {
  ...auditEach(SITE_BLOCK_FIXTURES),
  // For the axe of the story, which looks at the last page: the tree of one block has no `h1`.
  parameters: { a11y: { config: { rules: [{ id: "page-has-heading-one", enabled: false }] } } },
};

/** What a reader opens, by the width it is shown at. Both open without JavaScript. */
const OVERLAYS = {
  desktop: "[data-slot=site-nav-group]",
  phone: "[data-slot=site-nav-menu]",
};
async function openMenu(page: Document, width: keyof typeof OVERLAYS) {
  const menu = page.querySelector(OVERLAYS[width])!;
  await settled(page);
  menu.querySelector("summary")!.click();
  await settled(page);
  await expect(menu.querySelector("a")!.checkVisibility(), `${width}: menu`).toBe(true);
}

/** The phone menu and a group of the bar, open over the page. */
export const OpenMenus: Story = {
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("iframe")!;
    const problems: string[] = [];
    for (const name of ["SiteFrame", "SiteHeader"])
      for (const width of ["desktop", "phone"] as const) {
        const page = await openSiteDocument(frame, toDocument(SITE_BLOCK_FIXTURES[name]!));
        frame.style.width = `${WIDTHS[width]}px`;
        await openMenu(page, width);
        const { findings } = await audit(page);
        problems.push(...findings.map((finding) => `${name}, ${width}: ${finding}`));
      }
    await expect(problems.join("\n")).toBe("");
  },
};

/** One fault each, and the rule that must name it: the audit can fail, and for the right reason. */
const FAULTS: Record<string, (page: Document) => void> = {
  "color-contrast": (page) => {
    page.querySelector<HTMLElement>("main p")!.style.color = "var(--border)";
  },
  "target-size": (page) => {
    page
      .querySelector("main p")!
      .insertAdjacentHTML(
        "afterend",
        `<div style="display:flex"><button aria-label="Up" style="width:12px;height:12px"></button><button aria-label="Down" style="width:12px;height:12px"></button></div>`,
      );
  },
  "image-alt": (page) => page.querySelector("main img")!.removeAttribute("alt"),
  "html-has-lang": (page) => page.documentElement.removeAttribute("lang"),
  "document-title": (page) => page.querySelector("title")!.remove(),
};

export const Faults: Story = {
  parameters: { a11y: { test: "off" } }, // faulty on purpose
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("iframe")!;
    frame.style.width = `${WIDTHS.phone}px`;
    const html = toDocument(SITE_PAGE_FIXTURES.landing!);
    for (const [rule, spoil] of Object.entries(FAULTS)) {
      const page = await openSiteDocument(frame, html);
      spoil(page);
      await expect((await audit(page)).failed).toEqual([rule]);
    }
    // A fault in the phone menu is there for a reader, and for axe, once the menu is open.
    const page = await openSiteDocument(frame, html);
    page.querySelector<HTMLElement>(`${OVERLAYS.phone} a`)!.style.color = "var(--border)";
    await expect((await audit(page)).failed).toEqual([]);
    await openMenu(page, "phone");
    await expect((await audit(page)).failed).toEqual(["color-contrast"]);
  },
};
