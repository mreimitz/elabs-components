import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "../button";
import { LinkPreviewCard } from "./link-preview";

const meta = {
  title: "Core/LinkPreviewCard",
  component: LinkPreviewCard,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
  argTypes: {
    title: {
      description: "Page title — the primary text, 1–2 lines.",
      control: "text",
      table: { category: "Content" },
    },
    description: {
      description: "Short description / Open-Graph description. Omit for title+domain only.",
      control: "text",
      table: { category: "Content" },
    },
    image: {
      description:
        'Absolute URL of the thumbnail image (consumer-provided; decorative, alt is always "").',
      control: "text",
      table: { category: "Content" },
    },
    domain: {
      description: 'Domain label shown with the globe icon, e.g. `"github.com"`.',
      control: "text",
      table: { category: "Content" },
    },
    href: {
      description: "When set, the card becomes a keyboard-focusable stretched link.",
      control: "text",
      table: { category: "Behavior" },
    },
    actions: {
      description:
        "Controls for the card, such as buttons. Rendered in their own row, above the stretched link.",
      control: false,
      table: { category: "Content" },
    },
    loading: {
      description: 'Render skeleton placeholders — sets `aria-busy="true"`.',
      control: "boolean",
      table: { category: "State" },
    },
    className: {
      description: "Extra Tailwind classes merged via cn().",
      control: "text",
      table: { category: "Appearance" },
    },
  },
} satisfies Meta<typeof LinkPreviewCard>;

export default meta;
type Story = StoryObj<typeof meta>;

// ---------------------------------------------------------------------------
// Loaded — full state (title + description + thumbnail + domain + href)
// ---------------------------------------------------------------------------

export const Default: Story = {
  render: () => (
    <LinkPreviewCard
      className="w-96"
      title="React documentation – Quick start"
      description="Learn the basics of React: components, props, state, and how they fit together to build interactive UIs."
      domain="react.dev"
      image="https://react.dev/images/og-learn.png"
      href="https://react.dev/learn"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Link is present and has the right href
    const link = canvas.getByRole("link", { name: /react documentation/i });
    await expect(link).toBeInTheDocument();
    await expect(link).toHaveAttribute("href", "https://react.dev/learn");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // Domain text is visible
    await expect(canvas.getByText("react.dev")).toBeInTheDocument();
    // Thumbnail image is decorative (aria-hidden)
    const img = canvasElement.querySelector("img");
    await expect(img).toHaveAttribute("aria-hidden", "true");
    await expect(img).toHaveAttribute("alt", "");
  },
};

// ---------------------------------------------------------------------------
// No image — title + description + domain, thumbnail area absent
// ---------------------------------------------------------------------------

export const NoImage: Story = {
  render: () => (
    <LinkPreviewCard
      className="w-96"
      title="GitHub – elabs/elabs-components"
      description="Source-owned, token-driven React component system for internal apps and prototypes."
      domain="github.com"
      href="https://github.com/elabs/elabs-components"
    />
  ),
  play: async ({ canvasElement }) => {
    // No <img> element rendered when image prop is absent
    const img = canvasElement.querySelector("img");
    await expect(img).toBeNull();
  },
};

// ---------------------------------------------------------------------------
// Title + domain only — no description
// ---------------------------------------------------------------------------

export const TitleAndDomainOnly: Story = {
  render: () => (
    <LinkPreviewCard
      className="w-96"
      title="Tailwind CSS – Utility-first CSS framework"
      domain="tailwindcss.com"
      href="https://tailwindcss.com"
    />
  ),
};

// ---------------------------------------------------------------------------
// Loading — skeleton state
// ---------------------------------------------------------------------------

export const Loading: Story = {
  render: () => <LinkPreviewCard className="w-96" loading />,
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector("[aria-busy]");
    await expect(card).toHaveAttribute("aria-busy", "true");
    // No real content rendered while loading
    const link = canvasElement.querySelector("a");
    await expect(link).toBeNull();
  },
};

// ---------------------------------------------------------------------------
// No href — static / non-interactive card
// ---------------------------------------------------------------------------

export const Static: Story = {
  render: () => (
    <LinkPreviewCard
      className="w-96"
      title="MDN Web Docs – HTML: HyperText Markup Language"
      description="HTML is the standard markup language for Web pages. With HTML you can create your own Website."
      domain="developer.mozilla.org"
      image="https://developer.mozilla.org/mdn-social-share.png"
    />
  ),
  play: async ({ canvasElement }) => {
    // Static card: no <a> link present
    const link = canvasElement.querySelector("a");
    await expect(link).toBeNull();
  },
};

// ---------------------------------------------------------------------------
// Empty / minimal — no props except className: degrades gracefully
// ---------------------------------------------------------------------------

export const Empty: Story = {
  render: () => <LinkPreviewCard className="w-96" />,
};

// ---------------------------------------------------------------------------
// Long content — line-clamp kicks in, no overflow
// ---------------------------------------------------------------------------

export const LongContent: Story = {
  render: () => (
    <LinkPreviewCard
      className="w-96"
      title="This is a very long page title that will wrap across multiple lines and should be clamped after two lines to prevent the card from growing too tall in a feed or sidebar context"
      description="And here is an equally long description — the kind you might get from an overly verbose Open Graph meta tag that tries to include every detail of the page. It should be clamped at two lines."
      domain="example-with-a-very-long-subdomain.internal.enterprise.example.com"
      href="https://example.com"
    />
  ),
};

// ---------------------------------------------------------------------------
// Actions — buttons above the stretched link
// ---------------------------------------------------------------------------

const onPreview = fn();
const onOpen = fn();

const actions = (
  <>
    <Button size="sm" variant="outline" onClick={onPreview}>
      Preview
    </Button>
    <Button size="sm" onClick={onOpen}>
      Open
    </Button>
  </>
);

// A small data URI, so the thumbnail never depends on the network.
const thumbnail =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='112' height='112'%3E%3Crect width='112' height='112' fill='gray'/%3E%3C/svg%3E";

/** What a pointer at the centre of `element` would actually hit. */
function hitTest(element: Element) {
  element.scrollIntoView({ block: "nearest" });
  const { x, y, width, height } = element.getBoundingClientRect();
  return document.elementFromPoint(x + width / 2, y + height / 2) as HTMLElement;
}

const playActions: Story["play"] = async ({ canvasElement }) => {
  onPreview.mockClear();
  onOpen.mockClear();
  const canvas = within(canvasElement);
  const link = canvas.getByRole("link");
  const preview = canvas.getByRole("button", { name: "Preview" });
  const open = canvas.getByRole("button", { name: "Open" });
  const followed = fn();
  link.addEventListener("click", (event) => {
    event.preventDefault();
    followed();
  });

  // The link is named by the title alone.
  await expect(link).toHaveAccessibleName("React documentation");

  // Nothing lies on top of the actions.
  for (const button of [preview, open]) {
    const hit = hitTest(button);
    await expect(button.contains(hit)).toBe(true);
    await userEvent.click(hit);
  }
  await expect(onPreview).toHaveBeenCalledTimes(1);
  await expect(onOpen).toHaveBeenCalledTimes(1);
  await expect(followed).not.toHaveBeenCalled();

  // The rest of the card, the thumbnail included, still opens the link.
  const rest = [canvas.getByText("react.dev"), canvas.getByText("Learn the basics of React.")];
  const image = canvasElement.querySelector("img");
  if (image) rest.push(image);
  for (const element of rest) {
    await expect(hitTest(element)).toBe(link);
  }

  // The gap between two actions is part of the card, so it opens the link.
  const left = preview.getBoundingClientRect();
  const right = open.getBoundingClientRect();
  await expect(right.left).toBeGreaterThan(left.right);
  await expect(
    document.elementFromPoint((left.right + right.left) / 2, left.top + left.height / 2),
  ).toBe(link);

  // A disabled action still takes its own clicks instead of passing them to the link.
  preview.setAttribute("disabled", "");
  await expect(preview.contains(hitTest(preview))).toBe(true);
  preview.removeAttribute("disabled");

  // Tab order: title link, then the actions. Enter and Space work on each.
  // The card shows its focus ring for the title link only.
  const card = canvasElement.querySelector('[data-slot="link-preview-card"]')!;
  const cardHasRing = () => getComputedStyle(card).boxShadow.includes("0px 0px 0px 2px");
  (document.activeElement as HTMLElement | null)?.blur();
  await userEvent.tab();
  await expect(link).toHaveFocus();
  await waitFor(() => expect(cardHasRing()).toBe(true));
  for (const [button, spy] of [
    [preview, onPreview],
    [open, onOpen],
  ] as const) {
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await waitFor(() => expect(cardHasRing()).toBe(false));
    spy.mockClear();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    await expect(spy).toHaveBeenCalledTimes(2);
  }
  await expect(followed).not.toHaveBeenCalled();
};

const actionsCard = (className: string, image?: string) => (
  <LinkPreviewCard
    className={className}
    title="React documentation"
    description="Learn the basics of React."
    domain="react.dev"
    image={image}
    href="https://react.dev/learn"
    actions={actions}
  />
);

export const WithActions: Story = {
  render: () => actionsCard("w-96", thumbnail),
  play: playActions,
};

export const WithActionsNoImage: Story = {
  render: () => actionsCard("w-96"),
  play: playActions,
};

export const WithActionsNarrow: Story = {
  render: () => actionsCard("w-64", thumbnail),
  play: playActions,
};

export const LoadingWithActions: Story = {
  render: () => <LinkPreviewCard className="w-96" loading actions={actions} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};
