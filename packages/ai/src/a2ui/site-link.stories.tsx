import type { Meta, StoryObj } from "@storybook/react-vite";
import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { A2uiSurface } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiSurfaceSpec } from "./core/spec";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { SiteLink } from "./site-link";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * A link of a stored website page. `to` names a page, an asset, an outside address or an e-mail
 * address, never a raw `href`. The app says where its pages and assets are with `resolveLink` on
 * `A2uiSurface`; outside and e-mail addresses need nothing.
 */
const meta = {
  title: "AI/Site Link",
  component: SiteLink,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { to: { external: "https://example.com/docs" }, label: "Read the documentation" },
} satisfies Meta<typeof SiteLink>;
export default meta;

type Story = StoryObj<typeof meta>;

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, ...CHARTS_A2UI_BINDINGS },
  SITE_SAFE_PROFILE.components,
);

const siteLink = (props: object) => ({ type: "SiteLink", props: { ...props } });
const page = (...children: ReturnType<typeof siteLink>[]): A2uiSurfaceSpec => ({
  a2ui: "1",
  profile: SITE_SAFE_PROFILE.profile,
  profileVersion: SITE_SAFE_PROFILE.profileVersion,
  root: { type: "Page", children },
});

/** What an app implements: the addresses of its own pages and assets. */
const ROUTES: Record<string, string> = { home: "/", pricing: "/pricing" };
const resolveLink: A2uiLinkResolver = (to) => {
  const href = "page" in to ? ROUTES[to.page] : `/files/${to.asset}`;
  return href === undefined ? null : { href };
};

export const Default: Story = {};

/** The four kinds of target, as text links. Only an outside address opens a new tab. */
export const Targets: Story = {
  render: () => (
    <A2uiSurface
      catalog={catalog}
      resolveLink={resolveLink}
      surface={page(
        siteLink({ to: { page: "pricing", anchor: "plans" }, label: "Compare the plans" }),
        siteLink({ to: { asset: "ws/price-list" }, label: "Price list 2027" }),
        siteLink({ to: { external: "https://example.com/docs" }, label: "Documentation" }),
        siteLink({ to: { mailto: "sales@example.com" }, label: "Write to sales" }),
      )}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const href = (name: string) => canvas.getByRole("link", { name }).getAttribute("href");
    await expect(href("Compare the plans")).toBe("/pricing#site-plans");
    await expect(href("Price list 2027")).toBe("/files/ws/price-list");
    await expect(href("Write to sales")).toBe("mailto:sales@example.com");
    const outside = canvas.getByRole("link", {
      name: "Documentation (external link, opens in a new tab)",
    });
    await expect(outside).toHaveAttribute("rel", "noopener noreferrer");
    // A column of blocks does not stretch a link, so its focus ring fits the words.
    await expect(outside.offsetWidth).toBeLessThan(260);
  },
};

const VARIANTS = ["default", "secondary", "outline", "ghost", "link"] as const;

/** Every variant, inside the site and outside it. Tab shows the focus ring. */
export const Variants: Story = {
  render: () => (
    <A2uiSurface
      catalog={catalog}
      resolveLink={resolveLink}
      surface={page(
        ...VARIANTS.flatMap((variant) => [
          siteLink({ variant, to: { page: "pricing" }, label: `See pricing (${variant})` }),
          siteLink({
            variant,
            to: { external: "https://example.com" },
            label: `Visit the community (${variant})`,
          }),
        ]),
      )}
    />
  ),
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole("link");
    await expect(links).toHaveLength(VARIANTS.length * 2);
    for (const link of links) {
      await expect(getComputedStyle(link).outlineStyle).toBe("none");
      await userEvent.tab();
      await expect(link).toHaveFocus();
      // The contour of the focus ring: no outline before focus, one while it has focus.
      await waitFor(() => expect(getComputedStyle(link).outlineStyle).toBe("solid"));
    }
  },
};

/** A long label wraps instead of leaving a narrow screen. */
export const LongLabel: Story = {
  render: () => (
    <div className="w-64" data-testid="narrow">
      <A2uiSurface
        catalog={catalog}
        resolveLink={resolveLink}
        surface={page(
          ...(["default", "outline", "link"] as const).map((variant) =>
            siteLink({
              variant,
              to: { external: "https://example.com" },
              label: "Compare every plan, with prices for teams of more than fifty people",
            }),
          ),
        )}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const narrow = within(canvasElement).getByTestId("narrow");
    await expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
  },
};

const onError = fn();

/**
 * The app does not know the page. The reader sees the words, without a link that goes nowhere,
 * and the app gets an `unresolved-link` with the path.
 */
export const UnknownTarget: Story = {
  render: () => (
    <A2uiSurface
      catalog={catalog}
      resolveLink={resolveLink}
      onError={onError}
      surface={page(
        siteLink({ to: { page: "home" }, label: "Back to the start page" }),
        siteLink({ to: { page: "deleted" }, label: "Our spring offer", variant: "default" }),
      )}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("link")).toHaveLength(1);
    await expect(canvas.getByText("Our spring offer")).toBeVisible();
    await expect(onError).toHaveBeenCalledWith([
      expect.objectContaining({ code: "unresolved-link", path: "root.children[1].props.to" }),
    ]);
  },
};
