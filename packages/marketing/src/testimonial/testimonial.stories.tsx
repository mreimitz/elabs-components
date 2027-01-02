import type { Meta, StoryObj } from "@storybook/react-vite";
import { Rating } from "@elabs-ai/components-ui";
import { Testimonial } from "./testimonial";

const meta = {
  title: "Marketing/Testimonial",
  component: Testimonial,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    quote: "This is where a customer says what changed, in one or two sentences.",
    name: "First Customer",
    role: "Role, name of the company",
  },
} satisfies Meta<typeof Testimonial>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** One quote on its own, with the company beside the person. */
export const Large: Story = {
  args: { size: "lg", role: "Role", company: "Name of the company" },
  decorators: [
    (Story) => (
      <div className="@container">
        <Story />
      </div>
    ),
  ],
};

export const WithRating: Story = {
  args: { rating: <Rating aria-label="4 out of 5" readOnly value={4} /> },
};
