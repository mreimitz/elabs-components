"use client";

/**
 * SiteImage — the `Image` block of a stored page (#642), drawn by ui `Image`. The tree names an
 * asset and the host says where its file is (`resolveLink` on `A2uiSurface`).
 *
 * Always an `<img>`: a browser runs no script of an SVG there and loads nothing it refers to, so
 * an address never becomes inline markup. The box has its shape before the image loads, also in
 * static HTML. An image without an address keeps the box, with a placeholder, and is reported.
 */
import { Image } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { forwardRef, type HTMLAttributes, useContext, useEffect, useMemo } from "react";

import { type A2uiImageSource, resolveA2uiImage } from "./core/link";
import { SiteLinkContext } from "./site-link";

interface SiteImageProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  src: A2uiImageSource;
  alt?: string;
  decorative?: boolean;
  aspectRatio: number;
  fit?: "contain" | "cover";
}

export const SiteImage = forwardRef<HTMLDivElement, SiteImageProps>(function SiteImage(
  { src, alt = "", decorative = false, aspectRatio, fit, className, ...props },
  ref,
) {
  const { resolveLink, onUnresolved } = useContext(SiteLinkContext);
  const image = useMemo(() => resolveA2uiImage(src, resolveLink), [src, resolveLink]);
  const problem = image.ok ? undefined : image.reason;

  useEffect(() => {
    if (problem !== undefined) onUnresolved?.(src, problem, "unresolved-image");
  }, [src, problem, onUnresolved]);

  return (
    <div {...props} ref={ref} data-slot="site-image" className={cn("w-full min-w-0", className)}>
      <Image
        src={image.ok ? image.src : undefined}
        alt={decorative ? "" : alt}
        aspectRatio={aspectRatio}
        fit={fit}
        // Without JavaScript a skeleton would stay on top of the loaded image.
        showSkeleton={false}
      />
    </div>
  );
});

SiteImage.displayName = "SiteImage";
