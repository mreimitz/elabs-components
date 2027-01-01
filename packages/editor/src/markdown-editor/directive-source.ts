/**
 * Keeps the exact source text of a `:::` / `::` directive through the WYSIWYG
 * editor (#669).
 *
 * The directive serializer has one spelling: double quotes, `#id` and `.class`
 * first, a blank line around the body. Text the author wrote any other way would
 * change just by being open in the editor. So each parsed directive remembers its
 * source, and the parts that still mean the same are written back verbatim: the
 * whole directive, or only its opening line, or only its body.
 */
import { remarkCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Fragment, Node as ProseNode } from "@milkdown/kit/prose/model";
import { SerializerState } from "@milkdown/kit/transformer";
import type { directiveToMarkdown } from "mdast-util-directive";

type Attributes = Record<string, string>;

export interface DirectiveMdast {
  type: string;
  name?: string;
  attributes?: Attributes | null;
  children?: DirectiveMdast[];
  position?: { start?: { offset?: number; column?: number }; end?: { offset?: number } };
  data?: { directiveLabel?: boolean; source?: DirectiveSource; keep?: KeptSource } | null;
}

/** What a directive looked like in the markdown it was parsed from. */
export interface DirectiveSource {
  name: string;
  attributes: Attributes;
  /** The `[label]` text, verbatim. */
  label?: string;
  /** Number of colons on the opening line. */
  size: number;
  /** The opening line after its colons: `card[Label]{title='x'}`. */
  head: string;
  /** Everything between the opening and the closing line, with its leading newline. */
  body?: string;
  /** The whole directive. Absent when it cannot be reused as is (see below). */
  raw?: string;
  /** A container's body without the markers of a quote or list around it, to show. */
  text?: string;
}

/** The verbatim parts to write back; whatever is missing is generated. */
export type KeptSource = {
  raw?: string;
  size?: number;
  head?: string;
  body?: string;
};

const OPENING = /^[ \t]*(:{2,})([^\n]*)/;
const CLOSING = /\n[ \t]*(:{3,})[ \t]*$/;

function readSource(node: DirectiveMdast, markdown: string, topLevel: boolean) {
  let start = node.position?.start?.offset;
  let end = node.position?.end?.offset;
  if (start == null || end == null) return undefined;
  if (topLevel) while (start > 0 && /[ \t]/.test(markdown[start - 1]!)) start--;
  while (end < markdown.length && /[ \t]/.test(markdown[end]!)) end++;

  // The serializer writes `\n`, so a kept part does too.
  const raw = markdown.slice(start, end).replace(/\r\n?/g, "\n");
  const opening = OPENING.exec(raw);
  if (!opening) return undefined;
  const container = node.type === "containerDirective";
  const labelNode = container ? node.children?.find((c) => c.data?.directiveLabel) : node;
  const from = labelNode?.children?.[0]?.position?.start?.offset;
  const to = labelNode?.children?.at(-1)?.position?.end?.offset;

  const source: DirectiveSource = {
    name: node.name ?? "",
    attributes: { ...node.attributes },
    label: from != null && to != null ? markdown.slice(from, to) : undefined,
    size: opening[1]!.length,
    head: opening[2]!,
  };
  if (!container) return { ...source, raw };
  // In a quote or list every line of the slice carries that block's prefix. Taking
  // it off is good enough to show the text, not to write it back as untouched.
  const indent = (node.position?.start?.column ?? 1) - 1;
  const plain = topLevel ? raw : raw.replace(new RegExp(`\\n[ \\t>]{0,${indent}}`, "g"), "\n");
  const closing = CLOSING.exec(plain);
  const closed = closing !== null && closing[1]!.length >= source.size;
  const body = closed
    ? plain.slice(opening[0].length, closing.index)
    : plain.slice(opening[0].length).trimEnd();
  const text = body.replace(/^\n/, "");
  if (!topLevel) return { ...source, text };
  // Unclosed, it would swallow whatever is written after it: only the body is kept.
  return closed ? { ...source, raw, body, text } : { ...source, body, text };
}

/** Blocks whose raw HTML the commonmark preset leaves unwrapped. */
const WRAP_HTML_IN = new Set(["containerDirective", "footnoteDefinition"]);

/**
 * Put raw HTML that stands between blocks into a paragraph (#688). The editor's
 * HTML node is inline, so a container holding it bare cannot be created. The
 * commonmark preset does this for the document, quotes and lists only.
 */
export function wrapHtmlBlocks(node: DirectiveMdast): void {
  if (!node.children) return;
  node.children = node.children.map((child) => {
    wrapHtmlBlocks(child);
    if (child.type !== "html" || !WRAP_HTML_IN.has(node.type)) return child;
    return { type: "paragraph", children: [child], position: child.position };
  });
}

/** remark transform: attach a {@link DirectiveSource} to every block directive. */
export function attachDirectiveSources(tree: DirectiveMdast, markdown: string | undefined): void {
  if (!markdown?.includes("::")) return;
  const walk = (node: DirectiveMdast, topLevel: boolean) => {
    if (node.type === "containerDirective" || node.type === "leafDirective") {
      node.data = { ...node.data, source: readSource(node, markdown, topLevel) };
    }
    const inside = topLevel && (node.type === "root" || node.type === "containerDirective");
    node.children?.forEach((child) => walk(child, inside));
  };
  walk(tree, true);
}

/** The body each source was parsed into, to tell later whether it was edited. */
const parsedBodies = new WeakMap<DirectiveSource, Fragment>();
const bodyMarkdown = new WeakMap<Fragment, string>();

export function rememberBody(source: DirectiveSource, body: Fragment): void {
  parsedBodies.set(source, body);
}

function toMarkdown(ctx: Ctx, node: ProseNode, body: Fragment): string {
  let markdown = bodyMarkdown.get(body);
  if (markdown === undefined) {
    const { schema } = node.type;
    // A serializer of its own: Milkdown's shared one is busy with this document.
    const serialize = SerializerState.create(schema, ctx.get(remarkCtx));
    markdown = serialize(schema.topNodeType.create(null, body));
    bodyMarkdown.set(body, markdown);
  }
  return markdown;
}

/**
 * Compared as markdown when the nodes differ, because plugins fill in node
 * attributes after loading (heading ids, list labels) that nobody edited.
 */
function sameBody(ctx: Ctx, node: ProseNode, source: DirectiveSource): boolean {
  const parsed = parsedBodies.get(source);
  if (!parsed) return false;
  return (
    parsed.eq(node.content) || toMarkdown(ctx, node, parsed) === toMarkdown(ctx, node, node.content)
  );
}

export function sameAttributes(a: Attributes, b: Attributes): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && a[k] === b[k])
  );
}

/** Which parts of a directive node still match the source it came from. */
export function keptSource(ctx: Ctx, node: ProseNode): KeptSource | undefined {
  const source = node.attrs.source as DirectiveSource | null;
  if (!source) return undefined;
  const label = (node.attrs.label ?? undefined) as string | undefined;
  const headSame =
    source.name === node.attrs.name && sameAttributes(source.attributes, node.attrs.attributes);
  if (node.isLeaf) return headSame && source.label === label ? { raw: source.raw } : undefined;

  const bodySame = sameBody(ctx, node, source);
  if (headSame && bodySame && source.raw !== undefined) return { raw: source.raw };
  // The label became a body paragraph (no registered view): head and body can
  // only be kept together, or it would be written twice or not at all.
  if (source.label !== label) return undefined;
  return {
    size: source.size,
    head: headSame ? source.head : undefined,
    body: bodySame ? source.body : undefined,
  };
}

type DirectiveHandler = NonNullable<
  NonNullable<ReturnType<typeof directiveToMarkdown>["handlers"]>["containerDirective"]
>;

/** Wrap the stock directive serializer so it writes the kept parts verbatim. */
export function keepSource(handler: DirectiveHandler): DirectiveHandler {
  return (node, parent, state, info) => {
    const keep = (node as DirectiveMdast).data?.keep;
    if (keep?.raw !== undefined) return keep.raw;
    const output = handler(node, parent, state, info);
    if ((node as DirectiveMdast).type !== "containerDirective") return output;

    const headEnd = output.indexOf("\n");
    const bodyEnd = output.lastIndexOf("\n");
    const [colons] = /^:+/.exec(output)!;
    const head = keep?.head ?? output.slice(colons.length, headEnd);
    const body = keep?.body ?? output.slice(headEnd, bodyEnd);
    // The fence must be longer than any inside it, or an inner one closes it. The
    // stock serializer only counts nesting, and a kept inner fence can be longer.
    const inner = Math.max(0, ...[...body.matchAll(/^[ \t]*(:{3,})/gm)].map((m) => m[1]!.length));
    const fence = ":".repeat(Math.max(colons.length, keep?.size ?? 0, inner + 1));
    return `${fence}${head}${body}\n${fence}`;
  };
}
