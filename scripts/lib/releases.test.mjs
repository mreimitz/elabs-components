import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./distributables.mjs";
import { recordRelease } from "./record-release.mjs";
import {
  buildReleases,
  kindOf,
  parsePlanned,
  parseWords,
  readUpcoming,
  splitLead,
} from "./releases.mjs";

const manifest = {
  packages: {
    ui: {
      components: [
        { name: "Button", module: "packages/ui/src/components/button/button.tsx" },
        { name: "Sidebar", module: "packages/ui/src/components/sidebar/sidebar.tsx" },
        { name: "SidebarMenu", module: "packages/ui/src/components/sidebar/sidebar.tsx" },
      ],
    },
  },
};
const storyIds = { Button: "ui-button--docs", Sidebar: "ui-sidebar--docs" };

/** A throwaway repository: path → contents. */
function repo(t, files) {
  const root = mkdtempSync(join(tmpdir(), "releases-"));
  t.after(() => rmSync(root, { recursive: true }));
  const all = {
    "packages/cli/package.json": '{ "version": "6.1.0" }',
    "brand-ui.manifest.json": JSON.stringify(manifest),
    "apps/home/content/generated/story-ids.json": JSON.stringify(storyIds),
    ...files,
  };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
const sources = (root) => ({ root, manifest, storyIds });
const history = (entries) =>
  JSON.stringify(
    Object.fromEntries(Object.entries(entries).map(([v, date]) => [v, { date, added: [] }])),
  );
const log = (sections) =>
  `# @elabs-ai/components-ui\n${Object.entries(sections)
    .map(([version, body]) => `\n## ${version}\n\n${body}\n`)
    .join("")}`;

test("a note is listed once, however many packages carry it", (t) => {
  const body = "### Minor Changes\n\n- abcdef1: New `Button` size.\n\n  More about it.";
  const root = repo(t, {
    "packages/ui/CHANGELOG.md": log({ "6.1.0": body }),
    "packages/ai/CHANGELOG.md": log({
      "6.1.0": `${body}\n\n### Patch Changes\n\n- Updated dependencies [abcdef1]\n  - @elabs-ai/components-ui@6.1.0`,
    }),
    "docs/releases/history.json": history({ "6.1.0": "2026-10-07" }),
  });
  assert.deepEqual(buildReleases(sources(root)).releases, [
    {
      version: "6.1.0",
      date: "2026-10-07",
      title: null,
      summary: null,
      todo: [],
      includes: [],
      added: [],
      notes: [
        {
          id: "abcdef1",
          kind: "new",
          lead: "New `Button` size.",
          detail: "More about it.",
          packages: ["ai", "ui"],
          components: [{ name: "Button", docsId: "ui-button--docs" }],
        },
      ],
    },
  ]);
});

test("two notes of one commit both stay", (t) => {
  const root = repo(t, {
    "packages/ui/CHANGELOG.md": log({
      "6.1.0": "### Patch Changes\n\n- abcdef1: One thing.\n- abcdef1: Another thing.",
    }),
    "docs/releases/history.json": history({ "6.1.0": "2026-10-07" }),
  });
  const notes = buildReleases(sources(root)).releases[0].notes;
  assert.deepEqual(notes.map((note) => note.lead).sort(), ["Another thing.", "One thing."]);
  assert.equal(new Set(notes.map((note) => note.id)).size, 2);
});

test("a version that was never published moves into the next one", (t) => {
  const root = repo(t, {
    "packages/ui/CHANGELOG.md": log({
      "6.3.0": "### Patch Changes\n\n- bbbbbb2: Second.",
      "6.2.0": "### Patch Changes\n\n- aaaaaa1: First.",
      "5.0.0": "### Patch Changes\n\n- 0000000: Too old.",
    }),
    "docs/releases/history.json": history({ "6.3.0": "2027-01-01" }),
  });
  const { releases } = buildReleases(sources(root));
  assert.deepEqual(
    releases.map(({ version, includes }) => [version, includes]),
    [["6.3.0", ["6.2.0"]]],
  );
  assert.equal(releases[0].notes.length, 2);
});

test("the first sentence ends at a full stop, not inside code or an abbreviation", () => {
  assert.deepEqual(splitLead("Set `a. B` first. Then go."), ["Set `a. B` first.", "Then go."]);
  assert.deepEqual(splitLead("Use one, e.g. `Button`. Done."), [
    "Use one, e.g. `Button`.",
    "Done.",
  ]);
  assert.deepEqual(splitLead("Three fixes:\n\n- one\n- two"), ["Three fixes.", "- one\n- two"]);
});

test("the kind comes from the bump, and from the wording for a minor note", () => {
  assert.equal(kindOf("major", "Anything"), "breaking");
  assert.equal(kindOf("patch", "New thing"), "fixed");
  assert.equal(kindOf("minor", "New `Button` size."), "new");
  assert.equal(kindOf("minor", "`Button` no longer jumps."), "improved");
});

test("every part of the words may be missing", () => {
  const empty = { title: null, summary: null, todo: [] };
  assert.deepEqual(parseWords(""), empty);
  assert.deepEqual(parseWords("---\ntitle: A title\n---\n"), { ...empty, title: "A title" });
  assert.deepEqual(
    parseWords("One\nparagraph.\n\n## What to do\n\n- First\n  line.\n- Second.\n"),
    {
      title: null,
      summary: "One paragraph.",
      todo: ["First line.", "Second."],
    },
  );
});

test("the later list ignores its own instructions", () => {
  assert.deepEqual(parsePlanned("<!--\n- An example (#1)\n-->\n\n- With (#12)\n- Without\n"), [
    { text: "With", issue: 12 },
    { text: "Without", issue: null },
  ]);
});

test("what comes next carries the number the next release will get", (t) => {
  const changeset = (bump) =>
    `---\n"@elabs-ai/components-ui": ${bump}\n---\n\nNew \`SidebarMenu\`.\n`;
  const root = repo(t, {
    ".changeset/README.md": "# Changesets",
    ".changeset/empty.md": "---\n---\n",
    ".changeset/one.md": changeset("patch"),
    "docs/releases/next.md": "---\ntitle: Soon\n---\n",
  });
  assert.equal(readUpcoming(sources(root)).version, "6.1.1");
  writeFileSync(join(root, ".changeset/two.md"), changeset("minor"));
  const next = readUpcoming(sources(root));
  assert.equal(next.version, "6.2.0");
  assert.equal(next.title, "Soon");
  assert.deepEqual(next.notes[0].packages, ["ui"]);
  // A part without a page of its own leads to the page that covers it.
  assert.deepEqual(next.notes[0].components, [{ name: "Sidebar", docsId: "ui-sidebar--docs" }]);
});

test("with nothing waiting, next has no number and no words", (t) => {
  const root = repo(t, { "docs/releases/next.md": "---\ntitle: Soon\n---\n" });
  const { version, title, notes, planned } = readUpcoming(sources(root));
  assert.deepEqual(
    { version, title, notes, planned },
    { version: null, title: null, notes: [], planned: [] },
  );
});

const git =
  (tags, old = manifest) =>
  ([command]) =>
    command === "tag"
      ? tags.map((version) => `@elabs-ai/components-cli@${version}`).join("\n")
      : JSON.stringify(old);

test("a new version is entered once, with its date, new components and words", async (t) => {
  const root = repo(t, {
    "docs/releases/history.json": history({ "6.1.0": "2026-10-07" }),
    "docs/releases/next.md": "Words.",
  });
  const old = { packages: { ui: { components: [{ name: "Sidebar" }] } } };
  const run = () =>
    recordRelease({ root, version: "6.2.0", today: "2027-01-02", git: git(["6.1.0"], old) });
  assert.equal((await run()).length, 3);
  const written = JSON.parse(readFileSync(join(root, "docs/releases/history.json"), "utf8"));
  assert.deepEqual(Object.keys(written), ["6.2.0", "6.1.0"]);
  assert.deepEqual(written["6.2.0"], { date: "2027-01-02", added: ["Button"] });
  assert.equal(readFileSync(join(root, "docs/releases/6.2.0.md"), "utf8"), "Words.");
  assert.equal(existsSync(join(root, "docs/releases/next.md")), false);
  assert.deepEqual(await run(), []);
});

test("an entered version that never got a tag makes room for the next one", async (t) => {
  const files = {
    "docs/releases/history.json": history({ "6.2.0": "2026-12-01", "6.1.0": "2026-10-07" }),
    "docs/releases/6.2.0.md": "Words.",
  };
  const entered = async (tags) => {
    const root = repo(t, files);
    await recordRelease({ root, version: "6.3.0", today: "2027-01-02", git: git(tags) });
    return Object.keys(JSON.parse(readFileSync(join(root, "docs/releases/history.json"), "utf8")));
  };
  assert.deepEqual(await entered(["6.1.0"]), ["6.3.0", "6.1.0"]);
  // A checkout without tags proves nothing.
  assert.deepEqual(await entered([]), ["6.3.0", "6.2.0", "6.1.0"]);
});

test("this repository: the newest release is the published version, and every name has a page", () => {
  const read = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
  const ids = read("apps/home/content/generated/story-ids.json");
  const real = { root: REPO_ROOT, manifest: read("brand-ui.manifest.json"), storyIds: ids };
  const { releases } = buildReleases(real);
  assert.equal(releases[0].version, read("packages/cli/package.json").version);
  assert.equal(releases.at(-1).version, "6.0.0");
  for (const { version, notes } of releases)
    assert.equal(new Set(notes.map((note) => note.id)).size, notes.length, version);
  const named = [...releases, readUpcoming(real)].flatMap((entry) => [
    ...(entry.added ?? []),
    ...entry.notes.flatMap((note) => note.components),
  ]);
  assert.deepEqual(
    named.filter(({ name, docsId }) => !docsId || ids[name] !== docsId),
    [],
  );
});
