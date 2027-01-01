/**
 * releases.ts — the release notes as the website reads them. Server only: the data is large, and
 * `readNext` reads files and asks GitHub. What a client part needs (the newest version and its date) is
 * passed down from the layout.
 */
import releasesJson from "../content/generated/releases.json";
import {
  readUpcoming,
  type ComponentRef,
  type NoteKind,
  type Release,
  type ReleaseNote,
} from "../../../scripts/lib/releases.mjs";
import { CATALOG_NAV, hrefOf } from "./catalog-nav";
import { fetchNext, type NextRelease } from "./releases-live";

export type { ComponentRef, NextRelease, NoteKind, Release, ReleaseNote };

/** Newest first. */
export const RELEASES = releasesJson.releases as Release[];
export const LATEST_RELEASE = RELEASES[0]!;

/**
 * Finished work that no release holds yet. Online it comes from GitHub, or from the copy the site
 * was built with (`next.config.ts`) when GitHub has no usable answer. The build itself asks nobody,
 * and a developer sees the files of the working tree.
 */
export async function readNext(): Promise<NextRelease> {
  if (process.env.NODE_ENV !== "production")
    return {
      ...readUpcoming({ root: `${/* turbopackIgnore: true */ process.cwd()}/../..` }),
      asOf: new Date().toISOString().slice(0, 10),
    };
  const builtIn = JSON.parse(process.env.RELEASES_NEXT!) as NextRelease;
  if (process.env.NEXT_PHASE === "phase-production-build") return builtIn;
  return (await fetchNext({ latest: LATEST_RELEASE.version })) ?? builtIn;
}

const PAGE_OF = new Map(CATALOG_NAV.map((entry) => [entry.component, hrefOf(entry)]));

/** A component's page on this site. */
export const componentHref = ({ name }: ComponentRef): string | undefined => PAGE_OF.get(name);

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const formatDay = (day: string): string => DAY.format(new Date(`${day}T00:00:00Z`));
