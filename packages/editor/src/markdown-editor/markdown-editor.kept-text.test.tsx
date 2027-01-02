import { act, cleanup, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { MarkdownEditor, type MarkdownEditorHandle } from "./markdown-editor";
import { waitForPendingMilkdownTeardown } from "./milkdown-react/use-get-editor";
import { MarkdownWorkspace, type MarkdownWorkspaceHandle } from "../markdown-workspace";

// #697 — text the editor has no place for is saved as it was written.

// The workspace reads the key codes of its shortcuts; its source editor never opens here.
vi.mock("monaco-editor", () => {
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter, i) => [`Key${letter}`, 31 + i]);
  const KeyCode = { Slash: 85, ...Object.fromEntries(letters) };
  return { editor: {}, KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512, WinCtrl: 256 }, KeyCode };
});

afterEach(async () => {
  cleanup();
  await waitForPendingMilkdownTeardown();
});

async function mountEditor(markdown: string) {
  const ref = createRef<MarkdownEditorHandle>();
  const onChange = vi.fn();
  const { container } = render(
    <MarkdownEditor ref={ref} defaultValue={markdown} onChange={onChange} />,
  );
  await waitFor(() => expect(ref.current!.serialized()).not.toBeNull());
  await waitFor(() => expect(container.querySelector(".ProseMirror")).toBeTruthy());
  return { ref, onChange, surface: container.querySelector(".ProseMirror")! };
}

/** Type at the start of the document, where the caret is after loading. */
async function editInWorkspace(markdown: string, typed = "X") {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  const { container } = render(
    <MarkdownWorkspace
      ref={ref}
      defaultMode="wysiwyg"
      defaultValue={markdown}
      onChange={onChange}
    />,
  );
  await waitFor(() => expect(container.querySelector(".ProseMirror")).toBeTruthy());
  // Nothing happens while the editor boots.
  await waitFor(() => {
    act(() => ref.current!.insertAtCursor(typed));
    expect(container.querySelector(".ProseMirror")).toHaveTextContent(typed);
  });
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  return onChange.mock.lastCall?.[0] as string;
}

const FENCE = '```js title="x" {1,3}\nlet a;\n```';
const DEFINITION = '[u]: http://x "t"';
const indent = (text: string, by: string) => text.replace(/^(?=.)/gm, by);

describe("loaded and saved without an edit", () => {
  test.each([
    ["fence info", "```js title=x\na\n```\n"],
    ["fence info without a language", "```title=x\na\n```\n"],
    ["fence info in braces", "```{.a b}\na\n```\n"],
    ["a longer fence", "````md title=x\n```\na\n```\n````\n"],
    ["a definition with a title", `a\n\n${DEFINITION}\n`],
    ["a definition without one", "a\n\n[u]: http://x\n"],
    ["nothing but a definition", `${DEFINITION}\n`],
    ["definitions in a row", "a\n\n[u]: http://x\n[v]: <y z>\n  'two\n  lines'\n\n[w]: /w\n\nb\n"],
    ["a repeated definition", "a\n\n[u]: http://x\n[u]: http://y\n"],
    ["<br>", "a<br>b\n"],
    ["<br/> and <br />", "a<br/>b<br />c <br> d\n"],
    ["<br> at the end, twice", "a<br><br>\n"],
    ["<br> in a heading, bold text and a link", "# a<br>b\n\n**a<br>b** [x<br>y](z)\n"],
    ["<br> in a table", "| a<br>b | c |\n| ------ | - |\n| d<br>e | f |\n"],
    ["frontmatter", "---\nt: 1\n---\n\n# H\n"],
    ["frontmatter right above the text", "---\nt: 1\n---\n# H\n"],
    ["nothing but frontmatter", "---\nt: 1\n---\n"],
    ["malformed frontmatter", "---\nt: a: b\n---\n\nbody\n"],
    ["a quote", `> ${FENCE.replaceAll("\n", "\n> ")}\n>\n> ${DEFINITION}\n>\n> a<br>b\n`],
    ["a list", `* a<br>b\n\n${indent(`${FENCE}\n\n${DEFINITION}`, "  ")}\n`],
    ["a list item that holds only a definition", `* ${DEFINITION}\n`],
    ["a footnote", `a[^1]\n\n[^1]: a<br>b\n\n${indent(`${FENCE}\n\n${DEFINITION}`, "    ")}\n`],
    ["a definition that a directive uses", ":::panel\n[a][u]\n:::\n\n[u]: http://x\n"],
    ["a definition that a directive label uses", "::kpi[see [a][u]]\n\n[u]: http://x\n"],
  ])("%s", async (_name, source) => {
    const { ref } = await mountEditor(source);
    expect(ref.current!.getMarkdown()).toBe(source);
  });

  test.each([
    [
      "a `~~~` fence is written with backticks",
      "~~~js title=x\na\n~~~\n",
      "```js title=x\na\n```\n",
    ],
    [
      "Windows line endings",
      '---\r\nt: 1\r\n---\r\n\r\n[u]: http://x\r\n[v]: y "a\r\nb"\r\n',
      null,
    ],
    ["a used definition is written in its link", "[a][u]\n\n[u]: http://x\n", "[a](http://x)\n"],
    ["a lone <br> is an empty paragraph", "a\n\n<br>\n\nb\n", "a\n\n<br />\n\nb\n"],
    ["a rule on the first line stays a rule", "---\n\na\n\n---\n", "***\n\na\n\n***\n"],
  ])("spelled the editor's way: %s", async (_name, source, expected) => {
    const { ref } = await mountEditor(source);
    expect(ref.current!.getMarkdown()).toBe(expected ?? source.replaceAll("\r\n", "\n"));
  });
});

test("the kept text is on screen as a break or plain text, never as live HTML", async () => {
  const { surface } = await mountEditor(
    `---\nt: 1\n---\n\na<br onclick="x()">b<br>c\n\n[u]: http://x "<img src=y>"\n`,
  );
  expect(surface.querySelectorAll('br[data-type="html-break"]')).toHaveLength(1);
  expect(surface).toHaveTextContent('a<br onclick="x()">bc');
  expect(surface).toHaveTextContent('[u]: http://x "<img src=y>"');
  expect(surface.querySelector("[onclick], a, img[src]")).toBeNull();
  // The preview does not show frontmatter either.
  expect(surface).not.toHaveTextContent("t: 1");
});

test("MarkdownEditor: an edit keeps the frontmatter and the rest", async () => {
  const source = `---\nt: 1\n---\n\na<br>b\n\n${FENCE}\n\n${DEFINITION}\n`;
  const { ref, onChange } = await mountEditor(source);
  act(() => ref.current!.insertAtCursor("X"));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(source.replace("a<br>", "Xa<br>")));
});

describe("MarkdownWorkspace: typing at the start of the document", () => {
  const around = `body<br>two\n\n${FENCE}\n\n${DEFINITION}`;
  test.each([
    ["the fence itself", `${FENCE}\n`, FENCE.replace("let", "Xlet") + "\n"],
    ["a `~~~` fence", "~~~js t=1\na\n~~~\n", "```js t=1\nXa\n```\n"],
    ["a paragraph with <br>", "a<br>b<br/>c\n", "Xa<br>b<br/>c\n"],
    ["a definition on the first line", `${DEFINITION}\n\nb\n`, `X\n\n${DEFINITION}\n\nb\n`],
    ["the block before a definition", `a\n\n${DEFINITION}\n[v]: y\n`, null],
    ["a quote", `> ${around.replaceAll("\n", "\n> ").replaceAll("> \n", ">\n")}\n`, null],
    ["a list", `* ${indent(around, "  ").trimStart()}\n`, null],
    ["a directive", `:::panel\n${around}\n:::\n`, null],
    ["a directive in a directive", `::::card\n:::panel\n${around}\n:::\n::::\n`, null],
    ["a footnote", `[^1]: ${indent(around, "    ").trimStart()}\n`, null],
    ["frontmatter", "---\nt: 1\n---\n# H\n", "---\nt: 1\n---\n# XH\n"],
    ["frontmatter and a list", "---\nt: 1\ntags:\n  - q\n---\n\n- a\n- b\n", null],
    ["frontmatter, Windows line endings", "---\r\nt: 1\r\n---\r\n\r\na\r\n\r\n- b\r\n", null],
    ["frontmatter behind a byte order mark", "\uFEFF---\nt: 1\n---\na\n", null],
    ["malformed frontmatter", "---\nt: a: b\n---\nbody\n", "---\nt: a: b\n---\nXbody\n"],
    ["nothing but frontmatter", "---\r\nt: 1\r\n---\r\n", "---\r\nt: 1\r\n---\r\nX\r\n"],
    ["frontmatter without a last newline", "---\nt: 1\n---", "---\nt: 1\n---\nX\n"],
  ])("%s", async (_name, source, expected) => {
    const saved = await editInWorkspace(source);
    if (expected !== null) {
      expect(saved).toBe(expected);
      return;
    }
    // Spacing in an edited block is the editor's; everything else is as it was.
    const at = saved.indexOf("X");
    const squeeze = (s: string) => s.replace(/\n(?:>? *\n)+/g, "\n");
    expect(squeeze(saved.slice(0, at) + saved.slice(at + 1)).replace(/^\* /gm, "- ")).toBe(
      squeeze(source).replace(/^\* /gm, "- "),
    );
  });
});

test("another document brings its own frontmatter", async () => {
  const ref = createRef<MarkdownEditorHandle>();
  const view = (value: string) => <MarkdownEditor ref={ref} value={value} />;
  const { container, rerender } = render(view("---\nt: 1\n---\n\none\n"));
  await waitFor(() => expect(container.querySelector(".ProseMirror")).toHaveTextContent("one"));
  rerender(view("---\nt: 2\n---\n\none\n"));
  await waitFor(() => expect(ref.current!.getMarkdown()).toBe("---\nt: 2\n---\n\none\n"));
  rerender(view("two\n"));
  await waitFor(() => expect(ref.current!.getMarkdown()).toBe("two\n"));
});

test("revealLine counts the lines of the frontmatter", async () => {
  // Lines of the whole file: `# A` is 5, `# B` is 9.
  const source = "---\nt: 1\n---\n\n# A\n\na\n\n# B\n";
  const { ref } = await mountEditor(source);
  act(() => {
    ref.current!.revealLine(8);
    ref.current!.insertAtCursor("X");
  });
  expect(ref.current!.getMarkdown()).toBe(source.replace("# A", "# XA"));
});
