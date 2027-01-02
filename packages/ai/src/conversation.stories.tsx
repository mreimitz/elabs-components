import type { Meta, StoryObj } from "@storybook/react-vite";
import { PinIcon } from "lucide-react";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "./conversation";
import { Message, MessageAction, MessageActions, MessageContent, MessageResponse } from "./message";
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

// ─── Long threads ────────────────────────────────────────────────────────────

const SENTENCE = "The rollout finished in the west region and two queues are still draining. ";
/** Turn `i`: deliberately uneven heights, so a height estimate is never simply right. */
const turnText = (i: number) =>
  i % 2 === 0
    ? `Question ${i}: what changed since the last check?`
    : `Answer ${i}. ${SENTENCE.repeat(1 + ((i * 7) % 9))}`;

function LongThread({ count }: { count: number }) {
  const [streamed, setStreamed] = useState("");
  return (
    <div className="flex h-128 flex-col rounded-lg border">
      <Conversation initial="instant">
        <ConversationContent>
          {Array.from({ length: count }, (_, i) => (
            <Message from={i % 2 === 0 ? "user" : "assistant"} key={i}>
              <MessageContent>
                <MessageResponse>{turnText(i)}</MessageResponse>
              </MessageContent>
              {i % 2 === 1 ? (
                <MessageActions>
                  <MessageAction label={`Pin answer ${i}`}>
                    <PinIcon aria-hidden="true" />
                  </MessageAction>
                </MessageActions>
              ) : null}
            </Message>
          ))}
          <Message from="assistant">
            <MessageContent>{`Latest: ${streamed}`}</MessageContent>
          </Message>
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <button
        className="self-start p-2 text-meta text-muted-foreground focus-ring"
        onClick={() => setStreamed((text) => text + SENTENCE.repeat(4))}
        type="button"
      >
        Stream more
      </button>
    </div>
  );
}

const nextFrames = async (count: number) => {
  for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
};

/**
 * 200 turns. Off-screen turns skip layout and paint, and nothing a reader does may
 * notice: the thread opens at its end, a growing last turn keeps it there, scrolling
 * up does not jump, and both the browser's find and the keyboard reach a turn that
 * was never drawn. Each of those is asserted here because only a real browser can.
 */
export const LongThreadOffscreenTurns: Story = {
  name: "Long thread, off-screen turns",
  render: () => <LongThread count={200} />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const messages = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="message"]')];
    const last = messages.at(-1)!;
    const viewport = last.parentElement!.parentElement!;
    const fromEnd = () => viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
    const inView = (element: Element) => {
      const box = element.getBoundingClientRect();
      const view = viewport.getBoundingClientRect();
      return box.bottom > view.top && box.top < view.bottom;
    };

    await step("opens at the end; only the newest turns are always drawn", async () => {
      await waitFor(() => expect(Math.abs(fromEnd())).toBeLessThan(2));
      await waitFor(() => expect(getComputedStyle(messages[0]!).contentVisibility).toBe("auto"));
      await expect(getComputedStyle(last).contentVisibility).toBe("visible");
      await waitFor(() =>
        expect(
          messages[0]!.firstElementChild!.checkVisibility({ contentVisibilityAuto: true }),
        ).toBe(false),
      );
    });

    await step("sticks to the end while the last turn grows", async () => {
      for (let i = 0; i < 4; i++) {
        const before = last.offsetHeight;
        await userEvent.click(canvas.getByRole("button", { name: "Stream more" }));
        await expect(last.offsetHeight).toBeGreaterThan(before);
        await waitFor(() => expect(Math.abs(fromEnd())).toBeLessThan(2));
      }
    });

    await step("Tab from the locked end moves up without being pulled back", async () => {
      // Resized first: remembered heights are stale, so turns re-measure as they show.
      viewport.parentElement!.style.maxWidth = "24rem";
      await nextFrames(3);
      await waitFor(() => expect(Math.abs(fromEnd())).toBeLessThan(2));
      canvas.getByRole("button", { name: "Pin answer 151" }).focus();
      await nextFrames(30);
      await userEvent.tab();
      await nextFrames(30);
      await expect(inView(canvas.getByRole("button", { name: "Pin answer 153" }))).toBe(true);
      viewport.parentElement!.style.maxWidth = "";
      viewport.scrollTop = viewport.scrollHeight;
      await waitFor(() => expect(Math.abs(fromEnd())).toBeLessThan(2));
    });

    await step("scrolling up through undrawn turns moves by what was scrolled", async () => {
      for (let i = 0; i < 25; i++) {
        const anchor = messages.find(inView)!;
        const top = anchor.getBoundingClientRect().top;
        viewport.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: -160 }));
        viewport.scrollTop -= 160;
        await nextFrames(3);
        await expect(Math.abs(anchor.getBoundingClientRect().top - top - 160)).toBeLessThan(3);
      }
    });

    await step("find-in-page reaches a turn that was never drawn", async () => {
      const target = messages[40]!;
      await expect(inView(target)).toBe(false);
      getSelection()?.removeAllRanges();
      const find = (window as unknown as { find: (text: string, ...flags: boolean[]) => boolean })
        .find;
      await expect(find.call(window, "Question 40:", false, false, true)).toBe(true);
      await expect(target.contains(getSelection()!.anchorNode)).toBe(true);
      // Headless Chromium selects the match without scrolling to it, so do what its find bar does.
      getSelection()!.anchorNode!.parentElement!.scrollIntoView({ block: "center" });
      await nextFrames(30);
      await expect(inView(target)).toBe(true);
    });

    await step("focus moves into a turn that was never drawn, and shows it", async () => {
      canvas.getByRole("button", { name: "Pin answer 101" }).focus();
      await nextFrames(3);
      await userEvent.tab();
      const next = canvas.getByRole("button", { name: "Pin answer 103" });
      await expect(next).toHaveFocus();
      // Containment would cut the focus ring at the turn's edge, so this turn has none.
      await expect(getComputedStyle(messages[103]!).contentVisibility).toBe("visible");
      await expect(getComputedStyle(messages[0]!).overflowClipMargin).toBe("8px");
      await waitFor(() => expect(inView(next)).toBe(true));
    });
  },
};
