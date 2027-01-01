import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

/**
 * One entry of a site's navigation or footer, with its address already resolved. The parts
 * draw what they are given: what an app's route, asset or outside address is, and what to do
 * with one that does not exist, stays with the app.
 */
export interface SiteNavLink {
  /** The link text. Add a marker for an outside link here, next to the words. */
  label: ReactNode;
  /** Leave it out when the target does not exist: the label is then drawn as plain text. */
  href?: string;
  /** As on an `<a>`. `"_blank"` needs a label that says so. */
  target?: string;
  /** As on an `<a>`. */
  rel?: string;
}

/** A heading with links under it. One level only. */
export interface SiteNavGroup {
  label: ReactNode;
  items: SiteNavLink[];
}

/** The list is a fixed part of the page: nothing in it moves or keeps state. */
export const siteNavKey = (link: SiteNavLink | SiteNavGroup, index: number): string =>
  `${index}-${"href" in link ? link.href : ""}`;

interface SiteNavAnchorProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  link: SiteNavLink;
  "data-slot"?: string;
}

/** The `<a>` of an entry, or its plain text. No hooks: the footer is drawn on the server. */
export const SiteNavAnchor = forwardRef<HTMLAnchorElement, SiteNavAnchorProps>(
  function SiteNavAnchor({ link: { label, href, target, rel }, ...props }, ref) {
    if (href === undefined)
      return (
        <span className={props.className} data-slot={props["data-slot"]} data-unresolved="">
          {label}
        </span>
      );
    return (
      <a ref={ref} href={href} target={target} rel={rel} {...props}>
        {label}
      </a>
    );
  },
);
