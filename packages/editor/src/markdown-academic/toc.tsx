"use client";

/**
 * Generated table of contents — an in-flow `::toc` block.
 *
 * Reuses `parseMarkdownOutline` (the same heading extractor `DocumentOutline`
 * uses — no second parser) for slugs + levels, and renders a quiet nav list of
 * same-page anchor links. `MarkdownPreview` provides the outline through
 * `TocProvider`; it also stamps the matching `id` on each rendered heading
 * (`HeadingIdProvider` + `useHeadingId`) so the links resolve.
 */
import { cn } from "@elabs-ai/components-ui/lib/cn";
import {
  createContext,
  forwardRef,
  useContext,
  useMemo,
  type HTMLAttributes,
  type ReactNode,
} from "react";

import type { MarkdownOutlineItem } from "../markdown-outline";

// Per-depth indent on the standard spacing scale (statically scannable so Tailwind
// keeps the classes). Index = heading depth relative to the shallowest in view.
const INDENT = ["ps-0", "ps-3", "ps-6", "ps-9", "ps-12", "ps-12"] as const;

/** Outline items for a `::toc` block; `null` when the preview's TOC is off. */
const TocContext = createContext<MarkdownOutlineItem[] | null>(null);

const NO_IDS: ReadonlyMap<number, string> = new Map();

/** Heading id keyed by 1-based start line (frontmatter-stripped coords). */
const HeadingIdContext = createContext<ReadonlyMap<number, string>>(NO_IDS);

export interface TocProviderProps {
  items: MarkdownOutlineItem[];
  children: ReactNode;
}

export function TocProvider({ items, children }: TocProviderProps) {
  return <TocContext.Provider value={items}>{children}</TocContext.Provider>;
}

export interface HeadingIdProviderProps {
  /** Headings to stamp. Empty resets the ids for an embedded document. */
  items: readonly MarkdownOutlineItem[];
  children: ReactNode;
}

/**
 * The heading ids of ONE document. Ids are looked up by line, so every nested
 * document (an embed, an iteration cell) needs its own provider.
 */
export function HeadingIdProvider({ items, children }: HeadingIdProviderProps) {
  const idByLine = useMemo(() => new Map(items.map((it) => [it.line, it.id])), [items]);
  return <HeadingIdContext.Provider value={idByLine}>{children}</HeadingIdContext.Provider>;
}

/** The heading `id` for a 1-based source line, or `undefined`. */
export function useHeadingId(line: number | undefined): string | undefined {
  const idByLine = useContext(HeadingIdContext);
  return line == null ? undefined : idByLine.get(line);
}

export interface MarkdownTableOfContentsProps extends Omit<
  HTMLAttributes<HTMLElement>,
  "children"
> {
  /** Heading outline; defaults to the outline collected by `MarkdownPreview`. */
  items?: MarkdownOutlineItem[];
  /** Section heading label. Default `"Contents"`. */
  title?: string;
  /** Deepest heading level to include (1–6). Default 3. */
  maxLevel?: 1 | 2 | 3 | 4 | 5 | 6;
}

/**
 * Quiet generated TOC — the markdown-outline one (a `::toc` block); the
 * scroll-spying page TOC is ui's `TableOfContents`. Standalone with an explicit `items` array, or fed from the
 * preview context inside a `::toc` block. Indentation tracks heading depth; no
 * fill or border — the indent + links are the only gestures.
 */
export const MarkdownTableOfContents = forwardRef<HTMLElement, MarkdownTableOfContentsProps>(
  function MarkdownTableOfContents(
    { items, title = "Contents", maxLevel = 3, className, ...props },
    ref,
  ) {
    const ctx = useContext(TocContext);
    const source = items ?? ctx ?? [];
    const list = source.filter((it) => it.level <= maxLevel);
    if (list.length === 0) return null;

    const minLevel = Math.min(...list.map((it) => it.level));

    return (
      <nav ref={ref} aria-label={title} className={cn("my-4 text-meta", className)} {...props}>
        <p className="mb-2 font-medium text-muted-foreground">{title}</p>
        <ol className="space-y-1">
          {list.map((it) => (
            <li key={it.id} className={INDENT[Math.min(it.level - minLevel, INDENT.length - 1)]}>
              <a
                href={`#${it.id}`}
                className="text-muted-foreground underline hover:text-foreground hover:underline focus-visible:rounded-sm focus-ring"
              >
                {it.text}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    );
  },
);
