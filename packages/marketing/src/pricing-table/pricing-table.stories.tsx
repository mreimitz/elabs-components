import type { Meta, StoryObj } from "@storybook/react-vite";
import { PricingTable } from "./pricing-table";

const meta = {
  title: "Marketing/PricingTable",
  component: PricingTable,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    plans: [
      {
        name: "Free",
        description: "To try it",
        price: "€0",
        period: "a month",
        action: { label: "Start", href: "#start" },
      },
      {
        name: "Team",
        description: "For one team",
        price: "€40",
        period: "a month",
        action: { label: "Start", href: "#start" },
        featured: true,
      },
    ],
    groups: [
      {
        label: "Core",
        features: [
          { label: "Users", values: ["1", "Up to 10"] },
          { label: "Shared history", hint: "Everyone sees every change.", values: [false, true] },
        ],
      },
      { label: "Support", features: [{ label: "Answer", values: [null, "Within a day"] }] },
    ],
  },
} satisfies Meta<typeof PricingTable>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** In a narrow container each plan is a card. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
};
