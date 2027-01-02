"use client";

import { Button, downloadBlob, useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import type { UIMessage } from "ai";
import { ArrowDownIcon, DownloadIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { useCallback, useEffect } from "react";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";

export type ConversationProps = ComponentProps<typeof StickToBottom> & {
  /**
   * The assistant response is still arriving (loading-states.md
   * `isStreaming`). `role="log"` otherwise announces every incoming token to
   * assistive tech as it streams in — deafening. While `true`, `aria-live`
   * is suppressed (`"off"`) and `aria-busy` is set; once streaming ends,
   * `aria-live` returns to `"polite"` so the settled content is what
   * actually gets announced.
   * @default false
   */
  isStreaming?: boolean;
};

export const Conversation = ({ className, isStreaming = false, ...props }: ConversationProps) => (
  <StickToBottom
    className={cn("relative flex-1 overflow-y-hidden", className)}
    initial="smooth"
    resize="smooth"
    role="log"
    aria-live={isStreaming ? "off" : "polite"}
    aria-busy={isStreaming || undefined}
    {...props}
  />
);

export type ConversationContentProps = ComponentProps<typeof StickToBottom.Content>;

/**
 * Off-screen turns skip layout and paint (`content-visibility: auto`), so a growing
 * answer or a resized pane costs what is on screen, while every message stays in the
 * DOM for find-in-page, the keyboard and assistive tech.
 *
 * - Scoped to messages inside a transcript, so a lone `Message` elsewhere is untouched.
 * - Never the last 20. Stick-to-bottom needs real heights around the end: a turn that
 *   is corrected from its estimate there moves the scroll position, which reads as the
 *   reader scrolling up and stops the thread following the answer. 20 one-line turns
 *   with their gaps are about 1,500px, taller than an ordinary chat pane.
 * - Never the turn that holds focus: the property clips at the turn's box and would cut
 *   its focus ring. The margin gives shadows their few pixels back (a plain length:
 *   Chromium drops a `calc()` here, which is what `--spacing()` compiles to).
 * - The intrinsic size is the stand-in for a turn that was never drawn, about a short
 *   paragraph with its actions; `auto` swaps in the real height once it was.
 */
const OFFSCREEN_MESSAGE_CLASS = [
  "[&_[data-slot=message]:not(:nth-last-child(-n+20),:focus-within)]:[content-visibility:auto]",
  "[&_[data-slot=message]]:[contain-intrinsic-block-size:auto_--spacing(32)]",
  "[&_[data-slot=message]]:[overflow-clip-margin:0.5rem]",
];

/** How far from the end still counts as "at the end"; `use-stick-to-bottom`'s own distance. */
const NEAR_END_PX = 70;

/**
 * Releases stick-to-bottom as soon as the reader moves up, whatever moved them: Tab
 * into an older turn, the browser's find, an anchor link. `use-stick-to-bottom` drops
 * a scroll that lands in the same frame as a height change, and reaching a turn that
 * was not drawn before is exactly that — it would pull them back.
 */
function useReleaseOnScrollUp() {
  const { scrollRef, stopScroll } = useStickToBottomContext();
  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport) return;
    let last = viewport.scrollTop;
    const onScroll = () => {
      const top = viewport.scrollTop;
      const fromEnd = viewport.scrollHeight - viewport.clientHeight - top;
      if (top < last && fromEnd > NEAR_END_PX) stopScroll();
      last = top;
    };
    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => viewport.removeEventListener("scroll", onScroll);
  }, [scrollRef, stopScroll]);
}

export const ConversationContent = ({
  className,
  scrollClassName,
  ...props
}: ConversationContentProps) => {
  useReleaseOnScrollUp();
  return (
    <StickToBottom.Content
      // `use-stick-to-bottom` renders a scroll viewport (`scrollClassName`)
      // wrapping a content div (`className`, via `...props`). The viewport must
      // be a flex column so its height is a DEFINITE main size the content div
      // can consume via `flex-1` — a bare `height:100%` on the content div
      // can't resolve against a block-level parent whose own height is
      // `min-height`-only (the #72 empty-state-pinned-to-the-top bug).
      scrollClassName={cn("flex flex-col", scrollClassName)}
      // Inside a `ChatShell variant="bare"` the composer floats over the
      // transcript: the shell publishes `--chat-composer-inset` (its measured
      // height) so the last turn scrolls clear of it, and `--chat-column` so
      // turns share the composer's reading column. Outside such a shell both
      // variables are unset: the inset falls back to 0 and `max-width` to none.
      // `shrink-0`, never `min-h-0`: the content div must grow with its turns.
      // Clamped to the viewport height, the turns overflow it and its bottom
      // padding stays behind at the viewport's edge, so the last turn ends up
      // under the floating composer instead of above it.
      className={cn(
        "mx-auto flex w-full max-w-(--chat-column) flex-1 shrink-0 flex-col gap-8 p-4 pb-[calc(var(--chat-composer-inset,0px)+--spacing(4))]",
        OFFSCREEN_MESSAGE_CLASS,
        className,
      )}
      {...props}
    />
  );
};

export type ConversationEmptyStateProps = ComponentProps<"div"> & {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  /** Primary / secondary action(s) below the description (e.g. suggested prompts). */
  actions?: React.ReactNode;
};

export const ConversationEmptyState = ({
  className,
  title = "No messages yet",
  description = "Start a conversation to see messages here",
  icon,
  actions,
  children,
  ...props
}: ConversationEmptyStateProps) => (
  <div
    className={cn(
      "flex size-full flex-col items-center justify-center gap-3 p-8 text-center",
      className,
    )}
    {...props}
  >
    {children ?? (
      <>
        {icon && <div className="text-muted-foreground">{icon}</div>}
        <div className="space-y-1">
          <h3 className="font-medium text-body">{title}</h3>
          {description && <p className="text-muted-foreground text-body">{description}</p>}
        </div>
        {actions ? <div className="mt-1 flex items-center gap-2">{actions}</div> : null}
      </>
    )}
  </div>
);

export type ConversationScrollButtonProps = ComponentProps<typeof Button>;

export const ConversationScrollButton = ({
  className,
  ...props
}: ConversationScrollButtonProps) => {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();
  const { t } = useLocale();

  const handleScrollToBottom = useCallback(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  return (
    !isAtBottom && (
      <Button
        className={cn(
          // Was `dark:bg-background dark:hover:bg-muted` — a hardcoded-dark
          // branch invisible to any other registered theme (styling-and-tokens.md).
          // `bg-background` already matches the `outline` variant's own default;
          // the quieter `hover:bg-muted` (in place of `outline`'s default
          // `hover:bg-accent`) now applies in every theme, not only the two
          // shipped ones.
          // `--chat-composer-inset`: lift the button clear of a floating
          // `ChatShell variant="bare"` composer (0 anywhere else).
          "absolute bottom-[calc(var(--chat-composer-inset,0px)+--spacing(4))] left-[50%] z-30 translate-x-[-50%] rounded-full bg-background hover:bg-muted",
          className,
        )}
        aria-label={t("ai.turnStatus.scrollToBottom")}
        onClick={handleScrollToBottom}
        size="icon"
        type="button"
        variant="outline"
        {...props}
      >
        <ArrowDownIcon className="size-4" />
      </Button>
    )
  );
};

const getMessageText = (message: UIMessage): string =>
  message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");

export type ConversationDownloadProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  messages: UIMessage[];
  filename?: string;
  formatMessage?: (message: UIMessage, index: number) => string;
};

const defaultFormatMessage = (message: UIMessage): string => {
  const roleLabel = message.role.charAt(0).toUpperCase() + message.role.slice(1);
  return `**${roleLabel}:** ${getMessageText(message)}`;
};

export const messagesToMarkdown = (
  messages: UIMessage[],
  formatMessage: (message: UIMessage, index: number) => string = defaultFormatMessage,
): string => messages.map((msg, i) => formatMessage(msg, i)).join("\n\n");

export const ConversationDownload = ({
  messages,
  filename = "conversation.md",
  formatMessage = defaultFormatMessage,
  className,
  children,
  ...props
}: ConversationDownloadProps) => {
  const { t } = useLocale();
  const handleDownload = useCallback(() => {
    const markdown = messagesToMarkdown(messages, formatMessage);
    downloadBlob(new Blob([markdown], { type: "text/markdown" }), filename);
  }, [messages, filename, formatMessage]);

  return (
    <Button
      className={cn(
        // See `ConversationScrollButton` — was a hardcoded-dark-only branch;
        // `bg-background hover:bg-muted` now applies in every theme.
        "absolute top-4 end-4 rounded-full bg-background hover:bg-muted",
        className,
      )}
      aria-label={t("ai.conversation.download")}
      onClick={handleDownload}
      size="icon"
      type="button"
      variant="outline"
      {...props}
    >
      {children ?? <DownloadIcon className="size-4" />}
    </Button>
  );
};
