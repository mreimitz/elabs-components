import { CHARTS_A2UI_BINDINGS, CHARTS_A2UI_STATIC_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef } from "react";
import { expect, waitFor } from "storybook/test";

import { A2uiSurface } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiElement, A2uiSurfaceSpec } from "./core/spec";
import picture from "./site-image.fixture.svg?url&no-inline";
import { SITE_BLOCK_FIXTURES, SITE_FRAME_FIXTURE, SITE_PAGE_FIXTURES } from "./site-fixtures";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { sidewaysScroll, SITE_WIDTHS, withLongWords } from "./site-widths";
import { renderSurfaceToHtml } from "./static";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * Every block of the `site-safe` profile and some whole pages, at the widths a site is checked at
 * (#661): 320, 390, 768 and 1280 px. Nothing may scroll sideways, also when each text is one long
 * word, and columns become one on a phone. Once as the editor shows a page, in a box of that width
 * in a wide window, and once as the HTML of `renderSurfaceToHtml` in a document of its own.
 *
 * A new fixture in `site-fixtures.ts` is checked here without another line.
 */
const meta = {
  title: "AI/Site Widths",
  component: A2uiSurface,
  parameters: {
    layout: "fullscreen",
    // Many documents on one canvas: each has its own landmarks, which a real page never repeats.
    a11y: {
      config: {
        rules: [
          { id: "landmark-no-duplicate-banner", enabled: false },
          { id: "landmark-no-duplicate-contentinfo", enabled: false },
          { id: "landmark-no-duplicate-main", enabled: false },
          { id: "landmark-unique", enabled: false },
        ],
      },
    },
  },
  args: { surface: null },
} satisfies Meta<typeof A2uiSurface>;
export default meta;

type Story = StoryObj<typeof meta>;

const SITE = SITE_SAFE_PROFILE.components;
const bindings = { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS };
const editorCatalog = createA2uiCatalog({ ...bindings, ...CHARTS_A2UI_BINDINGS }, SITE);
const staticCatalog = createA2uiCatalog({ ...bindings, ...CHARTS_A2UI_STATIC_BINDINGS }, SITE);
const resolveLink: A2uiLinkResolver = (to, use) => ({
  href: use === "image" ? picture : "page" in to ? `#/${to.page}` : "#/file",
});

interface Case {
  name: string;
  page: A2uiSurfaceSpec;
  frame?: A2uiSurfaceSpec;
}
const isFrame = (tree: A2uiSurfaceSpec) => (tree.root as A2uiElement).type === "SiteFrame";

const CASES = [
  ...Object.entries(SITE_BLOCK_FIXTURES).map(
    ([name, tree]): Case =>
      isFrame(tree)
        ? { name, page: SITE_BLOCK_FIXTURES.RichText!, frame: tree }
        : { name, page: tree },
  ),
  ...Object.entries(SITE_PAGE_FIXTURES).map(
    ([name, page]): Case => ({ name: `Page "${name}"`, page, frame: SITE_FRAME_FIXTURE }),
  ),
].flatMap(({ name, page, frame }): Case[] => [
  { name, page, frame },
  {
    name: `${name}, long words`,
    page: withLongWords(page, SITE),
    frame: frame && withLongWords(frame, SITE),
  },
]);

const nextPicture = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/** Sets the width in turn and checks each one. A fault has to last to fail: see `waitFor` below. */
async function checkWidths(root: ParentNode, setWidth: (width: number) => void) {
  await expect(root.querySelectorAll("[data-case]")).toHaveLength(CASES.length);
  await expect(root.querySelector("[data-slot=a2ui-surface-error]")).toBeNull();
  const ratios = new Map<Element, number>();
  for (const width of Object.values(SITE_WIDTHS)) {
    setWidth(width);
    // The media and container queries are read again with the next picture.
    await nextPicture();
    // A chart measures itself, and draws anew after the box has changed.
    await waitFor(() => checkWidth(root, width, ratios), { timeout: 10_000 });
    for (const image of root.querySelectorAll(PICTURE)) ratios.set(image, ratioOf(image));
  }
  setWidth(SITE_WIDTHS.phone);
}

/** The picture, and not the block around it, which a row of a grid stretches. */
const PICTURE = "[data-slot=site-image] > :first-child";

const ratioOf = (el: Element) => {
  const { width, height } = el.getBoundingClientRect();
  return width / height;
};

function checkWidth(root: ParentNode, width: number, ratios: Map<Element, number>) {
  const phone = width <= SITE_WIDTHS.phone;
  const desktop = width === SITE_WIDTHS.desktop;
  /** What a failure is about: the case, the width and the size of the element. */
  const at = (el: Element) => {
    const box = el.getBoundingClientRect();
    return `${el.closest<HTMLElement>("[data-case]")?.dataset.case} at ${width} px (${box.width} x ${box.height})`;
  };

  for (const chart of root.querySelectorAll("[data-a2ui-type=AutoChart]"))
    expect(chart.querySelector("svg"), at(chart)).not.toBeNull();
  expect(sidewaysScroll(root), `at ${width} px`).toEqual([]);

  for (const selector of [
    "[data-a2ui-type=Grid]",
    "[data-a2ui-type=FeatureGrid]",
    "[data-a2ui-type=StatsBand]",
    "[data-slot=site-footer-columns]",
    "[data-a2ui-type=Hero] > div",
  ]) {
    const counts = [...root.querySelectorAll(selector)].map(
      (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
    );
    expect(counts.length, selector).toBeGreaterThan(0);
    if (phone) expect(Math.max(...counts), `${selector} at ${width} px`).toBe(1);
    if (desktop) expect(Math.max(...counts), `${selector} at ${width} px`).toBeGreaterThan(1);
  }

  for (const media of root.querySelectorAll("[data-a2ui-type=Hero] > div > div + div")) {
    const text = media.previousElementSibling!.getBoundingClientRect();
    const { top } = media.getBoundingClientRect();
    if (phone) expect(top, at(media)).toBeGreaterThanOrEqual(text.bottom);
    if (desktop) expect(top, at(media)).toBeLessThan(text.bottom);
  }

  for (const nav of root.querySelectorAll("[data-slot=site-nav]")) {
    if (!nav.querySelector("[data-slot=site-nav-list]")) continue;
    const shown = (slot: string) =>
      nav.querySelector(`[data-slot=${slot}]`)?.checkVisibility() ?? false;
    expect(shown("site-nav-menu"), `menu of ${at(nav)}`).toBe(width < 768);
    expect(shown("site-nav-list"), `links of ${at(nav)}`).toBe(width >= 768);
  }

  for (const image of root.querySelectorAll(PICTURE)) {
    expect(image.getBoundingClientRect().width, at(image)).toBeGreaterThan(0);
    const ratio = ratioOf(image);
    expect(ratio, `image of ${at(image)}`).toBeCloseTo(ratios.get(image) ?? ratio, 1);
  }
}

/** The editor: boxes of each width in a wide window, as for a phone preview. */
export const Editor: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-8">
      {CASES.map(({ name, page, frame }) => {
        const drawn = (
          <A2uiSurface surface={page} catalog={editorCatalog} resolveLink={resolveLink} />
        );
        return (
          <div key={name} data-case={name} style={{ width: SITE_WIDTHS.phone }}>
            {frame ? (
              <A2uiSurface
                surface={frame}
                catalog={editorCatalog}
                resolveLink={resolveLink}
                page={drawn}
              />
            ) : (
              drawn
            )}
          </div>
        );
      })}
    </div>
  ),
  play: async ({ canvasElement }) => {
    await checkWidths(canvasElement, (width) => {
      for (const box of canvasElement.querySelectorAll<HTMLElement>("[data-case]"))
        box.style.width = `${width}px`;
    });
  },
};

const ROOT_ATTRIBUTES = ["data-theme", "data-density", "data-decoration"];

/** The written HTML in a document of its own, with the stylesheets and the theme of this one. */
function StaticDocument() {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const own = ref.current!.contentDocument!;
    own.head.replaceChildren(
      ...[...document.head.querySelectorAll("style, link[rel=stylesheet]")].map((node) =>
        own.importNode(node, true),
      ),
    );
    own.body.innerHTML = CASES.map(({ name, page, frame }) => {
      const { html, errors } = renderSurfaceToHtml(page, {
        catalog: staticCatalog,
        resolveLink,
        frame,
        site: { title: "Harbourline", lang: "en", noindex: false },
      });
      if (errors.length) throw new Error(`${name}: ${JSON.stringify(errors)}`);
      return `<div data-case="${name.replaceAll('"', "&quot;")}">${html}</div>`;
    }).join("");
    // Links in the document would load Storybook in the frame.
    own.addEventListener("click", (event) => {
      if ((event.target as Element).closest("a")) event.preventDefault();
    });
    const copy = () => {
      for (const name of ROOT_ATTRIBUTES) {
        const value = document.documentElement.getAttribute(name);
        if (value === null) own.documentElement.removeAttribute(name);
        else own.documentElement.setAttribute(name, value);
      }
    };
    copy();
    const observer = new MutationObserver(copy);
    observer.observe(document.documentElement, { attributeFilter: ROOT_ATTRIBUTES });
    return () => observer.disconnect();
  }, []);
  return (
    <iframe
      ref={ref}
      title="The pages as static HTML"
      className="block h-screen border-0"
      style={{ width: SITE_WIDTHS.phone }}
    />
  );
}

/** What `renderSurfaceToHtml` writes, without JavaScript: the collapse is CSS alone. */
export const StaticHtml: Story = {
  render: () => <StaticDocument />,
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector("iframe")!;
    const own = frame.contentDocument!;
    await waitFor(() => {
      expect(own.querySelector("[data-case]")).not.toBeNull();
      for (const link of own.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]"))
        expect(link.sheet).not.toBeNull();
    });
    await checkWidths(own, (width) => {
      frame.style.width = `${width}px`;
    });
    const { scrollWidth, clientWidth } = own.documentElement;
    await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  },
};
