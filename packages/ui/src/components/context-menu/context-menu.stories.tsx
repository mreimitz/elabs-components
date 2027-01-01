import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "./context-menu";
const meta = {
  title: "Overlays/ContextMenu",
  component: ContextMenu,
  tags: ["autodocs"],
  argTypes: {
    open: {
      description: "Controlled open state of the context menu.",
      control: "boolean",
      table: { category: "State" },
    },
    defaultOpen: {
      description: "Uncontrolled initial open state.",
      control: "boolean",
      table: { category: "State" },
    },
    onOpenChange: {
      description: "Callback when the open state changes.",
      control: false,
      table: { category: "Events" },
    },
    modal: {
      description: "Whether the context menu is modal (traps focus). Default true.",
      control: "boolean",
      table: { category: "Behaviour" },
    },
    dir: {
      description: "Reading direction for the context menu.",
      control: { type: "select" },
      options: ["ltr", "rtl"],
      table: { category: "Behaviour" },
    },
  },
} satisfies Meta<typeof ContextMenu>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  render: () => (
    <ContextMenu>
      <ContextMenuTrigger className="flex h-32 w-72 items-center justify-center rounded-md border border-dashed text-body text-muted-foreground">
        Right-click here
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem>Back</ContextMenuItem>
        <ContextMenuItem>Reload</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem>Inspect</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ),
  // Right-clicks the trigger to open the portalled context menu and confirms
  // the menu items are visible, then presses Escape to dismiss.
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByText("Right-click here");
    await userEvent.pointer({ target: trigger, keys: "[MouseRight]" });
    const body = within(canvasElement.ownerDocument.body);
    const menu = await body.findByRole("menu");
    await waitFor(() => expect(within(menu).getByText("Back")).toBeVisible());
    await waitFor(() => expect(within(menu).getByText("Reload")).toBeVisible());
    await userEvent.keyboard("{Escape}");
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
    const trigger = canvas.getByText("Right-click here");
    await userEvent.pointer({ target: trigger, keys: "[MouseRight]" });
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

/**
 * Every part in one menu, with the submenu open. Ends open, so the axe run after
 * the play checks the contents.
 */
export const OpenWithEveryPart: Story = {
  name: "Open, every part",
  // The modal menu hides the page behind it from assistive tech but leaves its
  // controls focusable, which axe reports although Radix keeps focus in the menu.
  // Leave out that hidden page only; the open menu is checked in full.
  parameters: { a11y: { context: { exclude: '[data-aria-hidden="true"]' } } },
  render: () => (
    <ContextMenu>
      <ContextMenuTrigger className="flex h-32 w-72 items-center justify-center rounded-md border border-dashed text-body text-muted-foreground">
        Right-click here
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuLabel>Document</ContextMenuLabel>
        <ContextMenuItem>
          Rename
          <ContextMenuShortcut>F2</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem disabled>Restore</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuCheckboxItem checked>Show comments</ContextMenuCheckboxItem>
        <ContextMenuSeparator />
        <ContextMenuSub>
          <ContextMenuSubTrigger>Align</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuRadioGroup value="left">
              <ContextMenuRadioItem value="left">Left</ContextMenuRadioItem>
              <ContextMenuRadioItem value="right">Right</ContextMenuRadioItem>
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
      </ContextMenuContent>
    </ContextMenu>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByText("Right-click here");
    await userEvent.pointer({ target: trigger, keys: "[MouseRight]" });
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(body.getByRole("menuitem", { name: /rename/i })).toBeVisible());
    await userEvent.hover(body.getByText("Align"));
    const right = await body.findByRole("menuitemradio", { name: "Right" }, { timeout: 8000 });
    await waitFor(() => expect(right).toBeVisible());
    // Inside the parent menu's box the submenu would be clipped away.
    await expect(right.closest('[data-slot="context-menu-content"]')).toBeNull();
  },
};
