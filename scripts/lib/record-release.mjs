/**
 * record-release.mjs — enter a new version into the release notes' history. Runs inside
 * `pnpm changeset:version` (sync-version-extras.mjs); releases.mjs reads what it writes.
 * ESM, Node only.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HISTORY, SCOPE, WORDS_DIR, compareVersions, readHistory } from "./releases.mjs";

const NEXT = `${WORDS_DIR}/next.md`;

const gitIn = (root) => (args) => {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64e6,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
};

const componentNames = (manifest) =>
  Object.values(manifest.packages).flatMap((entry) =>
    (entry.components ?? []).map((item) => item.name),
  );

/** Components with a docs page that the release `before` did not have. Empty when git cannot say. */
export function addedSince(before, { root, git = gitIn(root) }) {
  const old = before && git(["show", `${SCOPE}cli@${before}:brand-ui.manifest.json`]);
  if (!old) return [];
  const known = new Set(componentNames(JSON.parse(old)));
  const read = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
  const storyIds = read("apps/home/content/generated/story-ids.json");
  return [...new Set(componentNames(read("brand-ui.manifest.json")))]
    .filter((name) => storyIds[name] && !known.has(name))
    .sort();
}

/**
 * Enter `version` into the history: today's date, the components it adds, and `next.md` as its
 * words. A newer version of the history without a git tag was never published, so it is taken out
 * again and its notes move into this one. Does nothing for a version that is already entered.
 * Returns the repo-relative paths it wrote.
 */
export async function recordRelease({
  root,
  version,
  today = new Date().toISOString().slice(0, 10),
  git = gitIn(root),
}) {
  const history = readHistory(root);
  const known = Object.keys(history).sort(compareVersions);
  if (history[version] || (known[0] && compareVersions(version, known[0]) > 0)) return [];

  const tags = new Set((git(["tag", "-l", `${SCOPE}cli@*`]) ?? "").split("\n"));
  const isTagged = (name) => tags.has(`${SCOPE}cli@${name}`);
  // Only where tags are present at all: a shallow checkout has none and proves nothing.
  const unpublished = known.some(isTagged) ? known.filter((name) => !isTagged(name)) : [];
  for (const name of unpublished) delete history[name];

  const before = Object.keys(history).sort(compareVersions)[0];
  history[version] = { date: today, added: addedSince(before, { root, git }) };
  const sorted = Object.fromEntries(
    Object.entries(history).sort(([a], [b]) => compareVersions(a, b)),
  );
  const { format } = await import("prettier");
  writeFileSync(
    join(root, HISTORY),
    await format(JSON.stringify(sorted), { parser: "json", printWidth: 100 }),
  );

  // The words of a version that never went out still fit: its notes are part of this release.
  const from = [NEXT, ...unpublished.map((name) => `${WORDS_DIR}/${name}.md`)].find((path) =>
    existsSync(join(root, path)),
  );
  if (!from) return [HISTORY];
  const words = `${WORDS_DIR}/${version}.md`;
  renameSync(join(root, from), join(root, words));
  return [HISTORY, words, from];
}
