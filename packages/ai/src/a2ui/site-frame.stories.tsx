import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { A2uiSurface, type A2uiSurfaceProps } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiElement, A2uiSurfaceSpec } from "./core/spec";
import picture from "./site-image.fixture.svg?url&no-inline";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { STATIC_FRAME, STATIC_PAGE } from "./static.fixtures";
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
  props: { lang: "en", description: "What tracking a container costs." },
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

const resolveWithImages: A2uiLinkResolver = (to, use) =>
  use === "image" ? { href: picture } : resolveLink(to, use);

const site = (args: Partial<A2uiSurfaceProps> = {}) => (
  <A2uiSurface
    surface={frame()}
    catalog={catalog}
    resolveLink={resolveLink}
    currentPage="plans"
    page={
      <A2uiSurface
        surface={{ ...PAGE, title: "Plans and prices" }}
        catalog={catalog}
        resolveLink={resolveLink}
      />
    }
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
    const current = [...canvasElement.querySelectorAll('[aria-current="page"]')];
    await expect(current.filter((link) => link.checkVisibility())).toHaveLength(1);
  },
};

/** A page with every kind of block. `renderSurfaceToHtml` writes this one as a document (#644). */
export const WholePage: Story = {
  render: () =>
    site({
      surface: STATIC_FRAME as never,
      page: <A2uiSurface surface={STATIC_PAGE} catalog={catalog} resolveLink={resolveWithImages} />,
    }),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-a2ui-type="AutoChart"] svg')).toBeVisible(),
    );
    await expect(canvasElement.querySelectorAll("[data-unresolved]")).toHaveLength(0);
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

/** What the keyboard can reach, in the order of the page. */
const stops = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")]
    .filter((el) => el.tabIndex >= 0 && !el.hasAttribute("disabled"))
    .filter((el) => el.checkVisibility({ visibilityProperty: true }));
const ring = (el: Element) => {
  const { outlineStyle, outlineWidth, outlineColor, boxShadow } = getComputedStyle(el);
  return [outlineStyle, outlineWidth, outlineColor, boxShadow].join();
};
const middle = ({ left, top, width, height }: DOMRect) => [left + width / 2, top + height / 2];
/** WCAG 2.5.8: 24 by 24 px, in running text, or a 24 px circle that touches no other target. */
const isLargeEnough = (el: HTMLElement, others: HTMLElement[]) => {
  const box = el.getBoundingClientRect();
  if ((box.width >= 24 && box.height >= 24) || el.closest("p")) return true;
  const [x, y] = middle(box) as [number, number];
  return others.every((other) => {
    if (other === el) return true;
    const o = other.getBoundingClientRect();
    const dx = Math.max(o.left - x, 0, x - o.right);
    const dy = Math.max(o.top - y, 0, y - o.bottom);
    const [ox, oy] = middle(o) as [number, number];
    const small = o.width < 24 || o.height < 24;
    return Math.hypot(dx, dy) >= 12 && (!small || Math.hypot(ox - x, oy - y) >= 24);
  });
};

/**
 * Tab and Shift+Tab reach every link and control, in order. Each shows its focus, lies clear of
 * the sticky header, and is large enough to hit.
 *
 * Without a group: a browser stops at a `<summary>` and skips what is closed, but the Tab key that
 * `userEvent` plays knows neither.
 */
export const Keyboard: Story = {
  render: () =>
    site({
      surface: frame({ items: [...HEADER.items.slice(0, 2), toPage("Customers", "customers")] }),
    }),
  play: async ({ canvasElement }) => {
    // The bars of the chart are stops too, and come last.
    await waitFor(() =>
      expect(
        canvasElement.querySelector("[data-slot=chart-datapoint-layer-target]"),
      ).not.toBeNull(),
    );
    const all = stops(canvasElement);
    const header = canvasElement.querySelector("header")!;
    const plain = new Map(all.map((el) => [el, ring(el)]));
    const check = async (el: HTMLElement) => {
      const name = el.textContent || el.getAttribute("aria-label") || el.tagName;
      await expect(document.activeElement, name).toBe(el);
      await waitFor(() => expect(ring(el), name).not.toBe(plain.get(el)));
      const box = el.getBoundingClientRect();
      await expect(box.bottom, name).toBeLessThanOrEqual(window.innerHeight + 1);
      // The skip link lies over the header on purpose.
      if (!header.contains(el) && el.dataset.slot !== "skip-link")
        await expect(box.top, name).toBeGreaterThanOrEqual(header.getBoundingClientRect().bottom);
      if (el.dataset.slot !== "skip-link")
        await expect(isLargeEnough(el, all.slice(1)), `${name}: size`).toBe(true);
    };
    for (const el of all) {
      await userEvent.tab();
      await check(el);
    }
    for (const el of all.slice(0, -1).reverse()) {
      await userEvent.tab({ shift: true });
      await check(el);
    }
    (document.activeElement as HTMLElement).blur();
    window.scrollTo(0, 0);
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

/** In a narrow pane the navigation is in the menu. */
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
    const menu = canvasElement.querySelector<HTMLElement>("[data-slot=site-nav-menu]")!;
    const trigger = menu.querySelector("summary")!;
    const current = within(menu).getByRole("link", { name: "Plans" });
    await expect(trigger).toHaveAccessibleName("Open the menu");
    await expect(current).not.toBeVisible();
    await userEvent.click(trigger);
    await waitFor(() => expect(current).toBeVisible());
    await expect(current).toHaveAttribute("aria-current", "page");
    for (const el of stops(menu)) {
      const { width, height } = el.getBoundingClientRect();
      await expect(Math.min(width, height), el.textContent ?? "").toBeGreaterThanOrEqual(24);
    }
    await userEvent.keyboard("{Escape}");
    await expect(current).not.toBeVisible();
    await expect(trigger).toHaveFocus();
  },
};

/**
 * A long navigation wraps and makes the sticky header taller. What the keyboard reaches on the way
 * back up is still clear of it (WCAG 2.4.11).
 */
export const LongNavigation: Story = {
  decorators: [
    (Story) => (
      <div className="w-3xl">
        <Story />
      </div>
    ),
  ],
  render: () =>
    site({
      surface: frame({
        items: ["Forecasts", "Plans", "Ports", "Customers", "Careers", "Partners", "Help"].map(
          (label) => toPage(`${label} and more`, label.toLowerCase()),
        ),
      }),
    }),
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector("header")!;
    const main = canvasElement.querySelector("main")!;
    // Two rows at least, or this story shows nothing.
    await expect(header.getBoundingClientRect().height).toBeGreaterThan(80);
    for (const link of main.querySelectorAll("a")) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      link.focus();
      await expect(link, link.textContent!).toHaveFocus();
      await expect(link.getBoundingClientRect().top, link.textContent!).toBeGreaterThanOrEqual(
        header.getBoundingClientRect().bottom,
      );
    }
    (document.activeElement as HTMLElement).blur();
    window.scrollTo(0, 0);
  },
};
