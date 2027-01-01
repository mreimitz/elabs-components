/**
 * releases.mjs — the release notes, read from what is already written. One reader for the website
 * page, Storybook, the GitHub release and the plain text for agents.
 *
 *   packages/<pkg>/CHANGELOG.md   the notes: Changesets writes one copy per package, joined here
 *   .changeset/<name>.md          finished work that is not released yet
 *   docs/releases/history.json    when each version was released (record-release.mjs writes it)
 *   docs/releases/<version>.md    optional words: title, short summary, "What to do"
 *   docs/releases/next.md         the same words for the release in preparation
 *   docs/releases/planned.md      optional: the hand-picked list of what comes later
 *
 * Two doors, because they change at different moments:
 *   - `buildReleases` — what is released. `gen-home.mjs` writes it to
 *     `apps/home/content/generated/releases.json`; it only changes with a release.
 *   - `readUpcoming`  — what comes next, read when a site is built. It is deliberately NOT in a
 *     committed file: every branch that adds a changeset would have to regenerate it, and every two
 *     such branches would conflict.
 *
 * `recordRelease` (record-release.mjs) runs inside `pnpm changeset:version`, so the Version PR turns
 * "next" into a release entry by itself. Deterministic and read-only. ESM, Node only.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** The oldest release in the history. */
export const FIRST_RELEASE = "6.0.0";
export const SCOPE = "@elabs-ai/components-";
export const WORDS_DIR = "docs/releases";
export const HISTORY = `${WORDS_DIR}/history.json`;

const BUMPS = ["major", "minor", "patch"];
const KINDS = ["breaking", "new", "improved", "fixed"];

/** Newest first. */
export function compareVersions(a, b) {
  const [x, y] = [a, b].map((version) => version.split(".").map(Number));
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
}

const strongest = (bumps) => BUMPS.find((bump) => bumps.includes(bump)) ?? "patch";

// ───────────────────────────────── the notes ─────────────────────────────────

/** `[{ version, hash, bump, text }]` of one package's CHANGELOG.md, dependency bumps left out. */
export function parseChangelog(source) {
  const found = [];
  for (const section of source.split(/^## /m).slice(1)) {
    const version = section.slice(0, section.indexOf("\n")).trim();
    for (const group of section.split(/^### (?=(?:Major|Minor|Patch) Changes)/m).slice(1)) {
      const bump = group.slice(0, group.indexOf(" ")).toLowerCase();
      for (const item of group.split(/^- /m).slice(1)) {
        const match = /^([0-9a-f]{7,}): ([\s\S]*)$/.exec(item.trim());
        if (match)
          found.push({ version, hash: match[1], bump, text: match[2].replace(/^ {2}/gm, "") });
      }
    }
  }
  return found;
}

/** version → notes. The copies of one note share commit AND text: one commit can carry several notes. */
function releasedNotes(root) {
  const versions = new Map();
  for (const dir of readdirSync(join(root, "packages")).sort()) {
    const file = join(root, "packages", dir, "CHANGELOG.md");
    if (!existsSync(file)) continue;
    for (const { version, hash, bump, text } of parseChangelog(readFileSync(file, "utf8"))) {
      const notes = versions.get(version) ?? versions.set(version, new Map()).get(version);
      const key = `${hash} ${text}`;
      const note = notes.get(key) ?? { hash, text, bumps: [], packages: [] };
      note.bumps.push(bump);
      note.packages.push(dir);
      notes.set(key, note);
    }
  }
  const out = new Map();
  for (const [version, notes] of versions) {
    const perCommit = new Map();
    out.set(
      version,
      [...notes.values()]
        .sort((a, b) => a.text.localeCompare(b.text))
        .map(({ hash, text, bumps, packages }) => {
          const nth = (perCommit.get(hash) ?? 0) + 1;
          perCommit.set(hash, nth);
          return {
            id: nth === 1 ? hash : `${hash}-${nth}`,
            bump: strongest(bumps),
            text,
            packages,
          };
        }),
    );
  }
  return out;
}

/** The waiting changesets, in the shape of `releasedNotes`. An empty changeset is not a note. */
function pendingNotes(root) {
  const dir = join(root, ".changeset");
  if (!existsSync(dir)) return [];
  const notes = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".md") || name === "README.md") continue;
    const match = /^---\r?\n([\s\S]*?)\r?\n?---\r?\n([\s\S]*)$/.exec(
      readFileSync(join(dir, name), "utf8"),
    );
    const bumps = [...(match?.[1] ?? "").matchAll(/^["']?([^"':\n]+)["']?:\s*(\w+)/gm)];
    if (bumps.length === 0 || !match[2].trim()) continue;
    notes.push({
      id: name.replace(/\.md$/, ""),
      bump: strongest(bumps.map((line) => line[2])),
      text: match[2].trim(),
      packages: bumps.map((line) => line[1].replace(SCOPE, "")),
    });
  }
  return notes;
}

/** A note's first sentence, and everything after it. Full stops inside code do not end a sentence. */
export function splitLead(text) {
  const end = text.search(/\n\s*\n|\n(?=\s*(?:[-*]|\d+\.) )/);
  const first = (end < 0 ? text : text.slice(0, end)).replace(/\s*\n\s*/g, " ").trim();
  const rest = end < 0 ? "" : text.slice(end).replace(/^\s*\n/, "");
  let code = false;
  for (let i = 0; i < first.length; i += 1) {
    if (first[i] === "`") code = !code;
    if (code || !/^[.!?]\s+(?=[A-Z`*"“])/.test(first.slice(i))) continue;
    if (/\b(?:e\.g|i\.e|vs)$/.test(first.slice(0, i))) continue;
    return [
      first.slice(0, i + 1),
      [first.slice(i + 1).trim(), rest.trimEnd()].filter(Boolean).join("\n\n"),
    ];
  }
  return [first.replace(/:$/, "."), rest.trimEnd()];
}

/** A note written as one bullet, and references to our own decision records, which no reader knows. */
const cleanNote = (text) =>
  text
    .replace(/^- /, "")
    .replace(/^ADR \d{4}[^:\n]*:\s*/, "")
    .replace(/\s*\(`?ADR \d{4}`?[^()]*\)/g, "");

/**
 * Component name → the component whose docs page covers it. A part without a page of its own
 * (`SidebarMenuButton`) leads to the page of its source folder (`Sidebar`).
 */
function indexPages(manifest, storyIds) {
  const pages = new Map(Object.keys(storyIds).map((name) => [name, name]));
  const items = Object.values(manifest.packages)
    .flatMap((entry) => entry.components ?? [])
    .map(({ name, module }) => [name, /^(.*\/components\/[^/]+)\//.exec(module ?? "")?.[1]]);
  const byFolder = new Map();
  for (const [name, folder] of items)
    if (folder && storyIds[name] && !byFolder.has(folder)) byFolder.set(folder, name);
  for (const [name, folder] of items)
    if (!pages.has(name) && byFolder.has(folder)) pages.set(name, byFolder.get(folder));
  return pages;
}

/** The components a note is about: named in its first sentence, or opening one of its bullets. */
function componentsIn(text, lead, pages, storyIds) {
  const bullets = [
    ...text.matchAll(/^\s*- \**((?:`[^`]+`(?:, | and )?)+)\**(?=:|,? now| no longer)/gm),
  ].map((match) => match[1]);
  const names = [lead.replace(/\bexcept [^.,;]*/g, ""), ...bullets].flatMap((part) =>
    [...part.matchAll(/`<?([A-Z][A-Za-z0-9]+)/g)].map((match) => match[1]),
  );
  const found = names.map((name) => pages.get(name)).filter(Boolean);
  return [...new Set(found)].map((name) => ({ name, docsId: storyIds[name] }));
}

/** Changesets knows major, minor and patch; the wording of a minor note tells new from improved. */
export function kindOf(bump, lead) {
  if (bump === "major") return "breaking";
  if (bump === "patch") return "fixed";
  return /\bno longer\b|\bkeeps?\b|^Deprecated|^Internal only|(?<!\bcan )\bnow\b/.test(lead)
    ? "improved"
    : "new";
}

const rank = (note) =>
  /^(?:New|Add|Added)\b/.test(note.lead) ? 0 : /^Internal only/.test(note.lead) ? 3 : 1;

/** Most consequential first. By wording, not by id: an id changes when a waiting note is released. */
const byWeight = (a, b) =>
  KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) ||
  rank(a) - rank(b) ||
  Number(b.components.length > 0) - Number(a.components.length > 0) ||
  a.lead.localeCompare(b.lead);

const toNotes = (raw, pages, storyIds) =>
  raw
    .map(({ id, bump, text, packages }) => {
      const clean = cleanNote(text);
      const [lead, detail] = splitLead(clean);
      return {
        id,
        kind: kindOf(bump, lead),
        lead,
        detail,
        packages: [...new Set(packages)].sort(),
        components: componentsIn(clean, lead, pages, storyIds),
      };
    })
    .sort(byWeight);

// ───────────────────────────────── the words ─────────────────────────────────

/**
 * `docs/releases/<name>.md`: an optional `title:` between two `---` lines, one paragraph of
 * summary, then a `## What to do` list. Every part may be missing, and so may the file.
 */
export function parseWords(source) {
  const match = /^(?:---\n([\s\S]*?)\n---\n)?([\s\S]*)$/.exec(source.replace(/\r\n/g, "\n"));
  const title = /^title:\s*(.+)$/m
    .exec(match[1] ?? "")?.[1]
    .trim()
    .replace(/^"(.*)"$/, "$1");
  const [summary, todo = ""] = match[2].split(/^## What to do\s*$/m);
  const oneLine = (text) => text.trim().replace(/\s*\n\s*/g, " ");
  return {
    title: title || null,
    summary: oneLine(summary) || null,
    todo: [...todo.matchAll(/^- (.*(?:\n {2}.*)*)/gm)].map((item) => oneLine(item[1])),
  };
}

function readWords(root, name) {
  const file = join(root, WORDS_DIR, `${name}.md`);
  return parseWords(existsSync(file) ? readFileSync(file, "utf8") : "");
}

/** `- What it is (#123)` lines; the issue number is optional. Comments do not count. */
export function parsePlanned(source) {
  return [...source.replace(/<!--[\s\S]*?-->/g, "").matchAll(/^- (.+?)(?: \(#(\d+)\))?\s*$/gm)].map(
    (item) => ({ text: item[1], issue: item[2] ? Number(item[2]) : null }),
  );
}

export function readHistory(root) {
  const file = join(root, HISTORY);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

// ──────────────────────────────── the two doors ───────────────────────────────

/**
 * Every release since `FIRST_RELEASE`, newest first. A version with a changelog but no entry in
 * the history was prepared and never published: its notes reached people with the next one, so
 * they are listed there and the version is named in `includes`.
 */
export function buildReleases({ root, manifest, storyIds }) {
  const pages = indexPages(manifest, storyIds);
  const history = readHistory(root);
  const logs = releasedNotes(root);
  const versions = [...new Set([...logs.keys(), ...Object.keys(history)])]
    .filter((version) => compareVersions(version, FIRST_RELEASE) <= 0)
    .sort(compareVersions)
    .reverse();
  const releases = [];
  let unpublished = [];
  for (const version of versions) {
    if (!history[version]) {
      unpublished.push(version);
      continue;
    }
    const raw = [...unpublished, version].flatMap((name) => logs.get(name) ?? []);
    releases.unshift({
      version,
      date: history[version].date,
      ...readWords(root, version),
      includes: unpublished,
      added: history[version].added
        .filter((name) => storyIds[name])
        .map((name) => ({ name, docsId: storyIds[name] })),
      notes: toNotes(raw, pages, storyIds),
    });
    unpublished = [];
  }
  return { releases };
}

/**
 * What is finished and waiting for the next release, and the hand-picked later list. `version` is
 * the number Changesets will give it, or null when nothing waits; the words only count when
 * something does.
 */
export function readUpcoming({ root }) {
  const read = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
  const manifest = read("brand-ui.manifest.json");
  const storyIds = read("apps/home/content/generated/story-ids.json");
  const raw = pendingNotes(root);
  const current = read("packages/cli/package.json").version;
  const [major, minor, patch] = current.split(".").map(Number);
  const version = {
    major: `${major + 1}.0.0`,
    minor: `${major}.${minor + 1}.0`,
    patch: `${major}.${minor}.${patch + 1}`,
  }[strongest(raw.map((note) => note.bump))];
  const planned = join(root, WORDS_DIR, "planned.md");
  const waiting = raw.length > 0;
  return {
    version: waiting ? version : null,
    ...(waiting ? readWords(root, "next") : parseWords("")),
    notes: toNotes(raw, indexPages(manifest, storyIds), storyIds),
    planned: existsSync(planned) ? parsePlanned(readFileSync(planned, "utf8")) : [],
  };
}
