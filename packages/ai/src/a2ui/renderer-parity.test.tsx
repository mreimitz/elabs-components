import {
  CHARTS_A2UI_BINDINGS,
  CHARTS_A2UI_STATIC_BINDINGS,
  StaticChartPreviewProvider,
} from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { render } from "@testing-library/react";
import { type ComponentType, createElement } from "react";
import { beforeAll, describe, expect, it } from "vitest";

import { A2uiSurface } from "./a2ui-surface";
import { SITE_SAFE_PROFILE } from "./core-entry";
import type { A2uiLinkResolver } from "./core/link";
import type { A2uiSurfaceSpec } from "./core/spec";
import { isA2uiElement } from "./core/validate";
import { SITE_BLOCK_FIXTURES, SITE_FRAME_FIXTURE, SITE_PAGE_FIXTURES } from "./site-fixtures";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { renderSurfaceToHtml } from "./static";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * What an author approves in the editor is what gets published (#660): every block and every
 * fixture page has the same structure and text from `A2uiSurface`, mounted in a browser, as from
 * `renderSurfaceToHtml`. A new block needs one entry in `site-fixtures.ts`.
 */
interface Difference {
  /** The elements that differ, in the output of one of the two renderers. */
  in: "editor" | "published";
  selector: string;
  reason: string;
  /** Takes the difference away. `width` is the one the editor's charts are drawn at. */
  settle: (element: Element, width: number) => void;
}

/** The widths of `StaticAutoChart`, in its order. */
const WIDTHS = [288, 344, 512, 800];

/** Every intended difference. Anything else that differs fails. */
const INTENDED: Record<string, Difference> = {
  "image preload": {
    in: "published",
    selector: 'link[rel="preload"][as="image"]',
    reason: "React's HTML writer asks for the images early. It shows nothing.",
    settle: (link) => link.remove(),
  },
  "chart widths": {
    in: "published",
    selector: '[data-slot="static-auto-chart"]',
    reason:
      "Without a script a chart cannot measure its box, so it is written at four widths and CSS shows the one that fits. The drawing of the editor's width must be the editor's chart.",
    settle: (box, width) => {
      const chart = box.children[WIDTHS.indexOf(width)]!.firstElementChild!.firstElementChild!;
      for (const name of ["id", "data-a2ui-type"]) {
        const value = box.getAttribute(name);
        if (value !== null) chart.setAttribute(name, value);
      }
      box.replaceWith(chart);
    },
  },
  "chart axis labels": {
    in: "published",
    selector: '[data-a2ui-type="AutoChart"] div + span[role="status"]',
    reason:
      "A mounted chart puts the labels of its axes after the drawing through a portal, which HTML does not have. They are written before the chart's empty live region instead, and CSS puts them in the same place.",
    settle: (region) => {
      const box = region.parentElement!;
      while (region.previousElementSibling !== box.firstElementChild)
        box.after(region.previousElementSibling!);
    },
  },
  "chart pointer and keyboard": {
    in: "editor",
    selector: '[data-a2ui-type="AutoChart"] [data-chart-export="exclude"]',
    reason:
      "The layers of the tooltip and of the buttons that copy a value, added once the chart is mounted. Nothing answers them without a script, and the chart leaves them out of a picture of itself as well.",
    settle: (layer) => layer.remove(),
  },
};

/** What an element is, says and leads to, and how large a chart is drawn. Not classes, styles or state. */
const ATTRIBUTES =
  "data-slot data-a2ui-type role id href src alt lang aria-level aria-label aria-current aria-hidden width height".split(
    " ",
  );
/** What `useId` makes, which is another one in each render. */
const GENERATED_ID = /_[rR]_\w*?_/g;

/** The elements with what they are and name, and the text, one per line and in order. */
function outline(root: Element, depth = 0): string[] {
  return [...root.childNodes].flatMap((node) => {
    const indent = "  ".repeat(depth);
    if (node instanceof Text) return [indent + JSON.stringify(node.data)];
    if (!(node instanceof Element)) return [];
    const attributes = ATTRIBUTES.flatMap((name) => {
      const value = node.getAttribute(name);
      return value === null ? [] : [` ${name}="${value.replace(GENERATED_ID, "_")}"`];
    });
    return [`${indent}<${node.localName}${attributes.join("")}>`, ...outline(node, depth + 1)];
  });
}

function normalise(drawn: Element, from: Difference["in"], width: number): string[] {
  const root = drawn.cloneNode(true) as Element;
  for (const wrapper of root.querySelectorAll('[data-slot="a2ui-surface"]'))
    wrapper.replaceWith(...wrapper.childNodes);
  for (const { selector, settle, ...difference } of Object.values(INTENDED))
    if (difference.in === from)
      for (const element of root.querySelectorAll(selector)) settle(element, width);
  // React mounts each part of a text as a node of its own.
  root.normalize();
  return outline(root);
}

type Bindings = Parameters<typeof createA2uiCatalog>[0];
const BINDINGS: Bindings = { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS };
const toCatalog = (bindings: Bindings) =>
  createA2uiCatalog({ ...BINDINGS, ...bindings }, SITE_SAFE_PROFILE.components);
const EDITOR = toCatalog(CHARTS_A2UI_BINDINGS);
const PUBLISHED = toCatalog(CHARTS_A2UI_STATIC_BINDINGS);
const resolveLink: A2uiLinkResolver = (to) => ({
  href: "asset" in to ? `/files/${to.asset}.svg` : `/${to.page}`,
});

const isFrame = ({ root }: A2uiSurfaceSpec) => isA2uiElement(root) && root.type === "SiteFrame";
/** A tree of a frame goes around a page, and a whole page into the frame. */
const together = (tree: A2uiSurfaceSpec) =>
  isFrame(tree)
    ? { page: SITE_BLOCK_FIXTURES.Text!, frame: tree }
    : Object.values(SITE_PAGE_FIXTURES).includes(tree)
      ? { page: tree, frame: SITE_FRAME_FIXTURE }
      : { page: tree, frame: undefined };

function editor(tree: A2uiSurfaceSpec, width = 512) {
  const { page, frame } = together(tree);
  const common = { catalog: EDITOR, resolveLink };
  const content = <A2uiSurface {...common} surface={page} />;
  const { container } = render(
    // jsdom lays nothing out, so the charts are told the width their box would have.
    <StaticChartPreviewProvider width={width}>
      {frame ? (
        <A2uiSurface {...common} surface={frame} currentPage="plans" page={content} />
      ) : (
        content
      )}
    </StaticChartPreviewProvider>,
  );
  return container;
}

function published(tree: A2uiSurfaceSpec, catalog = PUBLISHED) {
  const result = renderSurfaceToHtml(together(tree).page, {
    frame: together(tree).frame,
    catalog,
    resolveLink,
    currentPage: "plans",
    site: { title: "Harbourline", lang: "en", noindex: false },
  });
  expect(result.errors).toEqual([]);
  const container = document.createElement("div");
  // `renderToString` puts a comment between two texts.
  container.innerHTML = result.html!.replaceAll("<!-- -->", "");
  return container;
}

// jsdom cannot measure a path.
beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, "getTotalLength", {
    configurable: true,
    value: () => 100,
  });
});

const BLOCKS = Object.keys(SITE_SAFE_PROFILE.components);
const FIXTURES = { ...SITE_BLOCK_FIXTURES, ...SITE_PAGE_FIXTURES };
const withoutFixture = (blocks: string[]) => blocks.filter((type) => !SITE_BLOCK_FIXTURES[type]);

const expectParity = (tree: A2uiSurfaceSpec, html = published(tree), width = 512) =>
  expect(normalise(html, "published", width)).toEqual(
    normalise(editor(tree, width), "editor", width),
  );

describe("the published page is the page of the editor", () => {
  it("there is a fixture for every block of the profile, and for no other", () => {
    expect(withoutFixture(BLOCKS)).toEqual([]);
    expect(Object.keys(SITE_BLOCK_FIXTURES).sort()).toEqual([...BLOCKS].sort());
    expect(withoutFixture([...BLOCKS, "NewBlock"])).toEqual(["NewBlock"]);
  });

  it.each(BLOCKS)("block %s", (type) => {
    const html = published(SITE_BLOCK_FIXTURES[type]!);
    expect(html.querySelector(`[data-a2ui-type="${type}"]`)).not.toBeNull();
    expectParity(SITE_BLOCK_FIXTURES[type]!, html);
  });

  it.each(Object.keys(SITE_PAGE_FIXTURES))("page %s", (name) => {
    expectParity(SITE_PAGE_FIXTURES[name]!);
  });

  it.each(WIDTHS)("charts at %i px", (width) => {
    const tree = SITE_BLOCK_FIXTURES.AutoChart!;
    expectParity(tree, published(tree), width);
  });
});

describe("the list of intended differences", () => {
  it.each(Object.entries(INTENDED))("%s still exists", (_, difference) => {
    const draw = difference.in === "editor" ? editor : published;
    const trees = Object.values(FIXTURES);
    expect(trees.some((tree) => draw(tree).querySelector(difference.selector))).toBe(true);
  });

  it.each<[string, selector: string, change: (element: Element) => void]>([
    [
      "a heading of another level",
      "h3",
      (heading) => {
        const other = document.createElement("h4");
        other.append(...heading.childNodes);
        heading.replaceWith(other);
      },
    ],
    ["a lost block", '[data-a2ui-type="Alert"]', (block) => block.remove()],
    [
      "blocks in another order",
      '[data-a2ui-type="Alert"]',
      (block) => block.parentElement!.prepend(block),
    ],
    ["another word", '[data-a2ui-type="Text"]', (text) => text.append("!")],
    ["another address", '[data-a2ui-type="SiteLink"]', (link) => link.setAttribute("href", "/x")],
    ["a lost alt text", "img", (image) => image.removeAttribute("alt")],
    ["a lost role", '[role="note"]', (note) => note.removeAttribute("role")],
    ["another slot", '[data-slot="rich-text"]', (text) => text.setAttribute("data-slot", "text")],
    ["a lost anchor", "#site-delay-by-month", (chart) => chart.removeAttribute("id")],
    ["a lost axis of a chart", '.\\@lg\\:block [data-slot="y-axis"]', (axis) => axis.remove()],
    ["a lost mark of a chart", ".\\@lg\\:block svg rect", (mark) => mark.remove()],
  ])("%s is not on it, and fails", (_, selector, change) => {
    const tree = [SITE_PAGE_FIXTURES.article!, SITE_PAGE_FIXTURES.report!].find((page) =>
      published(page).querySelector(selector),
    )!;
    const html = published(tree);
    change(html.querySelector(selector)!);
    expect(() => expectParity(tree, html)).toThrow(/deeply equal/);
  });

  it("a block drawn by another component in the published page fails", () => {
    const Other: ComponentType<{ text: string }> = ({ text }) => createElement("p", null, text);
    const catalog = toCatalog({ ...CHARTS_A2UI_STATIC_BINDINGS, Heading: Other });
    const tree = SITE_BLOCK_FIXTURES.Heading!;
    expect(() => expectParity(tree, published(tree, catalog))).toThrow(/deeply equal/);
  });
});
