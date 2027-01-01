"use client";

import { ChevronDown, Menu, X } from "lucide-react";
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "../../lib/cn";
import { Button, buttonVariants } from "../button";
import { useLocale } from "../locale-provider";
import { navigationMenuTriggerStyle } from "../navigation-menu";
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

const BAR_ENTRY = cn(navigationMenuTriggerStyle(), BAR_LINK);

/** A `<summary>` without the browser's own marker. */
const SUMMARY = "list-none [&::-webkit-details-marker]:hidden";

const PANEL =
  "absolute top-full z-50 overflow-y-auto overscroll-contain bg-popover text-popover-foreground shadow-ring-md";

const MENU_LINK =
  "block w-full rounded-md px-3 py-2.5 text-body break-words focus-ring hover:bg-accent hover:text-accent-foreground aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground data-unresolved:pointer-events-none data-unresolved:text-muted-foreground";

/**
 * What a live page adds to a `<details>` that lies over the page: Escape closes it and returns to
 * its summary, and so does a press or a focus outside it. Without JavaScript the summary still
 * opens and closes it.
 */
function useCloseOverlay(ref: RefObject<HTMLDetailsElement | null>) {
  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const onOutside = (event: Event) => {
      if (details.open && !details.contains(event.target as Node)) details.open = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !details.open) return;
      details.open = false;
      details.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    // On the document: Safari does not focus a summary that was clicked.
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [ref]);
}

/** A group of the bar. Its panel starts where the list starts, so it never leaves the page. */
function BarGroup({
  group,
  name,
  active,
  children,
}: {
  group: SiteNavGroup;
  name: string;
  active: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useCloseOverlay(ref);
  return (
    <details ref={ref} name={name} data-slot="site-nav-group" className="group/details">
      <summary
        className={cn(
          BAR_ENTRY,
          SUMMARY,
          "group-open/details:bg-accent group-open/details:text-accent-foreground",
        )}
        data-active={active ? "" : undefined}
      >
        {group.label}
        <ChevronDown
          className="ms-1 size-3 shrink-0 transition-transform duration-base ease-standard group-open/details:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <ul
        className={cn(
          PANEL,
          "start-0 mt-0.5 flex max-h-[70dvh] w-64 flex-col gap-1 rounded-md p-2",
        )}
      >
        {children}
      </ul>
    </details>
  );
}

/**
 * A website's navigation: brand, links, up to two actions. Where there is no room for the links
 * they move into a menu. That is decided by CSS from the width of the bar itself, so static HTML
 * is right at every width, and a preview in a narrow pane looks like a phone.
 *
 * Groups and the menu are native `<details>`: every link is in the HTML, a closed group is out of
 * reach of the keyboard and of a screen reader, and both open without JavaScript.
 */
export const SiteNav = forwardRef<HTMLElement, SiteNavProps>(function SiteNav(
  { brand, items, actions = [], current, children, className, ...props },
  ref,
) {
  const { t } = useLocale();
  const id = useId();
  const menuRef = useRef<HTMLDetailsElement>(null);
  useCloseOverlay(menuRef);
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
        onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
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
      <div className="relative mx-auto flex min-h-[calc(var(--spacing)*var(--header-size))] w-full max-w-7xl items-center gap-4 px-4 @3xl:gap-6">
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
          <ul
            data-slot="site-nav-list"
            className="relative hidden min-w-0 flex-1 flex-wrap items-center gap-1 py-1 @3xl:flex"
          >
            {items.map((item, index) => (
              <li key={siteNavKey(item, index)} className="min-w-0">
                {isGroup(item) ? (
                  <BarGroup group={item} name={`${id}bar`} active={item.items.some(isCurrent)}>
                    {item.items.map(menuLink)}
                  </BarGroup>
                ) : (
                  <SiteNavAnchor
                    link={item}
                    aria-current={ariaCurrent(item)}
                    data-active={isCurrent(item) ? "" : undefined}
                    className={
                      item.href === undefined
                        ? "px-3 text-body font-medium text-muted-foreground"
                        : BAR_ENTRY
                    }
                  />
                )}
              </li>
            ))}
          </ul>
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
            <details
              ref={menuRef}
              data-slot="site-nav-menu"
              className={cn("group/details shrink-0", items.length ? "@3xl:hidden" : "@xl:hidden")}
            >
              <summary
                aria-label={t("ui.siteNav.openMenu")}
                data-slot="site-nav-menu-trigger"
                className={cn(buttonVariants({ variant: "outline", size: "icon" }), SUMMARY)}
              >
                <Menu aria-hidden="true" className="group-open/details:hidden" />
                <X aria-hidden="true" className="hidden group-open/details:block" />
              </summary>
              <div
                className={cn(
                  PANEL,
                  "inset-x-0 flex max-h-[calc(100dvh-var(--spacing)*var(--header-size))] flex-col gap-4 rounded-b-md p-4",
                )}
              >
                <ul className="flex flex-col gap-1">
                  {items.map((item, index) =>
                    isGroup(item) ? (
                      <li key={siteNavKey(item, index)} className="py-2">
                        <p
                          id={`${id}-${index}`}
                          className="px-3 py-1 text-meta font-semibold break-words text-muted-foreground"
                        >
                          {item.label}
                        </p>
                        <ul aria-labelledby={`${id}-${index}`} className="flex flex-col gap-1">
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
              </div>
            </details>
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
