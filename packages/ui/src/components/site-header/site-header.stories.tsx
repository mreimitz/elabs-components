import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Section } from "../section";
import { SiteFooter } from "../site-footer";
import { SiteShell, SiteShellMain } from "../site-shell";
import { Text } from "../typography";
import { SiteHeader } from "./index";

/**
 * The header of a website: `SiteShellHeader` with a `SiteNav` in it. Together with `SiteFooter`
 * it is the frame that every page of a site shares.
 */
const meta = {
  title: "Layout/SiteHeader",
  component: SiteHeader,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    brand: { name: "Harbourline", href: "#home" },
    items: [
      { label: "Forecasts", href: "#forecasts" },
      { label: "Plans", href: "#plans" },
      { label: "Customers", href: "#customers" },
    ],
    actions: [
      { label: "Sign in", href: "#sign-in" },
      { label: "Start free", href: "#start" },
    ],
    current: "#plans",
  },
} satisfies Meta<typeof SiteHeader>;
export default meta;
type Story = StoryObj<typeof meta>;

const TEXT =
  "Every ocean carrier sends an estimated arrival with the booking. It is updated, on average, 1.8 times over a 30-day voyage. ";

const frame = (args: Story["args"] & object) => (
  <SiteShell>
    <SiteHeader {...meta.args} {...args} />
    <SiteShellMain>
      {["Forecasts", "Plans", "Customers"].map((title, i) => (
        <Section
          key={title}
          id={title.toLowerCase()}
          title={title}
          tone={i % 2 ? "muted" : "default"}
          spacing="lg"
        >
          <Text className="max-w-prose">{TEXT.repeat(8)}</Text>
        </Section>
      ))}
    </SiteShellMain>
    <SiteFooter
      brand={{ name: "Harbourline", tagline: "Arrival times you can plan with." }}
      columns={[{ title: "Product", links: [{ label: "Plans", href: "#plans" }] }]}
      note="© 2027 Harbourline"
    />
  </SiteShell>
);

/** A whole page: one skip link, and each landmark once. */
export const Default: Story = {
  render: frame,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("banner")).toContainElement(
      canvas.getByRole("navigation", { name: "Main" }),
    );
    await expect(canvas.getAllByRole("main")).toHaveLength(1);
    await expect(canvas.getByRole("contentinfo")).toBeVisible();
    await expect(canvas.getAllByRole("link", { name: "Skip to main content" })).toHaveLength(1);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** The target of an anchor stops below the sticky header. */
export const AnchorTarget: Story = {
  render: frame,
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector("header")!;
    canvasElement.querySelector("#plans")!.scrollIntoView({ behavior: "instant" });
    const plans = within(canvasElement).getByRole("heading", { name: "Plans" });
    await waitFor(() => expect(header.getBoundingClientRect().top).toBe(0));
    await expect(window.scrollY).toBeGreaterThan(0);
    await expect(plans.getBoundingClientRect().top).toBeGreaterThan(
      header.getBoundingClientRect().bottom,
    );
    window.scrollTo(0, 0);
  },
};

/** Tabbing back up: a link that the sticky header covers moves out from under it. */
export const FocusBelowHeader: Story = {
  render: (args) => (
    <SiteShell>
      <SiteHeader {...args} />
      <SiteShellMain>
        <div className="h-[150vh]" />
        <a href="#covered" className="mx-4 w-fit focus-ring">
          Under the header
        </a>
        <div className="h-[150vh]" />
        <a href="#last" className="mx-4 w-fit focus-ring">
          Last
        </a>
      </SiteShellMain>
    </SiteShell>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const header = canvasElement.querySelector("header")!;
    const covered = canvas.getByRole("link", { name: "Under the header" });
    canvas.getByRole("link", { name: "Last" }).focus();
    window.scrollTo({
      top: window.scrollY + covered.getBoundingClientRect().top - 10,
      behavior: "instant",
    });
    await expect(covered.getBoundingClientRect().top).toBeLessThan(
      header.getBoundingClientRect().bottom,
    );
    await userEvent.tab({ shift: true });
    await expect(covered).toHaveFocus();
    await waitFor(() =>
      expect(covered.getBoundingClientRect().top).toBeGreaterThan(
        header.getBoundingClientRect().bottom,
      ),
    );
    // Reaching the header itself does not move the page.
    const at = window.scrollY;
    within(header).getAllByRole("link")[0]!.focus();
    await expect(Math.abs(window.scrollY - at)).toBeLessThanOrEqual(1);
    window.scrollTo(0, 0);
  },
};

const ROWS = Array.from({ length: 30 }, (_, i) => `row-${i}`);

/**
 * Only the targets of anchors keep clear of the header. A list with a scroller of its own, whose
 * rows have an `id`, scrolls a row to its very top; a `scroll-mt-*` of your own wins.
 */
export const ListInsidePage: Story = {
  render: (args) => (
    <SiteShell>
      <SiteHeader {...args} />
      <SiteShellMain>
        <Section id="rows" title="Ports">
          <ul className="h-40 overflow-y-auto rounded-md border" tabIndex={0} aria-label="Ports">
            {ROWS.map((id) => (
              <li key={id} id={id} className="px-3 py-2 text-body">
                Port {id}
              </li>
            ))}
          </ul>
        </Section>
        <Section id="own" title="Own margin" className="scroll-mt-4" />
      </SiteShellMain>
    </SiteShell>
  ),
  play: async ({ canvasElement }) => {
    const margin = (selector: string) =>
      getComputedStyle(canvasElement.querySelector(selector)!).scrollMarginTop;
    await expect(Number.parseFloat(margin("#rows"))).toBeGreaterThan(
      canvasElement.querySelector("header")!.getBoundingClientRect().height,
    );
    await expect(margin("main")).toBe(margin("#rows"));
    await expect(margin("#own")).toBe("16px");
    await expect(margin("#row-12")).toBe("0px");

    const list = within(canvasElement).getByRole("list", { name: "Ports" });
    const row = list.querySelector("#row-12")!;
    row.scrollIntoView({ block: "start", behavior: "instant" });
    const gap = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    await expect(Math.abs(gap - list.clientTop)).toBeLessThanOrEqual(1);
    list.scrollTo(0, 0);
    window.scrollTo(0, 0);
  },
};

/** `sticky={false}`: the header scrolls away with the page. */
export const NotSticky: Story = { render: frame, args: { sticky: false } };
