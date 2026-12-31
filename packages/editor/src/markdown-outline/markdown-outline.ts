/**
 * Markdown outline extraction (#L6) — the pure half of `DocumentOutline`.
 *
 * `parseMarkdownOutline` walks ATX headings (`#` … `######`) outside fenced
 * code blocks and returns the document outline. Line numbers are 1-based and
 * relative to the frontmatter-STRIPPED body — the same coordinate space as the
 * `data-sourcepos` attributes `MarkdownPreview` stamps on rendered blocks, so
 * outline → block lookup is a direct equality on the start line.
 */
import { parseFrontmatter } from "../lib/markdown/frontmatter";
import { resolveHeadingIds, splitHeadingId } from "../lib/markdown/heading-id";
import { plainText } from "../lib/markdown/slugify";

export interface MarkdownOutlineItem {
  /**
   * The heading's explicit id (`## Title {#id}`), else a GitHub-style slug of its
   * text. Unique in the document: repeats get `-n` suffixes.
   */
  id: string;
  /** Plain heading text (inline markdown and any `{#id}` stripped). */
  text: string;
  /** Heading level 1–6. */
  level: 1 | 2 | 3 | 4 | 5 | 6;
  /** 1-based line in the frontmatter-stripped source (matches `data-sourcepos`). */
  line: number;
}

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const FENCE_RE = /^(`{3,}|~{3,})(.*)$/;

/** An outline entry plus whether its id was written in the source. Internal. */
interface OutlineEntry extends MarkdownOutlineItem {
  explicit: boolean;
}

function collectOutline(markdown: string): OutlineEntry[] {
  let body = markdown;
  try {
    body = parseFrontmatter(markdown).content;
  } catch {
    // Transient-invalid frontmatter while typing — outline the raw source.
  }
  const lines = body.split("\n");
  const found: (Omit<MarkdownOutlineItem, "id"> & { explicitId?: string })[] = [];
  /** The open fence's marker; only a bare run at least as long closes it. */
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const mark = FENCE_RE.exec(line.trimStart());
    if (mark) {
      if (fence === null) fence = mark[1]!;
      else if (mark[1]!.startsWith(fence) && !mark[2]!.trim()) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const match = HEADING_RE.exec(line);
    if (!match) continue;
    const { text: raw, id: explicitId } = splitHeadingId(match[2] ?? "");
    const text = plainText(raw);
    if (!text) continue;
    found.push({
      text,
      explicitId,
      level: match[1]!.length as MarkdownOutlineItem["level"],
      line: i + 1,
    });
  }

  const ids = resolveHeadingIds(found);
  return found.map(({ explicitId, ...item }, i) => ({
    id: ids[i]!,
    ...item,
    explicit: explicitId !== undefined,
  }));
}

export function parseMarkdownOutline(markdown: string): MarkdownOutlineItem[] {
  return collectOutline(markdown).map(({ explicit: _explicit, ...item }) => item);
}

/**
 * Only the headings whose id is written in the source. The preview stamps these
 * even when its table of contents is off, so links to them always resolve.
 */
export function parseExplicitHeadings(markdown: string): MarkdownOutlineItem[] {
  if (!markdown.includes("{#")) return [];
  return collectOutline(markdown)
    .filter((entry) => entry.explicit)
    .map(({ explicit: _explicit, ...item }) => item);
}
