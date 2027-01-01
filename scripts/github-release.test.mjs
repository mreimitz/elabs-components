import assert from "node:assert/strict";
import { test } from "node:test";
import { entryFor, publishEntry } from "./github-release.mjs";

const release = {
  version: "6.5.0",
  title: "Whole `sites`",
  summary: "Two sentences. For <everyone>.",
  todo: ["Set `x`."],
  includes: ["6.4.1"],
  notes: [
    { kind: "new", lead: "New `<Site>` for @someone." },
    { kind: "fixed", lead: "A fix." },
  ],
};

test("the entry holds the title, the summary, what to do, and the changes by kind", () => {
  const { title, body } = entryFor("6.5.0", [release]);
  assert.equal(title, "6.5.0: Whole sites");
  assert.equal(
    body,
    `Two sentences. For &lt;everyone>.

Includes 6.4.1, which was never published.

## What to do when you upgrade

- Set \`x\`.

## New

- New \`<Site>\` for \`@someone\`.

## Fixed

- A fix.

[The full notes, with details](https://elabs-ai.com/releases#v6.5.0)
`,
  );
});

test("without words, or without any notes, there is still an entry", () => {
  const bare = { ...release, title: null, summary: null, todo: [], includes: [] };
  const { title, body } = entryFor("6.5.0", [bare]);
  assert.equal(title, "Version 6.5.0");
  assert.ok(body.startsWith("## New\n"));
  assert.equal(entryFor("7.0.0", [release]).title, "Version 7.0.0");
});

test("an entry that exists is left alone; a missing one is created once, on the existing tag", () => {
  const run = (exists) => {
    const calls = [];
    const gh = (args, input) => {
      calls.push({ args, input });
      return { status: args[1] === "view" && !exists ? 1 : 0 };
    };
    return [publishEntry("6.5.0", { title: "T", body: "B" }, gh), calls];
  };
  assert.deepEqual([run(true)[0], run(true)[1].length], ["exists", 1]);
  const [result, calls] = run(false);
  assert.equal(result, "created");
  assert.deepEqual(calls[1].args.slice(0, 4), [
    "release",
    "create",
    "@elabs-ai/components-cli@6.5.0",
    "--verify-tag",
  ]);
  assert.equal(calls[1].input, "B");
});

test("a refusal by GitHub is reported, not swallowed", () => {
  const gh = () => ({ status: 1, stderr: "HTTP 403" });
  assert.throws(() => publishEntry("6.5.0", { title: "T", body: "B" }, gh), /HTTP 403/);
});
