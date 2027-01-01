// The "Recently changed" line of a component's Storybook page (apps/docs/.storybook/recent-changes.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { recentChanges } from "../apps/docs/.storybook/recent-changes.mjs";

const note = (lead, ...docsIds) => ({ lead, components: docsIds.map((docsId) => ({ docsId })) });
const release = (version, ...notes) => ({ version, notes });
const nothing = { notes: [] };

test("waiting work comes before the newest release, and the other notes are counted", () => {
  const releases = [release("6.4.0", note("B.", "button"), note("C.", "button", "card"))];
  assert.deepEqual(recentChanges(releases, { notes: [note("A.", "button")] }), {
    button: { version: null, lead: "A.", more: 2 },
    card: { version: "6.4.0", lead: "C.", more: 0 },
  });
});

test("only the last three releases are recent", () => {
  const releases = ["6.4.0", "6.2.0", "6.1.0", "6.0.0"].map((version) =>
    release(version, note("X.", version)),
  );
  assert.deepEqual(Object.keys(recentChanges(releases, nothing)), ["6.4.0", "6.2.0", "6.1.0"]);
});

test("a change nobody outside can see is left out", () => {
  const releases = [release("6.4.0", note("Internal only: tidier code.", "button"))];
  assert.deepEqual(recentChanges(releases, nothing), {});
});
