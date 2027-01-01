import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "./menubar";
const meta = {
  title: "Navigation/Menubar",
  component: Menubar,
  tags: ["autodocs"],
  argTypes: {
    loop: {
      description: "Whether keyboard navigation wraps from the last menu back to the first.",
      control: "boolean",
      table: { category: "Behaviour" },
    },
    dir: {
      description: "Reading direction for the menubar.",
      control: { type: "select" },
      options: ["ltr", "rtl"],
      table: { category: "Behaviour" },
    },
    className: {
      description: "Additional CSS classes applied to the menubar root.",
      control: "text",
      table: { category: "Styling" },
    },
  },
} satisfies Meta<typeof Menubar>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  render: () => (
    <Menubar>
      <MenubarMenu>
        <MenubarTrigger>File</MenubarTrigger>
        <MenubarContent>
          <MenubarItem>
            New <MenubarShortcut>⌘N</MenubarShortcut>
          </MenubarItem>
          <MenubarItem>Open</MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger>Share</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem>Copy link</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          <MenubarItem>Quit</MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  ),
  // Clicks the "File" trigger to open the portalled menubar content and
  // confirms the menu items are visible, presses Escape to close it, then
  // reopens it with its submenu.
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("menuitem", { name: /file/i }));
    const body = within(canvasElement.ownerDocument.body);
    const menu = await body.findByRole("menu");
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: /open/i })).toBeVisible(),
    );
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: /quit/i })).toBeVisible(),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
    // Reopen and stay open, so the axe run after the play checks the menu.
    await userEvent.click(canvas.getByRole("menuitem", { name: /file/i }));
    const reopened = await body.findByRole("menu");
    await waitFor(() => expect(within(reopened).getByText("Quit")).toBeVisible());
    await userEvent.hover(within(reopened).getByText("Share"));
    const copy = await body.findByRole("menuitem", { name: "Copy link" }, { timeout: 8000 });
    await waitFor(() => expect(copy).toBeVisible());
    // Inside the parent menu's box the submenu would be clipped away.
    await expect(copy.closest('[data-slot="menubar-content"]')).toBeNull();
  },
};

/**
 * Locks WCAG 1.4.11 keyboard-focus contrast (#308): a menu item's
 * `focus:bg-accent` fill alone is not a visible indicator (~1.17–1.40:1
 * against `--popover`). Moving focus with the keyboard must additionally
 * paint a compound ring (`focus-ring-inset`): a real `boxShadow` layer, or a
 * non-zero, non-`none` `outline`.
 */
export const KeyboardFocusIndicator: Story = {
  name: "Keyboard focus",
  render: Default.render,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("menuitem", { name: /file/i }));
    const body = within(canvasElement.ownerDocument.body);
    await body.findByRole("menu");
    await userEvent.keyboard("{ArrowDown}");
    const focused = canvasElement.ownerDocument.activeElement as HTMLElement;
    await expect(focused).toHaveAttribute("role", "menuitem");
    const style = getComputedStyle(focused);
    const hasRing = style.boxShadow !== "none";
    const hasOutline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    await expect(hasRing || hasOutline).toBe(true);
    await userEvent.keyboard("{Escape}");
  },
};
