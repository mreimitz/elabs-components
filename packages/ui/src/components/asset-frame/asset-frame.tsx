"use client";

import { ImageOff, Lock } from "lucide-react";
import { forwardRef, useId, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { cardVariants } from "../card";
import { useLocale } from "../locale-provider";
import { Skeleton } from "../skeleton";
import { StatePanel } from "../state-panel";

/** What the host knows about the embedded asset. The frame only draws it. */
export type AssetFrameState = "ready" | "loading" | "unavailable" | "not-permitted";

/** Box ratio while there is no content to size a frame that has no `aspectRatio`. */
const PLACEHOLDER_RATIO = 16 / 9;

export interface AssetFrameProps extends HTMLAttributes<HTMLElement> {
  /**
   * Required: the visible caption, and the accessible name of the figure in every
   * state. It is shown for `not-permitted` too, so it must be text the page itself
   * may show, not a protected asset's title.
   */
  caption: string;
  /**
   * Required, so a missing answer can never show content: `children` render for
   * `"ready"` only.
   * - `"loading"` — a skeleton in the content box.
   * - `"unavailable"` — a message; the asset is gone or cannot be reached.
   * - `"not-permitted"` — a message; `source` and `asOf` are withheld as well.
   */
  state: AssetFrameState;
  /**
   * Text alternative for a purely visual embed. When set, the content is exposed
   * as ONE image with this name and its inner structure is hidden from assistive
   * technology. Leave it out when the content speaks for itself: text, a table, an
   * `<img alt>`, or anything interactive.
   */
  alt?: string;
  /** Where the asset comes from: a name, or a link the host renders. */
  source?: ReactNode;
  /** The revision or date shown, e.g. `"Revision 12"`; drawn as "As of Revision 12". */
  asOf?: string;
  /**
   * Reserve a content box of this ratio (e.g. `16 / 9`) in every state, so nothing
   * shifts. Content is fitted into the box and clipped to it. Leave it out for
   * flowing content such as a document section, which then takes its own height.
   */
  aspectRatio?: number;
  /** The host's rendering of the asset: a static SVG, HTML or an image. */
  children?: ReactNode;
}

/**
 * A captioned frame around an embedded asset. Presentation only: it knows nothing
 * about where the asset is stored, who may see it or which revision is current —
 * the host decides `state` and passes the rendered asset as `children`.
 */
export const AssetFrame = forwardRef<HTMLElement, AssetFrameProps>(function AssetFrame(
  { caption, state, alt, source, asOf, aspectRatio, className, children, ...props },
  ref,
) {
  const { t } = useLocale();
  const captionId = useId();

  const isReady = state === "ready";
  const isLoading = state === "loading";
  const isDenied = state === "not-permitted";
  // Everything else, including a value from untyped data, is a message.
  const isMessage = !isReady && !isLoading;

  const hasSource = !isDenied && source != null && source !== "";
  const hasAsOf = !isDenied && Boolean(asOf);

  return (
    <figure
      aria-labelledby={captionId}
      {...props}
      ref={ref}
      data-slot="asset-frame"
      data-state={state}
      aria-busy={isLoading || undefined}
      className={cn(cardVariants(), "m-0 w-full min-w-0 overflow-hidden", className)}
    >
      <div
        data-slot="asset-frame-content"
        className={cn("relative w-full min-w-0", isMessage && "grid grid-cols-1")}
        // CSS `aspect-ratio`, not the `AspectRatio` primitive: that one positions
        // its children absolutely, which would clip a message in a narrow column.
        // Here an in-flow message may still grow the box: it stretches as a grid
        // item, because a percentage height would pin it to the ratio.
        style={{ aspectRatio: aspectRatio ?? (isReady ? undefined : PLACEHOLDER_RATIO) }}
      >
        {/* The one live region, mounted in every state so a change is announced. */}
        <div role="status" className={isMessage ? "flex min-w-0" : "sr-only"}>
          {isLoading ? t("loading") : null}
          {isMessage ? (
            <StatePanel
              kind="empty"
              titleAs="div"
              icon={isDenied ? <Lock aria-hidden="true" /> : <ImageOff aria-hidden="true" />}
              title={t(isDenied ? "ui.assetFrame.notPermitted" : "ui.assetFrame.unavailable")}
              className="w-full rounded-none border-0 bg-surface-muted p-4"
            />
          ) : null}
        </div>
        {isLoading ? <Skeleton className="absolute inset-0 rounded-none" /> : null}
        {isReady ? (
          <div
            data-slot="asset-frame-media"
            {...(alt ? { role: "img", "aria-label": alt } : {})}
            className={cn(
              "min-w-0",
              aspectRatio === undefined
                ? "[&>img]:h-auto [&>img]:max-w-full [&>svg]:h-auto [&>svg]:max-w-full"
                : "absolute inset-0 overflow-hidden [&>img]:size-full [&>img]:object-contain [&>svg]:size-full",
            )}
          >
            {children}
          </div>
        ) : null}
      </div>
      <figcaption
        data-slot="asset-frame-caption"
        className="flex flex-col gap-1 border-t border-border-strong px-4 py-3"
      >
        <span id={captionId} className="text-body font-medium break-words text-foreground">
          {caption}
        </span>
        {hasSource || hasAsOf ? (
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
            {hasSource ? (
              <span data-slot="asset-frame-source" className="min-w-0 break-words">
                {t("ui.assetFrame.source")} {source}
              </span>
            ) : null}
            {hasAsOf ? (
              <span data-slot="asset-frame-as-of" className="min-w-0 break-words">
                {t("ui.assetFrame.asOf", { revision: asOf ?? "" })}
              </span>
            ) : null}
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
});

AssetFrame.displayName = "AssetFrame";
