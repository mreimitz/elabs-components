import type { Meta, StoryObj } from "@storybook/react-vite";
import { Pin } from "lucide-react";
import { expect, within } from "storybook/test";
import { MarkdownPreview } from "./markdown-preview";

const meta = {
  title: "Editor/MarkdownPreview",
  component: MarkdownPreview,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "The EDITOR preview pane, which understands the brand `:::` directives. " +
          "Pick a markdown renderer by where the markdown is going to be READ: a " +
          "read-only document in a chat or a side rail → `AI/MarkdownView`; the preview " +
          "pane of the markdown editor → `Editor/MarkdownPreview`; a file the app did " +
          "not write → the markdown adapter behind `Viewer/FileViewer`; streaming into " +
          "a message as the model writes it → `MessageResponse` on `AI/Message`. See " +
          "[Choosing between similar components](?path=/docs/docs-choosing-between-similar-components--docs)." +
          "\n\n" +
          "Renders markdown to REAL @brand components (Streamdown + a branded components " +
          "map): `#` → Heading, link → Link, table → Table, `---` → Separator, and the brand " +
          "directives `:::card` / `:::callout` / `::metric` / `:::timeline` → Card / Alert / " +
          "MetricBlock / Timeline. Uses the SAME shared remark pipeline as the Milkdown editor. " +
          "Unknown directives render an explicit error block instead of disappearing.\n\n" +
          "Its map is NOT a superset or a subset of `MarkdownView`'s — it is a different " +
          "job. Every standard element here is wrapped to attach `data-sourcepos` (the " +
          "seam the editor scroll-sync, the ghost-diff wash and the search wash all read), " +
          "and a heading additionally carries a TOC slug id, a heading-action slot and " +
          "hover-reveal anchor chrome. It has no `baseHeadingLevel`; it does have " +
          "wikilinks, transclusion, `resolveUrl` and mermaid fences.\n\n" +
          "All three map their element tree onto the same `Prose*` primitives owned " +
          "by `@elabs-ai/components-ui` (`@elabs-ai/components-editor` re-exports them " +
          "under short names). The element MAPS stay per-surface on purpose — " +
          "`@elabs-ai/components-ai`, `@elabs-ai/components-editor` and " +
          "`@elabs-ai/components-viewer` are leaves that may not import one another, and " +
          "`streamdown` deliberately never moves down into `@elabs-ai/components-ui`, or " +
          "every consumer of every foundation component would carry it. One prose source, " +
          "several renderers.",
      },
    },
  },
} satisfies Meta<typeof MarkdownPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

const DOC = `---
title: Migration Plan
status: review
---

# Migration Plan

Move the reporting estate to the new platform. **Scope is frozen.**

:::callout{type="warning" title="Missing component"}
This section needs a component that does not exist yet — track it as a gap.
:::

::metric{label="Migration scope" value="1,245" description="frozen report candidates" delta="+12%"}

:::card{title="Customer objective"}
Consolidate 9 legacy dashboards into a single governed app.
:::

## Timeline

:::timeline
- (done) Draft
- (active) Review
- (pending) Publish
:::

| Phase  | Owner  |
| ------ | ------ |
| Draft  | Manuel |
| Review | Team   |
`;

export const BrandDialect: Story = {
  args: { children: DOC },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Migration Plan" }, { timeout: 8000 }),
    ).toBeVisible();
    await expect(canvas.getByText("Customer objective")).toBeVisible();
    await expect(canvas.getByText("frozen report candidates")).toBeVisible();
  },
};

export const UnknownBlock: Story = {
  name: "Unknown directive → error",
  args: { children: `:::diagram\nnot mapped yet\n:::` },
};

/**
 * `headingActions` — hover affordances beside each heading (the workbench
 * uses it to pin sections as snippet favorites). The slot is revealed on
 * heading hover/focus and stays visible while it contains a pressed toggle.
 */
export const HeadingActions: Story = {
  args: {
    children: `# Migration Plan\n\nIntro paragraph.\n\n## Timeline\n\nPhase one starts in June.`,
    headingActions: (h) => (
      <button
        type="button"
        aria-label={`Pin section “${h.text}”`}
        aria-pressed={h.text === "Timeline"}
        className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-ring"
      >
        <Pin className="size-3.5" aria-hidden="true" />
      </button>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Pin section “Timeline”" }, { timeout: 8000 }),
    ).toBeInTheDocument();
    // The pressed pin stays visible without hover (working-memory grammar).
    await expect(canvas.getByRole("button", { name: "Pin section “Timeline”" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

/**
 * `{#id}` at the end of a heading pins its id: links keep working when the
 * heading is renamed. The marker itself is never shown.
 */
export const ExplicitHeadingIds: Story = {
  args: {
    toc: true,
    children: `::toc\n\n# Migration plan\n\n## What it costs {#budget}\n\nThe id stays \`budget\`, whatever the heading says.\n\n## Timeline\n\nSee [the budget](#budget).`,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole(
      "heading",
      { name: "What it costs" },
      { timeout: 8000 },
    );
    await expect(heading).toHaveAttribute("id", "budget");
    await expect(canvas.getByRole("link", { name: "What it costs" })).toHaveAttribute(
      "href",
      "#budget",
    );
    await expect(canvasElement).not.toHaveTextContent("{#");
  },
};
