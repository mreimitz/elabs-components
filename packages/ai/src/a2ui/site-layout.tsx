"use client";

/**
 * The plain layout blocks of a stored page (#662): a heading, a short text, a card and a callout,
 * each drawn by the ui component of that name. The profile gives them flat props (`title`, `level`)
 * where the component takes children, so that the validator can read the page's headings. `Grid` and
 * `Stack` are drawn by `A2uiSurface` itself.
 */
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Heading,
  type HeadingLevel,
  type HeadingSize,
  Text,
  useLocale,
} from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { CircleAlert, CircleCheck, Info, type LucideIcon, TriangleAlert } from "lucide-react";
import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

/** Blocks arrive as an array, also when there are none. */
const hasBlocks = (children: ReactNode) =>
  Array.isArray(children) ? children.length > 0 : children != null;

interface SiteHeadingProps extends Omit<HTMLAttributes<HTMLHeadingElement>, "children"> {
  text: string;
  level: HeadingLevel;
}

/** One step larger than in an app, so that level 2 looks like the title of a `Section`. */
const HEADING_SIZE: Record<HeadingLevel, HeadingSize> = {
  1: "display-lg",
  2: "display",
  3: "title",
  4: "subtitle",
  5: "subtitle",
  6: "subtitle",
};

export const SiteHeading = forwardRef<HTMLHeadingElement, SiteHeadingProps>(function SiteHeading(
  { text, level, className, ...props },
  ref,
) {
  return (
    <Heading
      data-slot="site-heading"
      {...props}
      ref={ref}
      level={level}
      size={HEADING_SIZE[level]}
      // More space above than below: a heading belongs to what follows it. On a phone level 1 is a
      // step smaller, as few words of it fit on a line there.
      className={cn(
        "min-w-0 break-words not-first:mt-4",
        level === 1 && "@max-lg:text-display",
        className,
      )}
    >
      {text}
    </Heading>
  );
});

SiteHeading.displayName = "SiteHeading";

interface SiteTextProps extends Omit<HTMLAttributes<HTMLParagraphElement>, "children"> {
  text: string;
  variant?: "lead" | "caption";
}

export const SiteText = forwardRef<HTMLParagraphElement, SiteTextProps>(function SiteText(
  { text, variant = "lead", className, ...props },
  ref,
) {
  return (
    <Text
      data-slot="site-text"
      {...props}
      ref={ref}
      variant={variant}
      tone={variant === "caption" ? "muted" : "default"}
      className={cn("min-w-0 break-words", className)}
    >
      {text}
    </Text>
  );
});

SiteText.displayName = "SiteText";

interface SiteCardProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  title?: string;
  /** The level of the title's heading. */
  level?: HeadingLevel;
  description?: string;
}

export const SiteCard = forwardRef<HTMLDivElement, SiteCardProps>(function SiteCard(
  { title, level = 3, description, className, children, ...props },
  ref,
) {
  const hasHeader = Boolean(title || description);
  return (
    <Card {...props} ref={ref} className={cn("min-w-0 break-words", className)}>
      {hasHeader ? (
        <CardHeader>
          {title ? (
            <CardTitle as={`h${level}`} className="leading-snug">
              {title}
            </CardTitle>
          ) : null}
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
      ) : null}
      {hasBlocks(children) ? (
        <CardContent className={cn("flex min-w-0 flex-col gap-4 text-body", !hasHeader && "pt-6")}>
          {children}
        </CardContent>
      ) : null}
    </Card>
  );
});

SiteCard.displayName = "SiteCard";

type Tone = "info" | "success" | "warning" | "destructive";

/** The second channel of the tone beside its colour; the icon's name is the third. */
const TONE_ICON: Record<Tone, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  destructive: CircleAlert,
};

interface SiteAlertProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  variant?: Tone;
  title?: string;
}

/**
 * A callout. It is there when the page loads, so it is a `note`: ui `Alert` is a live region by
 * default, and a screen reader would announce every one of them over the page. The title is no
 * heading, for a callout is an aside and not a part of the page's outline.
 */
export const SiteAlert = forwardRef<HTMLDivElement, SiteAlertProps>(function SiteAlert(
  { variant = "info", title, className, children, ...props },
  ref,
) {
  const { t } = useLocale();
  const Icon = TONE_ICON[variant];
  return (
    <Alert
      {...props}
      ref={ref}
      role="note"
      variant={variant}
      className={cn("min-w-0 break-words", className)}
    >
      <Icon role="img" aria-label={t(`ai.siteAlert.${variant}`)} />
      {title ? (
        <AlertTitle as="div" className="leading-snug">
          {title}
        </AlertTitle>
      ) : null}
      {hasBlocks(children) ? (
        <AlertDescription className="flex min-w-0 flex-col gap-3">{children}</AlertDescription>
      ) : null}
    </Alert>
  );
});

SiteAlert.displayName = "SiteAlert";
