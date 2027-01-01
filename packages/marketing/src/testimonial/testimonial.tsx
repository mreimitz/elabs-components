import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { Avatar, AvatarFallback, cardVariants } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { Quote } from "lucide-react";

export interface TestimonialProps extends Omit<HTMLAttributes<HTMLElement>, "children" | "role"> {
  /** What was said, without quotation marks: the component sets those of the page's language. */
  quote: ReactNode;
  /** Who said it. */
  name: string;
  /** What the person does, and where. */
  role?: ReactNode;
  /** The company, beside the person. Shown at size `"lg"`. */
  company?: ReactNode;
  /** A square picture, or an `AvatarFallback` of your own. Without it: the initials of `name`. */
  avatar?: ReactNode;
  /** A read-only `Rating`, when the quote came with one. */
  rating?: ReactNode;
  /**
   * `"lg"` is one quote on its own, in large type and without a card. The type is larger still in a
   * `@container` of 42rem. @default "default"
   */
  size?: "default" | "lg";
}

const MARKS = "before:content-[open-quote] after:content-[close-quote]";
/** A picture of any shape fills the circle. */
const PICTURE =
  "[&_[data-radix-aspect-ratio-wrapper]]:h-full [&_[data-radix-aspect-ratio-wrapper]]:pb-0! [&_img]:object-cover!";

/** One quote with who said it: a card to set beside others, or at size `"lg"` one on its own. */
export const Testimonial = forwardRef<HTMLElement, TestimonialProps>(function Testimonial(
  { quote, name, role, company, avatar, rating, size = "default", className, ...props },
  ref,
) {
  const large = size === "lg";
  return (
    <figure
      ref={ref}
      data-slot="testimonial"
      className={cn(
        "flex min-w-0 flex-col break-words",
        large ? "gap-6" : [cardVariants(), "gap-4 p-5"],
        className,
      )}
      {...props}
    >
      {large ? <Quote aria-hidden="true" className="size-8 text-primary" /> : rating}
      <blockquote
        className={cn(
          MARKS,
          large ? "text-title font-medium text-balance @2xl:text-display" : "text-body text-pretty",
        )}
      >
        {quote}
      </blockquote>
      <figcaption
        className={cn("flex items-center", large ? "flex-wrap gap-x-6 gap-y-4" : "gap-3")}
      >
        <span className="flex min-w-0 items-center gap-3">
          <Avatar className={cn(PICTURE, large ? "size-12" : "size-9")}>
            {avatar ?? (
              <AvatarFallback className={large ? "text-body" : "text-caption"} name={name} />
            )}
          </Avatar>
          <span className="flex min-w-0 flex-col">
            <cite className={cn("text-body not-italic", large ? "font-semibold" : "font-medium")}>
              {name}
            </cite>
            {role ? <span className="text-meta text-muted-foreground">{role}</span> : null}
          </span>
        </span>
        {large && company ? (
          <span className="text-subtitle font-semibold tracking-tight">{company}</span>
        ) : null}
        {large ? rating : null}
      </figcaption>
    </figure>
  );
});

Testimonial.displayName = "Testimonial";
