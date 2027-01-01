import { createRef } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import { MarkdownEditor, type MarkdownEditorHandle } from "./markdown-editor";
import { waitForPendingMilkdownTeardown } from "./milkdown-react/use-get-editor";

afterEach(async () => {
  cleanup();
  await waitForPendingMilkdownTeardown();
});

test("#684 switching files right after typing reports the edit to its own file", async () => {
  const ref = createRef<MarkdownEditorHandle>();
  const save = vi.fn();
  const editor = (id: string, value: string) => (
    <MarkdownEditor ref={ref} value={value} onChange={(next) => save(id, next)} />
  );
  const { rerender } = render(editor("a", "Alpha\n"));
  await waitFor(() => expect(screen.getByText("Alpha")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("TYPED"));
  rerender(editor("b", "Beta\n"));
  expect(save.mock.calls).toEqual([["a", "TYPEDAlpha\n"]]);
  expect(screen.getByText("Beta")).toBeInTheDocument();

  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  const savedToB = save.mock.calls.filter(([id]) => id === "b").map(([, text]) => text as string);
  expect(savedToB.join()).not.toContain("Alpha");
});
