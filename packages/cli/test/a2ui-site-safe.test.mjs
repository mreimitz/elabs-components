/**
 * The `site-safe` profile (#638): what `buildProfile` refuses to publish, the CLI verbs with
 * `--profile`, and the React-free entry a server imports.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { build as bundle } from "esbuild";

import { validateSurface } from "../lib/a2ui.mjs";
import { loadDefinitionsSnapshot } from "../lib/core.mjs";
import {
  buildProfile,
  profileVersionPath,
  SITE_SAFE_SOURCE_PATH,
} from "../scripts/gen-a2ui-catalog.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const BIN = fileURLToPath(new URL("../bin/brand-ui.mjs", import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
const source = readJson(SITE_SAFE_SOURCE_PATH);
const STAMP = { a2ui: "1", profile: source.profile, profileVersion: source.profileVersion };
const manifest = readJson("brand-ui.manifest.json");
const definitions = loadDefinitionsSnapshot(REPO_ROOT);

/** A `Hero` of the test takes the place of the shipped one, which no other entry then names. */
const withoutHero = Object.fromEntries(
  Object.entries(source.components)
    .filter(([type]) => type !== "Hero")
    .map(([type, entry]) => [
      type,
      { ...entry, parents: entry.parents.filter((parent) => parent !== "Hero") },
    ]),
);

const build = (components) =>
  buildProfile(
    {
      ...source,
      components: { ...("Hero" in components ? withoutHero : source.components), ...components },
    },
    manifest,
    definitions,
  ).components;

/** An entry with nothing missing, on a component of the marketing package. */
const hero = (extra = {}) => ({
  package: "@elabs-ai/components-marketing",
  status: "approved",
  phase: "mvp",
  summary: "The top of a landing page.",
  props: { title: { type: "text", required: true, maxLength: 120 } },
  slots: { media: { accepts: ["AssetFrame"], max: 1 } },
  children: false,
  parents: ["Page"],
  rendering: "server",
  guidance: { use: "Top of a landing page, once.", avoid: ["Two on one page"] },
  ...extra,
});
const frame = (extra = {}) => ({
  AssetFrame: { ...source.components.AssetFrame, parents: ["Page", "Hero"], ...extra },
});

test("every block declares props, slots, children, parents, rendering and guidance", () => {
  for (const [type, entry] of Object.entries(build({}))) {
    assert.equal(typeof entry.props, "object", type);
    assert.equal(typeof entry.slots, "object", type);
    assert.equal(entry.children, Array.isArray(entry.childTypes), type);
    assert.ok(Array.isArray(entry.parents), type);
    assert.match(entry.rendering, /^(server|client)$/, type);
    assert.ok(entry.guidance.use && entry.guidance.avoid.length, type);
    assert.ok(entry.summary, type);
    assert.equal(entry.commonProps, false, type);
    assert.deepEqual(entry.events, {}, type);
  }
});

test("a new entry: listed props only, slots kept apart, children derived from parents", () => {
  const built = build({ Hero: hero(), ...frame() });
  assert.deepEqual(Object.keys(built.Hero.props), ["title"]);
  assert.deepEqual(built.Hero.props.title, { required: true, type: "text", maxLength: 120 });
  assert.deepEqual(built.Hero.slots, { media: { accepts: ["AssetFrame"], max: 1 } });
  assert.deepEqual(built.Page.childTypes, [
    "Alert",
    "AssetFrame",
    "AutoChart",
    "Grid",
    "Heading",
    "Hero",
    "Image",
    "RichText",
    "Section",
    "SiteLink",
    "Stack",
    "Text",
  ]);
});

test("the published site-safe set has no open prop, no way to style and no free link", () => {
  const text = JSON.stringify(build({}));
  assert.doesNotMatch(text, /"type":"(any|node)"(?!,"anyOf")/);
  assert.doesNotMatch(text, /"(className|href|colors|thumbProps|activeFill|inactiveFill)":/);
  assert.doesNotMatch(text, /"deprecated"/);
  // `style` survives only as a closed word list, such as a number format's "currency".
  assert.doesNotMatch(text, /"style":\{(?!"type":"string","enum")/);
});

test("a prop's `refersTo` reaches the built profile, nested too", () => {
  const asset = { type: "string", pattern: "^ws/", refersTo: "asset" };
  const src = { type: "object", properties: { asset } };
  const built = build({ Hero: hero({ slots: {}, props: { src } }) });
  assert.deepEqual(built.Hero.props.src.properties.asset, asset);
});

test("a `binding` adds its prop and takes over a required data prop (#651)", () => {
  const rows = {
    type: "array",
    required: true,
    items: { type: "array", items: { type: "number" } },
  };
  const bound = (binding) => build({ Hero: hero({ slots: {}, props: { rows }, binding }) }).Hero;
  const built = bound({ rows: "rows" });
  assert.deepEqual(built.binding, { rows: "rows", required: ["rows"] });
  assert.equal(built.props.rows.required, undefined);
  assert.deepEqual(built.props.binding.requiredProperties, ["table", "columns"]);
  assert.throws(() => bound({ rows: "row" }), /"Hero\.binding" names "row", which is no list/);
  assert.deepEqual(build({}).AutoChart.binding, { rows: "spec.data" });
});

test("a link target has one schema, wherever a block names it (#639)", () => {
  const to = { type: "object", shape: "LinkTarget" };
  const items = { type: "array", maxItems: 9, items: { type: "text", maxLength: 9 } };
  const built = build({ Hero: hero({ slots: {}, props: { to, items } }) });
  const { required, ...target } = built.SiteLink.props.to;
  assert.equal(required, true);
  assert.deepEqual(built.Hero.props.to, target);
  assert.deepEqual(
    target.anyOf.map((alt) => Object.keys(alt.properties).join()),
    ["page,anchor", "asset", "external", "mailto"],
  );
  assert.equal(built.SiteLink.props.label.type, "text");
  assert.ok(built.SiteLink.props.label.pattern);
});

test("a shape works at any depth, and a list of links has one schema (#640)", () => {
  const { required: _, ...target } = build({}).SiteLink.props.to;
  const { SiteHeader, SiteFooter } = build({});
  const entry = SiteFooter.props.legal.items;
  assert.deepEqual(Object.keys(entry.properties), ["label", "to"]);
  assert.deepEqual(entry.requiredProperties, ["label", "to"]);
  assert.deepEqual(entry.properties.to, target);
  assert.deepEqual(SiteHeader.props.actions.items, entry);
  assert.deepEqual(SiteHeader.props.items.items.anyOf[0], entry);
  assert.deepEqual(SiteHeader.props.items.items.anyOf[1].properties.items.items, entry);
  assert.deepEqual(SiteFooter.props.columns.items.properties.links.items, entry);
  const rows = { type: "array", maxItems: 9, items: { shape: "Nope" } };
  assert.throws(
    () => build({ Hero: hero({ slots: {}, props: { rows } }) }),
    /"Hero\.rows\[\]" names unknown shape "Nope"/,
  );
});

test("images, rich text and a condition come out of one place (#642)", () => {
  const { Image, RichText } = build({});
  assert.deepEqual(Object.keys(Image.props.src.properties), ["asset"]);
  assert.equal(Image.props.alt.requiredUnless, "decorative");
  assert.ok(!Image.props.alt.required);
  assert.equal(RichText.props.text.format, "site-markdown-1");
  assert.ok(RichText.props.text.pattern && RichText.props.text.maxLength);
  const alt = { type: "text", maxLength: 9, requiredUnless: "title" };
  assert.throws(
    () => build({ Hero: hero({ slots: {}, props: { title: hero().props.title, alt } }) }),
    /Hero.*names no boolean prop: "title"/s,
  );
});

test("limits reach every entry, and ranges every number of a nested prop", () => {
  const built = build({});
  for (const [type, entry] of Object.entries(built)) assert.equal(entry.idMaxLength, 128, type);
  assert.equal(built.Page.titleMaxLength, 200);
  assert.equal(built.AssetFrame.titleMaxLength, undefined);
  const numbers = JSON.stringify(built.AutoChart.props.plotHeight).match(/"type":"number"[^}]*/g);
  for (const number of numbers.filter((n) => !n.includes("anyOf")))
    assert.match(number, /"minimum":(40|0\.1),"maximum":(4000|10)$/);
  assert.throws(
    () => buildProfile({ ...source, limits: { id: 128 } }, manifest, definitions),
    /"limits\.title" must be a whole number above 0/,
  );
});

test("the stamp a tree needs sits on the root type; the source version must be full semver", () => {
  const { profile, profileVersion } = source;
  const built = build({});
  assert.deepEqual(built.Page.stamp, { profile, profileVersion });
  assert.equal(built.AssetFrame.stamp, undefined);
  for (const version of ["1.0", "v1.0.0", "01.0.0", undefined])
    assert.throws(
      () => buildProfile({ ...source, profileVersion: version }, manifest, definitions),
      /"profileVersion" must be MAJOR\.MINOR\.PATCH/,
    );
});

test("the CLI judges an envelope as the library does", () => {
  // The library and both published schemas run these in `site-safe.test.tsx`.
  const { ENVELOPES } = readJson("packages/ai/src/a2ui/surface-envelopes.fixtures.json");
  const problems = (tree, profile) =>
    validateSurface(tree, profile).errors.map((e) => `${e.code}@${e.path}`);
  for (const { name, envelope, siteSafe, general } of ENVELOPES) {
    assert.deepEqual(
      problems({ ...envelope, root: { type: "Page" } }, "site-safe"),
      siteSafe,
      name,
    );
    assert.deepEqual(problems({ ...envelope, root: { type: "Stack" } }), general, name);
  }
});

test("an entry that leaves something open or contradictory stops the build", () => {
  const refused = [
    [{ parents: undefined }, /"Hero" needs "parents"/],
    [{ rendering: undefined }, /"Hero" needs "rendering"/],
    [{ guidance: { use: "x", avoid: [] } }, /"Hero" needs "guidance"/],
    [{ children: undefined }, /"Hero" needs "children"/],
    [{ props: { title: { type: "text" } } }, /"Hero\.title" is text without a "maxLength"/],
    [{ status: "planned" }, /"Hero" needs "status": "approved" or "deprecated"/],
    [{ status: "deprecated" }, /needs "replacedBy": an approved entry/],
    [{ status: "deprecated", replacedBy: "Nope" }, /needs "replacedBy": an approved entry/],
    [{ replacedBy: "AssetFrame" }, /"Hero" has "replacedBy" but is not deprecated/],
    [{ omit: ["animate"] }, /"Hero" has unknown key "omit"/],
    [{ props: { title: {} } }, /"Hero\.title" is open \(node\)/],
    [{ props: { list: { type: "array" } } }, /"Hero\.list" is an array without an item schema/],
    [{ props: { box: { type: "object" } } }, /"Hero\.box" is an object without a list of keys/],
    [{ props: { className: { type: "string" } } }, /may not list "className"/],
    [{ props: { href: { type: "string" } } }, /"Hero\.href" is a link that takes free text/],
    [
      {
        props: {
          tiles: {
            type: "array",
            items: { type: "object", properties: { fill: { type: "text" } } },
          },
        },
      },
      /"Hero\.tiles\[\]\.fill" is named like paint/,
    ],
    [{ props: { inkColor: { type: "string" } } }, /"Hero\.inkColor" is named like paint/],
    [
      { props: { box: { type: "object", properties: { style: { type: "string" } } } } },
      /"Hero\.box\.style" may not be in a stored tree/,
    ],
    [{ props: { title: { type: "text", without: ["nope"] } } }, /has no field "nope"/],
    [{ slots: { media: { accepts: [] } } }, /"Hero\.media" needs a non-empty "accepts"/],
    [{ slots: { media: { accepts: ["Nope"] } } }, /slot for "Nope", which has no entry/],
    [{ slots: { media: { accepts: ["AutoChart"] } } }, /which does not list it in "parents"/],
    [{ slots: { ruled: { accepts: ["text"] } } }, /the component takes no nodes there/],
    [{ slots: { title: { accepts: ["text"] } } }, /"Hero\.title" is both a prop and a slot/],
    [{ parents: ["Nope"] }, /names the parent "Nope", which has no entry/],
    [{ parents: ["AutoChart"] }, /which takes no children and has no slot for it/],
    [
      { props: { ratio: { type: "number", ranges: { size: [1, 2] } } } },
      /"Hero\.ratio" has a range for "size", which is no number/,
    ],
    [{ page: true }, /"Hero" has "page", which is true on a root/],
    [{ headings: [] }, /"Hero\.headings" needs a list/],
    [{ headings: [{ from: "nope", level: 1 }] }, /"Hero\.headings" names no text prop: "nope"/],
    [{ children: true }, /takes children, but no entry names it as a parent/],
    [
      { props: { to: { type: "string", pattern: "^x$", refersTo: "pages" } } },
      /"Hero\.to" has an unknown "refersTo" — use page, anchor, asset/,
    ],
    [
      { props: { to: { type: "string", refersTo: "page" } } },
      /"Hero\.to" has a "refersTo", so it needs "type": "string" and a "pattern"/,
    ],
  ];
  for (const [extra, message] of refused)
    assert.throws(
      () => build({ Hero: hero({ slots: {}, ...extra }) }),
      message,
      JSON.stringify(extra),
    );
});

test("a host's own type is refused for the same reasons as a shipped block (#657)", async () => {
  const core = await loadCore();
  const text = { type: "text", maxLength: 9 };
  const { guidance, rendering, parents } = hero();
  const reason = (run) => {
    try {
      run();
    } catch (error) {
      return error.message.replace(/^.*?"(atlas:)?Hero/, '"Hero');
    }
    return undefined;
  };
  const host = (extra) =>
    core.defineSiteProfile(core.SITE_SAFE_PROFILE, {
      hostNamespace: "atlas:",
      hostTypes: { "atlas:Hero": { guidance, rendering, parents, ...extra } },
    });
  for (const extra of [
    { rendering: undefined },
    { parents: undefined },
    { parents: ["Nope"] },
    { parents: ["AutoChart"] },
    { guidance: { use: "x", avoid: [] } },
    { props: { p: { type: "any" } } },
    { props: { p: { type: "array" } } },
    { props: { p: { type: "object" } } },
    { props: { p: { type: "object", additionalProperties: text } } },
    { props: { p: { type: "text" } } },
    { props: { p: { type: "string", pattern: ".*" } } },
    { props: { p: { type: "array", items: { type: "object", properties: { fill: text } } } } },
    { props: { p: { type: "object", properties: { className: text } } } },
    { props: { href: text } },
    { props: { inkColor: text } },
    { props: { children: text } },
    { props: { p: { type: "string", enum: ["#ff0000"] } } },
    { slots: { media: { accepts: ["AutoChart"] } } },
    { slots: { media: { accepts: ["text"] } } },
    { headings: {} },
    { headings: [{ from: "title", level: 2 }] },
    { headings: [{ from: "title", level: 7 }], props: { title: text } },
    { headings: [{ from: "title", level: "title" }], props: { title: text } },
    { headings: [{ from: "title", level: 2, tag: "h2" }], props: { title: text } },
  ]) {
    const shipped = reason(() => build({ Hero: hero({ slots: {}, props: {}, ...extra }) }));
    assert.ok(shipped, JSON.stringify(extra));
    assert.equal(
      reason(() => host(extra)),
      shipped,
      JSON.stringify(extra),
    );
  }
  assert.equal(host({ props: { p: text } }).components["atlas:Hero"].props.p.maxLength, 9);
  assert.throws(
    () => build({ "atlas:Hero": hero() }),
    /a colon is reserved for a host's own types/,
  );
});

test("brand-ui a2ui --profile site-safe: schema, catalog and validate", () => {
  const run = (...args) =>
    spawnSync(process.execPath, [BIN, "a2ui", ...args], { encoding: "utf8" });
  const schema = run("schema", "--profile", "site-safe");
  assert.equal(schema.status, 0, schema.stderr);
  const printed = JSON.parse(schema.stdout);
  assert.equal(printed.$schema, "https://json-schema.org/draft/2020-12/schema");
  const { exports, publishConfig, files } = readJson("packages/ai/package.json");
  const shipped = exports["./a2ui/site-safe.schema.json"];
  assert.equal(publishConfig.exports["./a2ui/site-safe.schema.json"], shipped);
  assert.ok(files.includes("schemas"));
  assert.deepEqual(readJson(join("packages/ai", shipped)), printed);

  const list = run("catalog", "--profile=site-safe").stdout;
  assert.ok(list.includes(`site-safe profile ${source.profileVersion} `), list);
  assert.match(list, /SiteLink +ai +/);
  const one = run("catalog", "AssetFrame", "--profile", "site-safe").stdout;
  assert.match(one, /source\?: slot for text · at most 1/);
  assert.match(one, /sits in: Page, Section, Grid, Stack, Card/);
  assert.match(one, /rule: Put one asset in a frame/);
  assert.match(one, /example: \{"type":"AssetFrame"/);
  assert.doesNotMatch(one, /also: id/);
  assert.equal(run("catalog", "Slider", "--profile", "site-safe").status, 1);
  assert.match(run("schema", "--profile", "nope").stderr, /unknown profile "nope"/);
  assert.equal(run("schema", "--profile").status, 1);
  // A mistyped flag must not answer for the general catalog instead.
  for (const flag of ["--profil", "--profiles=site-safe", "-profile", "--strict", "--out=x"])
    for (const verb of ["validate", "schema", "catalog", "example"]) {
      const { status, stdout, stderr } = run(verb, flag, "site-safe");
      assert.equal(status, 1, `${verb} ${flag}`);
      assert.equal(stdout, "");
      assert.match(stderr, /unknown flag "/);
    }

  const dir = mkdtempSync(join(tmpdir(), "brand-ui-site-safe-"));
  try {
    const file = join(dir, "page.json");
    const validate = (root, ...args) => {
      writeFileSync(file, JSON.stringify({ ...STAMP, root }));
      return run("validate", file, "--json", ...args);
    };
    const card = { type: "Card", children: ["Fine in the general catalog"] };
    assert.equal(validate(card).status, 0);
    assert.equal(validate(card, "--profile", "site-safe").status, 1);
    assert.equal(validate({ type: "Page" }, "--profile", "site-safe").status, 0);
    writeFileSync(file, JSON.stringify({ a2ui: "1", root: { type: "Page" } }));
    const unstamped = run("validate", file, "--profile", "site-safe");
    assert.equal(unstamped.status, 1);
    assert.match(unstamped.stdout, /profileVersion +missing-stamp +"profileVersion" is required/);

    // --context: the site's pages and assets (#658).
    const site = join(dir, "site.json");
    const withContext = (context, ...args) => {
      writeFileSync(site, JSON.stringify(context));
      return run("validate", file, "--context", site, ...args);
    };
    const profile = ["--profile", "site-safe"];
    const context = { pages: [{ id: "home", anchors: [] }], assets: {} };
    const status = (result) => JSON.parse(result.stdout).references;
    assert.equal(status(validate({ type: "Stack" })), undefined);
    assert.equal(status(validate({ type: "Page" }, ...profile)), "not-run");
    assert.equal(status(withContext(context, ...profile, "--json")), "checked");
    assert.match(run("validate", file, ...profile).stdout, /were not checked: pass --context/);
    assert.doesNotMatch(withContext(context, ...profile).stdout, /not checked/);
    for (const [bad, message] of [
      [{ assets: {} }, /needs "pages"/],
      [{ pages: [{ id: "home" }], assets: {} }, /needs "pages"/],
      [{ pages: [] }, /needs "assets"/],
      [{ ...context, tables: [] }, /needs "tables"/],
      [{ ...context, tables: { "ws/plans": { views: "public" } } }, /needs "tables"/],
    ]) {
      const result = withContext(bad, ...profile);
      assert.equal(result.status, 1);
      assert.match(result.stderr, message);
    }
    assert.match(withContext(context).stderr, /--context goes with validate and --profile/);
    assert.match(run("validate", file, ...profile, "--context").stderr, /needs a <file>/);
    assert.match(run("validate", file, ...profile, "--context=nope.json").stderr, /not found/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("brand-ui a2ui validate prints what a page lacks, and still accepts it (#645)", () => {
  const { profileVersion } = readJson("packages/ai/src/a2ui/profiles/site-safe.source.json");
  const section = (title) => ({ type: "Section", props: { title } });
  const dir = mkdtempSync(join(tmpdir(), "a2ui-"));
  const file = join(dir, "page.json");
  const run = (page) => {
    writeFileSync(file, JSON.stringify(page));
    const args = [BIN, "a2ui", "validate", file, "--profile", "site-safe", "--json"];
    return spawnSync(process.execPath, args, { encoding: "utf8" });
  };
  const page = { a2ui: "1", profile: "site-safe", profileVersion, root: { type: "Page" } };
  const bare = run(page);
  assert.equal(bare.status, 0, bare.stdout + bare.stderr);
  assert.deepEqual(
    JSON.parse(bare.stdout).warnings.map((w) => `${w.code}@${w.path}`),
    ["missing-title@title", "missing-lang@root.props.lang"],
  );
  const whole = run({
    ...page,
    title: "Plans",
    root: { type: "Page", props: { lang: "en" }, children: [section("a"), section("b")] },
  });
  assert.deepEqual(JSON.parse(whole.stdout).warnings ?? [], []);
  rmSync(dir, { recursive: true });
});

test("a deprecated entry keeps its rules and names its replacement", () => {
  const old = { status: "deprecated", replacedBy: "AssetFrame", slots: {} };
  const { Hero, Page } = build({ Hero: hero(old) });
  assert.equal(Hero.status, "deprecated");
  assert.equal(Hero.replacedBy, "AssetFrame");
  assert.ok(Page.childTypes.includes("Hero"));
});

test("brand-ui a2ui diff: two profiles, exit 1 when a stored tree can break", () => {
  const run = (...args) =>
    spawnSync(process.execPath, [BIN, "a2ui", "diff", ...args], { encoding: "utf8" });
  // The file `pnpm gen` keeps of the current version is the profile in the CLI.
  const kept = join(REPO_ROOT, profileVersionPath(source));
  const equal = run(kept, "site-safe");
  assert.equal(equal.status, 0, equal.stderr);
  const { profileVersion } = source;
  assert.equal(equal.stdout, `site-safe ${profileVersion} → ${profileVersion}: no changes\n`);
  const [major, minor] = profileVersion.split(".").map(Number);
  const nextMinor = `${major}.${minor + 1}.0`;

  // The file of an earlier version stays as it was; 1.1.0 added the optional `id` of an annotation.
  const earlier = profileVersionPath({ ...source, profileVersion: "1.0.1" });
  const since = run(join(REPO_ROOT, earlier), "site-safe");
  assert.equal(since.status, 0, since.stdout);
  assert.match(since.stdout, /AutoChart\.spec\.annotations\[\]\.id +prop-added/);
  assert.match(since.stdout, /needs a minor version$/m);

  const dir = mkdtempSync(join(tmpdir(), "brand-ui-diff-"));
  try {
    const file = join(dir, "next.json");
    const write = (version, edit) => {
      const next = structuredClone(readJson(profileVersionPath(source)));
      next.profileVersion = version;
      next.components.Page.stamp.profileVersion = version;
      edit(next.components);
      writeFileSync(file, JSON.stringify(next));
    };
    write(nextMinor, (c) => {
      delete c.AssetFrame.props.asOf;
      c.AssetFrame.props.credit = { type: "text", maxLength: 80 };
    });
    const broken = run(kept, file);
    assert.equal(broken.status, 1);
    const head = `site-safe ${profileVersion} → ${nextMinor}: 2 changes, 1 breaking`;
    assert.ok(broken.stdout.includes(head), broken.stdout);
    assert.match(broken.stdout, /AssetFrame\.asOf +prop-removed +no longer accepted/);
    const step = `needs a major version, but ${nextMinor} is only a minor`;
    assert.ok(broken.stdout.includes(step), broken.stdout);

    const json = run("site-safe", file, "--json");
    assert.equal(json.status, 1);
    const diff = JSON.parse(json.stdout);
    assert.deepEqual(
      diff.changes.map((c) => [c.kind, c.type, c.prop, c.breaking]),
      [
        ["prop-removed", "AssetFrame", "asOf", true],
        ["prop-added", "AssetFrame", "credit", false],
      ],
    );
    assert.equal(diff.requiredStep, "major");
    assert.equal(diff.versionOk, false);

    write(nextMinor, (c) => (c.AssetFrame.props.caption.maxLength = 200));
    const wider = run(kept, file);
    assert.equal(wider.status, 0, wider.stdout);
    assert.match(wider.stdout, /needs a minor version$/m);

    for (const [args, message] of [
      [[kept], /diff needs <from> and <to>/],
      [[kept, "nope.json"], /not found: nope\.json/],
      [[kept, join(REPO_ROOT, "package.json")], /is no profile/],
      [[kept, file, "--profile", "site-safe"], /diff has no --profile/],
    ]) {
      const { status, stdout, stderr } = run(...args);
      assert.equal(status, 1);
      assert.equal(stdout, "");
      assert.match(stderr, message);
    }
    writeFileSync(file, JSON.stringify({ ...STAMP, components: { Page: {} } }));
    assert.match(run(kept, file).stderr, /has no "props" or "events" on "Page"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** The React-free entry, bundled as a server would load it. */
async function loadCore() {
  const { exports } = readJson("packages/ai/package.json");
  const entry = join("packages/ai", exports["./a2ui/core"].default);
  const result = await bundle({
    entryPoints: [entry],
    absWorkingDir: REPO_ROOT,
    bundle: true,
    packages: "external",
    format: "esm",
    write: false,
    metafile: true,
  });
  const imports = Object.values(result.metafile.inputs).flatMap((input) => input.imports);
  assert.deepEqual(
    imports.filter((i) => i.external).map((i) => i.path),
    [],
  );
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

test("@elabs-ai/components-ai/a2ui/core runs in Node with nothing installed beside it", async () => {
  const core = await loadCore();
  const { components } = core.SITE_SAFE_PROFILE;
  const check = (root) => core.validateA2uiSurface({ ...STAMP, root }, components);
  assert.equal(check({ type: "Page" }).ok, true);
  assert.equal(check({ type: "Page", props: { className: "x" } }).ok, false);
});
