import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { Reveal, RevealGroup } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";

export interface HeroProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "children"> {
  /** Small label above the headline. */
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Call-to-action buttons. */
  actions?: ReactNode;
  /** Optional product shot / illustration to the side. */
  media?: ReactNode;
  /** Reveal the text stack (and split media) on mount. Motion-gated. Defaults to true. */
  animate?: boolean;
}

/**
 * Marketing hero. Centered when no media, split when media is provided. Sits on the
 * `bg-paper` ground; a background COLOUR class in `className` (`bg-card`,
 * `bg-transparent` to opt out) replaces it. Gradient, image and variant-prefixed
 * classes (`dark:bg-card`) do not. The paper paints a texture layer and no fill, so
 * on a page whose own ground is decorated, wrap the hero in an opaque band
 * (`bg-background`) or the two textures stack.
 */
export const Hero = forwardRef<HTMLElement, HeroProps>(function Hero(
  { eyebrow, title, description, actions, media, animate = true, className, ...props },
  ref,
) {
  const split = Boolean(media);

  const eyebrowEl = eyebrow ? (
    <span className="inline-block rounded-full border bg-surface px-3 py-1 text-meta font-medium text-muted-foreground">
      {eyebrow}
    </span>
  ) : null;
  const titleEl = (
    <h1 className="text-balance font-display text-display text-foreground sm:text-display-lg">
      {title}
    </h1>
  );
  const descriptionEl = description ? (
    <p
      className={cn(
        "text-subtitle font-normal text-muted-foreground",
        !split && "mx-auto max-w-2xl",
      )}
    >
      {description}
    </p>
  ) : null;
  const actionsEl = actions ? (
    <div className={cn("flex flex-wrap items-center gap-3", !split && "justify-center")}>
      {actions}
    </div>
  ) : null;

  const stackClassName = cn("min-w-0 space-y-6 wrap-anywhere", !split && "mx-auto");
  const stack = animate ? (
    <RevealGroup appear="up" speed="slow" staggerMs={80} className={stackClassName}>
      {eyebrowEl}
      {titleEl}
      {descriptionEl}
      {actionsEl}
    </RevealGroup>
  ) : (
    <div className={stackClassName}>
      {eyebrowEl}
      {titleEl}
      {descriptionEl}
      {actionsEl}
    </div>
  );

  const mediaEl = split ? <div className="min-w-0">{media}</div> : null;

  return (
    <section ref={ref} className={cn("bg-paper w-full px-4 py-16 sm:py-24", className)} {...props}>
      <div
        className={cn(
          "mx-auto grid max-w-7xl items-center gap-10",
          split ? "lg:grid-cols-2" : "max-w-3xl text-center",
        )}
      >
        {stack}
        {split && mediaEl ? (
          animate ? (
            <Reveal appear="left" speed="slow">
              {mediaEl}
            </Reveal>
          ) : (
            mediaEl
          )
        ) : null}
      </div>
    </section>
  );
});

Hero.displayName = "Hero";
