import { forwardRef } from "react";
import { cn } from "../../lib/cn";
import {
  SiteNav,
  type SiteNavBrand,
  type SiteNavGroup,
  type SiteNavLink,
  type SiteNavProps,
} from "../site-nav";
import { SiteShellHeader, type SiteShellHeaderProps } from "../site-shell";

export interface SiteHeaderProps extends Omit<SiteShellHeaderProps, "asChild"> {
  /** Who the site belongs to: the home link. */
  brand: SiteNavBrand;
  /** The entries: links, or groups of links one level deep. */
  items: (SiteNavLink | SiteNavGroup)[];
  /** Up to two links that look like buttons; the last one is the main action. */
  actions?: SiteNavLink[];
  /** The `href` of the page the reader is on. Its link gets `aria-current="page"`. */
  current?: string;
  /** Keep the header in view while the page scrolls. @default true */
  sticky?: boolean;
  /** Other controls in the bar, before the actions, such as a theme switcher. */
  children?: SiteNavProps["children"];
}

/**
 * The top of every page of a site: the `banner` landmark with the navigation in it. Put it into
 * a `SiteShell`, which brings the page's one skip link and keeps the target of an anchor clear of
 * a sticky header.
 */
export const SiteHeader = forwardRef<HTMLElement, SiteHeaderProps>(function SiteHeader(
  { brand, items, actions, current, sticky = true, children, className, ...props },
  ref,
) {
  return (
    <SiteShellHeader
      ref={ref}
      // The slot of the part it is made of, which `SiteShell` looks for.
      data-slot="site-shell-header"
      sticky={sticky}
      // An open group lies over the page below, also when the header scrolls away.
      className={cn(!sticky && "relative z-40", className)}
      {...props}
    >
      <SiteNav brand={brand} items={items} actions={actions} current={current}>
        {children}
      </SiteNav>
    </SiteShellHeader>
  );
});

SiteHeader.displayName = "SiteHeader";
