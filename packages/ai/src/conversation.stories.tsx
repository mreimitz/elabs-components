import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Conversation, ConversationContent, ConversationEmptyState } from "./conversation";
import { Message, MessageContent } from "./message";
const meta = {
  title: "AI/Conversation",
  component: Conversation,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "The CHAT scrolling transcript region — stick-to-bottom, with a scroll-to-bottom button once the reader leaves the end. The console counterpart is `Terminal/TerminalSurface`, and the frame around either is `AI/ChatShell` or `Terminal/TerminalConsole`. See [Choosing between similar components](?path=/docs/docs-choosing-between-similar-components--docs).",
      },
    },
  },
} satisfies Meta<typeof Conversation>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  render: () => (
    <div className="flex h-72 flex-col rounded-lg border">
      <Conversation>
        <ConversationContent>
          <Message from="user">
            <MessageContent>Hello</MessageContent>
          </Message>
          <Message from="assistant">
            <MessageContent>Hi! How can I help with your deploys today?</MessageContent>
          </Message>
        </ConversationContent>
      </Conversation>
    </div>
  ),
};

/**
 * `isStreaming` suppresses the live-region chatter while tokens are still
 * arriving (`aria-live="off"` + `aria-busy`) — see the prop's doc on
 * `ConversationProps` for why a `"polite"` region would otherwise announce
 * every incoming token.
 */
export const Streaming: Story = {
  render: () => (
    <div className="flex h-72 flex-col rounded-lg border">
      <Conversation isStreaming>
        <ConversationContent>
          <Message from="user">
            <MessageContent>Summarize the deploy log.</MessageContent>
          </Message>
          <Message from="assistant">
            <MessageContent>Deploying to production</MessageContent>
          </Message>
        </ConversationContent>
      </Conversation>
    </div>
  ),
};

/**
 * **Layout lock (#72).** With zero messages, `ConversationEmptyState` must render
 * vertically centred in the conversation canvas — not pinned to the top with a
 * gap of empty space below (the original bug: `ConversationContent` never grew
 * past its shrink-wrapped content size, so the canvas's extra height sat unused
 * below it).
 *
 * This can only be verified with real CSS layout (`getBoundingClientRect`), never
 * a class-string assertion — jsdom performs no layout, and asserting a class name
 * would have passed on the buggy `size-full` markup verbatim (`size-full` was
 * always present; it just had nothing to fill). Per
 * `.claude/rules/component-api.md` § "Regression locks with observable side
 * effects", this runs in the ordinary full-suite invocation, not only isolated.
 *
 * We deliberately measure `ConversationEmptyState`'s OWN rendered box against the
 * outer canvas (`role="log"`'s parent), not against `ConversationContent`'s box —
 * the empty state is `size-full` inside `ConversationContent`, so comparing it to
 * its immediate parent is tautological (it always exactly fills it, bug or not).
 * Comparing against the fixed-height canvas is what actually distinguishes
 * "pinned to the top of a tall canvas" from "filling — and centred within — the
 * canvas".
 */
export const EmptyStateCentering: Story = {
  render: () => (
    <div className="flex h-72 flex-col rounded-lg border">
      <Conversation>
        <ConversationContent>
          <ConversationEmptyState
            title="Start the conversation"
            description="Ask anything to begin."
          />
        </ConversationContent>
      </Conversation>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const log = within(canvasElement).getByRole("log");
    const canvas = log.parentElement as HTMLElement;
    const heading = within(canvasElement).getByRole("heading", { name: "Start the conversation" });
    // heading (h3) -> the "space-y-1" title/description group -> ConversationEmptyState's own root div.
    const emptyState = heading.parentElement!.parentElement as HTMLElement;

    const canvasRect = canvas.getBoundingClientRect();
    const emptyRect = emptyState.getBoundingClientRect();

    const gapAbove = emptyRect.top - canvasRect.top;
    const gapBelow = canvasRect.bottom - emptyRect.bottom;

    await expect(Math.abs(gapAbove - gapBelow)).toBeLessThan(8);
  },
};

const turns = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => from + i).map((n) => (
    <Message from={n % 2 ? "assistant" : "user"} key={n}>
      <MessageContent>
        Turn {n}
        {/* A scrolling region needs something focusable for the keyboard. */}
        {n === to - 1 ? (
          <a className="focus-ring underline" href="#source">
            Source
          </a>
        ) : null}
      </MessageContent>
    </Message>
  ));

const viewportOf = (canvasElement: HTMLElement) =>
  within(canvasElement).getByRole("log").firstElementChild as HTMLElement;

// Long enough for the scroll library's mount and resize work to have finished.
const settle = () => new Promise((resolve) => setTimeout(resolve, 600));

/** Thread restore: `defaultScrollTop` opens the transcript where the reader left it. */
export const RestoredScrollPosition: Story = {
  render: () => (
    <div className="flex h-72 flex-col rounded-lg border">
      <Conversation defaultScrollTop={240}>
        <ConversationContent>{turns(1, 31)}</ConversationContent>
      </Conversation>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await settle();
    await expect(Math.abs(viewportOf(canvasElement).scrollTop - 240)).toBeLessThan(2);
  },
};

function HistoryThread() {
  const [from, setFrom] = useState(30);
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        className="focus-ring rounded-md border border-input px-3 py-1 text-body"
        onClick={() => setFrom((current) => current - 10)}
        type="button"
      >
        Load earlier messages
      </button>
      <div className="flex h-72 w-full flex-col rounded-lg border">
        <Conversation initial="instant">
          <ConversationContent>{turns(from, 60)}</ConversationContent>
        </Conversation>
      </div>
    </div>
  );
}

/** Prepended history: the message being read stays where it is, at the top and mid-thread. */
export const PrependedHistory: Story = {
  render: () => <HistoryThread />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const viewport = viewportOf(canvasElement);
    const load = canvas.getByRole("button", { name: "Load earlier messages" });

    for (const [offset, label] of [
      [0, "Turn 30"],
      [120, "Turn 22"],
    ] as const) {
      await settle();
      viewport.scrollTop = offset;
      await settle();
      const message = canvas.getByText(label);
      const before = message.getBoundingClientRect().top;
      await userEvent.click(load);
      await waitFor(() => expect(viewport.scrollTop).toBeGreaterThan(offset));
      await settle();
      await expect(Math.abs(message.getBoundingClientRect().top - before)).toBeLessThan(2);
    }
  },
};
