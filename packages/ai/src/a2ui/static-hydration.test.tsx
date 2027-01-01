import { CHARTS_A2UI_STATIC_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { act, render } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { A2uiSurface } from "./a2ui-surface";
import { SITE_SAFE_PROFILE } from "./core-entry";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { inSection, sitePage } from "./site-sections.fixtures";
import { renderSurfaceToHtml } from "./static";
import { STATIC_FRAME, STATIC_PAGE } from "./static.fixtures";
import { createA2uiCatalog } from "./ui-catalog";

/** The written HTML and the page an app draws are one and the same (#644). */
const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, ...CHARTS_A2UI_STATIC_BINDINGS },
  SITE_SAFE_PROFILE.components,
);
const resolveLink: A2uiLinkResolver = (to) => ({
  href: "asset" in to ? `/files/${to.asset}.svg` : `/${to.page}`,
});
const site = { title: "Harbourline", lang: "en", noindex: false };
const app = (
  <A2uiSurface
    surface={STATIC_FRAME as never}
    catalog={catalog}
    resolveLink={resolveLink}
    currentPage="plans"
    page={<A2uiSurface surface={STATIC_PAGE} catalog={catalog} resolveLink={resolveLink} />}
  />
);
afterEach(() => vi.restoreAllMocks());

describe("static HTML and the app", () => {
  it("React takes the HTML over without a warning and without a change", async () => {
    const { html } = renderSurfaceToHtml(STATIC_PAGE, {
      catalog,
      site,
      resolveLink,
      frame: STATIC_FRAME,
      currentPage: "plans",
    });
    const onError = vi.spyOn(console, "error");
    const onRecoverableError = vi.fn();
    const container = document.createElement("div");
    container.innerHTML = html!;
    document.body.append(container);
    const nav = container.querySelector("nav");
    const text = container.textContent;
    const root = await act(async () => hydrateRoot(container, app, { onRecoverableError }));
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(container.querySelector("nav")).toBe(nav);
    expect(container.textContent).toBe(text);
    await act(async () => root.unmount());
    container.remove();
  });

  it("running text is the same in the browser", () => {
    const text =
      "Plain & \\<b>not bold\\</b>, **strong**, *em*.\n\n1. one\n2. [two](page:plans)\n\n- [out](https://example.com/a?b=1&c=2)\n- [mail](mailto:a@example.com)";
    const page = sitePage(
      inSection({ type: "RichText", props: { subset: "site-markdown-1", text } }),
    );
    const { html } = renderSurfaceToHtml(page, { catalog, site, resolveLink });
    const written = document.createElement("div");
    written.innerHTML = html!;
    const { container } = render(
      <A2uiSurface surface={page} catalog={catalog} resolveLink={resolveLink} />,
    );
    const rich = (root: Element) => {
      const element = root.querySelector("[data-slot=rich-text]")!;
      // `renderToString` puts a comment between two texts.
      element.innerHTML = element.innerHTML.replaceAll("<!-- -->", "");
      return element.outerHTML;
    };
    expect(rich(written)).toBe(rich(container));
    expect(rich(written)).toContain("<li");
  });
});
