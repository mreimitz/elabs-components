import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { NavNotifications } from "./nav-notifications";

const meta = {
  title: "Navigation/NavNotifications",
  component: NavNotifications,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          'A bell button that opens a short list of recent notifications. Placement is the caller\'s decision, not the component\'s: the defaults (`side="right"`, the `my-6` inset) suit a bell sitting in a left-hand nav rail, while a bell at the end of a top bar passes `side="bottom" align="end"` so the menu hangs below its trigger instead of being collision-flipped back across the controls beside it.',
      },
    },
  },
  argTypes: {
    notifications: { control: false, table: { category: "Content" } },
    viewAllLabel: { control: "text", table: { category: "Content" } },
    side: { control: "inline-radio", table: { category: "Placement" } },
    align: { control: "inline-radio", table: { category: "Placement" } },
    className: { control: "text", table: { category: "Styling" } },
  },
} satisfies Meta<typeof NavNotifications>;
export default meta;
type Story = StoryObj<typeof meta>;

const NOTIFICATIONS = [
  { id: "n1", fallback: "OR", text: "Order 4821 is waiting on stock.", time: "10m ago" },
  { id: "n2", fallback: "PY", text: "This week’s payout cleared.", time: "1h ago" },
  { id: "n3", fallback: "CS", text: "Three customers asked about delivery.", time: "2h ago" },
];

/** The rail placement — the shipped defaults, unchanged. */
export const Default: Story = {
  args: { notifications: NOTIFICATIONS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open notifications" }));
    // The menu is portalled to <body>, so it is reached through the document,
    // not the canvas.
    await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeVisible());
    await expect(document.querySelector('[role="menu"]')).toHaveAttribute("data-side", "right");
    // Close it before the story settles. While a Radix menu is open its
    // siblings carry `aria-hidden`, and the trigger inside one of them is
    // still focusable — which axe reports as `aria-hidden-focus` against the
    // ANCESTOR, not against anything this component authored. Leaving the menu
    // open would fail the a11y pass on library behaviour the story is not
    // testing.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
  },
};

/**
 * The top-bar placement: `side="bottom" align="end"` puts the menu under the
 * bell and flush with its outer edge. The caller passes NOTHING else — the
 * rail's 24px vertical inset is derived from `side` inside the component, so a
 * bottom-side menu drops it on its own and there is no inset to cancel here.
 * (`className` styles the bell TRIGGER, not the portalled menu, so a `my-0`
 * override would land on the wrong element anyway.)
 *
 * Asserted on Radix's own resolved `data-side`/`data-align`, which report where
 * the menu ACTUALLY landed after collision handling — a class-name assertion
 * would pass on a menu that flipped back across the controls beside it.
 */
export const TopBarPlacement: Story = {
  args: {
    notifications: NOTIFICATIONS,
    side: "bottom",
    align: "end",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open notifications" }));
    const content = await waitFor(() => {
      const node = document.querySelector('[role="menu"]');
      expect(node).toBeVisible();
      return node;
    });
    await expect(content).toHaveAttribute("data-side", "bottom");
    await expect(content).toHaveAttribute("data-align", "end");
    // Closed for the same reason as `Default` — see the note there.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
  },
};

/**
 * `className` styles the component ROOT — the bell trigger — and merges LAST, so
 * a caller-supplied radius replaces the shipped `rounded-full`.
 */
export const CustomTriggerClass: Story = {
  args: { notifications: NOTIFICATIONS, className: "rounded-md" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Open notifications" });
    // WHERE it landed: on the trigger, not on the portalled menu.
    await expect(trigger).toHaveClass("rounded-md");
    // …and it WON. `cn`'s tailwind-merge drops the losing radius outright, so
    // the shipped `rounded-full` is gone from the class list rather than merely
    // ordered behind it.
    await expect(trigger).not.toHaveClass("rounded-full");
    // Asserted on the painted result too, because a class list says nothing
    // about what the browser resolved. `rounded-full` computes to a huge radius
    // (the pill); the token radius is single-digit px.
    const radius = Number.parseFloat(getComputedStyle(trigger).borderTopLeftRadius);
    await expect(radius).toBeLessThan(100);
  },
};

/** The open list. Ends open, so the axe run after the play checks the entries. */
export const MenuOpen: Story = {
  args: { notifications: NOTIFICATIONS, side: "bottom", align: "end" },
  // The modal menu hides the page behind it from assistive tech but leaves its
  // controls focusable, which axe reports although Radix keeps focus in the menu.
  // Leave out that hidden page only; the open menu is checked in full.
  parameters: { a11y: { context: { exclude: '[data-aria-hidden="true"]' } } },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Open notifications" }),
    );
    const menu = await within(canvasElement.ownerDocument.body).findByRole("menu");
    await waitFor(() => expect(within(menu).getByText(NOTIFICATIONS[0]!.text)).toBeVisible());
  },
};
