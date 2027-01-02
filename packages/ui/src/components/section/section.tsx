import { cva } from "class-variance-authority";
import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { SectionHeader, type SectionHeaderProps } from "../section-header";

export const sectionVariants = cva("@container w-full min-w-0", {
  variants: {
    tone: {
      default: "bg-background text-foreground",
      surface: "bg-card text-card-foreground",
      muted: "bg-surface-muted text-foreground",
      brand: "bg-primary text-primary-foreground",
    },
    spacing: { sm: "py-8", md: "py-12", lg: "py-20" },
  },
  defaultVariants: { tone: "default", spacing: "md" },
});

const WIDTH = { prose: "max-w-prose", content: "max-w-5xl", wide: "max-w-7xl" };

export interface SectionProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** The heading. Without it there is no header: the next three show only together with it. */
  title?: ReactNode;
  /** One or two sentences under the heading. */
  description?: ReactNode;
  /** A few words above the heading. */
  eyebrow?: ReactNode;
  /** Links or buttons beside the heading. On `tone="brand"` use one with a surface of its own. */
  actions?: ReactNode;
  /** The level of the heading. @default "h2" */
  titleAs?: SectionHeaderProps["as"];
  /**
   * The ground. `"brand"` is the theme's primary colour behind the header; the content then sits
   * on a panel in the page colour, so that every block keeps the contrast it was made for.
   * @default "default"
   */
  tone?: "default" | "surface" | "muted" | "brand";
  /** How wide the content may get; the ground always fills the row. @default "content" */
  width?: "prose" | "content" | "wide";
  /** The space above and below. @default "md" */
  spacing?: "sm" | "md" | "lg";
}

/**
 * The header's own inks are for the page. On the brand ground all of its text takes the ink of
 * the section instead, by inheriting it (as `CTASection` does).
 */
const ON_BRAND =
  "[--link:currentColor] [&_.text-foreground:is(h1,h2,h3,h4,h5,h6)]:text-inherit [&_.text-muted-foreground]:text-inherit";

/** A band of a web page: a ground across the full row, and a header and content inside a width. */
export const Section = forwardRef<HTMLElement, SectionProps>(function Section(
  {
    title,
    description,
    eyebrow,
    actions,
    titleAs,
    tone = "default",
    width = "content",
    spacing = "md",
    className,
    children,
    ...props
  },
  ref,
) {
  const hasContent = Array.isArray(children) ? children.length > 0 : children != null;
  const brand = tone === "brand";
  return (
    <section
      ref={ref}
      data-slot="section"
      data-tone={tone}
      className={cn(sectionVariants({ tone, spacing }), className)}
      {...props}
    >
      <div
        data-slot="section-inner"
        className={cn("mx-auto flex w-full min-w-0 flex-col gap-8 px-4", WIDTH[width])}
      >
        {title ? (
          <SectionHeader
            title={title}
            description={description}
            eyebrow={eyebrow}
            actions={actions}
            as={titleAs}
            size="lg"
            className={cn("[&>*]:min-w-0 [&>*]:break-words", brand && ON_BRAND)}
          />
        ) : null}
        {hasContent ? (
          <div
            data-slot="section-content"
            className={cn(
              // Blocks inside can collapse from the width they have here (`@xl:…`).
              "@container flex min-w-0 flex-col gap-4",
              brand && "rounded-lg bg-background p-4 text-foreground @xl:p-6",
            )}
          >
            {children}
          </div>
        ) : null}
      </div>
    </section>
  );
});

Section.displayName = "Section";
