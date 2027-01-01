"use client";

import { Children, forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { GlobeIcon } from "lucide-react";
import { cn } from "../../lib/cn";
import { Image } from "../image";
import { Skeleton } from "../skeleton/skeleton";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface LinkPreviewCardProps extends HTMLAttributes<HTMLDivElement> {
  /** Page title — the primary text, 1–2 lines. */
  title?: string;
  /** Short description / Open-Graph description. Omit for title+domain only. */
  description?: string;
  /**
   * Absolute URL of the thumbnail image (consumer-provided; the library never
   * fetches). Decorative — `alt` is always `""`. Omit to hide the thumbnail
   * area cleanly (no broken-image placeholder).
   */
  image?: string;
  /**
   * Domain label shown with the globe icon, e.g. `"github.com"`. Wrapped in
   * `translate="no"` so browsers never auto-translate identifiers.
   */
  domain?: string;
  /**
   * When set, the entire card becomes a keyboard-focusable link (stretched-link
   * pattern). The card shows the focus ring while that link has keyboard focus.
   * Prefer a full absolute URL so the `<a>` is meaningful.
   */
  href?: string;
  /**
   * Render skeleton placeholders in lieu of real content. Sets `aria-busy="true"`
   * on the card root so assistive technology knows the content is pending.
   */
  loading?: boolean;
  /**
   * Controls for the card, such as Preview and Open buttons. Rendered in their
   * own row at the card's end edge, as siblings of the title link and above it,
   * so they stay clickable when `href` is set. The row is kept while `loading`.
   */
  actions?: ReactNode;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Thumbnail — hidden when `image` is absent, and hidden again if it fails to
 * load (`fallback={null}`): a broken-icon placeholder would outrank the title.
 */
function Thumbnail({ image, className }: { image?: string; className?: string }) {
  if (!image) return null;
  return (
    // pointer-events-none: this positioned box paints above the stretched link,
    // and a click on the picture has to reach the link.
    <div
      className={cn(
        "pointer-events-none relative h-full w-28 shrink-0 overflow-hidden rounded-e-lg",
        className,
      )}
    >
      {/* explicit width/height prevent CLS; `fit="cover"` fills the container */}
      <Image
        src={image}
        alt="" // decorative; title carries meaning
        aria-hidden="true"
        width={112}
        height={112}
        loading="lazy"
        fit="cover"
        showSkeleton={false}
        fallback={null}
        className="h-full w-full"
      />
    </div>
  );
}

/**
 * The actions row. It sits above the stretched link but lets clicks through, and
 * only its direct children take them back, so the space beside and between the
 * actions still opens the link. That is forced (`!`) because a disabled `Button`
 * sets `pointer-events-none`, which would hand its click to the link. While loading, the actions are laid out
 * invisibly under a skeleton so the row keeps its size.
 */
function Actions({ actions, loading }: { actions: ReactNode; loading: boolean }) {
  return (
    <div
      data-slot="link-preview-card-actions"
      className="pointer-events-none relative z-10 *:pointer-events-auto! me-3 mb-3 ms-auto flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap justify-end gap-2"
    >
      {loading ? (
        <>
          <div className="invisible contents">{actions}</div>
          <Skeleton className="absolute inset-0" />
        </>
      ) : (
        actions
      )}
    </div>
  );
}

/** Skeleton layout matching the card shape. */
function SkeletonLayout() {
  return (
    <div className="flex min-h-[5rem] gap-3 p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
        {/* domain row */}
        <Skeleton className="h-3 w-24" />
        {/* title — two lines */}
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
        {/* description */}
        <Skeleton className="mt-1 h-3 w-full" />
        <Skeleton className="h-3 w-5/6" />
      </div>
      {/* thumbnail placeholder */}
      <Skeleton className="h-20 w-28 shrink-0 rounded-md" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// LinkPreviewCard
// ---------------------------------------------------------------------------

/**
 * A rich, presentational link-preview card (unfurled URL / bookmark block).
 * Renders favicon/domain, title, description, and an optional thumbnail from
 * **consumer-provided** metadata — the library never fetches.
 *
 * States: `loading` (skeleton), loaded (full), no-image, no-description
 * (title + domain only), and empty/error (degrades to a plain placeholder).
 *
 * Pass `href` to make the whole card a keyboard-focusable stretched link, and
 * `actions` for buttons that stay clickable above it.
 * Use `loading` for the skeleton state; set `aria-busy` is applied automatically.
 */
export const LinkPreviewCard = forwardRef<HTMLDivElement, LinkPreviewCardProps>(
  function LinkPreviewCard(
    {
      className,
      title,
      description,
      image,
      domain,
      href,
      loading = false,
      actions,
      children,
      ...props
    },
    ref,
  ) {
    // An empty list or only false/null children must not leave an empty row.
    const hasActions = Children.toArray(actions).some((child) => child !== "");

    return (
      <div
        ref={ref}
        data-slot="link-preview-card"
        aria-busy={loading || undefined}
        className={cn(
          // Base card chrome — rounded border, card surface, subtle shadow
          "relative overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm",
          // When `href` is present: hover lift, plus the focus ring painted on
          // the card while the title link (not an action) has keyboard focus.
          href &&
            "cursor-pointer transition-[translate,box-shadow,border-color] duration-fast ease-standard has-[[data-slot=link-preview-card-link]:focus-visible]:focus-ring-static hover:-translate-y-0.5 hover:border-ring/40 hover:shadow-md motion-reduce:hover:translate-y-0",
          className,
        )}
        {...props}
      >
        {loading ? (
          <SkeletonLayout />
        ) : (
          <div className="flex min-h-[5rem] gap-0">
            {/* Main content */}
            <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 p-3">
              {/* Domain row */}
              {domain && (
                <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
                  <GlobeIcon aria-hidden="true" className="size-3 shrink-0" />
                  {/* translate="no" so browsers never auto-translate domain identifiers */}
                  <span className="truncate" translate="no">
                    {domain}
                  </span>
                </p>
              )}

              {/* Title */}
              {title && (
                <p className="line-clamp-2 min-w-0 text-body font-medium leading-snug">
                  {href ? (
                    /*
                     * Stretched-link pattern: `<a>` is absolutely positioned to
                     * cover the entire card (after:absolute after:inset-0). The
                     * visible focus ring lives on the card container (above). `focus-visible:outline-none` removes
                     * the browser's own ring on the link so it doesn't double up.
                     */
                    <a
                      data-slot="link-preview-card-link"
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="after:absolute after:inset-0 focus-visible:outline-none"
                    >
                      {title}
                    </a>
                  ) : (
                    title
                  )}
                </p>
              )}

              {/* Description */}
              {description && (
                <p className="line-clamp-2 min-w-0 text-caption text-muted-foreground">
                  {description}
                </p>
              )}

              {children}
            </div>

            {/* Thumbnail — conditionally rendered */}
            {/* Square off the corner that no longer meets the card's edge. */}
            <Thumbnail image={image} className={hasActions ? "rounded-ee-none" : undefined} />
          </div>
        )}
        {hasActions && <Actions actions={actions} loading={loading} />}
      </div>
    );
  },
);

// ---------------------------------------------------------------------------
// LinkPreview alias
// ---------------------------------------------------------------------------

/**
 * Convenience alias for `LinkPreviewCard`. Identical component — use whichever
 * name reads more naturally at the call site.
 *
 * `LinkPreviewCard` is the canonical export; `LinkPreview` is the alias.
 */
export const LinkPreview = LinkPreviewCard;
