"use client";

import { Button, useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import Ansi from "ansi-to-react";
import "./terminal-ansi.css";
import { CheckIcon, CopyIcon, TerminalIcon, Trash2Icon } from "lucide-react";
import type { ComponentProps, HTMLAttributes } from "react";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

// ─── Scrollback ───────────────────────────────────────────────────────────────
// `ansi-to-react` takes the WHOLE string, so a log that grows by one chunk was
// parsed again from its first byte on every chunk. The output is cut into blocks
// of complete lines instead: a block's text never changes once its last line has
// ended, so its memoised element is skipped, and a chunk costs only the unfinished
// tail. Output shorter than one block renders exactly the DOM it always did.

/** Lines per settled block: small enough to re-parse per chunk, big enough to keep the DOM flat. */
const BLOCK_LINES = 100;
/** Default `scrollback`. */
const DEFAULT_SCROLLBACK = 10_000;

const ESC = "\u001b";
/** One CSI sequence, read the way `anser` reads it: private marker, parameters, final byte. */
const CSI_PATTERN = new RegExp(
  `${ESC}\\[([!\\x3c-\\x3f]*)([\\d;]*)([\\x20-\\x2c]*[\\x40-\\x7e])`,
  "g",
);
/** An escape sequence whose remaining bytes are still in the next chunk. */
const UNFINISHED_ESCAPE_PATTERN = new RegExp(`${ESC}(?:\\[[!\\x3c-\\x3f]*[\\d;]*)?$`);

/** The colours and decorations in force at a position, as the SGR parameters that set them. */
interface SgrState {
  fg: string | null;
  bg: string | null;
  decorations: readonly number[];
}
const SGR_RESET: SgrState = { bg: null, decorations: [], fg: null };
/** SGR "off" codes and the decoration(s) each one removes. */
const SGR_OFF: Readonly<Record<number, readonly number[]>> = {
  21: [1],
  22: [1, 2],
  23: [3],
  24: [4],
  25: [5],
  27: [7],
  28: [8],
  29: [9],
};

/** Reads `38`/`48`'s own parameters off `params`; `undefined` when they name no valid colour. */
function takeExtendedColor(params: string[]): string | undefined {
  const mode = params.shift();
  const size = mode === "5" ? 1 : mode === "2" ? 3 : 0;
  if (size === 0 || params.length < size) return undefined;
  const channels = params.splice(0, size).map((n) => Number.parseInt(n, 10));
  return channels.every((n) => n >= 0 && n <= 255) ? [mode, ...channels].join(";") : undefined;
}

/** The SGR state after `text`, mirroring `anser`'s own rules (the parser under `<Ansi>`). */
function advanceSgr(state: SgrState, text: string): SgrState {
  let { bg, decorations, fg } = state;
  for (const [, marker, rawParams, final] of text.matchAll(CSI_PATTERN)) {
    if (marker !== "" || final !== "m") continue;
    const params = (rawParams ?? "").split(";");
    while (params.length > 0) {
      const code = Number.parseInt(params.shift() ?? "", 10) || 0;
      const off = SGR_OFF[code];
      if (code === 0) ({ bg, decorations, fg } = SGR_RESET);
      else if (off) {
        for (const decoration of off) {
          const at = decorations.indexOf(decoration);
          if (at >= 0) decorations = decorations.filter((_, i) => i !== at);
        }
      } else if (code <= 9) {
        if (code !== 6) decorations = [...decorations, code];
      } else if (code === 38 || code === 48) {
        const color = takeExtendedColor(params);
        if (color !== undefined && code === 38) fg = `38;${color}`;
        else if (color !== undefined) bg = `48;${color}`;
      } else if (code === 39) fg = null;
      else if (code === 49) bg = null;
      else if ((code >= 30 && code < 38) || (code >= 90 && code < 98)) fg = String(code);
      else if ((code >= 40 && code < 48) || (code >= 100 && code < 108)) bg = String(code);
    }
  }
  return { bg, decorations, fg };
}

/** `text` with the state it starts in spelled out, so it can be parsed on its own. */
function withSgr(state: SgrState, text: string): string {
  const params = [...state.decorations, state.bg, state.fg].filter((p) => p !== null);
  if (params.length === 0) return text;
  // A leading backspace has nothing to erase; without this it would erase the prefix's own `m`.
  return `${ESC}[${params.join(";")}m${text.replace(/^[\b]+/, "")}`;
}

/**
 * Applies backspaces and carriage-return overwrites, which never reach past their
 * own line. `<Ansi>` does the same with the same rules; doing it first keeps a
 * progress bar's `\r` from overwriting the SGR prefix `withSgr` adds.
 */
function resolveOverwrites(text: string): string {
  let resolved = text;
  for (let before = ""; before.length !== resolved.length; ) {
    before = resolved;
    resolved = before.replace(/[^\n][\b]/g, "");
  }
  if (!resolved.includes("\r")) return resolved;
  resolved = resolved.replace(/\r+\n/g, "\n");
  while (/\r./.test(resolved)) {
    resolved = resolved.replace(
      /^([^\r\n]*)\r+([^\r\n]+)/gm,
      (_, base: string, insert: string) => insert + base.slice(insert.length),
    );
  }
  return resolved;
}

/** Index just past the `count`-th newline in `text` (from `from`), or -1 when there are fewer. */
function afterLines(text: string, count: number, from = 0): number {
  let at = from;
  for (let i = 0; i < count; i++) {
    const newline = text.indexOf("\n", at);
    if (newline === -1) return -1;
    at = newline + 1;
  }
  return at;
}

function countLines(text: string): number {
  if (text === "") return 0;
  let lines = text.endsWith("\n") ? 0 : 1;
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) lines++;
  return lines;
}

interface TerminalBlock {
  /** Position in the whole output, so a block keeps its key when it settles or older ones drop. */
  index: number;
  settled: boolean;
  text: string;
}

/**
 * Cuts a growing output into blocks. It only CACHES what it derives from `output`:
 * an output that does not extend the last one (cleared, replaced, an abandoned
 * concurrent render) starts over, so the result depends on the arguments alone.
 */
function createScrollbackReader() {
  let source = "";
  let tailSgr = SGR_RESET;
  let blocks: { body: string; sgr: SgrState; text: string }[] = [];

  return (output: string, scrollback: number): TerminalBlock[] => {
    if (!output.startsWith(source)) {
      source = "";
      tailSgr = SGR_RESET;
      blocks = [];
    }
    let tailStart = source.length;
    for (;;) {
      const end = afterLines(output, BLOCK_LINES, tailStart);
      if (end === -1) break;
      const body = resolveOverwrites(output.slice(tailStart, end));
      blocks.push({ body, sgr: tailSgr, text: withSgr(tailSgr, body) });
      tailSgr = advanceSgr(tailSgr, body);
      tailStart = end;
    }
    if (tailStart !== source.length) source = output.slice(0, tailStart);

    const tail = resolveOverwrites(output.slice(tailStart).replace(UNFINISHED_ESCAPE_PATTERN, ""));
    const limit = Number.isNaN(scrollback) ? DEFAULT_SCROLLBACK : Math.max(1, scrollback);
    const dropped = Math.max(0, blocks.length * BLOCK_LINES + countLines(tail) - limit);
    const first = Math.floor(dropped / BLOCK_LINES);
    const visible: TerminalBlock[] = blocks
      .slice(first)
      .map(({ text }, i) => ({ index: first + i, settled: true, text }));
    visible.push({ index: blocks.length, settled: false, text: withSgr(tailSgr, tail) });

    // The oldest visible block loses the lines past the cap, never its colours.
    const partial = Math.floor(dropped % BLOCK_LINES);
    const oldest = visible[0];
    if (partial > 0 && oldest) {
      const { body, sgr } = blocks[first] ?? { body: tail, sgr: tailSgr };
      const cut = afterLines(body, partial);
      oldest.text = withSgr(advanceSgr(sgr, body.slice(0, cut)), body.slice(cut));
    }
    return visible;
  };
}

/**
 * `useClasses` swaps ansi-to-react's default inline `rgb(...)` styles (anser's own
 * hardcoded palette) for `ansi-<name>-fg`/`-bg` classes, which terminal-ansi.css maps
 * onto `--terminal-ansi-*` — see that file's header. Without it ANSI colour is
 * themeless (issue #115 defect 2).
 */
const AnsiBlock = memo(({ settled, text }: { settled: boolean; text: string }) => (
  // A settled block is its own block box, so appending to the tail lays out the tail only.
  <Ansi className={settled ? "block" : undefined} useClasses>
    {text}
  </Ansi>
));
AnsiBlock.displayName = "AnsiBlock";

interface TerminalContextType {
  output: string;
  scrollback: number;
  isStreaming: boolean;
  autoScroll: boolean;
  onClear?: () => void;
}

const TerminalContext = createContext<TerminalContextType>({
  autoScroll: true,
  isStreaming: false,
  output: "",
  scrollback: DEFAULT_SCROLLBACK,
});

export type TerminalHeaderProps = HTMLAttributes<HTMLDivElement>;

export const TerminalHeader = ({ className, children, ...props }: TerminalHeaderProps) => (
  // header-band-exempt: a terminal window title bar inside its frame, not shell chrome
  <div
    className={cn(
      "flex items-center justify-between border-terminal-border border-b px-4 py-2",
      className,
    )}
    data-slot="terminal-header"
    {...props}
  >
    {children}
  </div>
);

export type TerminalTitleProps = HTMLAttributes<HTMLDivElement>;

export const TerminalTitle = ({ className, children, ...props }: TerminalTitleProps) => (
  <div
    className={cn("flex items-center gap-2 text-body text-terminal-muted", className)}
    data-slot="terminal-title"
    {...props}
  >
    <TerminalIcon className="size-4" />
    {children ?? "Terminal"}
  </div>
);

export type TerminalStatusProps = HTMLAttributes<HTMLDivElement>;

export const TerminalStatus = ({ className, children, ...props }: TerminalStatusProps) => {
  const { isStreaming } = useContext(TerminalContext);

  if (!isStreaming) {
    return null;
  }

  return (
    <div
      className={cn("flex items-center gap-2 text-meta text-terminal-muted", className)}
      data-slot="terminal-status"
      {...props}
    >
      {children}
    </div>
  );
};

export type TerminalActionsProps = HTMLAttributes<HTMLDivElement>;

export const TerminalActions = ({ className, children, ...props }: TerminalActionsProps) => (
  <div className={cn("flex items-center gap-1", className)} data-slot="terminal-actions" {...props}>
    {children}
  </div>
);

export type TerminalCopyButtonProps = ComponentProps<typeof Button> & {
  onCopy?: () => void;
  onError?: (error: Error) => void;
  timeout?: number;
};

export const TerminalCopyButton = ({
  onCopy,
  onError,
  timeout = 2000,
  children,
  className,
  ...props
}: TerminalCopyButtonProps) => {
  const { t } = useLocale();
  const [isCopied, setIsCopied] = useState(false);
  const timeoutRef = useRef<number>(0);
  const { output } = useContext(TerminalContext);

  const copyToClipboard = useCallback(async () => {
    if (typeof window === "undefined" || !navigator?.clipboard?.writeText) {
      onError?.(new Error("Clipboard API not available"));
      return;
    }

    try {
      await navigator.clipboard.writeText(output);
      setIsCopied(true);
      onCopy?.();
      timeoutRef.current = window.setTimeout(() => setIsCopied(false), timeout);
    } catch (error) {
      onError?.(error as Error);
    }
  }, [output, onCopy, onError, timeout]);

  useEffect(
    () => () => {
      window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  const Icon = isCopied ? CheckIcon : CopyIcon;

  return (
    <Button
      aria-label={t("copy")}
      className={cn(
        "size-7 shrink-0 text-terminal-muted hover:bg-terminal-selection hover:text-terminal-foreground",
        className,
      )}
      data-slot="terminal-copy-button"
      onClick={copyToClipboard}
      size="icon"
      title={t("copy")}
      variant="ghost"
      {...props}
    >
      {children ?? <Icon size={14} />}
    </Button>
  );
};

export type TerminalClearButtonProps = ComponentProps<typeof Button>;

export const TerminalClearButton = ({
  children,
  className,
  ...props
}: TerminalClearButtonProps) => {
  const { onClear } = useContext(TerminalContext);
  const { t } = useLocale();

  if (!onClear) {
    return null;
  }

  return (
    <Button
      aria-label={t("clear")}
      className={cn(
        "size-7 shrink-0 text-terminal-muted hover:bg-terminal-selection hover:text-terminal-foreground",
        className,
      )}
      data-slot="terminal-clear-button"
      onClick={onClear}
      size="icon"
      title={t("clear")}
      variant="ghost"
      {...props}
    >
      {children ?? <Trash2Icon size={14} />}
    </Button>
  );
};

export type TerminalContentProps = HTMLAttributes<HTMLDivElement>;

export const TerminalContent = ({ className, children, ...props }: TerminalContentProps) => {
  const { output, scrollback, isStreaming, autoScroll } = useContext(TerminalContext);
  const { t } = useLocale();
  const [readScrollback] = useState(createScrollbackReader);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [output, autoScroll]);

  return (
    <div
      className={cn("max-h-96 overflow-auto p-4 font-mono text-code leading-relaxed", className)}
      data-slot="terminal-content"
      ref={containerRef}
      {...props}
    >
      {/*
       * The ONE live region for this component's `isStreaming` rung
       * (`loading-states.md`: exactly one per not-ready region, never one per
       * box). It is mounted unconditionally and its TEXT is what changes,
       * because a live region has to exist before its content changes for the
       * change to be announced reliably. It sits outside `children` so a
       * caller who replaces the default `<pre>` still gets it.
       *
       * Without it the only streaming signal is the blinking cursor block
       * below, which is purely visual — a screen-reader user attached to a
       * running build or deploy log had no indication anything was arriving.
       */}
      <span role="status" aria-live="polite" className="sr-only">
        {isStreaming ? t("terminal.output.streaming") : ""}
      </span>
      {children ?? (
        <pre className="whitespace-pre-wrap break-words">
          {readScrollback(output, scrollback).map(({ index, settled, text }) => (
            <AnsiBlock key={index} settled={settled} text={text} />
          ))}
          {isStreaming && (
            <span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-terminal-cursor" />
          )}
        </pre>
      )}
    </div>
  );
};

export type TerminalProps = HTMLAttributes<HTMLDivElement> & {
  output: string;
  /**
   * How many of the newest lines stay rendered; older ones leave the DOM, as in a
   * terminal's own scrollback. The copy button still copies the whole `output`.
   * Pass `Infinity` to keep every line.
   * @default 10000
   */
  scrollback?: number;
  isStreaming?: boolean;
  autoScroll?: boolean;
  onClear?: () => void;
};

export const Terminal = ({
  output,
  scrollback = DEFAULT_SCROLLBACK,
  isStreaming = false,
  autoScroll = true,
  onClear,
  className,
  children,
  ...props
}: TerminalProps) => {
  const contextValue = useMemo(
    () => ({ autoScroll, isStreaming, onClear, output, scrollback }),
    [autoScroll, isStreaming, onClear, output, scrollback],
  );

  return (
    <TerminalContext.Provider value={contextValue}>
      <div
        className={cn(
          "flex flex-col overflow-hidden rounded-lg border border-terminal-border bg-terminal-background text-terminal-foreground shadow-sm",
          className,
        )}
        data-slot="terminal"
        {...props}
      >
        {children ?? (
          <>
            <TerminalHeader>
              <TerminalTitle />
              <div className="flex items-center gap-1">
                <TerminalStatus />
                <TerminalActions>
                  <TerminalCopyButton />
                  {onClear && <TerminalClearButton />}
                </TerminalActions>
              </div>
            </TerminalHeader>
            <TerminalContent />
          </>
        )}
      </div>
    </TerminalContext.Provider>
  );
};
