/**
 * conversation.test.tsx — smoke + a11y/serialization lock for the transcript (#59).
 *
 * `Conversation` is the scroll container every chat message renders into. Two
 * things must not regress: the container keeps `role="log"` (an incrementally
 * updated region — this is what makes a streaming transcript announceable at
 * all), and `messagesToMarkdown` — the download path's serializer — flattens
 * `UIMessage.parts` correctly, since a broken export silently ships an empty or
 * mangled file rather than throwing.
 *
 * Nothing is mocked: the real `StickToBottom`-backed component is rendered.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { UIMessage } from "ai";
import {
  Conversation,
  ConversationContent,
  ConversationDownload,
  ConversationEmptyState,
  messagesToMarkdown,
} from "./conversation";

const messages: UIMessage[] = [
  { id: "1", role: "user", parts: [{ type: "text", text: "What changed?" }] },
  {
    id: "2",
    role: "assistant",
    parts: [
      { type: "text", text: "Three services shipped." },
      { type: "text", text: " Billing is degraded." },
    ],
  },
];

describe("Conversation — transcript region", () => {
  it('exposes the transcript as role="log" (an incrementally updated region)', () => {
    render(
      <Conversation>
        <ConversationContent>
          <p>hello</p>
        </ConversationContent>
      </Conversation>,
    );
    expect(screen.getByRole("log")).toBeInTheDocument();
  });

  it("lets the content grow past the viewport so its composer inset stays scrollable", () => {
    render(
      <Conversation>
        <ConversationContent>
          <p>turn</p>
        </ConversationContent>
      </Conversation>,
    );
    const content = screen.getByText("turn").parentElement!;
    // `min-h-0` clamps the content to the viewport height: the turns then
    // overflow it and the bottom padding (the floating-composer inset) is
    // left behind, so the last turn scrolls under the composer.
    expect(content).not.toHaveClass("min-h-0");
    expect(content).toHaveClass("shrink-0", "flex-1");
  });

  it("renders its children inside the log, in order", () => {
    render(
      <Conversation>
        <ConversationContent>
          <p>first</p>
          <p>second</p>
        </ConversationContent>
      </Conversation>,
    );
    const log = screen.getByRole("log");
    expect(log).toHaveTextContent("first");
    expect(log).toHaveTextContent("second");
    const [first, second] = [screen.getByText("first"), screen.getByText("second")];
    expect(first.compareDocumentPosition(second) & 4).toBeTruthy();
  });

  it("merges a caller className without dropping the flex-fill layout", () => {
    render(
      <Conversation className="extra">
        <ConversationContent>x</ConversationContent>
      </Conversation>,
    );
    expect(screen.getByRole("log")).toHaveClass("extra");
    expect(screen.getByRole("log")).toHaveClass("flex-1");
  });

  it('defaults to aria-live="polite" and no aria-busy (not streaming)', () => {
    render(
      <Conversation>
        <ConversationContent>x</ConversationContent>
      </Conversation>,
    );
    const log = screen.getByRole("log");
    expect(log).toHaveAttribute("aria-live", "polite");
    expect(log).not.toHaveAttribute("aria-busy");
  });

  it('suppresses aria-live and sets aria-busy while isStreaming (perf review §2 — role="log" must not announce every token)', () => {
    render(
      <Conversation isStreaming>
        <ConversationContent>x</ConversationContent>
      </Conversation>,
    );
    const log = screen.getByRole("log");
    expect(log).toHaveAttribute("aria-live", "off");
    expect(log).toHaveAttribute("aria-busy", "true");
  });

  it("returns to aria-live=polite once streaming settles, so the final content is announced", () => {
    const { rerender } = render(
      <Conversation isStreaming>
        <ConversationContent>partial</ConversationContent>
      </Conversation>,
    );
    expect(screen.getByRole("log")).toHaveAttribute("aria-live", "off");

    rerender(
      <Conversation isStreaming={false}>
        <ConversationContent>final</ConversationContent>
      </Conversation>,
    );
    const log = screen.getByRole("log");
    expect(log).toHaveAttribute("aria-live", "polite");
    expect(log).not.toHaveAttribute("aria-busy");
  });
});

describe("ConversationEmptyState", () => {
  it("renders a real empty state by default, not a blank region", () => {
    render(<ConversationEmptyState />);
    expect(screen.getByRole("heading", { name: "No messages yet" })).toBeInTheDocument();
    expect(screen.getByText("Start a conversation to see messages here")).toBeInTheDocument();
  });

  it("accepts an overriding title/description", () => {
    render(<ConversationEmptyState title="Ask anything" description="Try a question." />);
    expect(screen.getByRole("heading", { name: "Ask anything" })).toBeInTheDocument();
    expect(screen.getByText("Try a question.")).toBeInTheDocument();
  });

  it("lets children replace the default anatomy entirely", () => {
    render(
      <ConversationEmptyState>
        <p>custom</p>
      </ConversationEmptyState>,
    );
    expect(screen.getByText("custom")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "No messages yet" })).toBeNull();
  });

  // API lock (#72): `actions` completes the EmptyState anatomy (illustration/icon
  // + title + one sentence + one action, per .claude/rules/design-first.md) —
  // without it, ConversationEmptyState could not offer a next step at all.
  it("renders a passed actions node", () => {
    render(<ConversationEmptyState actions={<button type="button">Ask something</button>} />);
    expect(screen.getByRole("button", { name: "Ask something" })).toBeInTheDocument();
  });

  it("omits the actions wrapper entirely when no actions are passed", () => {
    const { container } = render(<ConversationEmptyState />);
    expect(container.querySelectorAll("button")).toHaveLength(0);
  });
});

describe("ConversationDownload — accessible name (accessibility.md)", () => {
  it("names the icon-only download control", () => {
    render(<ConversationDownload messages={messages} />);
    expect(screen.getByRole("button", { name: "Download conversation" })).toBeInTheDocument();
  });

  it("lets a caller override the accessible name", () => {
    render(<ConversationDownload aria-label="Export chat" messages={messages} />);
    expect(screen.getByRole("button", { name: "Export chat" })).toBeInTheDocument();
  });
});

describe("messagesToMarkdown — the download serializer", () => {
  it("labels each message by role and joins every text part", () => {
    expect(messagesToMarkdown(messages)).toBe(
      "**User:** What changed?\n\n**Assistant:** Three services shipped. Billing is degraded.",
    );
  });

  it("skips non-text parts rather than emitting [object Object]", () => {
    const withTool: UIMessage[] = [
      {
        id: "1",
        role: "assistant",
        parts: [{ type: "step-start" }, { type: "text", text: "Done." }],
      },
    ];
    expect(messagesToMarkdown(withTool)).toBe("**Assistant:** Done.");
  });

  it("honours a custom formatter", () => {
    expect(messagesToMarkdown(messages, (m) => m.role)).toBe("user\n\nassistant");
  });

  it("returns an empty string for an empty transcript", () => {
    expect(messagesToMarkdown([])).toBe("");
  });
});

/**
 * jsdom performs no layout, so these give it one: every message is 100px tall in
 * DOM order inside a 300px viewport. The same two behaviours run against real
 * layout in the `RestoredScrollPosition` and `PrependedHistory` stories.
 */
function fakeLayout() {
  const offsets = new WeakMap<Element, number>();
  const count = (el: Element) => el.querySelectorAll('[data-slot="message"]').length;
  vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(function (this: Element) {
    return offsets.get(this) ?? 0;
  });
  vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(function (
    this: Element,
    value: number,
  ) {
    offsets.set(this, Math.max(0, Math.min(value, count(this) * 100 - 300)));
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    let top = 0;
    let height = 300;
    const viewport = this.closest('[role="log"] > div');
    if (viewport && viewport !== this) {
      const all = Array.from(viewport.querySelectorAll('[data-slot="message"]'));
      const index = all.indexOf(this);
      top = (index < 0 ? 0 : index * 100) - viewport.scrollTop;
      height = index < 0 ? all.length * 100 : 100;
    }
    return { top, bottom: top + height, height } as DOMRect;
  });
}

const thread = (from: number, to: number) => (
  <ConversationContent>
    {Array.from({ length: to - from }, (_, i) => (
      <div data-slot="message" key={from + i}>
        turn {from + i}
      </div>
    ))}
  </ConversationContent>
);

const viewportOf = () => screen.getByRole("log").firstElementChild as HTMLElement;

describe("Conversation — keeping the reader’s place", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("restores a saved scroll position, also when the thread arrives after mount", async () => {
    fakeLayout();
    const { rerender } = render(<Conversation defaultScrollTop={400}>{thread(0, 0)}</Conversation>);
    expect(viewportOf().scrollTop).toBe(0);

    rerender(<Conversation defaultScrollTop={400}>{thread(0, 10)}</Conversation>);
    await waitFor(() => expect(viewportOf().scrollTop).toBe(400));
  });

  it("tries an unreachable offset once, and does not write it again as content grows", async () => {
    fakeLayout();
    const { rerender } = render(
      <Conversation defaultScrollTop={5000}>{thread(0, 10)}</Conversation>,
    );
    expect(viewportOf().scrollTop).toBe(700);

    rerender(<Conversation defaultScrollTop={5000}>{thread(0, 20)}</Conversation>);
    await screen.findByText("turn 19");
    expect(viewportOf().scrollTop).toBe(700);
  });

  it("holds the visible message still when older history is prepended", async () => {
    fakeLayout();
    const { rerender } = render(<Conversation defaultScrollTop={0}>{thread(10, 20)}</Conversation>);
    const first = screen.getByText("turn 10");
    expect(first.getBoundingClientRect().top).toBe(0);

    rerender(<Conversation defaultScrollTop={0}>{thread(5, 20)}</Conversation>);
    await waitFor(() => expect(viewportOf().scrollTop).toBe(500));
    expect(first.getBoundingClientRect().top).toBe(0);
  });

  it("does not move the reader when a turn is appended below", async () => {
    fakeLayout();
    const { rerender } = render(
      <Conversation defaultScrollTop={200}>{thread(0, 10)}</Conversation>,
    );
    rerender(<Conversation defaultScrollTop={200}>{thread(0, 11)}</Conversation>);
    await screen.findByText("turn 10");
    expect(viewportOf().scrollTop).toBe(200);
  });
});
