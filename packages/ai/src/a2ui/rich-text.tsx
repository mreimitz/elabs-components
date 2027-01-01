"use client";

/**
 * RichText — the running text of a stored page (#642), in the `site-markdown-1` subset.
 *
 * Not `MarkdownView`: that one renders what a model wrote, parses raw HTML and then sanitizes it,
 * and brings Streamdown and its engines along. Here there is nothing to sanitize. The parser the
 * validator uses returns a tree that can hold neither markup nor an address, and React draws it
 * from a fixed set of elements. So it also works in static HTML, where no engine can load.
 */
import { ProseList, ProseListItem, ProseText } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import {
  createElement,
  forwardRef,
  Fragment,
  type HTMLAttributes,
  type ReactNode,
  useContext,
  useMemo,
} from "react";

import {
  type A2UI_RICH_TEXT_SUBSET,
  type A2uiRichTextBlock,
  type A2uiRichTextInline,
  parseA2uiRichText,
} from "./core/rich-text";
import { SiteLink, SiteLinkContext, type SiteLinkContextValue } from "./site-link";

export interface RichTextProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** The rules `text` is written in. */
  subset: typeof A2UI_RICH_TEXT_SUBSET;
  /**
   * Paragraphs, `*emphasis*`, `**strong**`, lists of one level, and links such as
   * `[pricing](page:pricing)`. Anything else, HTML included, is shown as the text it is.
   */
  text: string;
}

/** Children by position, without keys: the parts have no identity and hold no state. */
const together = (nodes: ReactNode[]) => createElement(Fragment, null, ...nodes);

const draw = (nodes: A2uiRichTextInline[]): ReactNode =>
  together(
    nodes.map((node) => {
      if (typeof node === "string") return node;
      if (node.type === "link") return <SiteLink to={node.to} label={node.label} />;
      const Tag = node.type;
      return <Tag>{draw(node.children)}</Tag>;
    }),
  );

const drawBlock = (block: A2uiRichTextBlock): ReactNode =>
  block.type === "paragraph" ? (
    <ProseText>{draw(block.children)}</ProseText>
  ) : (
    <ProseList
      ordered={block.ordered}
      start={block.ordered && block.start !== 1 ? block.start : undefined}
    >
      {together(block.items.map((item) => <ProseListItem>{draw(item)}</ProseListItem>))}
    </ProseList>
  );

export const RichText = forwardRef<HTMLDivElement, RichTextProps>(function RichText(
  { text, subset: _subset, className, ...props },
  ref,
) {
  const { resolveLink, onUnresolved, isStatic } = useContext(SiteLinkContext);
  const { blocks } = useMemo(() => parseA2uiRichText(text), [text]);
  // A link made here is no object of the tree, so the text stands for it in a report.
  const links = useMemo<SiteLinkContextValue>(
    () => ({
      resolveLink,
      isStatic,
      onUnresolved: onUnresolved && ((_to, reason) => onUnresolved(text, reason)),
    }),
    [resolveLink, onUnresolved, isStatic, text],
  );

  return (
    <SiteLinkContext.Provider value={links}>
      <div
        {...props}
        ref={ref}
        data-slot="rich-text"
        className={cn("flex min-w-0 flex-col gap-3 break-words", className)}
      >
        {together(blocks.map(drawBlock))}
      </div>
    </SiteLinkContext.Provider>
  );
});

RichText.displayName = "RichText";
