/**
 * The manifest's `sites` section (#646), and the file a server reads it from. What is in it is
 * checked against the validator and the schema in `packages/ai/src/a2ui/sites.test.ts`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { loadSites } from "../lib/core.mjs";
import { SITES_PATH } from "../scripts/gen-a2ui-catalog.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));

test("the manifest, the published file and the profile source hold the same section", () => {
  const { sites } = readJson("brand-ui.manifest.json");
  assert.deepEqual(sites, loadSites(REPO_ROOT));
  assert.deepEqual(readJson(SITES_PATH), sites);
});

test("a repository without the profile has no section", () => {
  assert.equal(loadSites(tmpdir()), undefined);
});

test("an installed package serves names and guidance first, then the schema of one block", () => {
  const { name, version, files, type, publishConfig } = readJson("packages/ai/package.json");
  const app = mkdtempSync(join(tmpdir(), "brand-ui-sites-"));
  try {
    // What npm unpacks: the published `exports`, and only what `files` names.
    const installed = join(app, "node_modules", name);
    mkdirSync(installed, { recursive: true });
    const { exports } = publishConfig;
    writeFileSync(
      join(installed, "package.json"),
      JSON.stringify({ name, version, type, exports }),
    );
    assert.ok(files.includes("schemas"));
    symlinkSync(join(REPO_ROOT, "packages/ai/schemas"), join(installed, "schemas"));
    writeFileSync(
      join(app, "server.mjs"),
      `import sites from "${name}/a2ui/sites.json" with { type: "json" };
       const { default: schema } = await import(sites.schema, { with: { type: "json" } });
       const at = (pointer) => pointer.slice(2).split("/").reduce((o, key) => o[key], schema);
       console.log(JSON.stringify(Object.entries(sites.blocks).map(([type, block]) => [
         type, Boolean(block.guidance.use), at(block.schema).properties.type.const,
       ])));`,
    );
    const { status, stdout, stderr } = spawnSync(process.execPath, ["server.mjs"], {
      cwd: app,
      encoding: "utf8",
    });
    assert.equal(status, 0, stderr);
    const { blocks } = readJson("brand-ui.manifest.json").sites;
    assert.deepEqual(
      JSON.parse(stdout),
      Object.keys(blocks).map((block) => [block, true, block]),
    );
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});
