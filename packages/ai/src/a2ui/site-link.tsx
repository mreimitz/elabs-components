"use client";

/**
 * SiteLink — a link of a stored page (#639): a real `<a href>` from a target that names a page,
 * an asset, an outside address or an e-mail address. The library renders it and never navigates
 * (D5); the host says where its pages and assets are (`resolveLink` on `A2uiSurface`).
 *
 * A target without an address is drawn as its plain text and reported. A link that goes nowhere,
 * or a button that does nothing, would promise something the page cannot do.
 */
import { Button, ProseLink, useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { ExternalLink } from "lucide-react";
import {
  type AnchorHTMLAttributes,
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useMemo,
} from "react";

import {
  A2UI_VISIBLE_TEXT_PATTERN,
  type A2uiLinkResolver,
  type A2uiLinkTarget,
  type A2uiResolvedLink,
  resolveA2uiLink,
} from "./core/link";

/** What the surface around a link provides. Internal: a host passes `resolveLink` instead. */
export interface SiteLinkContextValue {
  resolveLink?: A2uiLinkResolver;
  /**
   * Called with the value of the tree itself: the `to` or `src` object, or the rich text a link
   * is in, or the `binding`. Absent while content still arrives.
   */
  onUnresolved?: (
    value: unknown,
    reason: string,
    code?: "unresolved-link" | "unresolved-image" | "unresolved-binding",
  ) => void;
  /** The id of the page the reader is on, for the navigation. */
  currentPage?: string;
  /** This render writes HTML (`renderSurfaceToHtml`): nothing mounts, so no effect ever runs. */
  isStatic?: boolean;
}

export const SiteLinkContext = createContext<SiteLinkContextValue>({});

type Report = Parameters<NonNullable<SiteLinkContextValue["onUnresolved"]>>;

/**
 * For a component to say during its render what has no address. It is passed on once the
 * component is mounted, or at once in a static render, where no effect runs.
 */
export function useUnresolvedReport(): (...report: Report) => void {
  const { onUnresolved, isStatic } = useContext(SiteLinkContext);
  const reports: Report[] = [];
  // After every render: `onUnresolved` passes the same report on only once.
  useEffect(() => reports.forEach((report) => onUnresolved?.(...report)));
  return (...report) => (isStatic ? onUnresolved?.(...report) : void reports.push(report));
}

/** The attributes of an `<a>` for a resolved target. An outside address opens in a new tab. */
export const linkAttributes = ({ href, kind }: Extract<A2uiResolvedLink, { ok: true }>) => ({
  href,
  target: kind === "external" ? "_blank" : undefined,
  rel: kind === "external" ? "noopener noreferrer" : undefined,
});

/** What follows the text of a link that opens in a new tab: a marker, and words for it. */
export function ExternalMark({ className }: { className?: string }) {
  const { t } = useLocale();
  return (
    <>
      <ExternalLink aria-hidden="true" className={cn("shrink-0", className)} />
      <span className="sr-only"> {t("ai.siteLink.external")}</span>
    </>
  );
}

/** The marker inside running text, where nothing else sizes or spaces it. */
export const INLINE_MARK = "ms-1 inline size-3.5 align-[-0.125em]";

export interface SiteLinkProps extends Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | "target" | "rel" | "children"
> {
  /** Where the link goes: one of a page, an asset, an https address or an e-mail address. */
  to: A2uiLinkTarget;
  /** The link text. Say where the link goes, not "click here". */
  label: string;
  /** `link` is a text link; the others look like a button. */
  variant?: "default" | "secondary" | "outline" | "ghost" | "link";
}

const VISIBLE = new RegExp(A2UI_VISIBLE_TEXT_PATTERN, "u");

/**
 * A long label wraps on a phone, and a column of blocks does not stretch the link. `anywhere`, not
 * `break-words`: in the flex box of a button only that lets one long word be narrower than itself.
 */
const FIT = "w-fit max-w-full min-w-0 wrap-anywhere";

export const SiteLink = forwardRef<HTMLAnchorElement, SiteLinkProps>(function SiteLink(
  { to, label, variant = "link", className, ...props },
  ref,
) {
  const { resolveLink } = useContext(SiteLinkContext);
  const report = useUnresolvedReport();
  const link = useMemo(() => resolveA2uiLink(to, resolveLink), [to, resolveLink]);
  const named = typeof label === "string" && VISIBLE.test(label);
  const problem = !named ? "the link has no text" : link.ok ? undefined : link.reason;

  if (problem !== undefined) report(to, problem);

  if (!named) return null;
  if (!link.ok)
    return (
      <span data-slot="site-link" data-unresolved="" className={cn(FIT, className)}>
        {label}
      </span>
    );

  const external = link.kind === "external";
  const anchor = {
    ...props,
    ref,
    "data-slot": "site-link",
    ...linkAttributes(link),
  };
  const content = (
    <>
      {label}
      {external ? <ExternalMark className={variant === "link" ? INLINE_MARK : undefined} /> : null}
    </>
  );
  if (variant === "link")
    return (
      // The size of `RichText`, which a link often stands beside.
      <ProseLink {...anchor} external={external} className={cn("text-body", FIT, className)}>
        {content}
      </ProseLink>
    );
  return (
    <Button
      asChild
      variant={variant}
      className={cn(
        FIT,
        "h-auto min-h-[calc(var(--spacing)*var(--control-size))] py-1 text-center whitespace-normal",
        className,
      )}
    >
      <a {...anchor}>{content}</a>
    </Button>
  );
});

SiteLink.displayName = "SiteLink";
