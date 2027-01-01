import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { SiteNavAnchor, siteNavKey, type SiteNavLink } from "../site-nav/site-nav-link";

export interface SiteFooterColumn {
  title: string;
  links: SiteNavLink[];
}

export interface SiteFooterProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  /** Who the site belongs to. `logo` is drawn in place of the name, which is still read. */
  brand: { name: string; tagline?: string; logo?: ReactNode };
  /** Lists of links, each with a title. */
  columns: SiteFooterColumn[];
  /** The links of the last row, such as privacy and terms. */
  legal?: SiteNavLink[];
  /** The text of the last row, such as the copyright line. */
  note?: ReactNode;
}

const LINK =
  "rounded-sm break-words focus-ring hover:text-foreground hover:underline data-unresolved:pointer-events-none";

/**
 * The end of every page of a site: the `contentinfo` landmark. No hooks and no state, so its
 * static HTML is complete. In a `SiteShell`, wrap it in `<SiteShellFooter asChild>` or put it in
 * place directly.
 */
export const SiteFooter = forwardRef<HTMLElement, SiteFooterProps>(function SiteFooter(
  { brand, columns, legal = [], note, className, ...props },
  ref,
) {
  return (
    <footer
      ref={ref}
      data-slot="site-footer"
      className={cn(
        "@container w-full min-w-0 border-t border-border-strong bg-background text-foreground",
        className,
      )}
      {...props}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-12">
        <div className="flex flex-col gap-10 @3xl:flex-row">
          <div className="flex min-w-0 flex-col gap-3 @3xl:w-2/5">
            <div className="text-subtitle font-semibold break-words">
              {brand.logo ? (
                <>
                  <span aria-hidden="true">{brand.logo}</span>
                  <span className="sr-only">{brand.name}</span>
                </>
              ) : (
                brand.name
              )}
            </div>
            {brand.tagline ? (
              <p className="max-w-xs text-body text-pretty break-words text-muted-foreground">
                {brand.tagline}
              </p>
            ) : null}
          </div>
          {columns.length ? (
            <div
              data-slot="site-footer-columns"
              className="grid min-w-0 flex-1 grid-cols-1 gap-8 @md:grid-cols-2 @3xl:grid-cols-3 @3xl:gap-10"
            >
              {columns.map((column, index) => (
                <nav
                  key={`${index}-${column.title}`}
                  aria-label={column.title}
                  className="flex min-w-0 flex-col gap-3"
                >
                  <h2 className="text-meta font-semibold break-words">{column.title}</h2>
                  <ul className="flex flex-col gap-2 text-body text-muted-foreground">
                    {column.links.map((link, i) => (
                      <li key={siteNavKey(link, i)} className="min-w-0 break-words">
                        <SiteNavAnchor link={link} className={LINK} />
                      </li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          ) : null}
        </div>
        {note || legal.length ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-strong pt-6 text-meta text-muted-foreground">
            {note ? <p className="min-w-0 break-words">{note}</p> : null}
            {legal.length ? (
              <ul className="flex min-w-0 flex-wrap gap-4">
                {legal.map((link, i) => (
                  <li key={siteNavKey(link, i)} className="min-w-0 break-words">
                    <SiteNavAnchor link={link} className={LINK} />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </footer>
  );
});

SiteFooter.displayName = "SiteFooter";
