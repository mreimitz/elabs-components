/**
 * WYSIWYG support for the brand `:::` directives inside the Milkdown editor.
 *
 * Adds remark-directive to Milkdown's pipeline (so `:::card` / `:::callout` /
 * `:::timeline` / `::metric` PARSE and SERIALIZE; an unedited one keeps its bytes), plus two
 * generic ProseMirror node schemas:
 *   - a CONTAINER node (editable body) for `:::` block directives
 *   - a LEAF node (atomic) for `::` directives like `::metric`
 *
 * Rendering is ProseMirror-native `toDOM` chrome styled from semantic tokens
 * (see markdown-editor.css) — deliberately NOT a React node-view adapter, so the
 * editor has zero extra runtime deps and the chrome stays token-driven. The
 * branded PREVIEW still renders the real @brand React components; this gives the
 * WYSIWYG surface a matching, editable representation.
 */
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { $ctx, $nodeSchema, $remark } from "@milkdown/kit/utils";
import { directiveFromMarkdown, directiveToMarkdown } from "mdast-util-directive";
import { directive } from "micromark-extension-directive";
import type { Processor } from "unified";

import { buildsCompletely } from "./directive-build";
import {
  attachDirectiveSources,
  keepSource,
  keptSource,
  rememberBody,
  wrapHtmlBlocks,
  type DirectiveMdast,
} from "./directive-source";

/**
 * Names of container directives with a custom view. Their `[label]` goes to the
 * view as a prop; for every other container it stays a paragraph in the body.
 */
export const customDirectiveNames = $ctx<ReadonlySet<string>, "brandCustomDirectiveNames">(
  new Set(),
  "brandCustomDirectiveNames",
);

/**
 * remark-directive, BLOCK forms only (`::leaf`, `:::container`).
 *
 * The stock plugin also parses every inline `:word` as a TEXT directive — a
 * `${{msr:id:Title}}` placeholder, `ratio :a`, an emoji shortcode — which the brand has
 * no vocabulary for and which crashed the editor ("Cannot match target parser"); its
 * serializer then escaped every `word:Word` as `word\:Word`. This variant drops the
 * inline tokenizer and the matching escape rule, so inline colons stay ordinary text
 * both ways.
 *
 * It also attaches each directive's source text, so what nobody edited is
 * written back exactly as it was (see directive-source.ts).
 */
function remarkBlockDirectives(this: Processor) {
  const data = this.data() as Record<string, unknown[] | undefined>;
  const micromark = (data.micromarkExtensions ??= []);
  const from = (data.fromMarkdownExtensions ??= []);
  const to = (data.toMarkdownExtensions ??= []);
  const { flow } = directive();
  micromark.push({ flow });
  from.push(directiveFromMarkdown());
  // While parsing, so before the preset's own plugins: one of them removes a bare
  // `<br />`, which is how an empty paragraph is saved.
  from.push({ transforms: [(tree: unknown) => wrapHtmlBlocks(tree as DirectiveMdast)] });
  const serializer = directiveToMarkdown();
  serializer.unsafe = (serializer.unsafe ?? []).filter(
    (rule) => !(rule.character === ":" && rule.inConstruct !== undefined && !rule.atBreak),
  );
  for (const type of ["containerDirective", "leafDirective"] as const) {
    const handler = serializer.handlers?.[type];
    if (handler) serializer.handlers![type] = keepSource(handler);
  }
  to.push(serializer);
  return (tree: unknown, file: { value?: unknown }) =>
    attachDirectiveSources(
      tree as DirectiveMdast,
      typeof file.value === "string" ? file.value : undefined,
    );
}

/** Add block directives to Milkdown's unified processor (parse + stringify). */
export const directiveRemark = $remark("brandDirective", () => remarkBlockDirectives);

/** `:::name` block directives → an editable container node with branded chrome. */
export const containerDirectiveSchema = $nodeSchema("brand_container_directive", (ctx) => ({
  content: "block+",
  group: "block",
  defining: true,
  attrs: {
    name: { default: "card" },
    attributes: { default: {} as Record<string, string> },
    /** Verbatim `[label]` text. */
    label: { default: null },
    /** The markdown this node was parsed from, a `DirectiveSource`. */
    source: { default: null },
    /** Its content could not be built: the body is its source text, under the alert. */
    unsupported: { default: false },
  },
  parseDOM: [
    {
      tag: "div[data-brand-directive]",
      getAttrs: (dom: HTMLElement | string) => {
        if (typeof dom === "string") return false;
        return {
          name: dom.getAttribute("data-brand-directive") ?? "card",
          attributes: JSON.parse(dom.getAttribute("data-brand-attrs") ?? "{}"),
          label: dom.getAttribute("data-brand-label"),
        };
      },
    },
  ],
  toDOM: (node) => {
    const name = String(node.attrs.name);
    const attrs = (node.attrs.attributes ?? {}) as Record<string, string>;
    const heading = attrs.title || (name === "callout" ? (attrs.type ?? "note") : "");
    const chrome: unknown[] = [
      "div",
      {
        "data-brand-directive": name,
        "data-brand-attrs": JSON.stringify(attrs),
        "data-brand-label": node.attrs.label,
        class: `brand-directive brand-directive--${name}`,
        "data-callout-type": name === "callout" ? (attrs.type ?? "note") : null,
      },
    ];
    if (heading)
      chrome.push(["div", { class: "brand-directive__title", contenteditable: "false" }, heading]);
    chrome.push(["div", { class: "brand-directive__body" }, 0]);
    return chrome as never;
  },
  parseMarkdown: {
    match: (node) => (node as DirectiveMdast).type === "containerDirective",
    runner: (state, node, type) => {
      const d = node as DirectiveMdast;
      const name = d.name ?? "card";
      const source = d.data?.source;
      const label = ctx.get(customDirectiveNames.key).has(name) ? source?.label : undefined;
      const children = d.children ?? [];
      const body = label === undefined ? children : children.filter((c) => !c.data?.directiveLabel);
      const attrs = { name, attributes: d.attributes ?? {}, source: source ?? null };
      const built = buildsCompletely(state, () => {
        state.openNode(type, { ...attrs, label: label ?? null });
        state.next(body as never);
        state.closeNode();
      });
      if (!built) {
        const { paragraph, html } = type.schema.nodes;
        state.openNode(type, { ...attrs, label: source?.label ?? null, unsupported: true });
        state.openNode(paragraph!);
        // The HTML node shows its value as text and is saved verbatim.
        state.addNode(html!, { value: source?.text ?? "" });
        state.closeNode();
        state.closeNode();
      }
      const created = state.top()?.content.at(-1);
      if (source && created?.type === type) rememberBody(source, created.content);
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "brand_container_directive",
    runner: (state, node) => {
      const keep = keptSource(ctx, node);
      state.openNode("containerDirective", undefined, {
        name: node.attrs.name,
        attributes: node.attrs.attributes,
        data: keep ? { keep } : {},
      });
      if (keep?.raw === undefined) {
        if (node.attrs.label) {
          state.openNode("paragraph", undefined, { data: { directiveLabel: true } });
          state.addNode("html", undefined, node.attrs.label);
          state.closeNode();
        }
        state.next(node.content);
      }
      state.closeNode();
    },
  },
}));

/** `::name` leaf directives (e.g. `::metric`) → an atomic node with branded chrome. */
export const leafDirectiveSchema = $nodeSchema("brand_leaf_directive", (ctx) => ({
  group: "block",
  atom: true,
  isolating: true,
  attrs: {
    name: { default: "metric" },
    attributes: { default: {} as Record<string, string> },
    /** Verbatim `[label]` text. */
    label: { default: null },
    /** The markdown this node was parsed from, a `DirectiveSource`. */
    source: { default: null },
  },
  parseDOM: [
    {
      tag: "div[data-brand-leaf]",
      getAttrs: (dom: HTMLElement | string) => {
        if (typeof dom === "string") return false;
        return {
          name: dom.getAttribute("data-brand-leaf") ?? "metric",
          attributes: JSON.parse(dom.getAttribute("data-brand-attrs") ?? "{}"),
          label: dom.getAttribute("data-brand-label"),
        };
      },
    },
  ],
  toDOM: (node) => {
    const name = String(node.attrs.name);
    const a = (node.attrs.attributes ?? {}) as Record<string, string>;
    return [
      "div",
      {
        "data-brand-leaf": name,
        "data-brand-attrs": JSON.stringify(a),
        "data-brand-label": node.attrs.label,
        class: `brand-directive brand-directive--leaf brand-directive--${name}`,
        contenteditable: "false",
      },
      ["div", { class: "brand-metric__label" }, a.label ?? name],
      ["div", { class: "brand-metric__value" }, a.value ?? ""],
      ...(a.description ? [["div", { class: "brand-metric__desc" }, a.description]] : []),
    ] as never;
  },
  parseMarkdown: {
    match: (node) => (node as DirectiveMdast).type === "leafDirective",
    runner: (state, node, type) => {
      const d = node as DirectiveMdast;
      state.addNode(type, {
        name: d.name ?? "metric",
        attributes: d.attributes ?? {},
        label: d.data?.source?.label ?? null,
        source: d.data?.source ?? null,
      });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "brand_leaf_directive",
    runner: (state, node) => {
      const keep = keptSource(ctx, node);
      // An `html` child is written verbatim, so the label is not escaped again.
      const label = node.attrs.label ? [{ type: "html", value: node.attrs.label }] : undefined;
      state.addNode("leafDirective", label, undefined, {
        name: node.attrs.name,
        attributes: node.attrs.attributes,
        data: keep ? { keep } : {},
      });
    },
  },
}));

/** All plugins needed to parse, render and serialize brand directives in the editor. */
export const directivePlugins: MilkdownPlugin[] = [
  directiveRemark,
  customDirectiveNames,
  containerDirectiveSchema,
  leafDirectiveSchema,
].flat() as MilkdownPlugin[];
