import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { Reveal } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";

export interface CTASectionProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "children"> {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Reveal the band on mount. Motion-gated. Defaults to true. */
  animate?: boolean;
}

/** Closing call-to-action band with a subtle branded surface. */
export const CTASection = forwardRef<HTMLElement, CTASectionProps>(function CTASection(
  { title, description, actions, animate = true, className, ...props },
  ref,
) {
  const section = (
    <section
      ref={ref}
      className={cn(
        "mx-auto flex max-w-5xl flex-col items-center gap-5 rounded-3xl bg-primary px-8 py-14 text-center text-primary-foreground",
        className,
      )}
      {...props}
    >
      <h2 className="max-w-full text-balance break-words text-3xl font-semibold tracking-tight">
        {title}
      </h2>
      {description ? (
        // Inherit `color` from the `.bg-primary` section root, exactly like the
        // heading above — do NOT re-declare `text-primary-foreground` (or any
        // alpha-faded companion-token utility) here. decoration.css's high-decoration
        // ink override only re-inks elements that themselves carry `.bg-primary`;
        // a descendant that sets its own `-foreground` class silently steps
        // outside that contract and stops being re-inked (#393).
        <p className="w-full max-w-2xl text-base break-words">{description}</p>
      ) : null}
      {actions ? (
        <div className="flex flex-wrap items-center justify-center gap-3">{actions}</div>
      ) : null}
    </section>
  );

  if (!animate) {
    return section;
  }

  return (
    <Reveal appear="up" speed="slow">
      {section}
    </Reveal>
  );
});

CTASection.displayName = "CTASection";
