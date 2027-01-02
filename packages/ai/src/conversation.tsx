"use client";

import { Button, downloadBlob, useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import type { UIMessage } from "ai";
import { ArrowDownIcon, DownloadIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { createContext, useCallback, useContext, useEffect, useRef } from "react";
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
  /**
   * Restores a saved thread: the transcript opens at this scroll offset (px)
   * instead of at the bottom. Read once, on mount; remount (`key={threadId}`)
   * to restore another thread. It is applied once, the first time the
   * transcript has content, so render the turns then (not a placeholder).
   * Save the offset from
   * `contextRef.current.scrollRef.current.scrollTop`.
   */
  defaultScrollTop?: number;
};

const RestoreScrollContext = createContext<number | undefined>(undefined);

export const Conversation = ({
  className,
  isStreaming = false,
  defaultScrollTop,
  ...props
}: ConversationProps) => (
  <RestoreScrollContext.Provider value={defaultScrollTop}>
    <StickToBottom
      className={cn("relative flex-1 overflow-y-hidden", className)}
      initial={defaultScrollTop === undefined ? "smooth" : false}
      resize="smooth"
      role="log"
      aria-live={isStreaming ? "off" : "polite"}
      aria-busy={isStreaming || undefined}
      {...props}
    />
  </RestoreScrollContext.Provider>
);

/**
 * Keeps the reader's place where `use-stick-to-bottom` does not: it opens a
 * restored thread at its saved offset, and holds the first visible message
 * still when older ones are inserted above it. The browser's own scroll
 * anchoring cannot be relied on for the second: it is off at `scrollTop` 0,
 * which is where "load earlier messages" happens. Renders nothing.
 */
const ScrollKeeper = () => {
  const { scrollRef, contentRef, state } = useStickToBottomContext();
  const restoreRef = useRef(useContext(RestoreScrollContext));

  useEffect(() => {
    const viewport = scrollRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    let anchor: { element: Element; offset: number; scrollTop: number } | undefined;
    // Distance from the top of the content, so scrolling does not change it.
    const offsetOf = (element: Element) =>
      element.getBoundingClientRect().top - content.getBoundingClientRect().top;

    const remember = () => {
      const messages = content.querySelectorAll('[data-slot="message"]');
      const candidates = messages.length > 0 ? messages : content.children;
      const viewportTop = viewport.getBoundingClientRect().top;
      // Binary search for the first one still in view: this runs on every scroll.
      let low = 0;
      let high = candidates.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (candidates[middle]!.getBoundingClientRect().bottom > viewportTop) high = middle;
        else low = middle + 1;
      }
      const element = candidates[low];
      anchor = element && { element, offset: offsetOf(element), scrollTop: viewport.scrollTop };
    };

    // Reading rects costs layout: at most once a frame, however often it is asked.
    let frame: number | undefined;
    const scheduleRemember = () => {
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        remember();
      });
    };
    const handleScroll = () => {
      // Offsets do not depend on scrolling, so this keeps the anchor exact meanwhile.
      if (anchor) anchor.scrollTop = viewport.scrollTop;
      scheduleRemember();
    };

    const restore = () => {
      const target = restoreRef.current;
      // The thread may arrive after mount. One attempt on real content, even if
      // it clamps: a retry would later pull the reader back to a stale offset.
      if (target === undefined || content.childElementCount === 0) return;
      viewport.scrollTop = target;
      restoreRef.current = undefined;
    };
    // The reader's own input wins over a restore that is still pending.
    const cancelRestore = () => {
      restoreRef.current = undefined;
    };
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

    const observer = new MutationObserver((records) => {
      if (restoreRef.current !== undefined) {
        restore();
      } else if (anchor?.element.isConnected && !state.isAtBottom) {
        const { element, offset, scrollTop } = anchor;
        const insertedAbove = records.some((record) =>
          Array.from(record.addedNodes).some((node) => {
            const position = element.compareDocumentPosition(node);
            return (
              position & Node.DOCUMENT_POSITION_PRECEDING &&
              !(position & Node.DOCUMENT_POSITION_CONTAINS)
            );
          }),
        );
        // An absolute target, so it does not add to what the browser already adjusted.
        if (insertedAbove) {
          const nextOffset = offsetOf(element);
          viewport.scrollTop = scrollTop + nextOffset - offset;
          anchor = { element, offset: nextOffset, scrollTop: viewport.scrollTop };
        }
      }
      scheduleRemember();
    });

    restore();
    remember();
    observer.observe(content, { childList: true, subtree: true });
    viewport.addEventListener("scroll", handleScroll, { passive: true });
    for (const type of inputs) viewport.addEventListener(type, cancelRestore, { passive: true });
    return () => {
      observer.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      viewport.removeEventListener("scroll", handleScroll);
      for (const type of inputs) viewport.removeEventListener(type, cancelRestore);
    };
  }, [scrollRef, contentRef, state]);

  return null;
};

export type ConversationContentProps = ComponentProps<typeof StickToBottom.Content>;

export const ConversationContent = ({
  className,
  scrollClassName,
  children,
  ...props
}: ConversationContentProps) => (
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
      className,
    )}
    {...props}
  >
    {(context) => (
      <>
        <ScrollKeeper />
        {typeof children === "function" ? children(context) : children}
      </>
    )}
  </StickToBottom.Content>
);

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
