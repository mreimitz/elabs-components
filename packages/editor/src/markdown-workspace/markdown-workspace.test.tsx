import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef, useState } from "react";
import { afterEach, expect, test, vi } from "vitest";

import type { SlashCommand } from "../markdown-editor/slash";
import {
  hasPendingMilkdownTeardown,
  waitForPendingMilkdownTeardown,
} from "../markdown-editor/milkdown-react/use-get-editor";

// ---------------------------------------------------------------------------
// Monaco mock — extended with revealLine / revealLineInCenter / getLineCount
// for the #273 MarkdownWorkspaceHandle tests, and addAction / onDidBlurEditorText
// / getPosition / getScrolledVisiblePosition for the #271 source slash tests.
// ---------------------------------------------------------------------------
const revealLine = vi.fn();
const revealLineInCenter = vi.fn();
// Default model has 20 lines so range checks pass.
const getLineCount = vi.fn(() => 20);
const addAction = vi.fn(() => ({ dispose: vi.fn() }));

vi.mock("monaco-editor", () => ({
  editor: {
    create: vi.fn(() => ({
      onDidChangeModelContent: vi.fn(() => ({ dispose: vi.fn() })),
      onDidScrollChange: vi.fn(() => ({ dispose: vi.fn() })),
      onDidChangeCursorPosition: vi.fn(() => ({ dispose: vi.fn() })),
      onDidChangeCursorSelection: vi.fn(() => ({ dispose: vi.fn() })),
      onDidBlurEditorText: vi.fn(() => ({ dispose: vi.fn() })),
      getValue: vi.fn(() => ""),
      setValue: vi.fn(),
      // The controlled-value sync effect diffs against the MODEL's value (not
      // the editor's) and applies the result via `executeEdits`. Every model
      // this mock hands out shares the same value the editor's `getValue`
      // reports (`""`), so a no-op sync never fires.
      executeEdits: vi.fn(),
      getSelection: vi.fn(() => null),
      getModel: vi.fn(() => ({
        dispose: vi.fn(),
        getLineCount,
        getValue: vi.fn(() => ""),
        getPositionAt: vi.fn((offset: number) => ({ lineNumber: 1, column: offset })),
      })),
      setModel: vi.fn(),
      updateOptions: vi.fn(),
      dispose: vi.fn(),
      getDomNode: vi.fn(() => null),
      getVisibleRanges: vi.fn(() => []),
      getTopForLineNumber: vi.fn(() => 0),
      setScrollTop: vi.fn(),
      getPosition: vi.fn(() => null),
      getScrolledVisiblePosition: vi.fn(() => null),
      revealLine,
      revealLineInCenter,
      addAction,
      focus: vi.fn(),
    })),
    createModel: vi.fn(() => ({
      dispose: vi.fn(),
      getValue: vi.fn(() => ""),
      getPositionAt: vi.fn((offset: number) => ({ lineNumber: 1, column: offset })),
    })),
    setModelLanguage: vi.fn(),
    defineTheme: vi.fn(),
    setTheme: vi.fn(),
  },
  // KeyMod / KeyCode are used by parseShortcut inside the sourceActions useMemo.
  KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512, WinCtrl: 256 },
  KeyCode: {
    Slash: 85,
    KeyA: 31,
    KeyB: 32,
    KeyC: 33,
    KeyD: 34,
    KeyE: 35,
    KeyF: 36,
    KeyG: 37,
    KeyH: 38,
    KeyI: 39,
    KeyJ: 40,
    KeyK: 41,
    KeyL: 42,
    KeyM: 43,
    KeyN: 44,
    KeyO: 45,
    KeyP: 46,
    KeyQ: 47,
    KeyR: 48,
    KeyS: 49,
    KeyT: 50,
    KeyU: 51,
    KeyV: 52,
    KeyW: 53,
    KeyX: 54,
    KeyY: 55,
    KeyZ: 56,
  },
  Uri: { parse: (s: string) => ({ toString: () => s }) },
  Range: class {
    static fromPositions(start: unknown, end: unknown) {
      return { start, end };
    }
  },
  Selection: class {},
}));

import { MarkdownPreview, type MarkdownPreviewProps } from "../markdown-preview";
import { MarkdownWorkspace, type MarkdownWorkspaceHandle } from "./markdown-workspace";

// #65 — `cleanup()` unmounts synchronously but Milkdown's own `editor.destroy()`
// is async (`@milkdown/ctx` schedules an internal cleanup timer inside it), so
// returning here without waiting let that timer fire after Vitest recycled this
// file's jsdom environment: `ReferenceError: removeEventListener is not defined`.
// Await every pending Milkdown teardown (tracked in `use-get-editor.ts`) before
// the next test's `vi.clearAllMocks()` / setup runs.
afterEach(async () => {
  cleanup();
  await waitForPendingMilkdownTeardown();
  vi.clearAllMocks();
});

test("renders the mode switcher and the WYSIWYG editor", async () => {
  render(<MarkdownWorkspace defaultMode="wysiwyg" defaultValue="# Hello" />);
  expect(screen.getByTestId("markdown-workspace")).toBeInTheDocument();
  // Three modes are offered.
  expect(screen.getByRole("radio", { name: "Source" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Split" })).toBeInTheDocument();
  // Milkdown mounts the heading.
  await waitFor(() => expect(screen.getByText("Hello")).toBeInTheDocument());
});

// #65 — regression lock for the awaitable Milkdown-destroy handle itself. Proves
// (a) unmounting a Milkdown-backed surface registers a real pending teardown
// (not a no-op — a reverted fix would leave nothing tracked and fail the first
// assertion), and (b) awaiting the exposed handle actually drains it rather than
// resolving early. Five mount/unmount cycles back to back so a leak in the
// tracking Set itself (an entry that never gets removed) would also fail.
test("#65 awaits Milkdown teardown on unmount via the exposed handle", async () => {
  for (let i = 0; i < 5; i += 1) {
    const { unmount } = render(<MarkdownWorkspace defaultMode="wysiwyg" defaultValue="# Hello" />);
    await waitFor(() => expect(screen.getByText("Hello")).toBeInTheDocument());

    unmount();
    expect(hasPendingMilkdownTeardown()).toBe(true);

    await waitForPendingMilkdownTeardown();
    expect(hasPendingMilkdownTeardown()).toBe(false);
  }
});

// #270 — focusWriting opt-out
test("focusWriting={false} hides the Focus toggle in wysiwyg mode", () => {
  render(<MarkdownWorkspace defaultMode="wysiwyg" focusWriting={false} />);
  expect(screen.queryByRole("button", { name: /focus writing/i })).toBeNull();
});

test("Focus toggle is present by default in wysiwyg mode (regression guard)", () => {
  render(<MarkdownWorkspace defaultMode="wysiwyg" />);
  expect(screen.getByRole("button", { name: /focus writing/i })).toBeInTheDocument();
});

// #272 — modeSwitch opt-out
test("modeSwitch={false} hides the built-in mode items", () => {
  render(<MarkdownWorkspace modeSwitch={false} mode="split" />);
  expect(screen.queryByRole("radio", { name: "Source" })).toBeNull();
  expect(screen.queryByRole("radio", { name: "Split" })).toBeNull();
  expect(screen.queryByRole("radio", { name: "Preview-edit" })).toBeNull();
  // The formatting toolbar (Bold button) is still present in source/split.
  expect(screen.getByRole("button", { name: "Bold" })).toBeInTheDocument();
});

test("all three mode items present by default (regression guard)", () => {
  render(<MarkdownWorkspace />);
  expect(screen.getByRole("radio", { name: "Source" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Split" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Preview-edit" })).toBeInTheDocument();
});

// #272 — toolbarActions slot
test("toolbarActions renders in the trailing slot when modeSwitch={false}", () => {
  render(<MarkdownWorkspace modeSwitch={false} mode="split" toolbarActions={<button>X</button>} />);
  expect(screen.getByRole("button", { name: "X" })).toBeInTheDocument();
});

// ---------------------------------------------------------------------------
// #273 — MarkdownWorkspaceHandle
// ---------------------------------------------------------------------------

// Helper: render in source mode and wait for the Monaco mock's onMount to fire
// (the mock's `create` is synchronous, so the setMonaco state update fires in
// the same act cycle).
async function renderWithHandle(markdown = "# Section One\n\nParagraph.\n") {
  const ref = createRef<MarkdownWorkspaceHandle>();
  render(<MarkdownWorkspace ref={ref} defaultValue={markdown} defaultMode="source" />);
  // The mock's editor.create fires synchronously, but setMonaco is a state
  // update — wait one tick for it to flush.
  await act(async () => {});
  return ref;
}

test("#273 getElement() returns the root DOM div", async () => {
  const ref = await renderWithHandle();
  const el = ref.current?.getElement();
  expect(el).toBeInstanceOf(HTMLDivElement);
  expect(el).toBe(screen.getByTestId("markdown-workspace"));
});

test("#273 getEditor() returns the mocked Monaco instance after mount", async () => {
  const ref = await renderWithHandle();
  const editor = ref.current?.getEditor();
  expect(editor).toBeTruthy();
  // The mocked editor has revealLineInCenter as a spy.
  expect(typeof editor?.revealLineInCenter).toBe("function");
});

test("#273 revealLine(n) calls revealLineInCenter for in-range line (center default)", async () => {
  const ref = await renderWithHandle();
  act(() => {
    ref.current?.revealLine(5);
  });
  expect(revealLineInCenter).toHaveBeenCalledWith(5);
  expect(revealLine).not.toHaveBeenCalled();
});

test("#273 revealLine(n, { center: false }) calls revealLine (not center)", async () => {
  const ref = await renderWithHandle();
  act(() => {
    ref.current?.revealLine(3, { center: false });
  });
  expect(revealLine).toHaveBeenCalledWith(3);
  expect(revealLineInCenter).not.toHaveBeenCalled();
});

test("#273 revealLine(0) is a no-op (out of range — below 1)", async () => {
  const ref = await renderWithHandle();
  act(() => {
    ref.current?.revealLine(0);
  });
  expect(revealLineInCenter).not.toHaveBeenCalled();
  expect(revealLine).not.toHaveBeenCalled();
});

test("#273 revealLine(999) is a no-op (out of range — above getLineCount)", async () => {
  const ref = await renderWithHandle();
  act(() => {
    ref.current?.revealLine(999);
  });
  expect(revealLineInCenter).not.toHaveBeenCalled();
  expect(revealLine).not.toHaveBeenCalled();
});

test("#273 scrollToHeading resolves slug → line → revealLineInCenter in source mode", async () => {
  // The markdown has "# Section One" as line 1 of the stripped body (no frontmatter).
  // fmOffset = 0, so full-source line = 1.
  const ref = await renderWithHandle("# Section One\n\nParagraph.\n");
  act(() => {
    ref.current?.scrollToHeading("section-one");
  });
  expect(revealLineInCenter).toHaveBeenCalledWith(1);
});

test("#273 scrollToHeading with missing slug is a no-op", async () => {
  const ref = await renderWithHandle("# Actual Heading\n");
  act(() => {
    ref.current?.scrollToHeading("nonexistent-slug");
  });
  expect(revealLineInCenter).not.toHaveBeenCalled();
  expect(revealLine).not.toHaveBeenCalled();
});

test.each(["source", "split"] as const)(
  "#671 scrollToHeading finds an explicit heading id in %s mode",
  async (mode) => {
    const ref = createRef<MarkdownWorkspaceHandle>();
    render(
      <MarkdownWorkspace
        ref={ref}
        defaultMode={mode}
        defaultValue={"# Plan\n\n## Costs {#budget}\n"}
      />,
    );
    await act(async () => {});
    act(() => ref.current?.scrollToHeading("budget"));
    expect(revealLineInCenter).toHaveBeenCalledWith(3);
  },
);

test("#671 scrollToHeading finds an explicit heading id in wysiwyg mode", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  render(
    <MarkdownWorkspace
      ref={ref}
      defaultMode="wysiwyg"
      defaultValue={"# Plan\n\n## Costs {#budget}\n"}
      onChange={onChange}
    />,
  );
  await waitFor(() => expect(screen.getByText("Costs")).toBeInTheDocument());
  // The workspace takes its pre-edit baseline shortly after the editor is up.
  await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
  act(() => {
    ref.current?.scrollToHeading("budget");
    // The caret is now in that heading, so an insert lands there.
    ref.current?.insertAtCursor("Sub");
  });
  await waitFor(() =>
    expect(onChange.mock.lastCall?.[0]).toBe("# Plan\n\n## SubCosts {#budget}\n"),
  );
});

test("#273 getEditor() returns null in wysiwyg mode (source pane not mounted)", () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  render(<MarkdownWorkspace ref={ref} defaultValue="# Hello" defaultMode="wysiwyg" />);
  // In wysiwyg mode the CodeEditor is never mounted so setMonaco never fires.
  expect(ref.current?.getEditor()).toBeNull();
});

// ---------------------------------------------------------------------------
// #271 — source-pane slash menu: CodeEditor action registration
// ---------------------------------------------------------------------------

test("#271 CodeEditor receives a brand.openSlashMenu action when slashMenu is enabled (default)", async () => {
  render(<MarkdownWorkspace defaultMode="source" />);
  // The mock's editor.create fires synchronously; setMonaco is a state update —
  // wait one tick for it to flush so the sourceActions effect fires.
  await act(async () => {});
  expect(addAction).toHaveBeenCalledWith(expect.objectContaining({ id: "brand.openSlashMenu" }));
});

type ActionCall = [{ id: string; label: string; keybindings?: number[] }];

function findActionCall(id: string): ActionCall | undefined {
  const calls = addAction.mock.calls as unknown as ActionCall[];
  return calls.find(([a]) => a.id === id);
}

test("#271 brand.openSlashMenu action label is 'Insert block…'", async () => {
  render(<MarkdownWorkspace defaultMode="source" />);
  await act(async () => {});
  const call = findActionCall("brand.openSlashMenu");
  expect(call?.[0]).toMatchObject({ label: "Insert block…" });
});

test("#271 brand.openSlashMenu action has a keybinding array", async () => {
  render(<MarkdownWorkspace defaultMode="source" />);
  await act(async () => {});
  const call = findActionCall("brand.openSlashMenu");
  expect(Array.isArray(call?.[0].keybindings)).toBe(true);
  expect((call?.[0].keybindings ?? []).length).toBeGreaterThan(0);
});

test("#271 brand.openSlashMenu action is NOT registered when slashMenu={false}", async () => {
  addAction.mockClear();
  render(<MarkdownWorkspace defaultMode="source" slashMenu={false} />);
  await act(async () => {});
  const call = findActionCall("brand.openSlashMenu");
  expect(call).toBeUndefined();
});

test("#271/#299 the source command filter doesn't crash with the default command list", async () => {
  // Regression guard: a run-only WYSIWYG-only command (neither `snippet` NOR
  // `runInSource`) must not reach the source popup. We assert indirectly here
  // (renders without error); the broadened `snippet != null || runInSource`
  // filter is asserted directly below (#299).
  render(<MarkdownWorkspace defaultMode="source" />);
  await act(async () => {});
  expect(screen.getByTestId("markdown-workspace")).toBeInTheDocument();
});

// ---------------------------------------------------------------------------
// #299 — run-only commands (runInSource) in the source-pane slash menu
// ---------------------------------------------------------------------------

test("#299 a run-only command (runInSource, no snippet) appears in the source slash menu", async () => {
  const runInSource = vi.fn();
  const commands: SlashCommand[] = [{ id: "ask-ai", label: "Ask AI", run: () => {}, runInSource }];
  const ref = createRef<MarkdownWorkspaceHandle>();
  render(<MarkdownWorkspace ref={ref} defaultMode="source" slashMenu={{ commands }} />);
  await act(async () => {});

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editor = ref.current?.getEditor() as any;
  editor.getPosition.mockReturnValue({ lineNumber: 1, column: 1 });
  editor.getScrolledVisiblePosition.mockReturnValue({ top: 10, left: 10, height: 20 });
  editor.getDomNode.mockReturnValue(document.createElement("div"));

  act(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (findActionCall("brand.openSlashMenu")?.[0] as any).run();
  });

  expect(screen.getByText("Ask AI")).toBeInTheDocument();
});

test("#299 selecting the run-only command strips the trigger and calls runInSource", async () => {
  const runInSource = vi.fn();
  const commands: SlashCommand[] = [{ id: "ask-ai", label: "Ask AI", run: () => {}, runInSource }];
  const ref = createRef<MarkdownWorkspaceHandle>();
  render(<MarkdownWorkspace ref={ref} defaultMode="source" slashMenu={{ commands }} />);
  await act(async () => {});

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editor = ref.current?.getEditor() as any;
  editor.getPosition.mockReturnValue({ lineNumber: 1, column: 1 });
  editor.getScrolledVisiblePosition.mockReturnValue({ top: 10, left: 10, height: 20 });
  editor.getDomNode.mockReturnValue(document.createElement("div"));

  act(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (findActionCall("brand.openSlashMenu")?.[0] as any).run();
  });

  fireEvent.keyDown(editor.getDomNode(), { key: "Enter" });
  expect(runInSource).toHaveBeenCalledTimes(1);
  expect(runInSource.mock.calls[0]?.[0]?.editor).toBe(editor);
});

// ---------------------------------------------------------------------------
// #684 — one WYSIWYG edit must not delete or repeat other text
// ---------------------------------------------------------------------------

test.each([
  ["a CRLF file", "para one\r\n\r\npara two\r\n\r\npara three\r\n"],
  ["an LF file without blank lines", "para one\n- a\n- b\n"],
])("#684 a WYSIWYG edit in %s changes only the edited line", async (_name, source) => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  render(
    <MarkdownWorkspace ref={ref} defaultMode="wysiwyg" defaultValue={source} onChange={onChange} />,
  );
  await waitFor(() => expect(screen.getByText("para one")).toBeInTheDocument());
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)));

  // The caret starts at the top of the document: this types into the first line.
  act(() => ref.current!.insertAtCursor("Z"));
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange.mock.lastCall?.[0]).toBe(`Z${source}`);
});

test("an edit right beside a directive the editor fails to load keeps the directive (#688)", async () => {
  // Milkdown logs the block it skips.
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  const source = "Before\n\n:::panel\nkeep me\n<div>hi</div>\n:::\n\nAfter\n";
  render(
    <MarkdownWorkspace ref={ref} defaultMode="wysiwyg" defaultValue={source} onChange={onChange} />,
  );
  await waitFor(() => expect(screen.getByText("Before")).toBeInTheDocument());
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
  act(() => ref.current!.insertAtCursor("X"));
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange.mock.lastCall?.[0]).toBe(`X${source}`);
  error.mockRestore();
});

// ---------------------------------------------------------------------------
// #689 — the pre-edit text is recorded when the editor is ready, not on a timer
// ---------------------------------------------------------------------------

const PLAN = "Plan\n\n- a\n- b\n";

test("#689 an edit made as soon as the editor shows its text reaches onChange", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  render(
    <MarkdownWorkspace ref={ref} defaultMode="wysiwyg" defaultValue={PLAN} onChange={onChange} />,
  );
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("FIRST"));
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange.mock.calls).toEqual([[`FIRST${PLAN}`]]);
});

test("#689 the same right after switching into WYSIWYG", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  render(
    <MarkdownWorkspace ref={ref} defaultMode="source" defaultValue={PLAN} onChange={onChange} />,
  );
  fireEvent.click(screen.getByRole("radio", { name: "Preview-edit" }));
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("FIRST"));
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange.mock.calls).toEqual([[`FIRST${PLAN}`]]);
});

test.each(["after the editor is ready", "while the editor boots"])(
  "#689 a document replaced from outside %s is loaded, and the next edit builds on it",
  async (when) => {
    const ref = createRef<MarkdownWorkspaceHandle>();
    const onChange = vi.fn();
    const next = "Other\n\n- c\n- d\n";
    const props = { ref, mode: "wysiwyg" as const, onChange };
    const { rerender } = render(<MarkdownWorkspace {...props} value={PLAN} />);
    if (when.startsWith("after")) {
      await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
    }
    rerender(<MarkdownWorkspace {...props} value={next} />);
    await waitFor(() => expect(screen.getByText("Other")).toBeInTheDocument());
    expect(screen.queryByText("Plan")).toBeNull();
    // Loading it is not an edit.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(onChange).not.toHaveBeenCalled();

    act(() => ref.current!.insertAtCursor("FIRST"));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const merged = onChange.mock.lastCall?.[0] as string;
    expect(merged).toContain("FIRST");
    expect(merged).toContain("Other");
    expect(merged).not.toContain("Plan");
  },
);

test("#689 a controlled host that echoes each edit does not reload the document", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const values: string[] = [];
  function Host() {
    const [value, setValue] = useState(PLAN);
    return (
      <MarkdownWorkspace
        ref={ref}
        mode="wysiwyg"
        value={value}
        onChange={(next) => {
          values.push(next);
          setValue(next);
        }}
      />
    );
  }
  render(<Host />);
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("ONE"));
  await waitFor(() => expect(values).toEqual([`ONE${PLAN}`]));
  // A reload would move the caret away from the end of "ONE".
  act(() => ref.current!.insertAtCursor("TWO"));
  await waitFor(() => expect(values).toEqual([`ONE${PLAN}`, `ONETWO${PLAN}`]));
});

test("#689 unmounting before the editor is ready is silent", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const onChange = vi.fn();
  const { unmount } = render(
    <MarkdownWorkspace defaultMode="wysiwyg" defaultValue={PLAN} onChange={onChange} />,
  );
  unmount();
  await waitForPendingMilkdownTeardown();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(onChange).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});

// ---------------------------------------------------------------------------
// #684 — text the editor cannot show, and edits it has not reported yet
// ---------------------------------------------------------------------------

const PANEL = ":::panel\nkeep me\n<div>hi</div>\n:::\n";

test.each([
  [
    "a container",
    `::::card\nbody\n\n${PANEL}::::\n\nend\n`,
    `::::card\nXbody\n::::\n\n${PANEL}\nend\n`,
  ],
  ["a list", `- body\n\n${PANEL.replace(/^(?=.)/gm, "  ")}- two\n`, `* Xbody\n\n* two\n\n${PANEL}`],
  [
    "a container with a <br>",
    `:::::card\nbody\n\n::::note\nkeep me\n\n<div>hi</div>\n::::\n\n::::note\na<br>b\n::::\n:::::\n`,
    `:::::card\nXbody\n\n::::note\na<br>b\n::::\n:::::\n\n::::note\nkeep me\n\n<div>hi</div>\n::::\n`,
  ],
  [
    "a file with a byte order mark",
    `\uFEFF:::::card\nbody\n\n${PANEL}:::::\n`,
    `\uFEFF:::::card\nXbody\n:::::\n\n${PANEL}`,
  ],
  ["a file with a <br>", `body<br>two\n\n${PANEL}`, `Xbodytwo\n\n${PANEL}`],
])(
  "#684 an edit in %s keeps the directive the editor fails to load",
  async (_, source, expected) => {
    // Milkdown logs the block it skips.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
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
    await waitFor(() => expect(container.querySelector(".ProseMirror")).toHaveTextContent("body"));
    expect(container.querySelector(".ProseMirror")).not.toHaveTextContent("keep me");
    act(() => ref.current!.insertAtCursor("X"));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall?.[0]).toBe(expected);
    error.mockRestore();
  },
);

test("#684 leaving WYSIWYG right after an edit still reports it", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  render(
    <MarkdownWorkspace ref={ref} defaultMode="wysiwyg" defaultValue={PLAN} onChange={onChange} />,
  );
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("LAST"));
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("radio", { name: "Source" }));
  expect(onChange.mock.calls).toEqual([[`LAST${PLAN}`]]);
  // And back again: the edit is in the document.
  fireEvent.click(screen.getByRole("radio", { name: "Preview-edit" }));
  await waitFor(() => expect(screen.getByText("LASTPlan")).toBeInTheDocument());
  expect(onChange).toHaveBeenCalledTimes(1);
});

test("#684 unmounting right after an edit still reports it", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  const { unmount } = render(
    <MarkdownWorkspace ref={ref} defaultMode="wysiwyg" defaultValue={PLAN} onChange={onChange} />,
  );
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("LAST"));
  unmount();
  expect(onChange.mock.calls).toEqual([[`LAST${PLAN}`]]);
});

test("#684 a prop change that rebuilds the editor keeps the edit made right before", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  const props = { ref, mode: "wysiwyg" as const, defaultValue: PLAN, onChange };
  const { rerender } = render(<MarkdownWorkspace {...props} />);
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("LAST"));
  rerender(<MarkdownWorkspace {...props} completions={[]} />);
  expect(onChange.mock.calls).toEqual([[`LAST${PLAN}`]]);
  await waitFor(() => expect(screen.getByText("LASTPlan")).toBeInTheDocument());
});

test("#684 text typed right before an outside value arrives goes to onChange first", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const onChange = vi.fn();
  const props = { ref, mode: "wysiwyg" as const, onChange };
  const { rerender } = render(<MarkdownWorkspace {...props} value={PLAN} />);
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("TYPED"));
  rerender(<MarkdownWorkspace {...props} value={"Other\n"} />);
  expect(onChange.mock.calls).toEqual([[`TYPED${PLAN}`]]);
  // A host that keeps its own value sees that value…
  expect(screen.getByText("Other")).toBeInTheDocument();
  // …and one that stores what it was given gets the typed text back on screen.
  rerender(<MarkdownWorkspace {...props} value={`TYPED${PLAN}`} />);
  expect(screen.getByText("TYPEDPlan")).toBeInTheDocument();
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(onChange).toHaveBeenCalledTimes(1);
});

// The usual host: one workspace without a `key` for every file.
test.each([
  ["on its own", false, "wysiwyg"],
  ["in StrictMode", true, "wysiwyg"],
  ["together with a mode switch", false, "source"],
] as const)(
  "#684 switching files right after typing saves the edit to its own file, %s",
  async (_, strict, nextMode) => {
    const ref = createRef<MarkdownWorkspaceHandle>();
    const save = vi.fn();
    const files = { a: PLAN, b: "Beta\n\nbody\n" };
    function Host({ id, mode }: { id: "a" | "b"; mode: "wysiwyg" | "source" }) {
      const [docs, setDocs] = useState(files);
      return (
        <MarkdownWorkspace
          ref={ref}
          mode={mode}
          value={docs[id]}
          onChange={(next) => {
            save(id, next);
            setDocs((all) => ({ ...all, [id]: next }));
          }}
        />
      );
    }
    const { rerender } = render(<Host id="a" mode="wysiwyg" />, { reactStrictMode: strict });
    await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
    act(() => ref.current!.insertAtCursor("TYPED"));
    rerender(<Host id="b" mode={nextMode} />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(save.mock.calls).toEqual([["a", `TYPED${PLAN}`]]);

    rerender(<Host id="b" mode="wysiwyg" />);
    await waitFor(() => expect(screen.getByText("Beta")).toBeInTheDocument());
    expect(screen.queryByText("TYPEDPlan")).toBeNull();
    act(() => ref.current!.insertAtCursor("MORE"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.lastCall?.[0]).toBe("b");
    expect(save.mock.lastCall?.[1]).toContain("MORE");
  },
);

test.each(["waiting", "unmounting"])(
  "#684 a new onChange without a new value gets the pending edit (%s)",
  async (how) => {
    const ref = createRef<MarkdownWorkspaceHandle>();
    const [first, second] = [vi.fn(), vi.fn()];
    const props = { ref, mode: "wysiwyg" as const, value: PLAN };
    const { rerender, unmount } = render(<MarkdownWorkspace {...props} onChange={first} />);
    await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
    act(() => ref.current!.insertAtCursor("TYPED"));
    rerender(<MarkdownWorkspace {...props} onChange={second} />);
    if (how === "unmounting") unmount();
    await waitFor(() => expect(second.mock.calls).toEqual([[`TYPED${PLAN}`]]));
    expect(first).not.toHaveBeenCalled();
  },
);

test("#684 a host that trims or formats the value does not move the caret", async () => {
  const ref = createRef<MarkdownWorkspaceHandle>();
  const values: string[] = [];
  function Host() {
    const [value, setValue] = useState(PLAN);
    return (
      <MarkdownWorkspace
        ref={ref}
        mode="wysiwyg"
        value={value}
        onChange={(next) => {
          values.push(next);
          setValue(next.trim().replaceAll("- ", "+ "));
        }}
      />
    );
  }
  render(<Host />);
  await waitFor(() => expect(screen.getByText("Plan")).toBeInTheDocument());
  act(() => ref.current!.insertAtCursor("ONE"));
  await waitFor(() => expect(values).toHaveLength(1));
  act(() => ref.current!.insertAtCursor("TWO"));
  await waitFor(() => expect(values).toHaveLength(2));
  // Merged onto what the host made of it, at the place the caret was left.
  expect(values[1]).toBe("ONETWOPlan\n\n+ a\n+ b");
});

// ---------------------------------------------------------------------------
// #670 — preview options in split mode
// ---------------------------------------------------------------------------

const PREVIEW_DOC =
  "# Doc\n\n:::kpi{value=1}\nbody\n:::\n\nSee [[Note]] and [x](https://e.com)\n\n![[Other]]\n";

test("#670 split mode renders extensions, embeds and wikilinks like MarkdownPreview", () => {
  const options: Pick<
    MarkdownPreviewProps,
    "extensions" | "resolveWikilink" | "resolveTransclusion"
  > = {
    extensions: {
      directives: [{ name: "kpi", render: ({ attributes }) => <b>KPI {attributes.value}</b> }],
    },
    resolveWikilink: (target) => `https://vault.test/${target}`,
    resolveTransclusion: (target) => `Embedded ${target}`,
  };
  const alone = render(<MarkdownPreview {...options}>{PREVIEW_DOC}</MarkdownPreview>);
  const expected = screen.getByTestId("markdown-preview").innerHTML;
  alone.unmount();

  render(<MarkdownWorkspace defaultMode="split" defaultValue={PREVIEW_DOC} {...options} />);
  const preview = screen.getByTestId("markdown-preview");
  expect(preview.innerHTML).toBe(expected);
  expect(preview).toHaveTextContent("KPI 1");
  expect(preview).toHaveTextContent("Embedded Other");
  expect(preview.querySelector('a[href^="https://vault.test/Note"]')).toHaveTextContent("Note");
});

test("#670 without the options split mode renders a plain MarkdownPreview", () => {
  const alone = render(<MarkdownPreview>{PREVIEW_DOC}</MarkdownPreview>);
  const expected = screen.getByTestId("markdown-preview").innerHTML;
  alone.unmount();
  render(<MarkdownWorkspace defaultMode="split" defaultValue={PREVIEW_DOC} />);
  expect(screen.getByTestId("markdown-preview").innerHTML).toBe(expected);
  expect(expected).toContain("Unknown block: kpi");
});

// ---------------------------------------------------------------------------
// #669 — custom directive views in the WYSIWYG pane
// ---------------------------------------------------------------------------

test("#669 a view's change touches only its own directive's text", async () => {
  const onChange = vi.fn();
  const untouched = "::kpi{ title='A \"B\"'  value=1 .wide}\n\n* odd   list\n* two\n";
  render(
    <MarkdownWorkspace
      defaultMode="wysiwyg"
      defaultValue={`${untouched}\n::kpi{value='5'}\n`}
      onChange={onChange}
      directiveViews={{
        kpi: ({ attributes, updateAttributes }) => (
          <button type="button" onClick={() => updateAttributes({ ...attributes, value: "6" })}>
            Raise {attributes.value}
          </button>
        ),
      }}
    />,
  );
  const button = await screen.findByRole("button", { name: "Raise 5" });
  // The workspace takes its pre-edit baseline shortly after the editor is up.
  await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
  fireEvent.click(button);
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange.mock.lastCall?.[0]).toBe(`${untouched}\n::kpi{value="6"}\n`);
});
