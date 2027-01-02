import { forwardRef, useId, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { ChevronDown } from "lucide-react";
import { contentKeys } from "../lib/content-keys";

export interface FaqItem {
  question: ReactNode;
  answer: ReactNode;
}

export interface FaqProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** The questions, in reading order. */
  items: FaqItem[];
  /** The position of the answer that is open at first, from 0. Without it all are closed. */
  defaultOpen?: number;
  /** Opening an answer closes the one that was open. @default false */
  single?: boolean;
  /** The level of each question's heading. @default 3 */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
}

/**
 * Questions, each with an answer that opens below it. Native `<details>`: it opens without
 * JavaScript, and the browser's own search finds and opens an answer. It looks like ui `Accordion`,
 * which needs JavaScript and is the one to use inside an app.
 */
export const Faq = forwardRef<HTMLDivElement, FaqProps>(function Faq(
  { items, defaultOpen, single = false, headingLevel = 3, className, ...props },
  ref,
) {
  const name = useId();
  const keys = contentKeys(items.map((item) => item.question));
  const Heading = `h${headingLevel}` as const;
  return (
    <div ref={ref} data-slot="faq" className={cn("min-w-0", className)} {...props}>
      {items.map((item, i) => (
        <details
          key={keys[i]}
          // Details of one name close each other.
          name={single ? name : undefined}
          open={i === defaultOpen || undefined}
          data-slot="faq-item"
          className="group/faq border-b"
        >
          <summary
            data-slot="faq-question"
            className="flex list-none items-center justify-between gap-4 py-4 text-body font-medium hover:underline focus-ring [&::-webkit-details-marker]:hidden"
          >
            <Heading className="min-w-0 break-words">{item.question}</Heading>
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-base ease-standard group-open/faq:rotate-180"
            />
          </summary>
          <div
            data-slot="faq-answer"
            className="min-w-0 pb-4 text-body break-words text-muted-foreground"
          >
            {item.answer}
          </div>
        </details>
      ))}
    </div>
  );
});

Faq.displayName = "Faq";
