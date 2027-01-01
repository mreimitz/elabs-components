import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { A2uiSurface, type A2uiSurfaceProps } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiElement, A2uiSurfaceSpec } from "./core/spec";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * The frame of a stored website: one tree with the header and the footer, kept once per site.
 * `A2uiSurface` draws it around a page, which is a tree of its own.
 */
const meta = {
  title: "AI/Site Frame",
  component: A2uiSurface,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof A2uiSurface>;
export default meta;

type Story = StoryObj<Partial<A2uiSurfaceProps>>;

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, ...CHARTS_A2UI_BINDINGS },
  SITE_SAFE_PROFILE.components,
);
const surface = (root: A2uiElement): A2uiSurfaceSpec => ({
  a2ui: "1",
  profile: SITE_SAFE_PROFILE.profile,
  profileVersion: SITE_SAFE_PROFILE.profileVersion,
  root,
});

const toPage = (label: string, page: string) => ({ label, to: { page } });
const HEADER = {
  brand: { name: "Harbourline", to: { page: "home" } },
  items: [
    toPage("Forecasts", "forecasts"),
    toPage("Plans", "plans"),
    {
      label: "Resources",
      items: [
        { label: "Documentation", to: { external: "https://example.com/docs" } },
        toPage("Customers", "customers"),
      ],
    },
  ],
  actions: [toPage("Sign in", "sign-in"), toPage("Start free", "sign-up")],
};
const FOOTER = {
  brand: { name: "Harbourline", tagline: "Arrival times you can plan with." },
  columns: [
    { title: "Product", links: [toPage("Forecasts", "forecasts"), toPage("Plans", "plans")] },
    {
      title: "Company",
      links: [
        toPage("Customers", "customers"),
        { label: "Write to us", to: { mailto: "hello@example.com" } },
      ],
    },
  ],
  legal: [toPage("Privacy", "privacy"), toPage("Terms", "terms")],
  note: "© 2027 Harbourline",
};
const frame = (header: object = {}): A2uiSurfaceSpec =>
  surface({
    type: "SiteFrame",
    props: {
      header: { type: "SiteHeader", props: { ...HEADER, ...header } },
      footer: { type: "SiteFooter", props: FOOTER },
    },
  });

const PAGE = surface({
  type: "Page",
  children: [
    {
      type: "Section",
      props: {
        eyebrow: "Plans",
        title: "Pay for the containers you track",
        description: "Every plan has the hourly forecast. They differ in volume and in history.",
        spacing: "lg",
        actions: {
          type: "SiteLink",
          props: {
            to: { page: "plans", anchor: "compare" },
            label: "Compare the plans",
            variant: "outline",
          },
        },
      },
    },
    {
      type: "Section",
      id: "volume",
      props: { title: "Most customers track under 500 containers", tone: "muted" },
      children: [
        {
          type: "RichText",
          props: {
            subset: "site-markdown-1",
            text: "The **middle plan** covers them. See [what a container counts as](page:plans).",
          },
        },
        {
          type: "AssetFrame",
          props: { caption: "Customers by containers a month", state: "ready" },
          children: [
            {
              type: "AutoChart",
              props: {
                spec: {
                  type: "bar",
                  x: "size",
                  series: [{ key: "customers", label: "Customers" }],
                  data: [
                    { size: "Under 100", customers: 212 },
                    { size: "100 to 500", customers: 148 },
                    { size: "Over 500", customers: 41 },
                  ],
                },
              },
            },
          ],
        },
      ],
    },
    {
      type: "Section",
      id: "compare",
      props: {
        title: "Start with a free month",
        description: "No card needed.",
        tone: "brand",
        actions: {
          type: "SiteLink",
          props: { to: { page: "sign-up" }, label: "Start free", variant: "secondary" },
        },
      },
    },
  ],
});

/** What an app implements: the addresses of its own pages. */
const resolveLink: A2uiLinkResolver = (to) =>
  "page" in to && to.page !== "deleted" ? { href: `#/${to.page}` } : null;

const site = (args: Partial<A2uiSurfaceProps> = {}) => (
  <A2uiSurface
    surface={frame()}
    catalog={catalog}
    resolveLink={resolveLink}
    currentPage="plans"
    page={<A2uiSurface surface={PAGE} catalog={catalog} resolveLink={resolveLink} />}
    {...args}
  />
);

/** The frame and a page, both from stored data. */
export const Default: Story = {
  render: () => site(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("banner")).toBeVisible();
    await expect(canvas.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(canvas.getAllByRole("main")).toHaveLength(1);
    await expect(canvas.getByRole("contentinfo")).toBeVisible();
    await expect(canvas.getAllByRole("link", { name: "Skip to main content" })).toHaveLength(1);
    await expect(canvasElement.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  },
};

/** The same stored frame around two pages: a change of the navigation is a change of both. */
export const TwoPages: Story = {
  render: () => {
    const shared = frame({ items: [...HEADER.items, toPage("Careers", "careers")] });
    return (
      <div className="flex flex-col gap-8">
        {["forecasts", "careers"].map((id) => (
          <div key={id} data-page={id}>
            {site({
              surface: shared,
              currentPage: id,
              page: <p className="p-8 text-body">The page “{id}”.</p>,
            })}
          </div>
        ))}
      </div>
    );
  },
  // Two documents on one canvas: each has its own landmarks, which a real page never repeats.
  parameters: {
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
  play: async ({ canvasElement }) => {
    for (const [id, name] of [
      ["forecasts", "Forecasts"],
      ["careers", "Careers"],
    ]) {
      const drawn = canvasElement.querySelector(`[data-page="${id}"]`)!;
      await expect(drawn.querySelector('a[href="#/careers"]')).not.toBeNull();
      await expect(drawn.querySelector('[aria-current="page"]')).toHaveTextContent(name!);
    }
  },
};

const onError = fn();

/** A page was deleted: its entry is plain text, and the app gets the path of the target. */
export const UnknownTarget: Story = {
  render: () =>
    site({
      onError,
      surface: frame({ items: [toPage("Plans", "plans"), toPage("Spring offer", "deleted")] }),
    }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("link", { name: "Spring offer" })).toBeNull();
    await expect(onError).toHaveBeenCalledWith([
      expect.objectContaining({
        code: "unresolved-link",
        path: "root.props.header.props.items[1].to",
      }),
    ]);
  },
};

/** In a narrow pane the navigation is in the menu. A link in it closes it. */
export const PhoneMenu: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  render: () => site(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Open the menu" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const menu = await within(document.body).findByRole("dialog", { name: "Harbourline" });
    const current = within(menu).getByRole("link", { name: "Plans" });
    await waitFor(() => expect(current).toBeVisible());
    await expect(current).toHaveAttribute("aria-current", "page");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull(), {
      timeout: 5000, // The sheet slides out first.
    });
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
