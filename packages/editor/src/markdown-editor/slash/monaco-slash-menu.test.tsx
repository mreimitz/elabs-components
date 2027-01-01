/**
 * Unit tests for `MonacoSlashMenu`'s run-only command selection (#299) —
 * `runInSource` appears alongside `snippet` in the source-pane menu, wins over
 * `snippet` when both select paths fire (Enter/Tab AND click), strips the
 * typed `/query` trigger first, and a snippet-only command is unaffected.
 *
 * Monaco can't render in jsdom, so `monaco-editor` is mocked (the
 * `markdown-workspace.test.tsx` precedent) and a hand-built editor object
 * stands in for `MonacoCodeEditor` (the `editor-content-access.test.ts`
 * precedent) — `MonacoSlashMenu` only calls a handful of methods on it.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { IRange } from "monaco-editor";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("monaco-editor", () => ({
  Selection: class {},
  Range: class {},
}));

import { MonacoSlashMenu } from "./monaco-slash-menu";
import type { SlashCommand } from "./brand-slash-commands";

function makeEditor() {
  const domNode = document.createElement("div");
  return {
    getPosition: vi.fn(() => ({ lineNumber: 1, column: 5 })),
    getScrolledVisiblePosition: vi.fn(() => ({ top: 20, left: 10, height: 20 })),
    getDomNode: vi.fn(() => domNode),
    onDidScrollChange: vi.fn(() => ({ dispose: vi.fn() })),
    onDidChangeCursorPosition: vi.fn(() => ({ dispose: vi.fn() })),
    onDidBlurEditorText: vi.fn(() => ({ dispose: vi.fn() })),
    executeEdits: vi.fn(),
    getModel: vi.fn(() => ({ getValue: vi.fn(() => ""), getValueInRange: vi.fn(() => "") })),
    getSelection: vi.fn(() => null),
    focus: vi.fn(),
    domNode,
  };
}

const triggerRange: IRange = {
  startLineNumber: 1,
  startColumn: 1,
  endLineNumber: 1,
  endColumn: 2,
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("MonacoSlashMenu — run-only commands (#299)", () => {
  it("renders a run-only command (no snippet) alongside snippet commands", () => {
    const editor = makeEditor();
    const runOnly: SlashCommand = {
      id: "ask-ai",
      label: "Ask AI",
      run: () => {},
      runInSource: vi.fn(),
    };
    render(
      <MonacoSlashMenu
        editor={editor as never}
        commands={[runOnly]}
        open
        onOpenChange={vi.fn()}
        triggerRange={triggerRange}
      />,
    );
    expect(screen.getByText("Ask AI")).toBeInTheDocument();
  });

  it("Enter strips the typed trigger, calls runInSource with editor+range+content, closes, and refocuses", () => {
    const editor = makeEditor();
    const runInSource = vi.fn();
    const runOnly: SlashCommand = { id: "ask-ai", label: "Ask AI", run: () => {}, runInSource };
    const onOpenChange = vi.fn();
    render(
      <MonacoSlashMenu
        editor={editor as never}
        commands={[runOnly]}
        open
        onOpenChange={onOpenChange}
        triggerRange={triggerRange}
      />,
    );

    fireEvent.keyDown(editor.domNode, { key: "Enter" });

    // The `/query` trigger is stripped BEFORE runInSource fires.
    expect(editor.executeEdits).toHaveBeenCalledWith("brand-slash-typed", [
      { range: triggerRange, text: "" },
    ]);
    expect(runInSource).toHaveBeenCalledTimes(1);
    const ctx = runInSource.mock.calls[0]?.[0];
    expect(ctx?.editor).toBe(editor);
    expect(ctx?.range).toBe(triggerRange);
    expect(typeof ctx?.content.getText).toBe("function");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(editor.focus).toHaveBeenCalledTimes(1);
  });

  it("clicking the option (the mouse path) calls runInSource identically to Enter", () => {
    const editor = makeEditor();
    const runInSource = vi.fn();
    const runOnly: SlashCommand = { id: "ask-ai", label: "Ask AI", run: () => {}, runInSource };
    render(
      <MonacoSlashMenu
        editor={editor as never}
        commands={[runOnly]}
        open
        onOpenChange={vi.fn()}
        triggerRange={triggerRange}
      />,
    );

    fireEvent.mouseDown(screen.getByText("Ask AI"));

    expect(editor.executeEdits).toHaveBeenCalledWith("brand-slash-typed", [
      { range: triggerRange, text: "" },
    ]);
    expect(runInSource).toHaveBeenCalledTimes(1);
  });

  it("on the hotkey path (no triggerRange), runInSource still fires with range: null and nothing is stripped", () => {
    const editor = makeEditor();
    const runInSource = vi.fn();
    const runOnly: SlashCommand = { id: "ask-ai", label: "Ask AI", run: () => {}, runInSource };
    render(
      <MonacoSlashMenu
        editor={editor as never}
        commands={[runOnly]}
        open
        onOpenChange={vi.fn()}
        triggerRange={null}
      />,
    );

    fireEvent.keyDown(editor.domNode, { key: "Enter" });

    expect(editor.executeEdits).not.toHaveBeenCalled();
    expect(runInSource).toHaveBeenCalledTimes(1);
    expect(runInSource.mock.calls[0]?.[0]?.range).toBeNull();
  });

  it("a snippet-only command is unaffected — Enter still inserts the snippet via executeEdits", () => {
    const editor = makeEditor();
    const snippetOnly: SlashCommand = {
      id: "brand-card",
      label: "Card",
      snippet: ":::card\ntext\n:::",
      run: () => {},
    };
    render(
      <MonacoSlashMenu
        editor={editor as never}
        commands={[snippetOnly]}
        open
        onOpenChange={vi.fn()}
        triggerRange={triggerRange}
      />,
    );

    fireEvent.keyDown(editor.domNode, { key: "Enter" });

    expect(editor.executeEdits).toHaveBeenCalledWith("brand-slash-typed", [
      { range: triggerRange, text: ":::card\ntext\n:::", forceMoveMarkers: true },
    ]);
  });

  it("runInSource wins over snippet when a command carries both", () => {
    const editor = makeEditor();
    const runInSource = vi.fn();
    const both: SlashCommand = {
      id: "both",
      label: "Both",
      snippet: "should not be inserted",
      run: () => {},
      runInSource,
    };
    render(
      <MonacoSlashMenu
        editor={editor as never}
        commands={[both]}
        open
        onOpenChange={vi.fn()}
        triggerRange={triggerRange}
      />,
    );

    fireEvent.keyDown(editor.domNode, { key: "Enter" });

    expect(runInSource).toHaveBeenCalledTimes(1);
    expect(editor.executeEdits).toHaveBeenCalledWith("brand-slash-typed", [
      { range: triggerRange, text: "" },
    ]);
  });
});

describe("MonacoSlashMenu — stays inside the window (#668)", () => {
  const HEIGHT = 300;
  let natural = HEIGHT;

  const commands: SlashCommand[] = [
    { id: "brand-card", label: "Card", snippet: ":::card\n:::", run: () => {} },
  ];

  function setViewport(width: number, height: number) {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
  }

  /** Renders with the caret line spanning `lineTop` … `lineTop + 20`. */
  function renderAt(lineTop: number, left = 10) {
    const editor = makeEditor();
    editor.getScrolledVisiblePosition.mockReturnValue({ top: lineTop, left, height: 20 });
    const onOpenChange = vi.fn();
    const element = (list: SlashCommand[], open: boolean) => (
      <MonacoSlashMenu
        editor={editor as never}
        commands={list}
        open={open}
        onOpenChange={onOpenChange}
      />
    );
    const view = render(element(commands, true));
    const menu = screen.getByRole("listbox").parentElement as HTMLElement;
    const rerender = (list: SlashCommand[]) => view.rerender(element(list, true));
    const close = () => view.rerender(element(commands, false));
    return { editor, menu, rerender, close };
  }

  /** Fires the listener the menu registered for caret moves. */
  function caretMoved(editor: ReturnType<typeof makeEditor>) {
    const [[listener]] = editor.onDidChangeCursorPosition.mock.calls as unknown as [[() => void]];
    listener();
  }

  beforeEach(() => {
    natural = HEIGHT;
    setViewport(1024, 768);
    // jsdom has no `scrollIntoView`; a query change scrolls the active row.
    Element.prototype.scrollIntoView = vi.fn();
    // As a browser does: a `max-height` limit also limits the measured height.
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) {
      const limit = parseFloat((this as HTMLElement).style.maxHeight);
      return Number.isNaN(limit) ? natural : Math.min(natural, limit);
    });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(288);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    setViewport(1024, 768);
  });

  it("opens below the caret line when there is room", () => {
    const { menu } = renderAt(100);
    expect(menu.style.top).toBe("120px");
    expect(menu.style.maxHeight).toBe("");
  });

  it("opens above, bottom edge on the caret line, when there is no room below", () => {
    const { menu } = renderAt(740);
    expect(menu.style.top).toBe(`${740 - HEIGHT}px`);
    expect(menu.style.maxHeight).toBe("");
  });

  it.each([
    { side: "below", lineTop: 150, top: "170px", maxHeight: "222px" },
    { side: "above", lineTop: 250, top: "8px", maxHeight: "242px" },
  ])("with no room on either side, limits the height on the roomier side ($side)", (c) => {
    setViewport(1024, 400);
    const { menu } = renderAt(c.lineTop);
    expect(menu.style.top).toBe(c.top);
    expect(menu.style.maxHeight).toBe(c.maxHeight);
    // Re-measuring a limited menu must not mistake the limit for its height.
    fireEvent(window, new Event("resize"));
    expect(menu.style.top).toBe(c.top);
    expect(menu.style.maxHeight).toBe(c.maxHeight);
  });

  it("stays above while filtering shrinks it enough to fit below", () => {
    const { menu, editor } = renderAt(500);
    expect(menu.style.top).toBe(`${500 - HEIGHT}px`);
    natural = 100;
    fireEvent.keyDown(editor.domNode, { key: "c" });
    expect(menu.style.top).toBe("400px");
  });

  it("re-measures when the window resizes", () => {
    const { menu } = renderAt(500);
    expect(menu.style.top).toBe("200px");
    setViewport(1024, 1200);
    natural = 600;
    fireEvent(window, new Event("resize"));
    expect(menu.style.top).toBe("520px");
  });

  // The caret line spans 420 … 440 in a 768px window: 320px of room below.
  // A first filter letter adds the "Filter: …" chip, which makes the menu taller.
  it("opened below, stays below when the filter chip no longer fits", () => {
    const { menu, editor } = renderAt(420);
    expect(menu.style.top).toBe("440px");
    natural = 330;
    fireEvent.keyDown(editor.domNode, { key: "c" });
    expect(menu.style.top).toBe("440px");
    expect(menu.style.maxHeight).toBe("320px");
    natural = HEIGHT;
    fireEvent.keyDown(editor.domNode, { key: "Backspace" });
    expect(menu.style.top).toBe("440px");
    expect(menu.style.maxHeight).toBe("");
  });

  it("keeps the side when the caret only moves along its line", () => {
    const { menu, editor } = renderAt(420);
    natural = 330;
    editor.getScrolledVisiblePosition.mockReturnValue({ top: 420, left: 60, height: 20 });
    act(() => caretMoved(editor));
    expect(menu.style.left).toBe("60px");
    expect(menu.style.top).toBe("440px");
    expect(menu.style.maxHeight).toBe("320px");
  });

  it("keeps the side when the commands change", () => {
    const { menu, rerender } = renderAt(420);
    natural = 330;
    rerender([...commands, { id: "brand-more", label: "More", snippet: "x", run: () => {} }]);
    expect(menu.style.top).toBe("440px");
    expect(menu.style.maxHeight).toBe("320px");
  });

  it("chooses the side again when the caret line moves", () => {
    const { menu, editor } = renderAt(420);
    editor.getScrolledVisiblePosition.mockReturnValue({ top: 500, left: 10, height: 20 });
    act(() => caretMoved(editor));
    expect(menu.style.top).toBe(`${500 - HEIGHT}px`);
    // Above already, so it stays there while it fits, room below or not.
    editor.getScrolledVisiblePosition.mockReturnValue({ top: 400, left: 10, height: 20 });
    act(() => caretMoved(editor));
    expect(menu.style.top).toBe(`${400 - HEIGHT}px`);
  });

  it("lifts the height limit when room returns", () => {
    setViewport(1024, 400);
    const { menu } = renderAt(150);
    expect(menu.style.maxHeight).toBe("222px");
    setViewport(1024, 768);
    fireEvent(window, new Event("resize"));
    expect(menu.style.maxHeight).toBe("");
    expect(menu.style.top).toBe("170px");
  });

  it("clips the box only when there is hardly any room", () => {
    setViewport(1024, 80);
    const { menu } = renderAt(30);
    expect(menu.style.maxHeight).toBe("22px");
    expect(menu.style.overflow).toBe("hidden");
    // With more room the box stays unclipped, so the list keeps its shadow.
    setViewport(1024, 200);
    fireEvent(window, new Event("resize"));
    expect(menu.style.maxHeight).toBe("142px");
    expect(menu.style.overflow).toBe("");
  });

  it("removes its window listeners on close", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { close } = renderAt(100);
    const added = add.mock.calls.filter(([type]) => type === "resize" || type === "scroll");
    expect(added.map(([type]) => type).sort()).toEqual(["resize", "scroll"]);
    close();
    for (const [type, listener, options] of added) {
      expect(remove.mock.calls).toContainEqual(
        options === undefined ? [type, listener] : [type, listener, options],
      );
    }
  });

  it("stays inside the right window edge", () => {
    const { menu } = renderAt(100, 1000);
    expect(menu.style.left).toBe(`${1024 - 8 - 288}px`);
  });
});
