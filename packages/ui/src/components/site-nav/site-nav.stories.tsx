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
    const group = canvas.getByRole("button", { name: "Resources" });
    await userEvent.click(group);
    const link = await canvas.findByRole("link", { name: "Documentation" });
    await waitFor(() => expect(link).toBeVisible());
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: "Customers" })).not.toHaveAttribute(
      "aria-current",
    );
    link.focus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(group).toHaveAttribute("aria-expanded", "false"));
    await expect(group).toHaveFocus();
  },
};

/** In a narrow bar the links move into the menu. Enter opens it, Escape closes it. */
export const Menu: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("link", { name: "Pricing" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "Start free" })).toBeVisible();

    const trigger = canvas.getByRole("button", { name: "Open the menu" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const menu = await within(document.body).findByRole("dialog", { name: "Harbourline" });
    const inMenu = within(menu);
    await waitFor(() => expect(inMenu.getByRole("link", { name: "Pricing" })).toBeVisible());
    await expect(inMenu.getByRole("link", { name: "Pricing" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(inMenu.getByRole("list", { name: "Resources" })).toBeVisible();
    await expect(inMenu.getByRole("link", { name: "Sign in" })).toBeVisible();
    await userEvent.tab();
    await expect(menu).toContainElement(document.activeElement as HTMLElement);

    // One press of Escape is enough (#493), and focus is back where it was.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull(), {
      timeout: 5000, // The sheet slides out first.
    });
    await waitFor(() => expect(trigger).toHaveFocus());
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
    await expect(canvas.getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Harbourline",
      "Product",
    ]);
    await expect(canvas.getByText("Spring offer")).toBeVisible();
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
