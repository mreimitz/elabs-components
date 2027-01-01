import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { fireEvent, render, screen } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import { A2uiSurface } from "./a2ui-surface";
import {
  type A2uiLinkResolver,
  type A2uiSurfaceSpec,
  resolveA2uiImage,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/** The images of a stored page (#642). */
const SITE = SITE_SAFE_PROFILE.components;
const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE,
);
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);

const image = (props: object = {}) => ({
  type: "Image",
  props: { src: { asset: "ws/team" }, alt: "The team", aspectRatio: 1.5, ...props },
});
const page = (...children: unknown[]) =>
  ({
    a2ui: "1",
    profile: SITE_SAFE_PROFILE.profile,
    profileVersion: SITE_SAFE_PROFILE.profileVersion,
    root: { type: "Page", children },
  }) as unknown as A2uiSurfaceSpec;
const without = (key: string, props: object = {}) => {
  const node = image(props);
  delete (node.props as Record<string, unknown>)[key];
  return node;
};
const problems = (node: unknown, context?: Parameters<typeof validateA2uiSurface>[2]) =>
  validateA2uiSurface(page(node), SITE, context).errors.map((e) => `${e.code}@${e.path}`);
const AT = "root.children[0].props";

describe("the image in a stored tree", () => {
  it.each<[string, unknown]>([
    ["one with an alt", image()],
    ["a decorative one", without("alt", { decorative: true })],
    ["a decorative one with an alt", image({ decorative: true })],
    ["one that says it is not decorative", image({ decorative: false })],
    ["the widest box", image({ aspectRatio: 10, fit: "cover" })],
  ])("accepts %s", (_label, node) => {
    expect(problems(node)).toEqual([]);
    expect(accepts(page(node))).toBe(true);
  });

  it.each<[string, unknown, string]>([
    ["no alt", without("alt"), `missing-prop@${AT}.alt`],
    ["no alt, not decorative", without("alt", { decorative: false }), `missing-prop@${AT}.alt`],
    ["a blank alt", image({ alt: " \u200b" }), `invalid-value@${AT}.alt`],
    ["an empty alt", image({ alt: "" }), `invalid-value@${AT}.alt`],
    ["a long alt", image({ alt: "a".repeat(501) }), `invalid-value@${AT}.alt`],
    ["no source", without("src"), `missing-prop@${AT}.src`],
    ["no ratio", without("aspectRatio"), `missing-prop@${AT}.aspectRatio`],
    ["a ratio of nothing", image({ aspectRatio: 0 }), `invalid-value@${AT}.aspectRatio`],
    ["a very high box", image({ aspectRatio: 0.01 }), `invalid-value@${AT}.aspectRatio`],
    ["a very wide box", image({ aspectRatio: 1000 }), `invalid-value@${AT}.aspectRatio`],
    ["a ratio in words", image({ aspectRatio: "16/9" }), `invalid-value@${AT}.aspectRatio`],
    ["a handler", image({ onError: "alert(1)" }), `unknown-prop@${AT}.onError`],
    ["a set of sources", image({ srcSet: "https://evil.example 2x" }), `unknown-prop@${AT}.srcSet`],
  ])("refuses %s", (_label, node, problem) => {
    expect(problems(node)).toEqual([problem]);
    expect(accepts(page(node))).toBe(false);
  });

  it.each<[string, unknown]>([
    ["an outside address", "https://evil.example/pixel.png"],
    ["a path", "/logo.svg"],
    ["data:", "data:image/svg+xml,<svg onload='alert(1)'/>"],
    ["an outside target", { external: "https://evil.example/pixel.png" }],
    ["a page", { page: "home" }],
    ["an address as the asset", { asset: "https://evil.example/pixel.png" }],
    ["data: as the asset", { asset: "data:image/svg+xml,x" }],
    ["a path as the asset", { asset: "../../secret" }],
    ["an asset and an address", { asset: "ws/a", external: "https://evil.example" }],
    ["a list", [{ asset: "ws/a" }]],
    ["nothing", {}],
  ])("refuses %s as the source, and resolves it to nothing", (_label, src) => {
    const found = problems(image({ src }));
    expect(found).not.toEqual([]);
    for (const problem of found) expect(problem).toContain(`@${AT}.src`);
    expect(accepts(page(image({ src })))).toBe(false);
    const resolve = vi.fn(() => ({ href: "/x" }));
    expect(resolveA2uiImage(src, resolve).ok).toBe(false);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("reports an asset that does not exist", () => {
    const context = { pages: [], assets: { "ws/a": {} } };
    expect(problems(image(), { context })).toEqual([`unknown-asset@${AT}.src.asset`]);
  });

  it("sits in a frame, which has the caption", () => {
    expect(
      problems({
        type: "AssetFrame",
        props: { state: "ready", caption: "Our team" },
        children: [image()],
      }),
    ).toEqual([]);
  });
});

describe("what the resolver answers", () => {
  const answer = (href: unknown) => resolveA2uiImage({ asset: "ws/a" }, () => ({ href }) as never);

  it("is asked for the image, not for a page about it", () => {
    const resolve = vi.fn<A2uiLinkResolver>(() => ({ href: "/a.svg" }));
    expect(resolveA2uiImage({ asset: "ws/a" }, resolve)).toEqual({ ok: true, src: "/a.svg" });
    expect(resolve).toHaveBeenCalledExactlyOnceWith({ asset: "ws/a" }, "image");
  });

  it.each(["/a.svg", "a.png?v=2", "https://cdn.example.com/a.svg"])("%j is used", (href) => {
    expect(answer(href)).toEqual({ ok: true, src: href });
  });

  it.each([
    "data:image/svg+xml,<svg/>",
    "javascript:alert(1)",
    "java\nscript:alert(1)",
    "blob:https://example.com/1",
    "http://example.com/a.png",
    "//evil.example/a.png",
    "https://user:pass@example.com/a.png",
    "",
    null,
    { toString: () => "/a.svg" },
  ])("%j is refused", (href) => {
    expect(answer(href).ok).toBe(false);
  });

  it("may throw", () => {
    const result = resolveA2uiImage({ asset: "ws/a" }, () => {
      throw new Error("offline");
    });
    expect(result).toEqual({
      ok: false,
      reason: '"resolveLink" threw for the image "ws/a": offline',
    });
  });
});

describe("drawing", () => {
  const resolveLink: A2uiLinkResolver = (to) =>
    "asset" in to && to.asset === "ws/team" ? { href: "/team.svg" } : null;
  const html = (node: unknown) =>
    new DOMParser().parseFromString(
      renderToStaticMarkup(
        <A2uiSurface surface={page(node)} catalog={catalog} resolveLink={resolveLink} />,
      ),
      "text/html",
    ).body;

  it("static HTML has an <img> in a box that already has its shape, and nothing over it", () => {
    const body = html(image());
    const img = body.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/team.svg");
    expect(img.getAttribute("alt")).toBe("The team");
    // The ratio is there before a byte of the image is: 1 / 1.5 of the width.
    const box = body.querySelector<HTMLElement>("[data-radix-aspect-ratio-wrapper]")!;
    expect(Number.parseFloat(box.style.paddingBottom)).toBeCloseTo(66.667, 2);
    expect(body.querySelector("[data-slot='image-skeleton'], svg, object, iframe")).toBeNull();
  });

  it("a decorative image has an empty alt, also when the tree gives one", () => {
    expect(
      html(image({ decorative: true }))
        .querySelector("img")!
        .getAttribute("alt"),
    ).toBe("");
  });

  it("an unknown image keeps its box and its words, and is reported once", () => {
    const onError = vi.fn();
    const surface = page(image(), image({ src: { asset: "ws/gone" }, alt: "The office" }));
    const show = () => (
      <A2uiSurface
        surface={surface}
        catalog={catalog}
        resolveLink={resolveLink}
        onError={(errors) => onError(errors)}
      />
    );
    const { container, rerender } = render(show());
    rerender(show());
    expect(screen.getByRole("img", { name: "The office" }).tagName).toBe("SPAN");
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelectorAll("[data-radix-aspect-ratio-wrapper]")).toHaveLength(2);
    expect(onError.mock.calls).toEqual([
      [
        [
          {
            path: "root.children[1].props.src",
            node: "root.children[1]",
            code: "unresolved-image",
            message: '"resolveLink" does not know the image "ws/gone"',
          },
        ],
      ],
    ]);
  });

  it("a file that does not load becomes the same placeholder", () => {
    render(<A2uiSurface surface={page(image())} catalog={catalog} resolveLink={resolveLink} />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByRole("img", { name: "The team" }).tagName).toBe("SPAN");
  });
});
