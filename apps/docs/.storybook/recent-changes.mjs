// What a component's page says under "Recently changed" (recent-changes-block.tsx), worked out by main.ts.

/** How many releases count as recent, besides the work that waits for the next one. */
const RECENT_RELEASES = 3;

/**
 * Docs page id → the newest change of its component. A release lists its weightiest note first,
 * so the first one that names a component is the one to show; the others are counted. A note marked
 * "Internal only" changed nothing a reader can see.
 * @param {import("../../../scripts/lib/releases.mjs").Release[]} releases newest first
 * @param {import("../../../scripts/lib/releases.mjs").Upcoming} next
 */
export function recentChanges(releases, next) {
  /** @type {Record<string, import("./recent-changes.mjs").RecentChange>} */
  const recent = {};
  for (const { version, notes } of [
    { version: null, notes: next.notes },
    ...releases.slice(0, RECENT_RELEASES),
  ])
    for (const { lead, components } of notes) {
      if (lead.startsWith("Internal only")) continue;
      for (const { docsId } of components) {
        if (recent[docsId]) recent[docsId].more += 1;
        else recent[docsId] = { version, lead, more: 0 };
      }
    }
  return recent;
}
