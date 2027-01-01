#!/usr/bin/env node
/**
 * github-release.mjs — the one GitHub release of a version, in the words of the website's release
 * notes page (apps/home/content/generated/releases.json).
 *
 * release.yml runs it after the packages are published. It hangs the entry on the command line
 * package's tag, `@elabs-ai/components-cli@<version>`: the deploys read that tag and the agent kit
 * is attached to it. An entry that exists is left alone, so running it again is safe.
 *
 * Usage:
 *   node scripts/github-release.mjs                    create the entry of the current version
 *   node scripts/github-release.mjs --print [version]  only show the text
 *
 * ESM, Node and `gh` only.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCOPE } from "./lib/releases.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PAGE = "https://elabs-ai.com/releases";
/** The website's own labels and order (`releasesCopy` in apps/home/content/copy.ts). */
const KINDS = { breaking: "Breaking", new: "New", improved: "Improved", fixed: "Fixed" };

/** Outside code, GitHub would hide `<Name>` as HTML and notify the account behind `@name`. */
const safe = (text) =>
  text
    .split(/(`[^`]+`)/)
    .map((part, index) =>
      index % 2 ? part : part.replace(/</g, "&lt;").replace(/(?<!\w)@[\w/-]+/g, "`$&`"),
    )
    .join("");

/** `{ title, body }` of one version. A version the notes do not know still gets an entry. */
export function entryFor(version, releases) {
  const release = releases.find((entry) => entry.version === version);
  const link = `[The full notes, with details](${PAGE}#v${version})`;
  if (!release) return { title: `Version ${version}`, body: `${link}\n` };
  const { title, summary, todo, includes, notes } = release;
  const list = (items) => items.map((item) => `- ${safe(item)}`).join("\n");
  const sections = Object.entries(KINDS).map(([kind, label]) => [
    label,
    notes.filter((note) => note.kind === kind).map((note) => note.lead),
  ]);
  const parts = [
    summary && safe(summary),
    includes.length > 0 &&
      `Includes ${includes.join(", ")}, which ${includes.length > 1 ? "were" : "was"} never published.`,
    ...[["What to do when you upgrade", todo], ...sections]
      .filter(([, items]) => items.length > 0)
      .map(([label, items]) => `## ${label}\n\n${list(items)}`),
    link,
  ];
  return {
    title: title ? `${version}: ${title.replaceAll("`", "")}` : `Version ${version}`,
    body: `${parts.filter(Boolean).join("\n\n")}\n`,
  };
}

/** Create the entry unless there is one. Returns what happened; throws when GitHub refuses. */
export function publishEntry(version, { title, body }, gh) {
  const tag = `${SCOPE}cli@${version}`;
  if (gh(["release", "view", tag, "--json", "tagName"]).status === 0) return "exists";
  const args = ["release", "create", tag, "--verify-tag", "--latest"];
  const { status, stderr } = gh([...args, "--title", title, "--notes-file", "-"], body);
  if (status !== 0) throw new Error(`gh could not create the release of ${tag}: ${stderr}`);
  return "created";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (path) => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
  const [flag, asked] = process.argv.slice(2);
  const version = asked ?? read("packages/cli/package.json").version;
  const entry = entryFor(version, read("apps/home/content/generated/releases.json").releases);
  if (flag === "--print") {
    console.log(`${entry.title}\n\n${entry.body}`);
  } else {
    const gh = (args, input) => spawnSync("gh", args, { cwd: ROOT, encoding: "utf8", input });
    console.log(`GitHub release ${version}: ${publishEntry(version, entry, gh)}`);
  }
}
