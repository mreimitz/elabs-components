/**
 * releases.ts — the release notes as the website reads them. Server only: the data is large, and
 * `readNext` reads the repository. What a client part needs (the newest version and its date) is
 * passed down from the layout.
 */
import releasesJson from "../content/generated/releases.json";
import {
  readUpcoming,
  type ComponentRef,
  type NoteKind,
  type Release,
  type ReleaseNote,
  type Upcoming,
} from "../../../scripts/lib/releases.mjs";

export { componentHref } from "./release-links";
export type { ComponentRef, NoteKind, Release, ReleaseNote, Upcoming };

/** Newest first. */
export const RELEASES = releasesJson.releases as Release[];
export const LATEST_RELEASE = RELEASES[0]!;

/** Finished work that no release holds yet, read while the page is built. */
export const readNext = (): Upcoming =>
  readUpcoming({ root: `${/* turbopackIgnore: true */ process.cwd()}/../..` });
