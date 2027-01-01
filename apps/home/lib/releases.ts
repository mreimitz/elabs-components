/**
 * releases.ts — the release notes as the website reads them. Server only: the data is large, and
 * `readNext` reads the repository. What a client part needs (the newest version and its date) is
 * passed down from the layout.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import releasesJson from "../content/generated/releases.json";
import storyIds from "../content/generated/story-ids.json";
import {
  readUpcoming,
  type ComponentRef,
  type NoteKind,
  type Release,
  type ReleaseNote,
  type Upcoming,
} from "../../../scripts/lib/releases.mjs";
import { CATALOG_NAV, hrefOf } from "./catalog-nav";

export type { ComponentRef, NoteKind, Release, ReleaseNote, Upcoming };

/** Newest first. */
export const RELEASES = releasesJson.releases as Release[];
export const LATEST_RELEASE = RELEASES[0]!;

/** Finished work that no release holds yet, read while the page is built. */
export function readNext(): Upcoming {
  const root = join(/* turbopackIgnore: true */ process.cwd(), "../..");
  const manifest: unknown = JSON.parse(readFileSync(join(root, "brand-ui.manifest.json"), "utf8"));
  return readUpcoming({ root, manifest, storyIds });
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
