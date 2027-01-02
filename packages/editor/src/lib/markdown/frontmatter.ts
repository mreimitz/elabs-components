/**
 * YAML frontmatter parse/serialize. Splits the leading `---` block off a markdown
 * document so the body can be rendered/edited and the metadata can drive a form.
 *
 * `parseFrontmatter` throws on malformed YAML — callers (the app) catch and map it
 * to a typed error for the metadata panel.
 */
import { dump, load } from "js-yaml";

export interface ParsedDocument {
  /** Parsed frontmatter object ({} when there is no frontmatter block). */
  frontmatter: Record<string, unknown>;
  /** Markdown body with the frontmatter block removed. */
  content: string;
  hasFrontmatter: boolean;
}

// Optional leading BOM (\uFEFF), then a `---` … `---` block at the very top.
const FRONTMATTER_RE = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function parseFrontmatter(source: string): ParsedDocument {
  const match = source.match(FRONTMATTER_RE);
  if (!match) {
    return { frontmatter: {}, content: source, hasFrontmatter: false };
  }

  const parsed = load(match[1] ?? "");
  const frontmatter =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};

  return {
    frontmatter,
    content: source.slice(match[0].length),
    hasFrontmatter: true,
  };
}

export function serializeFrontmatter(
  frontmatter: Record<string, unknown>,
  content: string,
): string {
  const body = content.replace(/^\s+/, "");
  if (!frontmatter || Object.keys(frontmatter).length === 0) {
    return body;
  }
  const yaml = dump(frontmatter, { lineWidth: -1, noRefs: true }).trimEnd();
  return `---\n${yaml}\n---\n\n${body}`;
}

// The same block, with the blank lines under it.
const FRONTMATTER_LINES_RE = new RegExp(`${FRONTMATTER_RE.source}(?:[ \\t]*\\r?\\n)*`);

/**
 * Cut the frontmatter off a document, byte for byte, for the WYSIWYG editor: its
 * document model has no frontmatter and would read it as a rule and a heading
 * (#697). A leading `---` that only draws a rule is not frontmatter: the block has
 * to hold `key: value` pairs, malformed YAML included.
 */
export function splitFrontmatter(markdown: string): { frontmatter: string; body: string } {
  const match = FRONTMATTER_LINES_RE.exec(markdown);
  if (!match || !isMapping(match[1] ?? "")) return { frontmatter: "", body: markdown };
  return { frontmatter: match[0], body: markdown.slice(match[0].length) };
}

function isMapping(yaml: string): boolean {
  try {
    const parsed = load(yaml);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
  } catch {
    return /^[^\s#][^\n]*:(?:\s|$)/m.test(yaml);
  }
}

/** The reverse of {@link splitFrontmatter}, for a body that may have been empty before. */
export function joinFrontmatter(frontmatter: string, body: string, eol = "\n"): string {
  const apart = frontmatter === "" || body === "" || /[\r\n]$/.test(frontmatter);
  return `${frontmatter}${apart ? "" : eol}${body}`;
}
