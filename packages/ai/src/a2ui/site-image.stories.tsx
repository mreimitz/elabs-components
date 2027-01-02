import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";

import { A2uiSurface } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiSurfaceSpec } from "./core/spec";
// A file with an address of its own: a `data:` address is refused.
import hostile from "./hostile.fixture.svg?url&no-inline";
import landscape from "./site-image.fixture.svg?url&no-inline";
import { SiteImage } from "./site-image";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

const meta = {
  title: "AI/Site Image",
  component: SiteImage,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "The `Image` block of a stored website page. It names an image of the app, never an address, and the app says where the file is with `resolveLink` on `A2uiSurface`. The box has its shape before the image loads, and an SVG cannot run anything.",
      },
    },
  },
  args: { src: { asset: "ws/landscape" }, alt: "Hills under a low sun", aspectRatio: 1.5 },
  render: (props) => <Surface images={[props]} />,
} satisfies Meta<typeof SiteImage>;
export default meta;

type Story = StoryObj<typeof meta>;

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE_SAFE_PROFILE.components,
);
const FILES: Record<string, string> = {
  "ws/landscape": landscape,
  "ws/hostile": hostile,
  "ws/missing-file": "./there-is-no-such-file.png",
};
/** What an app implements: the address of the file behind an asset id. */
const resolveLink: A2uiLinkResolver = (to) => {
  const href = "asset" in to ? FILES[to.asset] : undefined;
  return href === undefined ? null : { href };
};
const onError = fn();

function Surface({ images, framed = false }: { images: object[]; framed?: boolean }) {
  const children = images.map((props) => {
    const image = { type: "Image", props };
    return framed
      ? {
          type: "AssetFrame",
          props: { state: "ready", caption: "The hills", source: "Our archive" },
          children: [image],
        }
      : image;
  });
  const surface = {
    a2ui: "1",
    profile: SITE_SAFE_PROFILE.profile,
    profileVersion: SITE_SAFE_PROFILE.profileVersion,
    root: { type: "Page", children },
  } as unknown as A2uiSurfaceSpec;
  return (
    <div className="mx-auto max-w-xl">
      <A2uiSurface
        surface={surface}
        catalog={catalog}
        resolveLink={resolveLink}
        onError={onError}
      />
    </div>
  );
}
const LANDSCAPE = { src: { asset: "ws/landscape" }, alt: "Hills under a low sun" };
const boxes = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>("[data-slot='site-image']"),
];

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const image = within(canvasElement).getByRole<HTMLImageElement>("img", {
      name: "Hills under a low sun",
    });
    await waitFor(() => expect(image.naturalWidth).toBe(600), { timeout: 10_000 });
    await expect(image.clientWidth / image.clientHeight).toBeCloseTo(1.5, 1);
  },
};

/** `contain` shows the whole image, `cover` fills the box and may cut its edges off. */
export const Fit: Story = {
  render: () => (
    <Surface
      images={[
        { ...LANDSCAPE, aspectRatio: 3, fit: "contain" },
        { ...LANDSCAPE, aspectRatio: 3, fit: "cover" },
      ]}
    />
  ),
};

/** In an `AssetFrame` the image has a caption and a credit. */
export const WithCaption: Story = {
  render: () => <Surface framed images={[{ ...LANDSCAPE, aspectRatio: 1.5 }]} />,
};

/**
 * Left out of what a screen reader says: the image adds nothing to the text.
 */
export const Decorative: Story = {
  render: () => (
    <Surface images={[{ src: LANDSCAPE.src, decorative: true, aspectRatio: 4, fit: "cover" }]} />
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("img")).toBeNull();
    await expect(canvasElement.querySelector("img")).toHaveAttribute("alt", "");
  },
};

/** Its box shrinks with the column and keeps its shape. */
export const Narrow: Story = {
  render: () => (
    <div className="w-64" data-testid="narrow">
      <Surface images={[{ ...LANDSCAPE, aspectRatio: 1.5 }]} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const narrow = within(canvasElement).getByTestId("narrow");
    await expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
    const [box] = boxes(canvasElement);
    await expect(box!.clientWidth / box!.clientHeight).toBeCloseTo(1.5, 1);
  },
};

/**
 * An asset the app does not know, and a file that does not load. Both keep the box and the
 * words. Only the first is an `unresolved-image`: the app gave the second its address.
 */
export const NotThere: Story = {
  render: () => (
    <Surface
      images={[
        { src: { asset: "ws/deleted" }, alt: "Our old office", aspectRatio: 3 },
        { src: { asset: "ws/missing-file" }, alt: "Our new office", aspectRatio: 3 },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector("img")).toBeNull());
    await expect(canvas.getByRole("img", { name: "Our old office" })).toBeVisible();
    await expect(canvas.getByRole("img", { name: "Our new office" })).toBeVisible();
    for (const box of boxes(canvasElement))
      await expect(box.clientWidth / box.clientHeight).toBeCloseTo(3, 1);
    await expect(onError).toHaveBeenCalledWith([
      expect.objectContaining({ code: "unresolved-image", path: "root.children[0].props.src" }),
    ]);
  },
};

/**
 * An SVG that carries scripts, event handlers and references to another server. In an `<img>` the
 * browser runs none of it and asks for none of it.
 */
export const HostileSvg: Story = {
  render: () => (
    <Surface images={[{ src: { asset: "ws/hostile" }, alt: "A teal disc", aspectRatio: 1.5 }]} />
  ),
  play: async ({ canvasElement }) => {
    const image = within(canvasElement).getByRole<HTMLImageElement>("img", { name: "A teal disc" });
    await waitFor(() => expect(image.naturalWidth).toBe(600), { timeout: 10_000 });
    image.click();
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect((window.top as { hostileSvgRan?: string }).hostileSvgRan).toBeUndefined();
    await expect(
      performance.getEntriesByType("resource").filter(({ name }) => name.includes("evil.invalid")),
    ).toEqual([]);
    await expect(canvasElement.querySelector("svg, script, iframe, object")).toBeNull();
  },
};
