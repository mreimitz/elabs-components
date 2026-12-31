import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { AssetFrame } from "./asset-frame";

const RUNS = [96, 98, 97, 99, 95, 98];

/** Stands in for the static SVG a host would pass. */
function PassRateSvg() {
  return (
    <svg viewBox="0 0 320 180" aria-hidden="true">
      <line x1="24" y1="156" x2="296" y2="156" className="stroke-border-strong" />
      {RUNS.map((rate, index) => {
        const height = (rate - 90) * 13;
        return (
          <rect
            key={index}
            x={36 + index * 44}
            y={156 - height}
            width="28"
            height={height}
            className="fill-chart-1"
          />
        );
      })}
    </svg>
  );
}

const meta = {
  title: "Display/AssetFrame",
  component: AssetFrame,
  tags: ["autodocs"],
  args: {
    caption: "Pass rate per run",
    source: "Quality dashboard",
    asOf: "Revision 12",
    state: "ready",
    aspectRatio: 16 / 9,
    alt: "Bar chart of pass rate per run, all at or above 95%",
    children: <PassRateSvg />,
  },
  argTypes: {
    caption: {
      description: "Visible caption and accessible name of the figure, in every state.",
      control: "text",
      table: { category: "Content" },
    },
    alt: {
      description: "Text alternative for a purely visual embed; exposes it as one image.",
      control: "text",
      table: { category: "Content" },
    },
    source: {
      description: "Where the asset comes from: a name or a link.",
      control: "text",
      table: { category: "Content" },
    },
    asOf: {
      description: 'Revision or date shown, drawn as "As of …".',
      control: "text",
      table: { category: "Content" },
    },
    children: {
      description: "The host's rendering of the asset. Mounted for `ready` only.",
      control: false,
      table: { category: "Content" },
    },
    state: {
      description: "What to draw in the content box.",
      control: "select",
      options: ["ready", "loading", "unavailable", "not-permitted"],
      table: { category: "State" },
    },
    aspectRatio: {
      description: "Reserved box ratio. Omit it for flowing content.",
      control: "number",
      table: { category: "Appearance" },
    },
    className: {
      description: "Extra Tailwind classes merged on the figure.",
      control: "text",
      table: { category: "Appearance" },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AssetFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("figure")).toHaveAccessibleName("Pass rate per run");
    await expect(canvas.getByRole("img")).toHaveAccessibleName(
      "Bar chart of pass rate per run, all at or above 95%",
    );
  },
};

export const Loading: Story = { args: { state: "loading" } };

export const Unavailable: Story = { args: { state: "unavailable" } };

/** The content, `alt`, `source` and `asOf` are all left out of the page. */
export const NotPermitted: Story = {
  args: { state: "not-permitted" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(".fill-chart-1")).toBeNull();
    await expect(canvasElement).not.toHaveTextContent("Quality dashboard");
  },
};

/** Flowing content: no `aspectRatio` and no `alt`, so the text sets the height and is read as text. */
export const DocumentSection: Story = {
  args: {
    caption: "Findings",
    source: "Quarterly quality report",
    alt: undefined,
    aspectRatio: undefined,
    children: (
      <div className="flex flex-col gap-2 p-4 text-body">
        <p>All six runs finished at or above the 95% target.</p>
        <p>Run five was the lowest. Two checks timed out and passed when they were repeated.</p>
      </div>
    ),
  },
};

/** Every state reserves the same box, so a grid does not shift while assets arrive. */
export const States: Story = {
  render: (args) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <AssetFrame {...args} />
      <AssetFrame {...args} state="loading" />
      <AssetFrame {...args} state="unavailable" />
      <AssetFrame {...args} state="not-permitted" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const boxes = canvasElement.querySelectorAll('[data-slot="asset-frame-content"]');
    const heights = new Set([...boxes].map((b) => Math.round(b.getBoundingClientRect().height)));
    await expect(boxes).toHaveLength(4);
    await expect(heights.size).toBe(1);
  },
};

/** A column narrower than a phone: the message grows its box instead of being cut off. */
export const NarrowColumn: Story = {
  render: (args) => (
    <div className="flex w-40 flex-col gap-4">
      <AssetFrame {...args} caption="Pass rate per run across every release branch" />
      <AssetFrame {...args} state="not-permitted" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const frame of canvasElement.querySelectorAll('[data-slot="asset-frame"]')) {
      await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
    }
    const message = within(canvasElement).getByText(/have access/);
    const box = message.closest('[data-slot="asset-frame-content"]')!;
    const icon = box.querySelector("svg")!;
    const { top, bottom } = box.getBoundingClientRect();
    await expect(icon.getBoundingClientRect().top).toBeGreaterThanOrEqual(top);
    await expect(message.getBoundingClientRect().bottom).toBeLessThanOrEqual(bottom);
  },
};
