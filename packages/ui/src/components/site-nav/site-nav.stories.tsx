import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { SiteNav, type SiteNavProps } from "./index";

const ARGS: SiteNavProps = {
  brand: { name: "Harbourline", href: "#home" },
  items: [
    { label: "Product", href: "#product" },
    { label: "Pricing", href: "#pricing" },
    {
      label: "Resources",
      items: [
        { label: "Documentation", href: "#docs" },
        { label: "Customers", href: "#customers" },
      ],
    },
  ],
  actions: [
    { label: "Sign in", href: "#sign-in" },
    { label: "Start free", href: "#start" },
  ],
  current: "#pricing",
};

/**
 * A website's navigation. The links are inline where the bar has room and in a menu where it has
 * not; CSS decides, from the width of the bar. Most sites use it through `SiteHeader`.
 */
const meta = {
  title: "Layout/SiteNav",
  component: SiteNav,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: ARGS,
} satisfies Meta<typeof SiteNav>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The current page is in a group: the group carries the bar, its link `aria-current`. */
export const CurrentInGroup: Story = {
  args: { current: "#docs" },
  decorators: [
    (Story) => (
      <div className="min-h-72">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = within(canvasElement.querySelector<HTMLElement>("[data-slot=site-nav-list]")!);
    const group = list.getByText("Resources").closest("summary")!;
    const link = list.getByRole("link", { name: "Documentation" });
    await expect(link).not.toBeVisible();
    await userEvent.click(group);
    await waitFor(() => expect(link).toBeVisible());
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(list.getByRole("link", { name: "Customers" })).not.toHaveAttribute("aria-current");
    link.focus();
    await userEvent.keyboard("{Escape}");
    await expect(link).not.toBeVisible();
    await expect(group).toHaveFocus();
  },
};

/** In a narrow bar the links move into the menu, a native `<details>`. Escape closes it. */
export const Menu: Story = {
  decorators: [
    (Story) => (
      <div className="min-h-96 max-w-sm">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Start free" })).toBeVisible();
    const details = canvasElement.querySelector<HTMLDetailsElement>("[data-slot=site-nav-menu]")!;
    const trigger = details.querySelector("summary")!;
    const menu = within(details);
    const pricing = menu.getByRole("link", { name: "Pricing" });
    await expect(pricing).not.toBeVisible();

    // The browser opens and closes a <details> itself, here as on a page without JavaScript.
    await userEvent.click(trigger);
    await waitFor(() => expect(pricing).toBeVisible());
    await expect(pricing).toHaveAttribute("aria-current", "page");
    await expect(menu.getByRole("list", { name: "Resources" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(details.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    await userEvent.tab();
    await expect(details).toContainElement(document.activeElement as HTMLElement);

    await userEvent.keyboard("{Escape}");
    await expect(pricing).not.toBeVisible();
    await expect(trigger).toHaveFocus();
  },
};

/** A target the app cannot find is plain text, not a link that goes nowhere. */
export const MissingTarget: Story = {
  args: {
    items: [{ label: "Product", href: "#product" }, { label: "Spring offer" }],
    actions: [{ label: "Start free" }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // What is in the closed menu is no part of the page for a reader.
    await expect(
      canvas.getAllByRole("link").flatMap((a) => (a.checkVisibility() ? a.textContent : [])),
    ).toEqual(["Harbourline", "Product"]);
    await expect(
      canvas.getAllByText("Spring offer").filter((label) => label.checkVisibility()),
    ).toHaveLength(1);
  },
};

/** Long names and many entries take a second row. Nothing leaves the bar, at any width. */
export const LongContent: Story = {
  args: {
    brand: { name: "Harbourline Arrival Intelligence for Ocean Freight", href: "#home" },
    items: Array.from({ length: 8 }, (_, i) => ({
      label: `Arrival forecasts${i % 3 ? "" : " and disruption alerts"} for region ${i + 1}`,
      href: `#region-${i + 1}`,
    })),
    actions: [
      { label: "Sign in to your workspace", href: "#sign-in" },
      { label: "Talk to our team about your fleet", href: "#contact" },
    ],
  },
  render: (args) => (
    <div data-testid="box">
      <SiteNav {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId("box");
    for (const width of [320, 375, 768, 1024, 1280]) {
      box.style.width = `${width}px`;
      await waitFor(() =>
        expect(box.scrollWidth, `at ${width}`).toBeLessThanOrEqual(box.clientWidth),
      );
      // Nor does one part lie over the next.
      const edges = ["brand", "list", "actions"]
        .map((part) => box.querySelector(`[data-slot="site-nav-${part}"]`)!.getBoundingClientRect())
        .filter((rect) => rect.width > 0);
      for (const [i, rect] of edges.slice(1).entries())
        await expect(rect.left, `at ${width}`).toBeGreaterThanOrEqual(edges[i]!.right);
    }
    box.style.width = "";
  },
};
