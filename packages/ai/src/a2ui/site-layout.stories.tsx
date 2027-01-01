import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { A2uiSurface } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiElement } from "./core/spec";
import imageUrl from "./site-image.fixture.svg?url&no-inline";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * The plain layout blocks of a stored website page: `Grid` for columns, `Stack`, `Card`, `Alert`
 * for a callout, `Heading` and `Text`. All of them are complete as static HTML.
 */
const meta = {
  title: "AI/Site Layout",
  component: A2uiSurface,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: { surface: null },
} satisfies Meta<typeof A2uiSurface>;
export default meta;

type Story = StoryObj<typeof meta>;

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, ...CHARTS_A2UI_BINDINGS },
  SITE_SAFE_PROFILE.components,
);
const resolveLink: A2uiLinkResolver = (to, use) => ({
  href: use === "image" ? imageUrl : "page" in to ? `#/${to.page}` : "#/file",
});

const node = (
  type: string,
  props: A2uiElement["props"] = {},
  ...children: A2uiElement[]
): A2uiElement => ({ type, props, ...(children.length ? { children } : {}) });
const text = (value: string) => node("RichText", { subset: "site-markdown-1", text: value });
const link = (label: string, page: string, variant = "link") =>
  node("SiteLink", { to: { page }, label, variant });
const image = (alt: string, aspectRatio = 1.5) =>
  node("Image", { src: { asset: "quay" }, alt, aspectRatio, fit: "cover" });
const chart = node("AutoChart", {
  spec: {
    type: "bar",
    x: "size",
    series: [{ key: "customers", label: "Customers" }],
    data: [
      { size: "Under 100", customers: 212 },
      { size: "100 to 500", customers: 148 },
      { size: "Over 500", customers: 41 },
    ],
    altText: "Most customers track fewer than 100 containers a month.",
  },
});

const draw = (...children: A2uiElement[]) => (
  <A2uiSurface
    catalog={catalog}
    resolveLink={resolveLink}
    surface={{
      a2ui: "1",
      title: "Plans",
      profile: SITE_SAFE_PROFILE.profile,
      profileVersion: SITE_SAFE_PROFILE.profileVersion,
      root: { type: "Page", props: { lang: "en" }, children },
    }}
  />
);
const section = (title: string, ...children: A2uiElement[]) =>
  node("Section", { title }, ...children);

const PLANS = (
  [
    ["Free", "For one person."],
    ["Team", "For up to ten people."],
    ["Port", "For a whole port."],
  ] as const
).map(([title, description]) =>
  node(
    "Card",
    { title, description },
    text("- The hourly forecast\n- **Alerts** by e-mail"),
    link(`About the ${title} plan`, title.toLowerCase()),
  ),
);
const ALERTS = [
  node(
    "Alert",
    { variant: "info", title: "Forecasts are in the local time of the port" },
    text("Set another time zone in [your account](page:account)."),
  ),
  node("Alert", { variant: "success", title: "Every plan has the same uptime promise" }),
  node(
    "Alert",
    { variant: "warning", title: "Prices change on 1 March" },
    text("Plans that start before then keep their price for a year."),
    link("See the new prices", "pricing"),
  ),
  node("Alert", { variant: "destructive" }, text("A closed account **cannot** be restored.")),
];

/** One page that uses them all. */
export const Everything: Story = {
  render: () => {
    const children = [
      node(
        "Section",
        { spacing: "lg" },
        node("Heading", { text: "Plan with the hour your container arrives", level: 1 }),
        node("Text", { text: "Harbourline forecasts arrivals from the position of every ship." }),
        node(
          "Stack",
          { direction: "row" },
          link("Start free", "sign-up", "default"),
          link("Compare the plans", "plans", "outline"),
        ),
      ),
      node(
        "Section",
        { title: "Plans", tone: "muted" },
        node("Grid", { columns: 3 }, ...PLANS),
        node("Text", { text: "Prices without tax, per month.", variant: "caption" }),
      ),
      section(
        "Before you start",
        node("Grid", { columns: 2 }, ...ALERTS),
        node("Heading", { text: "Who uses it", level: 3 }),
        node(
          "Grid",
          { columns: 2, gap: "lg" },
          chart,
          node(
            "Stack",
            { gap: "sm" },
            image("A ship at a quay"),
            text("Most customers track **under 100** containers a month."),
          ),
        ),
      ),
    ];
    return draw(...children);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole("heading").map((h) => `${h.tagName} ${h.textContent}`),
    ).toEqual([
      "H1 Plan with the hour your container arrives",
      "H2 Plans",
      "H3 Free",
      "H3 Team",
      "H3 Port",
      "H2 Before you start",
      "H3 Who uses it",
    ]);
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

/** The four tones of a callout. The icon and its name say the tone without the colour. */
export const Callouts: Story = {
  render: () => draw(section("Callouts", ...ALERTS)),
  play: async ({ canvasElement }) => {
    const notes = within(canvasElement).getAllByRole("note");
    await expect(notes.map((n) => within(n).getByRole("img").getAttribute("aria-label"))).toEqual([
      "Note",
      "Success",
      "Warning",
      "Important",
    ]);
  },
};

/** Two, three and four columns, and the three gaps. */
export const Columns: Story = {
  render: () =>
    draw(
      section(
        "Columns",
        ...(["sm", "md", "lg"] as const).map((gap, i) =>
          node(
            "Grid",
            { columns: i + 2, gap },
            ...Array.from({ length: i + 2 }, (_, n) =>
              node("Card", { title: `${n + 1} of ${i + 2}`, description: `The gap is ${gap}.` }),
            ),
          ),
        ),
      ),
    ),
};

/** With and without a title, and with each kind of content. */
export const Cards: Story = {
  render: () =>
    draw(
      section(
        "Cards",
        node(
          "Grid",
          { columns: 2 },
          PLANS[0]!,
          node("Card", {}, text("A card without a title.")),
          node("Card", { title: "With an image" }, image("A ship at a quay")),
          node("Card", { title: "With a chart" }, chart),
        ),
      ),
    ),
  play: async ({ canvasElement }) => {
    for (const card of canvasElement.querySelectorAll<HTMLElement>("[data-slot=card]")) {
      // A card is a box, never a control (`interactive` is not in the profile).
      await expect(card.tabIndex).toBe(-1);
      await expect(getComputedStyle(card).cursor).not.toBe("pointer");
    }
  },
};

/** The six levels, and the two kinds of text. */
export const HeadingsAndText: Story = {
  render: () =>
    draw(
      node(
        "Section",
        {},
        ...[1, 2, 3, 4, 5, 6].map((level) => node("Heading", { text: `Level ${level}`, level })),
        node("Text", { text: "A lead: one larger sentence that opens a page." }),
        text("The running text, for comparison, is a **RichText**."),
        node("Text", { text: "A caption: small print.", variant: "caption" }),
      ),
    ),
  play: async ({ canvasElement }) => {
    const headings = within(canvasElement).getAllByRole("heading");
    await expect(headings.map((h) => h.tagName)).toEqual(["H1", "H2", "H3", "H4", "H5", "H6"]);
  },
};

/** In a narrow pane: a row wraps, and a long word breaks. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="w-64" data-testid="narrow">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const word = "Donaudampfschifffahrtsgesellschaftskapitänsmütze";
    return draw(
      section(
        "Narrow",
        node("Heading", { text: word, level: 3 }),
        node("Text", { text: word }),
        node("Card", { title: word, description: word }, text(word), link(word, "a")),
        node("Alert", { title: word }, text(word)),
        node(
          "Stack",
          { direction: "row" },
          link("Start free", "a", "default"),
          link("Compare the plans and their prices", "b", "outline"),
          link(word, "c"),
          text(word),
        ),
      ),
    );
  },
  play: async ({ canvasElement }) => {
    const narrow = within(canvasElement).getByTestId("narrow");
    await expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
  },
};

/** Blocks the guidance sends to a `Grid` keep their size in a row too. */
export const RowOfLargeBlocks: Story = {
  render: () =>
    draw(section("A row", node("Stack", { direction: "row" }, chart, image("A ship"), PLANS[1]!))),
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector("[data-a2ui-type=Stack]")!;
    for (const child of row.children)
      await expect(child.getBoundingClientRect().width).toBeGreaterThan(150);
  },
};
