import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { SiteFooter } from "./index";

const links = (...labels: string[]) =>
  labels.map((label) => ({ label, href: `#${label.toLowerCase().replaceAll(" ", "-")}` }));

/**
 * The end of every page of a website: what the site is in one line, lists of links, and a last
 * row. It has no state, so its static HTML is all there is to it.
 */
const meta = {
  title: "Layout/SiteFooter",
  component: SiteFooter,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    brand: { name: "Harbourline", tagline: "Arrival times you can plan with." },
    columns: [
      { title: "Product", links: links("Forecasts", "Pricing", "Integrations") },
      { title: "Company", links: links("About", "Customers", "Careers") },
      { title: "Resources", links: links("Documentation", "Changelog", "Security") },
    ],
    legal: links("Privacy", "Terms"),
    note: "© 2027 Harbourline",
  },
} satisfies Meta<typeof SiteFooter>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** On a phone the columns stack. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const columns = within(canvasElement).getAllByRole("navigation");
    const lefts = new Set(columns.map((column) => column.getBoundingClientRect().left));
    await expect(columns).toHaveLength(3);
    await expect(lefts.size).toBe(1);
  },
};

/** Six columns, long words and a missing target. Nothing leaves the page, at any width. */
export const LongContent: Story = {
  args: {
    brand: {
      name: "Harbourline Arrival Intelligence for Ocean Freight",
      tagline: "Donaudampfschifffahrtsgesellschaftskapitaenspatent and other long words.",
    },
    columns: ["One", "Two", "Three", "Four", "Five", "Six"].map((name) => ({
      title: `Column ${name}`,
      links: [
        ...links("Rindfleischetikettierungsueberwachungsaufgabengesetz", "Short"),
        { label: "No longer there" },
      ],
    })),
    legal: links("Privacy", "Terms", "Cookies", "Imprint", "Accessibility", "Licences"),
  },
  render: (args) => (
    <div data-testid="box">
      <SiteFooter {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId("box");
    for (const width of [320, 375, 768, 1024, 1280]) {
      box.style.width = `${width}px`;
      await expect(box.scrollWidth, `at ${width}`).toBeLessThanOrEqual(box.clientWidth);
    }
    box.style.width = "";
  },
};
