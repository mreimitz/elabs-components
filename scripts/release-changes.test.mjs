// What counts as changed since the last release (scripts/release-changes.mjs), in a small
// repository of its own: 6.2.0 was released, 6.3.0 was prepared but never published, then 6.4.0.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { baselineTag, releaseChanges } from "./release-changes.mjs";

const temp = mkdtempSync(join(tmpdir(), "release-changes-"));
const template = join(temp, "template");
let root = template;
let copies = 0;

// Git hooks hand their own repository to child processes; these commands must not touch it.
for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];
const git = (...args) =>
  execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args],
    { cwd: root, stdio: "pipe" },
  );
const write = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const commit = (message) => {
  git("add", "-A");
  git("commit", "-qm", message);
};
const release = (version) => {
  write("packages/cli/package.json", JSON.stringify({ version }));
  commit(`release ${version}`);
  git("tag", `@elabs-ai/components-ui@${version}`);
  git("tag", `@elabs-ai/components-cli@${version}`);
};

const UI = "packages/ui/src/components";
const badge = (label) =>
  `export function Badge() {\n  return <b className="p-1">${label}</b>;\n}\n`;
const card = `import { Badge } from "../badge";
export function Card() {
  return <Badge />;
}
`;
const stories = (name, examples) => `import { ${name} } from "./${name.toLowerCase()}";
const meta = { title: "${name}", component: ${name} };
export default meta;
${examples}`;
const two = "export const First = { args: { a: 1 } };\nexport const Second = { args: { a: 2 } };\n";
const filesOf = () =>
  Object.fromEntries(
    Object.entries(releaseChanges({ root }).files).map(([path, mark]) => [
      path.replace(/.*\//, ""),
      mark,
    ]),
  );

before(() => {
  mkdirSync(root, { recursive: true });
  git("init", "-q", "-b", "main");
  write(`${UI}/badge/index.ts`, 'export * from "./badge";\n');
  write(`${UI}/badge/badge.tsx`, badge("one"));
  write(`${UI}/badge/badge.stories.tsx`, stories("Badge", two));
  write(`${UI}/card/card.tsx`, card);
  write(`${UI}/card/card.stories.tsx`, stories("Card", two));
  write("registry/blocks/readme.txt", "");
  write("apps/docs/stories/readme.txt", "");
  release("6.2.0");
  write("packages/cli/package.json", JSON.stringify({ version: "6.3.0" }));
  commit("prepare 6.3.0, which never got published");
  write(`${UI}/badge/badge.tsx`, badge("two"));
  release("6.4.0");
});
beforeEach(() => {
  root = join(temp, `copy-${copies++}`);
  cpSync(template, root, { recursive: true });
});
after(() => rmSync(temp, { recursive: true, force: true }));

test("work after a release compares with that release", () => {
  write("README.md", "next");
  commit("next");
  assert.equal(baselineTag(root), "@elabs-ai/components-ui@6.4.0");
  assert.deepEqual(filesOf(), {});
});

test("exactly at a release it compares with the published one before, past a skipped version", () => {
  const { since, version } = releaseChanges({ root });
  assert.deepEqual({ since, version }, { since: "6.2.0", version: "6.4.0" });
  assert.deepEqual(filesOf(), {
    "badge.stories.tsx": { all: "modified", new: [], modified: [] },
    "card.stories.tsx": { all: "affected", new: [], modified: [] },
  });
});

test("the next release moves the comparison on by itself", () => {
  release("6.10.0");
  assert.equal(baselineTag(root), "@elabs-ai/components-ui@6.4.0");
  write("README.md", "next");
  commit("next");
  assert.equal(baselineTag(root), "@elabs-ai/components-ui@6.10.0");
});

test("a release merged into a branch is the one that counts", () => {
  git("checkout", "-q", "-b", "feature", "@elabs-ai/components-ui@6.2.0");
  write("README.md", "feature");
  commit("feature");
  assert.equal(baselineTag(root), "@elabs-ai/components-ui@6.2.0");
  git("merge", "-q", "--no-edit", "main");
  assert.equal(baselineTag(root), "@elabs-ai/components-ui@6.4.0");
});

test("uncommitted work right after a release compares with that release", () => {
  write(`${UI}/card/card.tsx`, card.replace("<Badge />", "<p><Badge /></p>"));
  assert.equal(baselineTag(root), "@elabs-ai/components-ui@6.4.0");
  assert.deepEqual(filesOf(), { "card.stories.tsx": { all: "modified", new: [], modified: [] } });
});

test("without tags, without an earlier release or without git there is no answer", () => {
  git("checkout", "-q", "@elabs-ai/components-ui@6.2.0");
  assert.throws(() => releaseChanges({ root }), /no earlier release/);
  for (const version of ["6.2.0", "6.4.0"]) git("tag", "-d", `@elabs-ai/components-ui@${version}`);
  assert.throws(() => releaseChanges({ root }), /no earlier release/);
  assert.throws(() => releaseChanges({ root: temp }), "a folder that is no repository");
});

test("comments, line breaks, tests and generated files do not count", () => {
  write(
    `${UI}/badge/badge.tsx`,
    `/** Words. */\n${badge("two").replace('<b className="p-1">two</b>', '(\n    <b\n      className="p-1"\n    >\n      {/* why */}\n      two\n    </b>\n  )')}`,
  );
  write(`${UI}/badge/badge.test.tsx`, "export const nothing = 1;\n");
  write(`${UI}/badge/list.generated.ts`, "export const list = [1];\n");
  commit("nothing anyone can see");
  assert.deepEqual(filesOf(), {});
});

test("an example marks itself, not its neighbours", () => {
  write(
    `${UI}/badge/badge.stories.tsx`,
    stories(
      "Badge",
      `${two.replace("a: 2", "a: 3")}const extra = 1;\nexport const Third = { extra };\n`,
    ),
  );
  commit("examples");
  assert.deepEqual(filesOf(), {
    "badge.stories.tsx": { all: null, new: ["Third"], modified: ["Second"] },
  });
});

test("a moved file is not new", () => {
  git("mv", `${UI}/card`, `${UI}/tile`);
  commit("move");
  assert.deepEqual(filesOf(), {});
});
