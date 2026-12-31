import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { commandsCtx, defaultValueCtx, Editor, editorViewCtx } from "@milkdown/kit/core";
import { commonmark, wrapInHeadingCommand } from "@milkdown/kit/preset/commonmark";
import { TextSelection } from "@milkdown/kit/prose/state";
import { getMarkdown, replaceAll } from "@milkdown/kit/utils";
import { afterEach, expect, test } from "vitest";

import { parseMarkdownOutline } from "../markdown-outline";
import { directivePlugins } from "./directive-nodes";
import { configureHeadingIds, findHeadingById, headingIdPlugins } from "./heading-ids";
import { MarkdownEditor, type MarkdownEditorHandle } from "./markdown-editor";

const editors: Editor[] = [];
afterEach(async () => {
  cleanup();
  await Promise.all(editors.splice(0).map((e) => e.destroy()));
});

async function open(markdown: string) {
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(defaultValueCtx, markdown);
      configureHeadingIds(ctx);
    })
    .use(commonmark)
    .use(headingIdPlugins)
    .use(directivePlugins)
    .create();
  editors.push(editor);
  const view = editor.action((ctx) => ctx.get(editorViewCtx));
  return { editor, view, markdown: () => editor.action(getMarkdown()) };
}

test("#671 — the id is hidden while editing and survives an edit of the heading text", async () => {
  const ref = createRef<MarkdownEditorHandle>();
  render(<MarkdownEditor ref={ref} defaultValue={"# Plan\n\n## Costs {#my_budget}\n"} />);
  const heading = await screen.findByRole("heading", { name: "Costs" });
  expect(heading).toHaveAttribute("id", "my_budget");

  ref.current!.scrollToHeading("my_budget");
  ref.current!.insertAtCursor("Sub");
  await waitFor(() =>
    expect(ref.current!.getMarkdown()).toBe("# Plan\n\n## SubCosts {#my_budget}\n"),
  );
});

test("#671 — a round trip keeps ids, and leaves code spans alone", async () => {
  const doc = "# A {#a_b_c}\n\n## *Bold* {#b}\n\n## Use `x {#c}`\n\n## Plain\n";
  const { markdown } = await open(doc);
  expect(markdown()).toBe(doc);
  const windows = await open(doc.replaceAll("\n", "\r\n"));
  expect(windows.markdown()).toBe(doc);
});

test("#671 — changing the heading level keeps the id; replacing the document does not", async () => {
  const { editor, view, markdown } = await open("## Costs {#budget}\n");
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)));
  editor.action((ctx) => ctx.get(commandsCtx).call(wrapInHeadingCommand.key, 3));
  expect(markdown()).toBe("### Costs {#budget}\n");

  editor.action(replaceAll("## Other\n"));
  expect(markdown()).toBe("## Other\n");
});

test("#671 — an id typed in the editor counts at once and is written unescaped", async () => {
  const { view, markdown } = await open("## Costs\n");
  view.dispatch(view.state.tr.insertText(" {#my_id}", 6));
  expect(findHeadingById(view.state.doc, "my_id")).toBe(1);
  expect(markdown()).toBe("## Costs {#my_id}\n");
});

test("#671 — the editor resolves the same ids as the outline", async () => {
  const doc =
    "# Budget\n\n:::card\n## Costs {#budget}\n:::\n\n> ## Quote\n\n## Costs\n\n## Quote\n\n## Again {#budget}\n";
  const { view } = await open(doc);
  const ids = parseMarkdownOutline(doc).map((i) => i.id);
  expect(ids).toEqual(["budget-2", "budget", "costs", "quote", "budget-1"]);
  const found = ids.map((id) => {
    const pos = findHeadingById(view.state.doc, id);
    return pos === null ? null : view.state.doc.resolve(pos).parent.textContent;
  });
  expect(found).toEqual(["Budget", "Costs", "Costs", "Quote", "Again"]);
});
