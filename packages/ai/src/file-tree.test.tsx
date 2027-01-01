import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ContextAsset } from "./context-panel";
import {
  FileTree,
  FileTreeActions,
  FileTreeFile,
  FileTreeFolder,
  ProducedAssetTree,
} from "./file-tree";

describe("FileTree folder icons", () => {
  it("color them with a semantic token, not a raw palette color (theme-safe)", () => {
    const { container } = render(
      <FileTree defaultExpanded={new Set(["src"])}>
        <FileTreeFolder path="src" name="src">
          <FileTreeFile path="src/index.ts" name="index.ts" />
        </FileTreeFolder>
      </FileTree>,
    );

    // Regression lock for #4: no raw Tailwind palette color anywhere in the tree.
    expect(container.querySelector('[class*="text-blue-"]')).toBeNull();

    // The folder glyph adapts per theme via the semantic primary token.
    expect(container.querySelector("svg.text-primary")).not.toBeNull();

    // The file glyph stays muted-foreground (the contrast that surfaced the bug).
    expect(container.querySelector("svg.text-muted-foreground")).not.toBeNull();
  });
});

describe("FileTreeFolder expand/collapse control (accessibility.md — icon-only controls need aria-label)", () => {
  it("names the chevron toggle, and flips the name with expanded state", async () => {
    const user = userEvent.setup();
    render(
      <FileTree defaultExpanded={new Set()}>
        <FileTreeFolder path="src" name="src">
          <FileTreeFile path="src/index.ts" name="index.ts" />
        </FileTreeFolder>
      </FileTree>,
    );

    const toggle = screen.getByRole("button", { name: "Expand src" });
    expect(toggle).toBeInTheDocument();

    await user.click(toggle);

    expect(screen.getByRole("button", { name: "Collapse src" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Expand src" })).not.toBeInTheDocument();
  });
});

describe("FileTree variant axis (#193, research 04 §4 ASSET-1)", () => {
  it("keeps the IDE look by default (code variant — non-breaking)", () => {
    const { container } = render(
      <FileTree>
        <FileTreeFile path="index.ts" name="index.ts" />
      </FileTree>,
    );
    const root = container.firstChild as HTMLElement;
    expect(root).toHaveClass("font-mono");
    expect(root).toHaveClass("border");
    expect(root).toHaveClass("bg-background");
  });

  it("document variant drops the mono font and the hard box", () => {
    const { container } = render(
      <FileTree variant="document">
        <FileTreeFile path="note.md" name="note.md" />
      </FileTree>,
    );
    const root = container.firstChild as HTMLElement;
    expect(root).not.toHaveClass("font-mono");
    expect(root).not.toHaveClass("border");
    expect(root).toHaveClass("text-body");
  });
});

describe("ProducedAssetTree (#193 — the document-variant preset)", () => {
  const ASSETS: ContextAsset[] = [
    { id: "note", name: "board-note.md", type: "markdown", content: "# Note" },
    { id: "rev", name: "revenue.csv", type: "csv", content: "a,b" },
  ];

  it("renders document-variant rows with asset-type icons and selects the ASSET", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<ProducedAssetTree assets={ASSETS} onSelect={onSelect} />);

    const root = container.firstChild as HTMLElement;
    expect(root).not.toHaveClass("font-mono");
    // One glyph per asset, hidden from AT (decorative — the name labels the row).
    expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);

    await user.click(screen.getByText("revenue.csv"));
    expect(onSelect).toHaveBeenCalledWith(ASSETS[1]);
  });

  it("renders a real empty state for no assets", () => {
    render(<ProducedAssetTree assets={[]} />);
    expect(screen.getByText("No assets produced yet.")).toBeInTheDocument();
  });

  it("draws a FILE-BACKED asset from its own name, not from the closed type union", () => {
    // A PDF reaches the rail through the `renderPreview` seam typed `code`,
    // because `ContextAssetType` is deliberately closed (ADR 0024 §6). The
    // type-keyed glyph would draw it as source; its name knows better.
    const { container } = render(
      <ProducedAssetTree
        assets={[
          { id: "src", name: "query.ts", type: "code", content: "const a = 1;" },
          {
            id: "pdf",
            name: "audit.pdf",
            type: "code",
            mediaType: "application/pdf",
            source: { kind: "url", url: "/audit.pdf", name: "audit.pdf" },
          },
        ]}
      />,
    );
    const [code, pdf] = [...container.querySelectorAll("svg")];
    expect(code?.getAttribute("class")).toContain("file-code");
    expect(pdf?.getAttribute("class")).toContain("file-text");
  });
});

describe("FileTree keyboard model (RM-222 — WCAG 2.1.1, 2.4.7, 4.1.2)", () => {
  function Example({
    onSelect,
    onExpandedChange,
  }: {
    onSelect?: (path: string) => void;
    onExpandedChange?: (expanded: Set<string>) => void;
  }) {
    const [selected, setSelected] = useState<string>();
    return (
      <>
        <button type="button">before</button>
        <FileTree
          selectedPath={selected}
          onExpandedChange={onExpandedChange}
          onSelect={(path) => {
            setSelected(path);
            onSelect?.(path);
          }}
        >
          <FileTreeFolder path="src" name="src">
            <FileTreeFolder path="src/lib" name="lib">
              <FileTreeFile path="src/lib/cn.ts" name="cn.ts" />
            </FileTreeFolder>
            <FileTreeFile path="src/index.ts" name="index.ts" />
          </FileTreeFolder>
          <FileTreeFile path="package.json" name="package.json" />
          <FileTreeFile path="README.md" name="README.md" />
        </FileTree>
        <button type="button">after</button>
      </>
    );
  }
  const item = (name: string) => screen.getByRole("treeitem", { name });
  const tabStops = () =>
    [...screen.getByRole("tree").querySelectorAll<HTMLElement>("button, [tabindex]")].filter(
      (el) => el.tabIndex === 0,
    );

  it("is ONE tab stop, before and after moving inside it", async () => {
    const user = userEvent.setup();
    render(<Example />);
    expect(tabStops()).toEqual([item("src")]);

    await user.tab();
    await user.tab();
    expect(item("src")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item("package.json")).toHaveFocus();
    expect(tabStops()).toEqual([item("package.json")]);

    await user.tab();
    expect(screen.getByRole("button", { name: "after" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(item("package.json")).toHaveFocus();
  });

  it("expands, enters, leaves and collapses with Right and Left", async () => {
    const user = userEvent.setup();
    const onExpandedChange = vi.fn();
    render(<Example onExpandedChange={onExpandedChange} />);
    act(() => item("src").focus());
    expect(item("src")).toHaveAttribute("aria-expanded", "false");

    await user.keyboard("{ArrowRight}");
    expect(item("src")).toHaveAttribute("aria-expanded", "true");
    expect(item("src")).toHaveFocus();
    expect(onExpandedChange).toHaveBeenLastCalledWith(new Set(["src"]));

    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(item("cn.ts")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(item("lib")).toHaveFocus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}{ArrowLeft}");
    expect(item("src")).toHaveFocus();
    expect(item("src")).toHaveAttribute("aria-expanded", "false");
  });

  it("walks visible rows with Up, Down, Home, End and typeahead", async () => {
    const user = userEvent.setup();
    render(<Example />);
    act(() => item("src").focus());
    await user.keyboard("{End}");
    expect(item("README.md")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(item("package.json")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(item("src")).toHaveFocus();
    await user.keyboard("re");
    expect(item("README.md")).toHaveFocus();
  });

  it("selects with Enter and Space, and Space does not scroll the page", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Example onSelect={onSelect} />);
    act(() => item("src").focus());
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenLastCalledWith("src");
    expect(item("src")).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowDown}");
    const space = createEvent.keyDown(item("package.json"), { key: " " });
    fireEvent(item("package.json"), space);
    expect(space.defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith("package.json");
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(item("package.json")).toHaveAttribute("aria-selected", "true");
    expect(item("src")).toHaveAttribute("aria-selected", "false");
  });

  it("leaves browser shortcuts alone", () => {
    render(<Example />);
    act(() => item("src").focus());
    const back = createEvent.keyDown(item("src"), { key: "ArrowRight", altKey: true });
    fireEvent(item("src"), back);
    expect(back.defaultPrevented).toBe(false);
    expect(item("src")).toHaveAttribute("aria-expanded", "false");
  });

  it("names a folder by itself, not by its children, and nests group in treeitem", () => {
    render(
      <FileTree defaultExpanded={new Set(["src"])}>
        <FileTreeFolder path="src" name="src">
          <FileTreeFile path="src/index.ts" name="index.ts" />
        </FileTreeFolder>
      </FileTree>,
    );
    const [folder, file] = screen.getAllByRole("treeitem");
    expect(folder).toHaveAccessibleName("src");
    expect(file).toHaveAccessibleName("index.ts");
    expect(file).not.toHaveAttribute("aria-expanded");
    const group = screen.getByRole("group");
    expect(folder).toContainElement(group);
    expect(group).toContainElement(file!);
  });

  it("starts on the selected row, and recovers when the active row is removed", () => {
    const tree = (files: string[]) => (
      <FileTree selectedPath="b">
        {files.map((f) => (
          <FileTreeFile key={f} path={f} name={f} />
        ))}
      </FileTree>
    );
    const { rerender } = render(tree(["a", "b"]));
    expect(tabStops()).toEqual([item("b")]);
    rerender(tree(["a", "c"]));
    expect(tabStops()).toEqual([item("a")]);
  });

  it("keeps the tab stop when a row unmounts without the tree re-rendering", async () => {
    const user = userEvent.setup();
    function Rows() {
      const [gone, setGone] = useState(false);
      return (
        <>
          {gone ? null : <FileTreeFile path="a" name="a" onClick={() => setGone(true)} />}
          <FileTreeFile path="b" name="b" />
        </>
      );
    }
    render(
      <FileTree>
        <Rows />
      </FileTree>,
    );
    await user.click(item("a"));
    expect(tabStops()).toEqual([item("b")]);
  });

  it("moves focus to the folder row when its controls are clicked", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Example onSelect={onSelect} />);
    await user.click(screen.getByRole("button", { name: "Expand src" }));
    expect(item("src")).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
    await user.keyboard("{ArrowDown}");
    expect(item("lib")).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "src" }));
    expect(onSelect).toHaveBeenCalledWith("src");
    expect(item("src")).toHaveAttribute("aria-expanded", "true");
  });

  it("does not take keys or focus from controls inside a row", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onRename = vi.fn();
    render(
      <FileTree onSelect={onSelect}>
        <FileTreeFile path="a" name="a">
          a
          <FileTreeActions>
            <button type="button" onClick={onRename}>
              Rename
            </button>
          </FileTreeActions>
        </FileTreeFile>
      </FileTree>,
    );
    const rename = screen.getByRole("button", { name: "Rename" });
    await user.tab();
    await user.tab();
    expect(rename).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("runs a consumer onKeyDown first and lets it opt out", async () => {
    const user = userEvent.setup();
    const onKeyDown = vi.fn((e: React.KeyboardEvent) => e.preventDefault());
    render(
      <FileTree onKeyDown={onKeyDown}>
        <FileTreeFile path="a" name="a" />
        <FileTreeFile path="b" name="b" />
      </FileTree>,
    );
    act(() => item("a").focus());
    await user.keyboard("{ArrowDown}");
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(item("a")).toHaveFocus();
  });
});
