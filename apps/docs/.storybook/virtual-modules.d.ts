/** Written by `releaseNotesModule` in main.ts. */
declare module "virtual:release-notes" {
  import type { NextRelease } from "../../home/lib/release-links";
  import type { RecentChange } from "./recent-changes.mjs";

  export const next: NextRelease;
  export const recent: Record<string, RecentChange>;
}
