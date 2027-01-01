/** Written by `releaseNotesModule` in main.ts. */
declare module "virtual:release-notes" {
  import type { Upcoming } from "../../../scripts/lib/releases.mjs";
  import type { RecentChange } from "./recent-changes.mjs";

  export const next: Upcoming;
  export const recent: Record<string, RecentChange>;
}
