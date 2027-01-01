/**
 * `brand-ui audit --site` (#652): a stored website page from the command line. It is
 * `a2ui validate --profile site-safe`; every page here also goes through the library.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildSync } from "esbuild";

const BIN = fileURLToPath(new URL("../bin/brand-ui.mjs", import.meta.url));

/** The library from its source, not the bundle the CLI ships. */
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../../ai/src/a2ui/core-entry.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  write: false,
});
const { SITE_SAFE_PROFILE, defineSiteProfile, validateA2uiSurface } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const dir = mkdtempSync(join(tmpdir(), "brand-ui-audit-site-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const write = (name, value) => {
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify(value));
  return file;
};
const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8" });

const page = (...children) => ({
  a2ui: "1",
  profile: SITE_SAFE_PROFILE.profile,
  profileVersion: SITE_SAFE_PROFILE.profileVersion,
  title: "Plans",
  root: { type: "Page", props: { lang: "en" }, children },
});
const section = (props, ...children) => ({ type: "Section", props, children });
const link = (to) => ({ type: "SiteLink", props: { label: "More", to } });
const text = (value) => ({
  type: "RichText",
  props: { subset: "site-markdown-1", text: value },
});
const chart = (spec) => ({
  type: "AutoChart",
  props: { spec: { data: [{ team: "A", v: 1 }], x: "team", series: ["v"], ...spec } },
});
const CONTEXT = { pages: [{ id: "home", anchors: ["top"] }], assets: { "ws/logo": {} } };
const contextFile = write("site.json", CONTEXT);

/** Runs `tree` through the command and through the library; the findings must be the same. */
function audit(made, { host } = {}) {
  const tree = JSON.parse(JSON.stringify(made));
  const extra = host ? ["--host-types", write("blocks.json", host)] : [];
  const file = write("page.json", tree);
  const { status, stdout, stderr } = run(
    ...["audit", "--site", file, "--context", contextFile, "--json", ...extra],
  );
  assert.equal(stderr, "");
  const { file: _, ...printed } = JSON.parse(stdout);
  const profile = host ? defineSiteProfile(SITE_SAFE_PROFILE, host) : SITE_SAFE_PROFILE;
  const { spec: __, ...fromLibrary } = validateA2uiSurface(tree, profile.components, {
    context: CONTEXT,
  });
  assert.deepEqual(printed, fromLibrary);
  assert.equal(status, fromLibrary.ok ? 0 : 1);
  return printed;
}

const AT = "root.children[0]";
/** What is refused, where, and the approved way its message names. */
const REFUSED = [
  // The custom-colour routes of #637.
  [
    "Slider.thumbProps",
    { type: "Slider", props: { thumbProps: [{ style: { background: "#ff0000" } }] } },
    `unknown-type@${AT}.type`,
    /allowed here: Alert, AssetFrame, AutoChart, /,
  ],
  [
    "Gauge fills",
    { type: "Gauge", props: { value: 1, activeFill: "#ff00ff" } },
    `unknown-type@${AT}.type`,
    /allowed here: .*AutoChart/,
  ],
  [
    "an open chart spec key",
    chart({ fill: "#00ff00" }),
    `invalid-value@${AT}.props.spec.fill`,
    /choose the look with "spec\.palette" \(categorical, mono, sequential\)$/,
  ],
  [
    "pinned category colours",
    chart({ colorBy: { key: "team", colors: { A: "#ff0000" } } }),
    `invalid-value@${AT}.props.spec.colorBy.colors`,
    /choose the look with "spec\.palette"/,
  ],
  [
    "a series colour",
    chart({ series: [{ key: "v", color: "var(--chart-2)" }] }),
    `invalid-value@${AT}.props.spec.series[0].color`,
    /choose the look with "spec\.palette"/,
  ],
  // Styling a block.
  [
    "a class",
    section({ className: "bg-red-500" }),
    `unknown-prop@${AT}.props.className`,
    /choose the look with "tone" \(default, surface, muted, brand\)$/,
  ],
  [
    "a style beside the props",
    { ...section({}), style: { color: "red" } },
    `invalid-node@${AT}.style`,
    /choose the look with "tone"/,
  ],
  [
    "a colour on a block with one look",
    { type: "Image", props: { ...image().props, color: "#f00" } },
    `unknown-prop@${AT}.props.color`,
    /the theme decides the look/,
  ],
  [
    "a raw colour as a tone",
    section({ tone: "#ff0000" }),
    `invalid-value@${AT}.props.tone`,
    /must be one of "default", "surface"/,
  ],
  // The other rules of the RFC.
  [
    "a block of the general catalog that is not approved",
    section({}, { type: "MetricCard" }),
    `unknown-type@${AT}.children[0].type`,
    /allowed here: .*StatsBand/,
  ],
  [
    "a block that is not approved, in a slot",
    section({ actions: { type: "Button" } }),
    `unknown-type@${AT}.props.actions.type`,
    /allowed here: SiteLink\)$/,
  ],
  ["raw markup", text("<b>x</b>"), `invalid-value@${AT}.props.text`, /write \\< for/],
  ["a heading in text", text("# x"), `invalid-value@${AT}.props.text`, /use a Heading block/],
  [
    "a block in the wrong slot",
    section({ actions: text("x") }),
    `slot-violation@${AT}.props.actions`,
    /accepted: SiteLink/,
  ],
  [
    "a block in the wrong parent",
    { type: "Card", props: { title: "x" } },
    `parent-violation@${AT}`,
    /"Card" sits in: Section, Grid, Stack/,
  ],
  [
    "children where there are none",
    { ...link({ page: "home" }), children: ["Home"] },
    `children-not-allowed@${AT}.children`,
    /in its props \(label, to, variant\)/,
  ],
  [
    "an event",
    { ...section({}), on: { click: { name: "buy" } } },
    `unknown-event@${AT}.on.click`,
    /leave "on" out/,
  ],
  [
    "a script link",
    link({ external: "javascript:alert(1)" }),
    `invalid-value@${AT}.props.to.external`,
    /must be a full https:\/\/ address/,
  ],
  [
    "a link to a page that does not exist",
    link({ page: "nope" }),
    `unknown-page@${AT}.props.to.page`,
    /an id from "pages"/,
  ],
  [
    "a link to an anchor that does not exist",
    link({ page: "home", anchor: "nope" }),
    `unknown-anchor@${AT}.props.to.anchor`,
    /one of its "anchors"/,
  ],
  [
    "an asset that does not exist",
    image({ src: { asset: "ws/nope" } }),
    `unknown-asset@${AT}.props.src.asset`,
    /an id from "assets"/,
  ],
  [
    "an image without its text",
    image({ alt: undefined }),
    `missing-prop@${AT}.props.alt`,
    /requires "alt", unless "decorative" is true/,
  ],
];

function image(props = {}) {
  return {
    type: "Image",
    props: { src: { asset: "ws/logo" }, alt: "Logo", aspectRatio: 1, ...props },
  };
}

for (const [label, node, finding, instead] of REFUSED)
  test(`${label}: refused with its code and path, and what to use instead`, () => {
    const { errors } = audit(page(node));
    assert.deepEqual(
      errors.map((e) => `${e.code}@${e.path}`),
      [finding],
    );
    assert.match(errors[0].message, instead);
  });

test("an unknown block names exactly the blocks that fit in its place", () => {
  const { components } = SITE_SAFE_PROFILE;
  const envelope = page();
  const named = (root, path) => {
    const { errors } = validateA2uiSurface({ ...envelope, root }, components);
    const { message } = errors.find((e) => e.code === "unknown-type" && e.path === `${path}.type`);
    return message.match(/\(allowed here: (.*)\)$/)[1].split(", ");
  };
  const nope = { type: "Nope" };
  assert.deepEqual(named(nope, "root"), ["Page", "SiteFrame"]);
  for (const [type, entry] of Object.entries(components)) {
    if (entry.children)
      assert.deepEqual(
        named({ type, children: [nope] }, "root.children[0]"),
        entry.childTypes,
        type,
      );
    for (const [slot, { accepts }] of Object.entries(entry.slots ?? {}))
      assert.deepEqual(named({ type, props: { [slot]: nope } }, `root.props.${slot}`), accepts);
  }
});

test("a clean page passes; warnings are printed and never fail", () => {
  const clean = audit(page(section({ title: "Plans" }, text("Read on."), image())));
  assert.deepEqual(clean, { ok: true, errors: [], warnings: [], references: "checked" });

  const { title: _, ...untitled } = page(
    { type: "Heading", props: { text: "a", level: 1 } },
    { type: "Heading", props: { text: "b", level: 3 } },
  );
  const { ok, warnings } = audit(untitled);
  assert.equal(ok, true);
  assert.deepEqual(
    warnings.map((w) => w.code),
    ["missing-title", "skipped-heading"],
  );
});

test("a host's own blocks come from a JSON file", () => {
  const host = {
    hostNamespace: "atlas:",
    hostTypes: {
      "atlas:AtlasChart": {
        props: { alt: { type: "text", required: true, maxLength: 500 } },
        parents: ["Page"],
        rendering: "server",
        guidance: { use: "Show a chart the workspace owns.", avoid: ["A chart with inline data"] },
      },
    },
  };
  const own = (props) => page({ type: "atlas:AtlasChart", props });
  assert.equal(audit(own({ alt: "Sales" })).errors[0].code, "unknown-type");
  assert.equal(audit(own({ alt: "Sales" }), { host }).ok, true);
  const codes = (tree, options) => audit(tree, { host: options }).errors.map((e) => e.code);
  assert.deepEqual(codes(own({ style: "x" }), host), ["missing-prop", "unknown-prop"]);
  const narrow = { ...host, allow: ["atlas:AtlasChart"] };
  assert.deepEqual(codes(page(text("x")), narrow), ["unknown-type"]);

  const file = write("page.json", own({ alt: "Sales" }));
  const open = structuredClone(host);
  open.hostTypes["atlas:AtlasChart"].props.style = { type: "string" };
  for (const [options, message] of [
    [open, /blocks\.json: defineSiteProfile: "atlas:AtlasChart\.style"/],
    [{ ...host, allowed: [] }, /takes only "hostNamespace", "hostTypes", "allow"/],
    [[], /takes only/],
  ]) {
    const refused = run("audit", "--site", file, "--host-types", write("blocks.json", options));
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, message);
    assert.equal(refused.stdout, "");
  }
});

test("the alias prints what `a2ui validate` prints, and refuses what it cannot check", () => {
  const file = write("page.json", page({ type: "Slider" }));
  const same = run("a2ui", "validate", file, "--profile", "site-safe");
  for (const args of [
    ["--site", file],
    [`--site=${file}`],
    [file, "--site"],
    ["--site", file, "--profile", "site-safe"],
  ]) {
    const { status, stdout, stderr } = run("audit", ...args);
    assert.deepEqual([status, stdout, stderr], [same.status, same.stdout, same.stderr]);
  }
  for (const [args, message] of [
    [["--site"], /validate needs a <file>/],
    [["--site", "nope.json"], /not found: nope\.json/],
    [["--site", file, contextFile], /takes one file/],
    [["--site", file, "--strict"], /unknown flag "--strict"/],
    [["--site", file, "--profile", "nope"], /unknown profile "nope"/],
    [["--site", file, "--host-types"], /--host-types needs a <file>/],
  ]) {
    const { status, stderr } = run("audit", ...args);
    assert.equal(status, 1, args.join(" "));
    assert.match(stderr, message);
  }
  assert.match(
    run("a2ui", "validate", file, "--host-types", file).stderr,
    /--host-types goes with validate and --profile/,
  );
  // Without the flag, `audit` is the source lint it was.
  assert.match(run("audit", file).stdout, /scanned 1 file/);
});
