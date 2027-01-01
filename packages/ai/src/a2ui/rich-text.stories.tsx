import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";

import { A2uiSurface } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiSurfaceSpec } from "./core/spec";
import { RichText } from "./rich-text";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * The running text of a stored website page: paragraphs, emphasis, lists and links, in the small
 * closed subset `site-markdown-1`. It has no HTML and no free address. What is not in the subset
 * is refused before a page is saved, and is plain text if it is drawn anyway.
 */
const meta = {
  title: "AI/Rich Text",
  component: RichText,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    subset: "site-markdown-1",
    text: "Plans start **free**, and you pay for *people*, not for pages.\n\n- No card needed\n- Cancel at any time",
  },
} satisfies Meta<typeof RichText>;
export default meta;

type Story = StoryObj<typeof meta>;

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE_SAFE_PROFILE.components,
);
const page = (text: string): A2uiSurfaceSpec => ({
  a2ui: "1",
  profile: SITE_SAFE_PROFILE.profile,
  profileVersion: SITE_SAFE_PROFILE.profileVersion,
  root: {
    type: "Page",
    children: [{ type: "RichText", props: { subset: "site-markdown-1", text } }],
  },
});
const ROUTES: Record<string, string> = { pricing: "/pricing" };
const resolveLink: A2uiLinkResolver = (to) => {
  const href = "page" in to ? ROUTES[to.page] : `/files/${to.asset}`;
  return href === undefined ? null : { href };
};

export const Default: Story = {};

/** All of it: what the subset has, and the four kinds of link. */
export const Everything: Story = {
  render: () => (
    <A2uiSurface
      catalog={catalog}
      resolveLink={resolveLink}
      surface={page(
        [
          "Every plan has the *same* features, **without exception**. Compare them on the",
          "[pricing page](page:pricing#plans) or read the",
          "[documentation](https://example.com/docs).",
          "",
          "What you need:",
          "",
          "- a browser",
          "- a **work** e-mail address",
          "- the [price list](asset:ws/price-list), if you buy for a team",
          "",
          "Then:",
          "",
          "1. Sign up.",
          "2. Invite your team.",
          "3. [Write to us](mailto:sales@example.com) when something is missing.",
          "",
          "A backslash makes a character plain: 2 \\* 3 \\* 4, and \\<b> is no tag.",
        ].join("\n"),
      )}
    />
  ),
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole("link");
    await expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/pricing#site-plans",
      "https://example.com/docs",
      "/files/ws/price-list",
      "mailto:sales@example.com",
    ]);
    await expect(within(canvasElement).getAllByRole("list")).toHaveLength(2);
    await expect(canvasElement).toHaveTextContent("2 * 3 * 4, and <b> is no tag.");
  },
};

/**
 * What an attacker would store, drawn without the validator in front. All of it is text: no
 * element, no handler and no link comes out of it.
 */
export const HostileText: Story = {
  args: {
    text: [
      "<script>top.richTextRan = 1</script> <img src=x onerror='top.richTextRan = 1'>",
      "",
      "[click](javascript:top.richTextRan=1) [data](data:text/html,x) <https://example.com>",
      "",
      "- <svg/onload=top.richTextRan=1>",
      "- ![pixel](https://evil.invalid/pixel.png)",
    ].join("\n"),
  },
  play: async ({ canvasElement }) => {
    const text = canvasElement.querySelector("[data-slot='rich-text']")!;
    await expect(text.querySelector("a, img, svg, script")).toBeNull();
    await expect(text).toHaveTextContent("<script>top.richTextRan = 1</script>");
    await expect((window.top as { richTextRan?: number }).richTextRan).toBeUndefined();
  },
};

/** A long word or address wraps instead of leaving a narrow screen. */
export const Narrow: Story = {
  render: (args) => (
    <div className="w-64" data-testid="narrow">
      <RichText {...args} />
    </div>
  ),
  args: {
    text: "Donaudampfschifffahrtsgesellschaftskapitänsmütze is one word.\n\n- https://example.com/a/very/long/address/that/has/no/space/in/it\n- [Donaudampfschifffahrtsgesellschaftskapitänsmütze](https://example.com)",
  },
  play: async ({ canvasElement }) => {
    const narrow = within(canvasElement).getByTestId("narrow");
    await expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
  },
};

const onError = fn();

/** The app does not know the page: the reader sees the words, and the app gets a report. */
export const UnknownTarget: Story = {
  render: () => (
    <A2uiSurface
      catalog={catalog}
      resolveLink={resolveLink}
      onError={onError}
      surface={page("Our [spring offer](page:deleted) has ended. See [pricing](page:pricing).")}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("link")).toHaveLength(1);
    await expect(canvas.getByText("spring offer")).toBeVisible();
    await expect(onError).toHaveBeenCalledWith([
      expect.objectContaining({ code: "unresolved-link", path: "root.children[0].props.text" }),
    ]);
  },
};
