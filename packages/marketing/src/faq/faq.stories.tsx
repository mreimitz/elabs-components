import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { Faq } from "./faq";

const meta = {
  title: "Marketing/Faq",
  component: Faq,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    items: [
      { question: "Can I cancel at any time?", answer: "Yes, at the end of each month." },
      { question: "What do I need to start?", answer: "An account and a list of your sites." },
      { question: "Who sees our data?", answer: "Only the people you invite." },
    ],
  },
} satisfies Meta<typeof Faq>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Opening an answer closes the other one. */
export const OneAtATime: Story = {
  args: { single: true, defaultOpen: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Yes, at the end of each month.")).toBeVisible();
    await userEvent.click(canvas.getByText("Who sees our data?"));
    await expect(canvas.getByText("Only the people you invite.")).toBeVisible();
    await expect(canvas.getByText("Yes, at the end of each month.")).not.toBeVisible();
  },
};
