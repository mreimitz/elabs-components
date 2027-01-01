/** The little Markdown a release note is written in: code, bold, paragraphs, lists, headings. */
import { Fragment } from "react";

/*
 * Every list below is one fixed split of a text that never changes, so a position is a stable key;
 * a bit of the text rides along to make it unique to its content.
 */

/** On the element around every text: there are thousands of `<code>`, and a class on each adds up. */
export const CODE_STYLE =
  "[&_code]:rounded-sm [&_code]:bg-muted [&_code]:px-1 [&_code]:text-code [&_code]:break-words";

/** `code` and **bold**, which may hold code. */
export function InlineText({ text }: { text: string }) {
  return text.split(/(\*\*(?:`[^`]*`|[^*`])+\*\*|`[^`]+`)/).map((part, index) => {
    const key = `${index}-${part.slice(0, 8)}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
      return (
        <strong key={key} className="font-semibold text-foreground">
          <InlineText text={part.slice(2, -2)} />
        </strong>
      );
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
      return <code key={key}>{part.slice(1, -1)}</code>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}

type Block =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "list"; ordered: boolean; items: { text: string; nested: boolean }[] };

/** A note's text as blocks. A line that only continues the one before joins it. */
export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  for (const line of source.split("\n")) {
    const text = line.trim();
    if (!text) {
      open = false;
      continue;
    }
    const last = blocks.at(-1);
    const heading = /^#{1,6} (.*)$/.exec(text);
    const item = /^(\s*)([-*]|\d+\.) (.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: "heading", text: heading[1]! });
      open = false;
    } else if (item) {
      const entry = { text: item[3]!, nested: item[1]!.length >= 2 };
      const ordered = /\d/.test(item[2]!);
      if (last?.type === "list" && (entry.nested || last.ordered === ordered))
        last.items.push(entry);
      else blocks.push({ type: "list", ordered, items: [{ ...entry, nested: false }] });
      open = true;
    } else if (open && last?.type === "list") {
      last.items.at(-1)!.text += ` ${text}`;
    } else if (open && last?.type === "text") {
      last.text += ` ${text}`;
    } else {
      blocks.push({ type: "text", text });
      open = true;
    }
  }
  return blocks;
}

export function NoteDetail({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 text-body break-words text-muted-foreground">
      {parseBlocks(text).map((block, index) => {
        const key = `${index}-${block.type}`;
        if (block.type === "heading")
          return (
            <p key={key} className="font-semibold text-foreground">
              <InlineText text={block.text} />
            </p>
          );
        if (block.type === "text")
          return (
            <p key={key} className="text-pretty">
              <InlineText text={block.text} />
            </p>
          );
        const List = block.ordered ? "ol" : "ul";
        return (
          <List
            key={key}
            className={`flex flex-col gap-1.5 ps-5 ${block.ordered ? "list-decimal" : "list-disc"}`}
          >
            {block.items.map((item, row) => (
              <li
                key={`${row}-${item.text.slice(0, 8)}`}
                className={item.nested ? "ms-5" : undefined}
              >
                <InlineText text={item.text} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
