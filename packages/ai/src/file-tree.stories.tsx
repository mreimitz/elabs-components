import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { ContextAsset } from "./context-panel";
import { FileTree, FileTreeFile, FileTreeFolder, ProducedAssetTree } from "./file-tree";

const meta = {
  title: "AI/FileTree",
  component: FileTree,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof FileTree>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default `code` variant — the IDE source tree (mono, boxed). Unchanged look. */
export const Default: Story = {
  render: () => (
    <FileTree className="max-w-sm" defaultExpanded={new Set(["src"])}>
      <FileTreeFolder path="src" name="src">
        <FileTreeFile path="src/index.ts" name="index.ts" />
        <FileTreeFile path="src/app.tsx" name="app.tsx" />
      </FileTreeFolder>
      <FileTreeFile path="package.json" name="package.json" />
    </FileTree>
  ),
};

/** `document` variant — sans, box-free: for trees of documents, not source. */
export const DocumentVariant: Story = {
  render: () => (
    <FileTree variant="document" className="max-w-sm">
      <FileTreeFile path="board-note.md" name="board-note.md" />
      <FileTreeFile path="summary.md" name="summary.md" />
    </FileTree>
  ),
};

const ASSETS: ContextAsset[] = [
  { id: "board-note", name: "board-note.md", type: "markdown", content: "# Note" },
  { id: "variance-query", name: "variance-check.sql", type: "sql", content: "SELECT 1;" },
  { id: "revenue", name: "revenue.csv", type: "csv", content: "a,b\n1,2" },
  { id: "trend", name: "trend.png", type: "image" },
];

/**
 * ProducedAssetTree — the document-variant preset (#193, research 04 §4):
 * asset-type icons first-class; selection feeds the ContextPanel drill-in.
 */
export const ProducedAssets: Story = {
  render: () => (
    <div className="max-w-80">
      <ProducedAssetTree assets={ASSETS} selectedId="board-note" onSelect={fn()} />
    </div>
  ),
};

/**
 * The tree is one tab stop. Up/Down/Home/End and typing a name move between
 * rows, Right/Left open and close folders, Enter or Space selects.
 */
export const KeyboardNavigation: Story = {
  render: function KeyboardNavigationStory() {
    const [selected, setSelected] = useState<string>();
    return (
      <FileTree className="max-w-sm" selectedPath={selected} onSelect={setSelected}>
        <FileTreeFolder path="src" name="src">
          <FileTreeFolder path="src/lib" name="lib">
            <FileTreeFile path="src/lib/cn.ts" name="cn.ts" />
          </FileTreeFolder>
          <FileTreeFile path="src/index.ts" name="index.ts" />
        </FileTreeFolder>
        <FileTreeFile path="package.json" name="package.json" />
        <FileTreeFile path="README.md" name="README.md" />
      </FileTree>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tree = canvas.getByRole("tree");
    const row = (name: string) => canvas.getByRole("treeitem", { name });
    const expectOneTabStop = async (active: HTMLElement) => {
      const stops = [...tree.querySelectorAll<HTMLElement>("button, [tabindex]")].filter(
        (el) => el.tabIndex === 0,
      );
      await expect(stops).toEqual([active]);
    };

    const src = row("src");
    await expectOneTabStop(src);
    await userEvent.tab();
    await expect(src).toHaveFocus();
    await expect(src).toHaveAccessibleName("src");
    await expect(src).toHaveAttribute("aria-expanded", "false");

    await userEvent.keyboard("{ArrowRight}");
    await expect(src).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{ArrowRight}{ArrowDown}");
    const index = row("index.ts");
    await expect(index).toHaveFocus();
    await expect(index).toHaveAccessibleName("index.ts");
    await expectOneTabStop(index);

    await userEvent.keyboard(" ");
    await expect(index).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{End}");
    await expect(row("README.md")).toHaveFocus();
    await userEvent.keyboard("pa");
    await expect(row("package.json")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(row("package.json")).toHaveAttribute("aria-selected", "true");
    await expect(index).toHaveAttribute("aria-selected", "false");

    await userEvent.keyboard("{Home}{ArrowLeft}");
    await expect(src).toHaveFocus();
    await expect(src).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(canvas.queryByText("index.ts")).not.toBeInTheDocument());
    await expectOneTabStop(src);
  },
};
