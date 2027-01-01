import type { HTMLAttributes } from "react";
import { AppIcon } from "@elabs-ai/components-icons";
import { SiteNav, ThemeSwitcher, cn } from "@elabs-ai/components-ui";

export interface NavbarLink {
  label: string;
  href: string;
}

export interface MarketingNavbarProps extends HTMLAttributes<HTMLElement> {
  productName?: string;
  links?: NavbarLink[];
  /** The route the visitor is on — marked with `aria-current`, not colour alone. */
  activeHref?: string;
  /** Pass `null` for a navbar with the one call to action and no sign-in link. */
  signInHref?: string | null;
  ctaLabel?: string;
  ctaHref?: string;
}

const DEFAULT_LINKS: NavbarLink[] = [
  { label: "Product", href: "#product" },
  { label: "Solutions", href: "#solutions" },
  { label: "Pricing", href: "#pricing" },
  { label: "Customers", href: "#customers" },
  { label: "Docs", href: "#docs" },
];

/**
 * Site navigation with a product's defaults filled in: the mark, the theme switcher, sign-in and
 * one call to action. `SiteNav` lays it out by its container: links inline when there is room, in
 * a menu when there is not.
 */
export function MarketingNavbar({
  productName = "Acme",
  links = DEFAULT_LINKS,
  activeHref,
  signInHref = "#login",
  ctaLabel = "Start free",
  ctaHref = "#register",
  className,
  ...props
}: MarketingNavbarProps) {
  return (
    // header-band-exempt: `SiteNav` carries the header height, and grows when its links wrap
    <header
      className={cn("w-full border-b border-border-strong bg-background", className)}
      data-slot="marketing-navbar"
      {...props}
    >
      <SiteNav
        actions={[
          ...(signInHref ? [{ label: "Sign in", href: signInHref }] : []),
          { label: ctaLabel, href: ctaHref },
        ]}
        brand={{
          name: productName,
          href: "#top",
          logo: <AppIcon height={24} title={productName} />,
        }}
        current={activeHref}
        items={links}
      >
        <ThemeSwitcher className="hidden @xl:inline-flex" variant="ghost" />
      </SiteNav>
    </header>
  );
}
