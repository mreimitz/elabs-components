/** How a release is dated and where its components lead. Reads nothing, so Storybook can use it too. */
import type { ComponentRef } from "../../../scripts/lib/releases.mjs";
import { CATALOG_NAV, hrefOf } from "./catalog-nav";

const PAGE_OF = new Map(CATALOG_NAV.map((entry) => [entry.component, hrefOf(entry)]));

/**
 * A component's page: on this site, or in Storybook when `docsBase`, the address of a docs page
 * without its id, is given.
 */
export const componentHref = (
  { name, docsId }: ComponentRef,
  docsBase?: string,
): string | undefined => (docsBase === undefined ? PAGE_OF.get(name) : `${docsBase}${docsId}`);

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const formatDay = (day: string): string => DAY.format(new Date(`${day}T00:00:00Z`));
