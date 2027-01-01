"use client";

/**
 * The frame of a stored site (#640): one tree with the header and the footer, kept once per site
 * and drawn around every page. `SiteHeader` and `SiteFooter` are the ui parts of the same name;
 * here their stored targets become addresses. ui takes an `href` and knows no targets, so this
 * is the only place where the two meet.
 */
import {
  SiteFooter,
  SiteHeader,
  SiteShell,
  SiteShellMain,
  type SiteNavLink,
} from "@elabs-ai/components-ui";
import {
  createContext,
  type ComponentProps,
  type HTMLAttributes,
  type ReactNode,
  useContext,
  useEffect,
} from "react";

import { type A2uiLinkTarget, resolveA2uiLink } from "./core/link";
import { ExternalMark, INLINE_MARK, linkAttributes, SiteLinkContext } from "./site-link";

/** The page inside the frame: `page` on `A2uiSurface`. A context, as the drawn tree is memoised. */
export const SitePageContext = createContext<ReactNode>(null);

export interface SiteFrameProps extends HTMLAttributes<HTMLDivElement> {
  header?: ReactNode;
  footer?: ReactNode;
}

/** The root of a frame tree. It owns the skip link and the one `<main>` of the document. */
export function SiteFrame({ header, footer, ...props }: SiteFrameProps) {
  const page = useContext(SitePageContext);
  return (
    <SiteShell {...props}>
      {header}
      <SiteShellMain>{page}</SiteShellMain>
      {footer}
    </SiteShell>
  );
}

interface StoredLink {
  label: string;
  to: A2uiLinkTarget;
}

/** Turns stored links into links for ui, and reports every target without an address. */
function useStoredLinks() {
  const { resolveLink, onUnresolved, currentPage } = useContext(SiteLinkContext);
  const unresolved: [to: unknown, reason: string][] = [];
  // After every render: `onUnresolved` reports a target once.
  useEffect(() => {
    for (const [to, reason] of unresolved) onUnresolved?.(to, reason);
  });

  const address = (to: A2uiLinkTarget): Omit<SiteNavLink, "label"> => {
    const link = resolveA2uiLink(to, resolveLink);
    if (link.ok) return linkAttributes(link);
    unresolved.push([to, link.reason]);
    return {};
  };
  const toLink = ({ label, to }: StoredLink): SiteNavLink => {
    const at = address(to);
    return {
      ...at,
      label: at.target ? (
        <>
          {label}
          <ExternalMark className={INLINE_MARK} />
        </>
      ) : (
        label
      ),
    };
  };
  // Not reported: a page the navigation does not link to may be unknown to the resolver.
  const here =
    currentPage === undefined ? undefined : resolveA2uiLink({ page: currentPage }, resolveLink);
  return { address, toLink, current: here?.ok ? here.href : undefined };
}

type Pass = Omit<HTMLAttributes<HTMLElement>, "children">;

/** `SiteHeader` of the `site-safe` profile. */
export function SiteHeaderBlock({
  brand: { name, to },
  items,
  actions,
  ...props
}: Pass &
  Pick<ComponentProps<typeof SiteHeader>, "sticky"> & {
    brand: { name: string; to?: A2uiLinkTarget };
    items: (StoredLink | { label: string; items: StoredLink[] })[];
    actions?: StoredLink[];
  }) {
  const { address, toLink, current } = useStoredLinks();
  return (
    <SiteHeader
      {...props}
      brand={{ name, ...(to ? address(to) : {}) }}
      items={items.map((item) =>
        "items" in item ? { label: item.label, items: item.items.map(toLink) } : toLink(item),
      )}
      actions={actions?.map(toLink)}
      current={current}
    />
  );
}

/** `SiteFooter` of the `site-safe` profile. */
export function SiteFooterBlock({
  columns,
  legal,
  ...props
}: Pass & {
  brand: { name: string; tagline?: string };
  columns: { title: string; links: StoredLink[] }[];
  legal?: StoredLink[];
  note?: string;
}) {
  const { toLink } = useStoredLinks();
  return (
    <SiteFooter
      {...props}
      columns={columns.map(({ title, links }) => ({ title, links: links.map(toLink) }))}
      legal={legal?.map(toLink)}
    />
  );
}
