/**
 * What the release notes' components need besides the data: its types, how a day is written and where
 * a component leads. Free of Next and of file access, because Storybook shows the same components.
 */
import type {
  ComponentRef,
  NoteKind,
  Release,
  ReleaseNote,
  Upcoming,
} from "../../../scripts/lib/releases.mjs";
import { CATALOG_NAV, hrefOf } from "./catalog-nav";

export type { ComponentRef, NoteKind, Release, ReleaseNote };

export interface NextRelease extends Upcoming {
  /** The day it was read, `YYYY-MM-DD`. */
  asOf: string;
}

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
