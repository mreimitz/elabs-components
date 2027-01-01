/**
 * Fills Storybook's own New / Modified / Related marks with what changed since the last release.
 * `main.ts` hands over the comparison (scripts/release-changes.mjs), in the page of a build and on
 * request in a running Storybook; this file maps it onto story ids.
 */
import {
  experimental_getStatusStore as getStatusStore,
  internal_universalStatusStore as statusStore,
} from "storybook/manager-api";

/** The id of Storybook's own change scan: the sidebar reads any other one as a test result. */
const TYPE = "storybook/change-detection";
type Mark = "affected" | "modified" | "new" | "unknown";

interface ReleaseChanges {
  files: Record<string, { all: "modified" | "affected" | null; new: string[]; modified: string[] }>;
}
interface IndexEntry {
  id: string;
  type: string;
  importPath: string;
  exportName?: string;
}

const json = async (url: string) => (await fetch(url)).json();

export async function showReleaseChanges(): Promise<void> {
  const built = (window as { __RELEASE_CHANGES__?: ReleaseChanges | null }).__RELEASE_CHANGES__;
  const changes: ReleaseChanges | null =
    built === undefined ? await json("./release-changes.json") : built;
  if (!changes) return;
  const index: { entries: Record<string, IndexEntry> } = await json("./index.json");
  const marks = new Map<string, Mark>();
  for (const { id, type, importPath, exportName = "" } of Object.values(index.entries)) {
    const file = type === "story" ? changes.files[importPath] : undefined;
    if (!file) continue;
    if (file.new.includes(exportName)) marks.set(id, "new");
    else if (file.modified.includes(exportName)) marks.set(id, "modified");
    else if (file.all) marks.set(id, file.all);
  }

  // In a running Storybook the server owns the store; writing before it answered throws.
  await statusStore.untilReady();
  const store = getStatusStore(TYPE);
  // There, Storybook's own scan writes here too: files that are not committed yet, and everything
  // that imports them. These marks have one meaning, so the release comparison is put back
  // whenever the scan wrote something else. An example the scan finds new is new since the
  // release as well. The scan only sends what changed on its side, so the two do not loop.
  const fill = () => {
    const all = store.getAll() ?? {};
    const marked = Object.keys(all).filter((id) => all[id]?.[TYPE]);
    const wrong = [...new Set([...marks.keys(), ...marked])].flatMap((storyId) => {
      const current = all[storyId]?.[TYPE]?.value;
      const mark = marks.get(storyId) ?? (current === "status-value:new" ? "new" : "unknown");
      const value = `status-value:${mark}` as const;
      return current === value
        ? []
        : [{ storyId, value, typeId: TYPE, title: "", description: "", sidebarContextMenu: false }];
    });
    if (wrong.length > 0) store.set(wrong);
  };
  store.onAllStatusChange(fill);
  fill();
}
