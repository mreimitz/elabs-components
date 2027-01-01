import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { DirectiveViewProps } from "./custom-directive-view";
import { MarkdownEditor, type MarkdownEditorHandle } from "./markdown-editor";

afterEach(cleanup);

function Kpi({ attributes, label, updateAttributes, readOnly }: DirectiveViewProps) {
  return (
    <section aria-label={`KPI ${label ?? attributes.title}`}>
      <output>{attributes.value}</output>
      <button
        type="button"
        disabled={readOnly}
        onClick={() => updateAttributes({ ...attributes, value: "2" })}
      >
        Raise
      </button>
    </section>
  );
}

function Panel({ attributes, children }: DirectiveViewProps) {
  return (
    <section aria-label={attributes.title}>
      <header>Panel chrome</header>
      {children}
    </section>
  );
}

const views = { kpi: Kpi, panel: Panel };

/** Text the serializer would never write itself. */
const ODD_LEAF = "::kpi[Net *new*]{value=1 title='A \"B\" &amp; C' .wide #k1 flag}";
const ODD_PANEL = [
  "::::panel{z='1'   title=Costs a=\"2\"}",
  "Body *one* and __two__",
  "* item",
  "",
  ":::card{title='x'}",
  "inner",
  ":::",
  "::::",
].join("\n");

async function mount(markdown: string, props: Partial<Parameters<typeof MarkdownEditor>[0]> = {}) {
  const ref = createRef<MarkdownEditorHandle>();
  const { container } = render(
    <MarkdownEditor ref={ref} defaultValue={markdown} directiveViews={views} {...props} />,
  );
  await waitFor(() => expect(container.querySelector(".ProseMirror")).toBeTruthy());
  return { ref, container, markdown: () => ref.current!.getMarkdown() };
}

describe("#669 — custom directive views", () => {
  test("a registered leaf and container render the app's view, not the alert", async () => {
    const { container } = await mount(`${ODD_LEAF}\n\n${ODD_PANEL}\n`);
    expect(await screen.findByRole("region", { name: "KPI Net *new*" })).toHaveTextContent("1");
    const panel = await screen.findByRole("region", { name: "Costs" });
    expect(panel).toHaveTextContent("Body one and two");
    expect(container.querySelector(".brand-directive--unknown")).toBeNull();
  });

  test("an unregistered directive still shows the alert", async () => {
    const { container } = await mount(":::mystery\nbody\n:::\n\n::other{a=1}\n\n::constructor\n");
    await waitFor(() =>
      expect(container.querySelectorAll(".brand-directive--unknown")).toHaveLength(3),
    );
    expect(screen.getByRole("note")).toHaveTextContent("mystery");
  });

  test("a registered name overrides the built-in view", async () => {
    await mount(':::card{title="Mine"}\nbody\n:::\n', { directiveViews: { card: Panel } });
    expect(await screen.findByRole("region", { name: "Mine" })).toHaveTextContent("Panel chrome");
    expect(screen.queryByRole("textbox", { name: "Card title" })).toBeNull();
  });

  test("updateAttributes changes only that directive's text", async () => {
    const { markdown } = await mount(
      `Intro\n\n${ODD_LEAF}\n\n::kpi{value='9' title=Other}\n\n${ODD_PANEL}\n`,
    );
    fireEvent.click((await screen.findAllByRole("button", { name: "Raise" }))[1]!);
    await waitFor(() =>
      expect(markdown()).toBe(
        `Intro\n\n${ODD_LEAF}\n\n::kpi{value="2" title="Other"}\n\n${ODD_PANEL}\n`,
      ),
    );
  });

  test("updateAttributes keeps the label", async () => {
    const { markdown } = await mount("::kpi[Net *new*]{value=1}\n");
    fireEvent.click(await screen.findByRole("button", { name: "Raise" }));
    await waitFor(() => expect(markdown()).toBe('::kpi[Net *new*]{value="2"}\n'));
  });

  test("read-only: the view is told, and an update does nothing", async () => {
    const Rogue = ({ updateAttributes, readOnly }: DirectiveViewProps) => (
      <button type="button" onClick={() => updateAttributes({ a: "1" })}>
        {readOnly ? "locked" : "open"}
      </button>
    );
    const { markdown } = await mount("::kpi{b=2}\n", {
      readOnly: true,
      directiveViews: { kpi: Rogue },
    });
    fireEvent.click(await screen.findByRole("button", { name: "locked" }));
    expect(markdown()).toBe("::kpi{b=2}\n");
  });
});

describe("#669 — source text of an untouched directive", () => {
  test.each([
    ["leaf", ODD_LEAF],
    ["container", ODD_PANEL],
    ["indented leaf", "  ::kpi{value='1'}  "],
    ["empty container", ":::panel{title='x'}\n:::"],
    ["labelled container", ":::panel[A *b*]{title='x'}\ntext\n:::"],
    ["extra colons", ":::::panel{title='x'}\ntext\n:::::"],
    ["heading and ordered list inside", ":::panel{title='x'}\n## Head\n3) c\n4) d\n:::"],
  ])("is byte for byte when something else is edited: %s", async (_name, directive) => {
    const { ref, container, markdown } = await mount(`# Title\n\n${directive}\n\nEnd\n`);
    await waitFor(() => expect(container.querySelector("[data-directive-view]")).toBeTruthy());
    expect(markdown()).toBe(`# Title\n\n${directive}\n\nEnd\n`);
    act(() => {
      ref.current!.scrollToHeading("title");
      ref.current!.insertAtCursor("Sub");
    });
    await waitFor(() => expect(markdown()).toBe(`# SubTitle\n\n${directive}\n\nEnd\n`));
  });

  test("also for built-in and unregistered directives", async () => {
    const doc =
      ":::card[L]{title='x'}\na\n:::\n\n:::mystery{b=1 a='2'}\n* x\n:::\n\n::metric{value=1 label='L'}\n";
    const { container, markdown } = await mount(doc);
    await waitFor(() => expect(container.querySelector(".brand-directive--metric")).toBeTruthy());
    expect(markdown()).toBe(doc);
  });

  test("editing a container's body keeps its opening line", async () => {
    const { ref, markdown } = await mount(
      "::::panel[L]{z='1' title=Costs}\n## Sub\n\n* a\n\n:::card{title='q'}\nk\n:::\n::::\n",
    );
    await screen.findByRole("region", { name: "Costs" });
    act(() => {
      ref.current!.scrollToHeading("sub");
      ref.current!.insertAtCursor("My");
    });
    await waitFor(() => expect(markdown()).toContain("## MySub"));
    expect(markdown()).toMatch(/^::::panel\[L\]\{z='1' title=Costs\}\n/);
    expect(markdown()).toContain(":::card{title='q'}\nk\n:::\n::::\n");
  });

  test("changing a container's attributes keeps its body", async () => {
    const Toggle = ({ children, updateAttributes }: DirectiveViewProps) => (
      <div>
        <button type="button" onClick={() => updateAttributes({ on: "yes" })}>
          On
        </button>
        {children}
      </div>
    );
    const { markdown } = await mount("::::panel{on='no'}\n* a\n* b\n::::\n", {
      directiveViews: { panel: Toggle },
    });
    fireEvent.click(await screen.findByRole("button", { name: "On" }));
    await waitFor(() => expect(markdown()).toBe('::::panel{on="yes"}\n* a\n* b\n::::\n'));
  });

  test("in a quote or list the quote's own markers are not doubled", async () => {
    const doc = "> :::panel{title='x'}\n> text\n> :::\n\n* item\n\n  ::kpi{value='1'}\n";
    const { container, markdown } = await mount(doc);
    await waitFor(() => expect(container.querySelector("[data-directive-view]")).toBeTruthy());
    expect(markdown()).toBe(
      "> :::panel{title='x'}\n> text\n> :::\n\n* item\n\n  ::kpi{value='1'}\n",
    );
  });
});

describe("#669 — keyboard", () => {
  const key = (el: Element, init: KeyboardEventInit) => fireEvent.keyDown(el, init);

  test("Enter on the selected directive focuses its first control, Escape returns", async () => {
    const { container } = await mount(`${ODD_LEAF}\n\nEnd\n`);
    const button = await screen.findByRole("button", { name: "Raise" });
    const editor = container.querySelector<HTMLElement>(".ProseMirror")!;
    button.focus();
    key(button, { key: "Escape" });
    await waitFor(() => expect(editor).toHaveFocus());
    expect(button.closest("[data-directive-view]")).toHaveAttribute("data-selected");
    key(editor, { key: "Enter" });
    expect(button).toHaveFocus();
  });

  test("Backspace on a view's control does not delete the directive", async () => {
    const { markdown } = await mount(`${ODD_LEAF}\n\nEnd\n`);
    const button = await screen.findByRole("button", { name: "Raise" });
    button.focus();
    key(button, { key: "Escape" });
    button.focus();
    key(button, { key: "Backspace" });
    expect(markdown()).toBe(`${ODD_LEAF}\n\nEnd\n`);
  });

  test("undo on a view's button undoes its change", async () => {
    const user = userEvent.setup();
    const { markdown } = await mount(`${ODD_LEAF}\n`);
    const button = await screen.findByRole("button", { name: "Raise" });
    await user.click(button);
    await waitFor(() => expect(markdown()).toContain('value="2"'));
    button.focus();
    key(button, { key: "z", ctrlKey: true });
    await waitFor(() => expect(markdown()).toBe(`${ODD_LEAF}\n`));
  });

  test("a container's own markup is not editable, its body is", async () => {
    await mount(`${ODD_PANEL}\n`);
    const chrome = await screen.findByText("Panel chrome");
    expect(chrome).toHaveAttribute("contenteditable", "false");
    expect(screen.getByText(/Body/).closest('[contenteditable="false"]')).toBeNull();
  });
});

test("#669 — a new directiveViews object swaps the view without rebuilding the editor", async () => {
  const onChange = vi.fn();
  const { container, rerender } = render(
    <MarkdownEditor
      defaultValue={ODD_LEAF}
      directiveViews={{ kpi: () => <p>one</p> }}
      onChange={onChange}
    />,
  );
  await screen.findByText("one");
  const surface = container.querySelector(".ProseMirror");
  rerender(
    <MarkdownEditor
      defaultValue={ODD_LEAF}
      directiveViews={{ kpi: () => <p>two</p> }}
      onChange={onChange}
    />,
  );
  await screen.findByText("two");
  expect(container.querySelector(".ProseMirror")).toBe(surface);
});
