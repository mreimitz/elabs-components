/**
 * Saving right after typing, with the REAL WYSIWYG editor inside the dialogs. The
 * editor reports an edit up to 200 ms late, and Save must not miss it.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

// Only the source pane uses Monaco, which cannot load in jsdom.
vi.mock("../code-editor", () => ({ CodeEditor: () => null }));
vi.mock("monaco-editor", () => ({
  KeyCode: {
    Slash: 90,
    ...Object.fromEntries([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((key, i) => [`Key${key}`, 31 + i])),
  },
  KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512 },
}));

import { waitForPendingMilkdownTeardown } from "../markdown-editor/milkdown-react/use-get-editor";
import { IterationBuilderDialog } from "./iteration-builder-dialog";
import { IterationTemplateDialog } from "./template-dialog";

afterEach(async () => {
  cleanup();
  await waitForPendingMilkdownTeardown();
});

/** Insert text the way a user can in jsdom: by pasting it at the caret. */
async function paste(text: string) {
  const surface = await waitFor(() => {
    const element = document.querySelector<HTMLElement>(".ProseMirror");
    expect(element).toHaveTextContent("Cell");
    return element!;
  });
  const getData = (type: string) => (type === "text/plain" ? text : "");
  fireEvent.paste(surface, { clipboardData: { getData, files: [], items: [], types: [] } });
  await waitFor(() => expect(surface).toHaveTextContent(`${text}Cell`), { interval: 5 });
}

test("IterationTemplateDialog saves the text typed right before", async () => {
  const onSave = vi.fn();
  render(
    <IterationTemplateDialog
      open
      onOpenChange={() => {}}
      template={"Cell\n\n- a\n- b\n"}
      mode="wysiwyg"
      onSave={onSave}
    />,
  );
  await paste("LAST");
  fireEvent.click(screen.getByRole("button", { name: "Save template" }));
  expect(onSave.mock.calls).toEqual([["LASTCell\n\n- a\n- b\n"]]);
});

test("IterationBuilderDialog saves the text typed right before", async () => {
  const onSave = vi.fn();
  render(
    <IterationBuilderDialog
      open
      onOpenChange={() => {}}
      value={{ kind: "iterate", as: "item", layout: "stacked", values: ["x"], template: "Cell" }}
      onSave={onSave}
    />,
  );
  fireEvent.click(screen.getByRole("radio", { name: "Preview-edit" }));
  await paste("LAST");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onSave.mock.lastCall?.[0]).toContain("LASTCell");
});
