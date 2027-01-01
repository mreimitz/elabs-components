import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { A2uiSurface, type A2uiSurfaceProps } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
// A file with an address of its own: a `data:` address is refused.
import landscape from "./site-image.fixture.svg?url&no-inline";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import {
  CTA,
  FEATURES,
  HERO,
  inSection,
  sitePage,
  STATS,
  WHOLE_PAGE,
} from "./site-sections.fixtures";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * The marketing sections of a stored website: `Hero`, `StatsBand`, `FeatureGrid` and `CTASection`
 * from `@elabs-ai/components-marketing`, drawn from data by `A2uiSurface`.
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

/** All four, each where it belongs: `Hero` on the page, the others in a `Section`. */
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
    await expect(canvasElement.querySelectorAll("[data-a2ui-type]")).toHaveLength(11);
    const box = within(canvasElement).getByTestId("phone");
    await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
  },
};
