"use client";

import { Menu } from "lucide-react";
import { forwardRef, useId, useState, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Button } from "../button";
import { useLocale } from "../locale-provider";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "../navigation-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "../sheet";
import { SiteNavAnchor, siteNavKey, type SiteNavGroup, type SiteNavLink } from "./site-nav-link";

/** Who the site belongs to. The name is the text of the home link. */
export interface SiteNavBrand extends Omit<SiteNavLink, "label"> {
  name: string;
  /** Drawn in place of the name. A screen reader skips it and reads the name. */
  logo?: ReactNode;
}

export interface SiteNavProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  brand: SiteNavBrand;
  /** The entries: links, or groups of links one level deep. */
  items: (SiteNavLink | SiteNavGroup)[];
  /**
   * Up to two links that look like buttons. The last one is the main action and stays visible at
   * every width; one before it moves into the menu on a phone.
   */
  actions?: SiteNavLink[];
  /** The `href` of the page the reader is on. Its link gets `aria-current="page"`. */
  current?: string;
  /** Other controls in the bar, before the actions, such as a theme switcher. */
  children?: ReactNode;
}

const isGroup = (item: SiteNavLink | SiteNavGroup): item is SiteNavGroup => "items" in item;

/** A long label wraps inside its entry, so it cannot lie over the actions. */
const BAR_LINK = "h-auto min-h-9 max-w-full px-3 text-start [overflow-wrap:anywhere]";

const MENU_LINK =
  "block w-full rounded-md px-3 py-2.5 text-body break-words focus-ring hover:bg-accent hover:text-accent-foreground aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground data-unresolved:pointer-events-none data-unresolved:text-muted-foreground";

/**
 * A website's navigation: brand, links, up to two actions. Where there is no room for the links
 * they move into a menu. That is decided by CSS from the width of the bar itself, so static HTML
 * is right at every width, and a preview in a narrow pane looks like a phone.
 */
export const SiteNav = forwardRef<HTMLElement, SiteNavProps>(function SiteNav(
  { brand, items, actions = [], current, children, className, ...props },
  ref,
) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const isCurrent = (link: SiteNavLink) => current !== undefined && link.href === current;
  const ariaCurrent = (link: SiteNavLink) => (isCurrent(link) ? "page" : undefined);

  const { name, logo, ...home } = brand;
  const main = actions.at(-1);
  const others = actions.slice(0, -1);

  const menuLink = (link: SiteNavLink, index: number) => (
    <li key={siteNavKey(link, index)}>
      <SiteNavAnchor
        link={link}
        aria-current={ariaCurrent(link)}
        className={MENU_LINK}
        // A link may lead to a place on this very page, which the menu would cover.
        onClick={() => setOpen(false)}
      />
    </li>
  );

  return (
    <nav
      ref={ref}
      aria-label={t("ui.siteNav.label")}
      data-slot="site-nav"
      className={cn("@container w-full min-w-0", className)}
      {...props}
    >
      {/* `min-h`: a long list wraps onto a second row instead of leaving the page. */}
      <div className="mx-auto flex min-h-[calc(var(--spacing)*var(--header-size))] w-full max-w-7xl items-center gap-4 px-4 @3xl:gap-6">
        <SiteNavAnchor
          data-slot="site-nav-brand"
          link={{
            ...home,
            label: logo ? (
              <>
                <span aria-hidden="true">{logo}</span>
                <span className="sr-only">{name}</span>
              </>
            ) : (
              name
            ),
          }}
          className="relative min-w-0 truncate rounded-sm py-1 text-subtitle font-semibold text-foreground focus-ring @3xl:max-w-48 @5xl:max-w-64 @3xl:shrink-0"
        />
        {items.length ? (
          // The bar is the one `navigation` landmark; Radix would add a second, nested one.
          <NavigationMenu
            role="none"
            aria-label={undefined}
            className="hidden max-w-none min-w-0 justify-start @3xl:flex [&>div]:min-w-0"
          >
            <NavigationMenuList data-slot="site-nav-list" className="flex-wrap justify-start py-1">
              {items.map((item, index) =>
                isGroup(item) ? (
                  <NavigationMenuItem key={siteNavKey(item, index)} className="min-w-0">
                    <NavigationMenuTrigger
                      className={BAR_LINK}
                      data-active={item.items.some(isCurrent) ? "" : undefined}
                    >
                      {item.label}
                    </NavigationMenuTrigger>
                    <NavigationMenuContent>
                      <ul className="flex w-64 flex-col gap-1">
                        {item.items.map((link, i) => (
                          <li key={siteNavKey(link, i)}>
                            <NavigationMenuLink asChild active={isCurrent(link)}>
                              <SiteNavAnchor link={link} className={MENU_LINK} />
                            </NavigationMenuLink>
                          </li>
                        ))}
                      </ul>
                    </NavigationMenuContent>
                  </NavigationMenuItem>
                ) : (
                  <NavigationMenuItem key={siteNavKey(item, index)} className="min-w-0">
                    {item.href === undefined ? (
                      <SiteNavAnchor
                        link={item}
                        className="px-3 text-body font-medium text-muted-foreground"
                      />
                    ) : (
                      <NavigationMenuLink asChild active={isCurrent(item)}>
                        <SiteNavAnchor
                          link={item}
                          className={cn(navigationMenuTriggerStyle(), BAR_LINK)}
                        />
                      </NavigationMenuLink>
                    )}
                  </NavigationMenuItem>
                ),
              )}
            </NavigationMenuList>
          </NavigationMenu>
        ) : null}
        <div
          data-slot="site-nav-actions"
          className="ms-auto flex min-w-0 items-center gap-2 @3xl:max-w-1/3 @3xl:shrink-0 @5xl:max-w-2/5"
        >
          {children}
          {others.map((link, index) => (
            <SiteNavAction
              key={siteNavKey(link, index)}
              link={link}
              variant="ghost"
              aria-current={ariaCurrent(link)}
              className="hidden @xl:inline-flex"
            />
          ))}
          {main ? (
            <SiteNavAction link={main} variant="default" aria-current={ariaCurrent(main)} />
          ) : null}
          {items.length || others.length ? (
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button
                  aria-label={t("ui.siteNav.openMenu")}
                  data-slot="site-nav-menu-trigger"
                  className={cn("shrink-0", items.length ? "@3xl:hidden" : "@xl:hidden")}
                  size="icon"
                  variant="outline"
                >
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                aria-describedby={undefined}
                data-slot="site-nav-menu"
                className="flex flex-col"
              >
                <SheetHeader className="pe-8">
                  <SheetTitle className="break-words">{name}</SheetTitle>
                </SheetHeader>
                <nav aria-label={t("ui.siteNav.label")} className="flex flex-col gap-4">
                  <ul className="flex flex-col gap-1">
                    {items.map((item, index) =>
                      isGroup(item) ? (
                        <li key={siteNavKey(item, index)} className="py-2">
                          <p
                            id={`${menuId}-${index}`}
                            className="px-3 py-1 text-meta font-semibold break-words text-muted-foreground"
                          >
                            {item.label}
                          </p>
                          <ul
                            aria-labelledby={`${menuId}-${index}`}
                            className="flex flex-col gap-1"
                          >
                            {item.items.map(menuLink)}
                          </ul>
                        </li>
                      ) : (
                        menuLink(item, index)
                      ),
                    )}
                  </ul>
                  {others.length ? (
                    <ul className="flex flex-col gap-1 border-t border-border-strong pt-4">
                      {others.map(menuLink)}
                    </ul>
                  ) : null}
                </nav>
              </SheetContent>
            </Sheet>
          ) : null}
        </div>
      </div>
    </nav>
  );
});

SiteNav.displayName = "SiteNav";

/** A link drawn as a button. Without an address it is plain text, never a dead button. */
function SiteNavAction({
  link,
  variant,
  className,
  ...props
}: {
  link: SiteNavLink;
  variant: "default" | "ghost";
  className?: string;
  "aria-current"?: "page";
}) {
  const label = <span className="truncate">{link.label}</span>;
  if (link.href === undefined)
    return (
      <SiteNavAnchor
        link={{ label }}
        className={cn("min-w-0 truncate px-3 text-body text-muted-foreground", className)}
      />
    );
  return (
    <Button asChild variant={variant} className={cn("min-w-0", className)}>
      <SiteNavAnchor link={{ ...link, label }} {...props} />
    </Button>
  );
}
