import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { A2uiSurface } from "./a2ui-surface";
import type { A2uiLinkResolver } from "./core/link";
import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import { SITE_BLOCK_FIXTURES, SITE_FRAME_FIXTURE, SITE_PAGE_FIXTURES } from "./site-fixtures";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * Where a reader of a stored website is: `Breadcrumb`, the path to the page, and `TableOfContents`,
 * the menu of its parts. Both are plain links and work without JavaScript.
 */
const meta = {
  title: "AI/Site Wayfinding",
  component: A2uiSurface,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: { surface: null },
} satisfies Meta<typeof A2uiSurface>;
export default meta;

type Story = StoryObj<typeof meta>;

const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE_SAFE_PROFILE.components,
);
/** What an app implements. It does not know the page "ports". */
const resolveLink: A2uiLinkResolver = (to) =>
  "page" in to && to.page !== "ports" ? { href: `#/${to.page}` } : null;
const common = { catalog, resolveLink };

/** A whole page in the frame of its site, with three navigations that each have a name. */
export const LongGuide: Story = {
  render: () => (
    <A2uiSurface
      {...common}
      surface={SITE_FRAME_FIXTURE}
      page={<A2uiSurface {...common} surface={SITE_PAGE_FIXTURES.guide} />}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menu = within(canvas.getByRole("navigation", { name: "On this page" }));
    await expect(canvas.getByRole("navigation", { name: "breadcrumb" })).toBeVisible();
    await expect(canvas.getByRole("navigation", { name: "Main" })).toBeVisible();
    for (const link of menu.getAllByRole("link"))
      await expect(canvasElement.querySelector(link.getAttribute("href")!)).not.toBeNull();
  },
};

const fits = async (canvasElement: HTMLElement) => {
  const box = within(canvasElement).getByTestId("phone");
  await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
};
const phone: Story["decorators"] = (Story) => (
  <div data-testid="phone" className="max-w-sm">
    <Story />
  </div>
);

/** A short path, and a deep one with long names on a phone. "Ports" has no address, so it is text. */
export const Paths: Story = {
  render: () => <A2uiSurface {...common} surface={SITE_BLOCK_FIXTURES.Breadcrumb} />,
  decorators: phone,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ports").closest("a")).toBeNull();
    await fits(canvasElement);
  },
  // Two paths on one page have one name; a page has one path.
  parameters: { a11y: { config: { rules: [{ id: "landmark-unique", enabled: false }] } } },
};

/** With the words of the library above the list, and with words of the author. */
export const Menus: Story = {
  render: () => <A2uiSurface {...common} surface={SITE_BLOCK_FIXTURES.TableOfContents} />,
  decorators: phone,
  play: ({ canvasElement }) => fits(canvasElement),
};

const WORD = "Containerankunftszeitvorhersagegenauigkeit".repeat(3);

/** A word that is longer than a phone is wide breaks. */
export const LongWords: Story = {
  render: () => (
    <A2uiSurface
      {...common}
      surface={{
        ...SITE_BLOCK_FIXTURES.Breadcrumb!,
        root: {
          type: "Page",
          props: { lang: "de" },
          children: [
            {
              type: "Section",
              id: "top",
              children: [
                {
                  type: "Breadcrumb",
                  props: {
                    items: [
                      { label: WORD.slice(0, 60), to: { page: "home" } },
                      { label: WORD.slice(0, 60), to: { page: "ports" } },
                    ],
                    current: WORD.slice(0, 120),
                  },
                },
                {
                  type: "TableOfContents",
                  id: "menu",
                  props: {
                    title: WORD.slice(0, 60),
                    items: [
                      { label: WORD.slice(0, 120), anchor: "top" },
                      { label: "Kurz", anchor: "menu" },
                    ],
                  },
                },
              ],
            },
          ],
        },
      }}
    />
  ),
  decorators: phone,
  play: ({ canvasElement }) => fits(canvasElement),
};
