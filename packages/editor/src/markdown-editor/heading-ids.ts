/**
 * Explicit heading ids (`## Costs {#budget}`) in the WYSIWYG editor (#671).
 *
 * The id is a heading ATTRIBUTE here, not text: editing the heading leaves it
 * alone, and it is written back as `{#budget}` on save. An id typed at the end
 * of a heading counts straight away and becomes the attribute on the next load.
 */
import type { Ctx, MilkdownPlugin } from "@milkdown/kit/ctx";
import { headingSchema } from "@milkdown/kit/preset/commonmark";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { Plugin } from "@milkdown/kit/prose/state";
import { $prose, $remark } from "@milkdown/kit/utils";

import {
  headingIdMarker,
  remarkHeadingIds,
  resolveHeadingIds,
  splitHeadingId,
  type HeadingSource,
} from "../lib/markdown/heading-id";
import { plainText } from "../lib/markdown/slugify";

const HEADING_ID_DOM_ATTR = "data-heading-id";

/** How much of the heading is a typed `{#id}` marker, and the id in effect. */
function headingParts(node: ProseNode): { content: ProseNode; id?: string } {
  if (node.attrs.explicitId) return { content: node, id: String(node.attrs.explicitId) };
  const last = node.lastChild;
  // Only plain trailing text can hold a marker; in a code span it is content.
  if (!last?.isText || last.marks.length > 0) return { content: node };
  const { text, id } = splitHeadingId(node.textContent);
  const markerLength = node.textContent.length - text.length;
  if (!id || markerLength > (last.text?.length ?? 0)) return { content: node };
  return { content: node.cut(0, node.content.size - markerLength), id };
}

/** Teach Milkdown's heading node the `explicitId` attribute. Call from `.config()`. */
export function configureHeadingIds(ctx: Ctx): void {
  ctx.update(headingSchema.key, (prev) => (schemaCtx) => {
    const base = prev(schemaCtx);
    return {
      ...base,
      attrs: { ...base.attrs, explicitId: { default: "", validate: "string" } },
      parseDOM: base.parseDOM?.map((rule) => ({
        ...rule,
        getAttrs: (dom: HTMLElement) => {
          const attrs = rule.getAttrs?.(dom as never);
          if (attrs === false) return false;
          return { ...attrs, explicitId: dom.getAttribute(HEADING_ID_DOM_ATTR) ?? "" };
        },
      })) as typeof base.parseDOM,
      toDOM: (node) => {
        const dom = base.toDOM!(node) as unknown as [string, Record<string, unknown>, 0];
        if (!node.attrs.explicitId) return dom;
        const id = String(node.attrs.explicitId);
        return [dom[0], { ...dom[1], id, [HEADING_ID_DOM_ATTR]: id }, dom[2]];
      },
      parseMarkdown: {
        match: base.parseMarkdown.match,
        runner: (state, node, type) => {
          const { headingId } = (node.data ?? {}) as { headingId?: string };
          state.openNode(type, { level: node.depth as number, explicitId: headingId ?? "" });
          state.next(node.children);
          state.closeNode();
        },
      },
      toMarkdown: {
        match: base.toMarkdown.match,
        runner: (state, node) => {
          const { content, id } = headingParts(node);
          // Without an id the library's own serializer runs, unchanged.
          if (!id) return base.toMarkdown.runner(state, node);
          state.openNode("heading", undefined, { depth: node.attrs.level });
          content.forEach((child, _offset, index) => {
            if (index === content.childCount - 1 && child.type.name === "hardbreak") return;
            state.next(child);
          });
          // An `html` node is written verbatim; as text, `{#my_id}` would be escaped.
          state.addNode("html", undefined, headingIdMarker(id));
          state.closeNode();
        },
      },
    };
  });
}

/**
 * Changing a heading's level (`Mod-Alt-3`, a menu) rebuilds the node with only
 * the new level. Put the id back when the heading itself is still there.
 */
const keepHeadingIds = $prose(
  () =>
    new Plugin({
      appendTransaction: (transactions, oldState, newState) => {
        if (!transactions.some((tr) => tr.docChanged)) return null;
        const tr = newState.tr;
        oldState.doc.descendants((node, pos) => {
          if (node.type.name !== "heading" || !node.attrs.explicitId) return;
          // Follow the start of the heading's TEXT: it survives a level change,
          // and is gone when the heading was deleted or the document replaced.
          let inside = pos + 1;
          for (const { mapping } of transactions) {
            const result = mapping.mapResult(inside, 1);
            if (result.deleted) return;
            inside = result.pos;
          }
          const $inside = newState.doc.resolve(inside);
          const { parent } = $inside;
          if (parent.type.name !== "heading" || parent.attrs.explicitId) return;
          tr.setNodeMarkup($inside.before(), undefined, {
            ...parent.attrs,
            explicitId: node.attrs.explicitId,
          });
        });
        return tr.docChanged ? tr : null;
      },
    }),
);

export const headingIdPlugins: MilkdownPlugin[] = [
  $remark("brandHeadingIds", () => remarkHeadingIds),
  keepHeadingIds,
].flat() as MilkdownPlugin[];

/**
 * The position inside the heading whose id is `id`, or `null`. Headings are
 * collected as `parseMarkdownOutline` does (top level and directive bodies, not
 * quotes or lists), so both give the same heading the same id.
 */
export function findHeadingById(doc: ProseNode, id: string): number | null {
  const headings: (HeadingSource & { pos: number })[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const { content, id: explicitId } = headingParts(node);
      const text = plainText(content.textContent);
      if (text) headings.push({ text, explicitId, pos: pos + 1 });
      return false;
    }
    return node.type.name === "brand_container_directive";
  });
  const index = resolveHeadingIds(headings).indexOf(id);
  return headings[index]?.pos ?? null;
}
