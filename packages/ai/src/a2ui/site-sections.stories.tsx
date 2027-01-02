import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { A2uiSurface, type A2uiSurfaceProps } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { resolveBindings } from "./core/resolve-bindings";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
// A file with an address of its own: a `data:` address is refused.
import landscape from "./site-image.fixture.svg?url&no-inline";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import {
  CTA,
  FAQ,
  FEATURES,
  HERO,
  inSection,
  PRICING,
  SECOND_PAGE,
  sitePage,
  STATS,
  TESTIMONIAL,
  WHOLE_PAGE,
} from "./site-sections.fixtures";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * The marketing sections of a stored website: `Hero`, `StatsBand`, `FeatureGrid`, `CTASection`,
 * `Faq`, `Testimonial` and `PricingTable` from `@elabs-ai/components-marketing`, drawn from data by `A2uiSurface`.
 */
const meta = {
  title: "AI/Site Sections",
  component: A2uiSurface,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof A2uiSurface>;
export default meta;

type Story = StoryObj<Partial<A2uiSurfaceProps>>;

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE_SAFE_PROFILE.components,
);
/** What an app implements: the addresses of its pages and files. */
const resolveLink: A2uiLinkResolver = (to) =>
  "page" in to ? { href: `#/${to.page}` } : "asset" in to ? { href: landscape } : null;

const draw = (surface: A2uiSurfaceProps["surface"]) => () => (
  <A2uiSurface surface={surface} catalog={catalog} resolveLink={resolveLink} />
);

/** `Hero` sits on the page, the others in a `Section`. */
export const WholePage: Story = {
  render: draw(WHOLE_PAGE),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    await expect(canvas.getByRole("link", { name: "Talk to sales" })).toHaveAttribute(
      "href",
      "#/contact",
    );
    await expect(canvasElement.querySelector(".animate-in")).toBeNull();
    // The text of a hero starts where the sections under it start.
    const start = (name: string) =>
      Math.round(canvas.getByRole("heading", { name }).getBoundingClientRect().left);
    await expect(start("Arrival times you can plan with")).toBe(start("What you get"));
  },
};

/** `PricingTable`, `Testimonial` and `Faq`. An answer is rich text. */
export const PlansQuotesAndQuestions: Story = {
  render: draw(SECOND_PAGE),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("figure")).toHaveLength(3);
    await expect(canvas.getByRole("link", { name: "the plans" })).toBeVisible();
    const question = canvas.getByText("Who sees our data?");
    const answer = canvas.getByText("Only the people you invite.");
    await expect(answer).not.toBeVisible();
    await userEvent.click(question);
    await expect(answer).toBeVisible();
  },
};

/** The plans come from a table of the host (`binding`), and so do their labels. */
export const BoundPlans: Story = {
  loaders: [
    async () => ({
      bound: await resolveBindings(
        sitePage(
          inSection({
            ...PRICING,
            props: {
              price: "price",
              highlight: "Team",
              binding: {
                table: "ws/plans",
                columns: ["plan", "price", "alerts"],
                format: [{ column: "price", format: "currency:EUR:0" }],
              },
            },
          }),
        ),
        SITE_SAFE_PROFILE.components,
        {
          resolve: () => ({
            columns: [
              { key: "plan", label: "Plan" },
              { key: "price", label: "a month" },
              { key: "alerts", label: "Alerts by e-mail" },
            ],
            rows: [
              { plan: "Free", price: 0, alerts: false },
              { plan: "Team", price: 40, alerts: true },
            ],
          }),
        },
      ),
    }),
  ],
  render: (_args, { loaded }) => draw(loaded.bound.tree)(),
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent("€40");
  },
};

/** Without `media` the text of a `Hero` is centred. */
export const HeroWithoutMedia: Story = {
  render: draw(sitePage({ ...HERO, props: { ...HERO.props, media: undefined } })),
};

/** `ruled` draws lines between the points instead of a gap. */
export const RuledFeatures: Story = {
  render: draw(sitePage(inSection({ ...FEATURES, props: { ...FEATURES.props, ruled: true } }))),
};

const WORD = "Containerankunftszeitvorhersagegenauigkeit";

/** A word that is longer than a phone is wide breaks; the page does not scroll sideways. */
export const LongWords: Story = {
  render: draw(
    sitePage(
      { ...HERO, props: { ...HERO.props, title: WORD, description: WORD.repeat(3) } },
      inSection({
        ...FEATURES,
        props: { features: [{ title: WORD, description: WORD.repeat(3), icon: "globe" }] },
      }),
      inSection({
        ...STATS,
        props: { stats: [{ value: "9 999 999 999 999 999", label: WORD }] },
      }),
      inSection({ ...CTA, props: { title: WORD, description: WORD.repeat(3) } }),
      inSection({
        ...FAQ,
        props: { items: [{ question: WORD.repeat(3), answer: WORD.repeat(3) }], defaultOpen: 0 },
      }),
      inSection({
        ...TESTIMONIAL,
        props: { quote: WORD.repeat(3), name: WORD, role: WORD.repeat(2) },
      }),
      inSection({
        type: "Testimonial",
        props: { quote: WORD.repeat(3), name: WORD, role: WORD.repeat(2), size: "lg" },
      }),
      inSection({
        ...PRICING,
        props: {
          ...PRICING.props,
          highlight: WORD,
          highlightLabel: WORD.slice(0, 40),
          rows: [[WORD, WORD, WORD, WORD, WORD, WORD]],
        },
      }),
    ),
  ),
  decorators: [
    (Story) => (
      <div data-testid="phone" className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("[data-a2ui-type]")).toHaveLength(19);
    const box = within(canvasElement).getByTestId("phone");
    await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
  },
};
