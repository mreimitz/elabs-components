import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { Button } from "../button";
import { Text } from "../typography";
import { Section, type SectionProps } from "./index";

const TEXT =
  "Every ocean carrier sends an estimated arrival with the booking. It is updated, on average, 1.8 times over a 30-day voyage.";

/**
 * A band of a web page. The ground fills the row; the header and the content keep to a width.
 * Give it an `id` when a link should lead to it.
 */
const meta = {
  title: "Layout/Section",
  component: Section,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    title: "Arrival times you can plan with",
    description: "One forecast per container, updated every hour.",
    children: TEXT,
  },
} satisfies Meta<typeof Section>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const TONES: NonNullable<SectionProps["tone"]>[] = ["default", "surface", "muted", "brand"];

/** The four grounds. On `brand` the content sits on a panel in the page colour. */
export const Tones: Story = {
  render: () => (
    <>
      {TONES.map((tone) => (
        <Section
          key={tone}
          tone={tone}
          eyebrow="Forecasts"
          title={`tone="${tone}"`}
          description="One forecast per container, updated every hour."
          actions={
            <>
              <Button variant="outline">See a forecast</Button>
              <Button variant={tone === "brand" ? "secondary" : "default"}>Start free</Button>
            </>
          }
        >
          <Text>{TEXT}</Text>
          <Text tone="muted">{TEXT}</Text>
        </Section>
      ))}
    </>
  ),
  play: async ({ canvasElement }) => {
    const brand = canvasElement.querySelector<HTMLElement>('[data-tone="brand"]')!;
    const ink = getComputedStyle(brand).color;
    for (const text of ["Forecasts", "One forecast per container, updated every hour."])
      await expect(getComputedStyle(within(brand).getByText(text)).color).toBe(ink);
    await expect(getComputedStyle(within(brand).getByRole("heading")).color).toBe(ink);
  },
};

/** A brand band with a header only, such as a closing call to action. */
export const BrandHeaderOnly: Story = {
  args: {
    tone: "brand",
    children: undefined,
    actions: <Button variant="secondary">Start free</Button>,
  },
};

/** The raised ground with little space, for one short statement between two sections. */
export const Slim: Story = { args: { tone: "surface", spacing: "sm", children: undefined } };

const WIDTHS: NonNullable<SectionProps["width"]>[] = ["prose", "content", "wide"];

export const Widths: Story = {
  render: () => (
    <>
      {WIDTHS.map((width, i) => (
        <Section
          key={width}
          width={width}
          tone={i % 2 ? "muted" : "default"}
          title={`width="${width}"`}
        >
          <Text>{TEXT.repeat(3)}</Text>
        </Section>
      ))}
    </>
  ),
};

const SPACINGS: NonNullable<SectionProps["spacing"]>[] = ["sm", "md", "lg"];

export const Spacings: Story = {
  render: () => (
    <>
      {SPACINGS.map((spacing, i) => (
        <Section
          key={spacing}
          spacing={spacing}
          tone={i % 2 ? "muted" : "default"}
          title={`spacing="${spacing}"`}
        >
          <Text>{TEXT}</Text>
        </Section>
      ))}
    </>
  ),
};
