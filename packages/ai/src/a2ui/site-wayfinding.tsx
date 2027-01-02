"use client";

/**
 * Where a reader is, and what is on this page (#650): the trail above a page, and the menu of its
 * parts. The ui components of the same names draw both; here stored targets become addresses. Both
 * are plain links, so they work without JavaScript.
 */
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  TableOfContents,
} from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { Fragment, type HTMLAttributes } from "react";

import { a2uiElementId } from "./core/link";
import { type StoredLink, useStoredLinks } from "./site-frame";

type Pass = Omit<HTMLAttributes<HTMLElement>, "children" | "title">;

/** A long name breaks inside its entry, and a deep path takes another row. */
const FIT = "min-w-0 max-w-full wrap-anywhere";

/**
 * `Breadcrumb` of the `site-safe` profile. The page it ends with is a prop and not the route: the
 * trail is stored in the page itself, so it can only be that page. `SiteHeader` needs the route
 * because all pages share it.
 */
export function SiteBreadcrumb({
  items,
  current,
  ...props
}: Pass & { items: StoredLink[]; current: string }) {
  const { toLink } = useStoredLinks();
  return (
    <Breadcrumb data-slot="breadcrumb" {...props}>
      <BreadcrumbList>
        {items.map((item) => {
          const { label, href, ...link } = toLink(item);
          return (
            <Fragment key={JSON.stringify(item)}>
              <BreadcrumbItem className={FIT}>
                {href === undefined ? (
                  <span className={FIT}>{label}</span>
                ) : (
                  <BreadcrumbLink {...link} href={href} className={FIT}>
                    {label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          );
        })}
        <BreadcrumbItem className={FIT}>
          <BreadcrumbPage className={FIT}>{current}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/** `TableOfContents` of the `site-safe` profile: links to elements of the same page, by their `id`. */
export function SiteTableOfContents({
  items,
  className,
  ...props
}: Pass & { title?: string; items: { label: string; anchor: string }[] }) {
  return (
    <TableOfContents
      {...props}
      className={cn(FIT, className)}
      items={items.map(({ label, anchor }) => ({ id: a2uiElementId(anchor), label }))}
      // No entry is the current one: following the scroll position needs a script, and the published
      // page would differ from the one in the editor.
      activeId=""
      scroll="native"
    />
  );
}
