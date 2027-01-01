// The version Storybook shows beside its brand (apps/docs/.storybook/version-label.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { hasUnreleasedChanges, versionLabel } from "../apps/docs/.storybook/version-label.mjs";

test("a released Storybook calls its version the latest", () => {
  assert.equal(hasUnreleasedChanges(["README.md", "config.json"]), false);
  assert.deepEqual(versionLabel("6.4.0", false), {
    text: "Latest v6.4.0",
    name: "Latest v6.4.0",
  });
});

test("a Storybook with unreleased changes says so and never claims to be the latest", () => {
  assert.equal(hasUnreleasedChanges(["README.md", "config.json", "new-thing.md"]), true);
  const { text, name } = versionLabel("6.4.0", true);
  assert.equal(text, "v6.4.0 + unreleased");
  assert.ok(name.startsWith(text), "the spoken name contains the visible text");
  assert.doesNotMatch(name, /latest/i);
});
