import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import {
  OpenIn,
  OpenInChatGPT,
  OpenInClaude,
  OpenInContent,
  OpenInLabel,
  OpenInScira,
  OpenInSeparator,
  OpenInT3,
  OpenInTrigger,
  OpenInv0,
} from "./open-in-chat";

const meta = {
  title: "AI/OpenIn",
  component: OpenIn,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component: "A menu of links that open the same prompt in another chat product.",
      },
    },
  },
} satisfies Meta<typeof OpenIn>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The list of products. Ends open, so the axe run after the play checks the menu. */
export const Default: Story = {
  args: { query: "Summarise the Q3 board deck" },
  // The modal menu hides the page behind it from assistive tech but leaves its
  // controls focusable, which axe reports although Radix keeps focus in the menu.
  // Leave out that hidden page only; the open menu is checked in full.
  parameters: { a11y: { context: { exclude: '[data-aria-hidden="true"]' } } },
  render: (args) => (
    <OpenIn {...args}>
      <OpenInTrigger />
      <OpenInContent>
        <OpenInLabel>Open this prompt in</OpenInLabel>
        <OpenInSeparator />
        <OpenInChatGPT />
        <OpenInClaude />
        <OpenInT3 />
        <OpenInScira />
        <OpenInv0 />
      </OpenInContent>
    </OpenIn>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findAllByRole("menuitem")).toHaveLength(5);
    await waitFor(() => expect(body.getByText("Open this prompt in")).toBeVisible());
  },
};
