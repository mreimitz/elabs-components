import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { DirectiveViewProps } from "./custom-directive-view";
import type * as HeadingIds from "./heading-ids";
import { MarkdownEditor, type MarkdownEditorHandle } from "./markdown-editor";
import { waitForPendingMilkdownTeardown } from "./milkdown-react/use-get-editor";
import { MarkdownWorkspace, type MarkdownWorkspaceHandle } from "../markdown-workspace";

// The workspace reads the key codes of its shortcuts; its source editor never opens here.
vi.mock("monaco-editor", () => {
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter, i) => [`Key${letter}`, 31 + i]);
  const KeyCode = { Slash: 85, ...Object.fromEntries(letters) };
  return { editor: {}, KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512, WinCtrl: 256 }, KeyCode };
});

// Content the parser cannot build, which no markdown produces today: "throws!"
// becomes a node nothing handles, "drops!" bare text where only blocks fit, and
// "hides!" a quote that is skipped on its own.
vi.mock("./heading-ids", async (importOriginal) => {
  const actual = await importOriginal<typeof HeadingIds>();
  const { $remark } = await import("@milkdown/kit/utils");
  type Mdast = { type: string; value?: string; children?: Mdast[] };
  const walk = (node: Mdast) => {
    if (!node.children) return;
    node.children = node.children.map((child) => {
      const text = child.type === "paragraph" ? child.children?.[0]?.value : undefined;
      if (text === "throws!") return { type: "mystery" };
      if (text === "drops!") return { type: "text", value: text };
      if (text === "hides!") {
        return { ...child, type: "blockquote", children: [{ type: "text", value: text }] };
      }
      walk(child);
      return child;
    });
  };
  const unbuildable = $remark("unbuildable", () => () => (tree) => walk(tree as Mdast));
  return { ...actual, headingIdPlugins: [...actual.headingIdPlugins, ...unbuildable] };
});

afterEach(async () => {
  cleanup();
  await waitForPendingMilkdownTeardown();
  vi.restoreAllMocks();
});

async function mount(markdown: string, props: Partial<Parameters<typeof MarkdownEditor>[0]> = {}) {
  const ref = createRef<MarkdownEditorHandle>();
  const { container } = render(<MarkdownEditor ref={ref} defaultValue={markdown} {...props} />);
  await waitFor(() => expect(container.querySelector(".ProseMirror")).toBeTruthy());
  const directive = await waitFor(() => {
    const el = container.querySelector("[data-brand-directive]");
    expect(el).toBeTruthy();
    return el!;
  });
  return { ref, directive, markdown: () => ref.current!.getMarkdown() };
}

const HTML_TABLE = "<table>\n  <tr><td>cell</td></tr>\n</table>";

describe("#688 — raw HTML in a container directive", () => {
  test.each([
    ["only HTML", ":::panel\n<div>hi</div>\n:::", ["<div>hi</div>"]],
    [
      "HTML between text",
      ":::panel\nkeep me\n\n<div>hi</div>\n\nand me\n:::",
      ["keep me", "<div>hi</div>", "and me"],
    ],
    [
      "a built-in card",
      ':::card{title="T"}\nkeep me\n\n<div>hi</div>\n:::',
      ["keep me", "<div>hi</div>"],
    ],
    ["a markdown table", ":::panel\n| a | b |\n| - | - |\n| 1 | 2 |\n\n<hr>\n:::", ["1", "<hr>"]],
    ["an HTML table", `:::panel\n${HTML_TABLE}\n:::`, ["<td>cell</td>", "</table>"]],
    ["a comment", ":::panel\n<!-- a\n\nnote -->\n\nkeep me\n:::", ["note -->", "keep me"]],
    ["an unclosed comment", ":::panel\nkeep me\n\n<!-- open\n:::", ["keep me", "<!-- open"]],
    ["an unclosed tag", ":::panel\n<div>\n\nkeep me\n:::", ["<div>", "keep me"]],
    [
      "a nested container",
      "::::panel\nkeep me\n\n:::card\n<div>hi</div>\n:::\n::::",
      ["keep me", "<div>hi</div>"],
    ],
    ["a quote", `> :::panel\n> keep me\n>\n> <div>hi</div>\n> :::`, ["keep me", "<div>hi</div>"]],
    ["a list", `* item\n\n  :::panel\n  keep me\n\n  <div>hi</div>\n  :::`, ["<div>hi</div>"]],
    ["a footnote", ":::panel\ntext[^1]\n\n[^1]: <div>hi</div>\n:::", ["text", "<div>hi</div>"]],
  ])("is on screen and kept by an edit elsewhere: %s", async (_name, source, shown) => {
    const doc = `Before\n\n${source}\n\nAfter\n`;
    const { ref, directive, markdown } = await mount(doc);
    for (const text of shown) expect(directive.textContent).toContain(text);
    expect(ref.current!.serialized()).toBe(doc);
    act(() => ref.current!.insertAtCursor("X"));
    await waitFor(() => expect(markdown()).toBe(`X${doc}`));
  });

  test("a registered view gets the HTML in its editable content", async () => {
    const Panel = ({ attributes, children }: DirectiveViewProps) => (
      <section aria-label={attributes.title}>{children}</section>
    );
    const doc = `:::panel{title='Mine'}\nkeep me\n\n${HTML_TABLE}\n:::\n`;
    const { markdown } = await mount(doc, { directiveViews: { panel: Panel } });
    const panel = await screen.findByRole("region", { name: "Mine" });
    expect(panel).toHaveTextContent("keep me");
    expect(panel).toHaveTextContent("<td>cell</td>");
    expect(markdown()).toBe(doc);
  });
});

describe("#688 — a directive that cannot be built keeps its text and shows the alert", () => {
  test.each(["throws!", "drops!", "hides!"])("content that %s", async (bad) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const doc = `Before\n\n:::card[L]{title='T'}\n* keep me\n\n${bad}\n:::\n\nAfter\n`;
    const { ref, directive, markdown } = await mount(doc);
    expect(screen.getByRole("note")).toHaveTextContent("Unknown block: card");
    expect(directive).toHaveTextContent(`* keep me ${bad}`);
    expect(ref.current!.serialized()).toBe(doc);
    act(() => ref.current!.insertAtCursor("X"));
    await waitFor(() => expect(markdown()).toBe(`X${doc}`));
  });

  test.each([
    ["deep inside", ":::card\nkeep me\n\n> drops!\n:::"],
    ["in a quote", "> :::card[L]{a='1'}\n> * keep me\n>\n> throws!\n> :::"],
    ["in a list", "* item\n\n  :::card\n  > keep me\n\n  drops!\n  :::"],
  ])("%s", async (_name, source) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const doc = `Before\n\n${source}\n\nAfter\n`;
    const { directive, markdown } = await mount(doc);
    expect(directive).toHaveTextContent("Unknown block: card");
    expect(directive).toHaveTextContent("keep me");
    expect(markdown()).toBe(doc);
  });

  test("only the innermost one falls back", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const doc = "::::panel\nouter\n\n:::card\nthrows!\n:::\n\n:::card\nfine\n:::\n::::\n";
    const { markdown } = await mount(doc, {
      directiveViews: { panel: ({ children }) => <section aria-label="P">{children}</section> },
    });
    expect(await screen.findByRole("region", { name: "P" })).toHaveTextContent("outer");
    expect(screen.getAllByRole("note")).toHaveLength(1);
    expect(screen.getByRole("note")).toHaveTextContent("throws!");
    expect(markdown()).toBe(doc);
  });
});

describe("#688 — in a workspace, an edit beside the directive writes its text once", () => {
  const edited = async (source: string, shown: string) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ref = createRef<MarkdownWorkspaceHandle>();
    const onChange = vi.fn();
    const { container } = render(
      <MarkdownWorkspace
        ref={ref}
        defaultMode="wysiwyg"
        defaultValue={source}
        onChange={onChange}
      />,
    );
    await waitFor(() => expect(container.querySelector(".ProseMirror")).toHaveTextContent(shown));
    act(() => ref.current!.insertAtCursor("X"));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    return { saved: onChange.mock.lastCall?.[0] as string, container };
  };

  const HTML = ":::panel{a='1'}\nkeep me\n<div>hi</div>\n:::\n";
  const BROKEN = ":::panel{a='1'}\n* keep me\n\nhides!\n:::\n";
  test.each([
    ["raw HTML, in the block above", `body\n\n${HTML}\nend\n`],
    ["raw HTML, in the card around it", `::::card\nbody\n\n${HTML}::::\n\nend\n`],
    ["a directive shown as source, in the block above", `body\n\n${BROKEN}\nend\n`],
    ["a directive shown as source, in the card around it", `::::card\nbody\n\n${BROKEN}::::\n`],
  ])("%s", async (_name, source) => {
    const { saved, container } = await edited(source, "keep me");
    expect(saved).toBe(source.replace("body", "Xbody"));
    expect(container.querySelector(".ProseMirror")).toHaveTextContent("keep me");
  });

  test("a directive shown as source, in the list around it", async () => {
    const source = `* body\n\n${BROKEN.replace(/^(?=.)/gm, "  ")}* two\n`;
    const { saved } = await edited(source, "keep me");
    for (const text of ["Xbody", "keep me", "hides!", "two"]) {
      expect(saved.split(text)).toHaveLength(2);
    }
  });

  test("a block that is skipped and not shown is still put back", async () => {
    const { saved, container } = await edited("- body\n\n  hides!\n- two\n", "body");
    expect(container.querySelector(".ProseMirror")).not.toHaveTextContent("hides!");
    expect(saved).toBe("* Xbody\n\n* two\n\nhides!\n");
  });
});
