import type { Release, Upcoming } from "../../../scripts/lib/releases.mjs";

export interface RecentChange {
  /** The release that holds the change, or null while it waits for the next one. */
  version: string | null;
  /** The note's first sentence. */
  lead: string;
  /** How many more recent notes name the component. */
  more: number;
}

export declare function recentChanges(
  releases: Release[],
  next: Upcoming,
): Record<string, RecentChange>;
