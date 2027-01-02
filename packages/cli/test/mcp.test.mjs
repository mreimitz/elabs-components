import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  handleMessage,
  runMcpServer,
  TOOLS,
  SERVER_INFO,
  SUPPORTED_PROTOCOL_VERSIONS,
  MODERN_PROTOCOL_VERSIONS,
} from "../lib/mcp.mjs";
import { findRepoRoot } from "../lib/core.mjs";

// WP-03 #81 — the persistent `brand-ui mcp` server. These exercise the PURE
// protocol handler (no process spawn) plus one end-to-end stdio round-trip.

const here = dirname(fileURLToPath(import.meta.url));
const root = findRepoRoot(here);

function call(method, params, id = 1) {
  return handleMessage({ jsonrpc: "2.0", id, method, params }, { root });
}

test("initialize advertises the brand-ui server + tools capability", () => {
  const res = call("initialize", {});
  assert.equal(res.result.serverInfo.name, "brand-ui");
  assert.equal(res.result.serverInfo.name, SERVER_INFO.name);
  assert.ok(res.result.protocolVersion, "a protocol version is returned");
  assert.ok(res.result.capabilities.tools, "the tools capability is advertised");
});

test("tools/list returns the seven tools, each with an input schema", () => {
  const res = call("tools/list", {});
  const names = res.result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["a2ui", "audit", "chart_for", "docs", "info", "search", "tokens"]);
  for (const t of res.result.tools) {
    assert.ok(t.description, `${t.name} has a description`);
    assert.equal(t.inputSchema.type, "object", `${t.name} has an object input schema`);
  }
  assert.equal(res.result.tools.length, TOOLS.length);
});

test("notifications get no response (null), unknown methods/tools error", () => {
  // A notification (no id) is not answered.
  assert.equal(
    handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, { root }),
    null,
  );
  // Unknown method WITH an id → JSON-RPC method-not-found.
  const m = call("does/not/exist", {});
  assert.equal(m.error.code, -32601);
  // Unknown tool → invalid-params.
  const t = call("tools/call", { name: "nope", arguments: {} });
  assert.equal(t.error.code, -32602);
  // Malformed request.
  assert.equal(handleMessage(null).error.code, -32600);
});

test("tools/call info|search|docs|tokens read real ground truth from the engine", (t) => {
  if (!root) return t.skip("not inside the brand-ui monorepo");
  const info = call("tools/call", { name: "info", arguments: {} });
  assert.match(info.result.content[0].text, /packages \(\d+\)/, "info lists the package count");
  assert.match(
    info.result.content[0].text,
    /^version: \d+\.\d+\.\d+ · .*https:\/\/elabs-ai\.com\/releases\.md$/m,
    "info names its version and where the release notes are",
  );
  // `endpoints:` is hosted-only (RM-100) — local/stdio info never prints it.
  assert.doesNotMatch(info.result.content[0].text, /^endpoints:/m);

  const search = call("tools/call", { name: "search", arguments: { query: "button" } });
  assert.match(search.result.content[0].text, /Button/, "search finds Button");

  const docs = call("tools/call", { name: "docs", arguments: { component: "Button" } });
  const text = docs.result.content[0].text;
  assert.match(text, /# Button/, "docs renders the component heading");
  assert.match(text, /variants/, "docs renders the expanded cva variants");
  // Local/stdio is UNCHANGED by RM-100 — still the public docs site's `/?path=`
  // deep link, never the hosted `/storybook/` route, and no `endpoints:` line
  // (that is hosted-only, added to `info` below).
  assert.match(text, /^story: https:\/\/elabs-ai\.com\/\?path=\/docs\/core-button--docs$/m);

  const tokens = call("tools/call", { name: "tokens", arguments: {} });
  assert.match(tokens.result.content[0].text, /themes \(\d+\)/, "tokens summarizes the themes");
});

test("search with no query is a tool-level error (isError), not a protocol error", () => {
  const res = call("tools/call", { name: "search", arguments: {} });
  assert.ok(res.result.isError, "missing query → isError result, not a JSON-RPC error");
});

test("end-to-end stdio: newline-delimited JSON-RPC round-trips over the transport", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let out = "";
  output.on("data", (c) => (out += c.toString()));

  const done = runMcpServer({ root, input, output });
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`);
  input.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`);
  input.end();
  await done;

  const responses = out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  // Two requests answered; the notification produced NO line.
  assert.equal(responses.length, 2, "exactly two responses (the notification is silent)");
  assert.equal(responses[0].id, 1);
  assert.equal(responses[0].result.serverInfo.name, "brand-ui");
  assert.equal(responses[1].id, 2);
  assert.ok(Array.isArray(responses[1].result.tools), "tools/list returns a tools array");
});

// Fix round 1 (#89 finding 2, flagged by an independent validator): the
// original #89 fix wired whole-screen templates into the CLI's `cmdSearch()`
// but never into `toolSearch()` here, so `mcp__brand-ui__search` — the
// persistent, recommended MCP path (see storybook-mcp.md) — still returned
// "(none)" for `screen-states`/`object-detail-hub` with no Templates section
// at all. Locks that `toolSearch()` now calls the same `matchTemplates()` the
// CLI uses, against the REAL committed manifest.
test("tools/call search reaches whole-screen templates (screen-states, object-detail-hub)", (t) => {
  if (!root) return t.skip("not inside the brand-ui monorepo");
  for (const name of ["screen-states", "object-detail-hub"]) {
    const res = call("tools/call", { name: "search", arguments: { query: name } });
    const text = res.result.content[0].text;
    assert.match(
      text,
      new RegExp(`Templates matching "${name}":`),
      `${name} has a Templates section`,
    );
    assert.match(
      text,
      new RegExp(`templates/${name}\\.tsx`),
      `${name} lists its template file path`,
    );
  }
});

test("a2ui tool: catalog lists types, validate reports problems with isError, example validates", () => {
  const catalog = call("tools/call", { name: "a2ui", arguments: { verb: "catalog" } });
  assert.match(catalog.result.content[0].text, /A2UI catalog v1 — \d+ types/);
  assert.match(catalog.result.content[0].text, /Button\s+ui\s+children, on\.click/);
  const one = call("tools/call", { name: "a2ui", arguments: { verb: "catalog", type: "Button" } });
  assert.match(one.result.content[0].text, /variant\?: "default" \| "secondary"/);
  const unknown = call("tools/call", {
    name: "a2ui",
    arguments: { verb: "catalog", type: "Nope" },
  });
  assert.equal(unknown.result.isError, true);
  const bad = call("tools/call", {
    name: "a2ui",
    arguments: {
      verb: "validate",
      surface: { a2ui: "1", root: { type: "Button", props: { variant: "loud" } } },
    },
  });
  assert.equal(bad.result.isError, true);
  assert.match(bad.result.content[0].text, /root\.props\.variant\s+invalid-value/);
  const example = JSON.parse(
    call("tools/call", { name: "a2ui", arguments: { verb: "example" } }).result.content[0].text,
  );
  const ok = call("tools/call", {
    name: "a2ui",
    arguments: { verb: "validate", surface: example },
  });
  assert.equal(ok.result.isError, false);
  assert.match(ok.result.content[0].text, /valid A2UI surface v1/);
  const schema = JSON.parse(
    call("tools/call", { name: "a2ui", arguments: { verb: "schema" } }).result.content[0].text,
  );
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
});

test("stdio server outside any repo answers from the manifest packed with the CLI", (t) => {
  if (!root) return t.skip("not inside the monorepo — no manifest to pack");
  // The shape `npx @elabs-ai/components-cli mcp` runs: bin/ + lib/ with the
  // manifest beside them, started from an app that is not this monorepo. A
  // private copy, so no other test's bundling step races this one.
  const tmp = mkdtempSync(join(tmpdir(), "brand-ui-mcp-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const cli = join(tmp, "cli");
  for (const d of ["bin", "lib"]) cpSync(join(here, "..", d), join(cli, d), { recursive: true });
  cpSync(join(here, "..", "package.json"), join(cli, "package.json"));
  cpSync(join(root, "brand-ui.manifest.json"), join(cli, "brand-ui.manifest.json"));
  const app = join(tmp, "app");
  mkdirSync(app);
  const input =
    [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "search", arguments: { query: "toast" } },
      },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "docs", arguments: { component: "Button", detail: "brief" } },
      },
    ]
      .map((m) => JSON.stringify(m))
      .join("\n") + "\n";
  const r = spawnSync(process.execPath, [join(cli, "bin/brand-ui.mjs"), "mcp"], {
    cwd: app,
    input,
    encoding: "utf8",
  });
  const replies = new Map(
    r.stdout
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l))
      .map((m) => [m.id, m]),
  );
  const search = replies.get(2).result;
  assert.notEqual(search.isError, true, search.content[0].text);
  assert.match(search.content[0].text, /Toaster/);
  const docs = replies.get(3).result;
  assert.notEqual(docs.isError, true, docs.content[0].text);
  assert.match(docs.content[0].text, /Button/);
});

test("chart_for lists charts first, then copy-own registry blocks in their own section (#572)", (t) => {
  if (!root) return t.skip("not inside the brand-ui monorepo");
  const res = call("tools/call", {
    name: "chart_for",
    arguments: { shape: "monthly retention by cohort" },
  });
  assert.equal(res.result.content.length, 1, "still one text block");
  const text = res.result.content[0].text;
  assert.match(text, /^chart-for "monthly retention by cohort" — 5 candidate\(s\), ranked:/);
  const [charts, blocks] = text.split("copy-own registry blocks (not importable");
  assert.match(charts, /1\. \w+ {2}\(@elabs-ai\/components-charts, score/);
  assert.doesNotMatch(charts, /kpi-movers-01/);
  assert.match(blocks, /npx shadcn@latest add https:\/\/elabs-ai\.com\/r\/<block>\.json/);
  assert.match(blocks, /kpi-movers-01 {2}\(registry block, score/);
});

// RM-258 — every revision the server claims to speak is negotiated here.
for (const version of ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]) {
  test(`initialize negotiates protocol ${version}`, () => {
    const res = call("initialize", { protocolVersion: version });
    assert.equal(res.result.protocolVersion, version);
  });
}

test("the handshake list is exactly the tested one and never offers a modern revision", () => {
  assert.deepEqual(SUPPORTED_PROTOCOL_VERSIONS, [
    "2025-11-25",
    "2025-06-18",
    "2025-03-26",
    "2024-11-05",
  ]);
  assert.deepEqual(MODERN_PROTOCOL_VERSIONS, ["2026-07-28"]);
  const res = call("initialize", { protocolVersion: "2026-07-28" });
  assert.equal(res.result.protocolVersion, "2024-11-05");
});

const envelope = (version = "2026-07-28") => ({
  "io.modelcontextprotocol/protocolVersion": version,
  "io.modelcontextprotocol/clientCapabilities": {},
});
const modern = (method, params = {}) => call(method, { ...params, _meta: envelope() });

test("2026-07-28: server/discover names the revision, capabilities and cache policy", () => {
  const { result } = modern("server/discover");
  assert.deepEqual(result.supportedVersions, ["2026-07-28"]);
  assert.deepEqual(result.capabilities, { tools: {} });
  assert.equal(result.resultType, "complete");
  assert.equal(result.ttlMs, 0);
  assert.equal(result.cacheScope, "private");
  assert.deepEqual(result._meta["io.modelcontextprotocol/serverInfo"], SERVER_INFO);
});

test("2026-07-28: tools/list and tools/call answer without a handshake", () => {
  const list = modern("tools/list").result;
  assert.equal(list.tools.length, TOOLS.length);
  assert.equal(list.resultType, "complete");
  assert.equal(list.ttlMs, 0);

  const out = modern("tools/call", { name: "search", arguments: {} }).result;
  assert.equal(out.resultType, "complete");
  assert.equal(out.isError, true);
  assert.equal(out.ttlMs, undefined, "a tool result is not cacheable");
});

test("2026-07-28: a revision that is not a string is refused, not thrown", () => {
  const odd = call("tools/list", {
    _meta: { "io.modelcontextprotocol/protocolVersion": { toString: 1 } },
  }).error;
  assert.equal(odd.code, -32602);
});

test("2026-07-28: refusals — unknown revision, missing capabilities, removed methods", () => {
  const unknown = call("tools/list", { _meta: envelope("2099-01-01") }).error;
  assert.equal(unknown.code, -32022);
  assert.deepEqual(unknown.data, { supported: ["2026-07-28"], requested: "2099-01-01" });

  const bare = call("tools/list", {
    _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" },
  });
  assert.equal(bare.error.code, -32602);

  assert.equal(modern("initialize").error.code, -32601);
  assert.equal(modern("ping").error.code, -32601);
  assert.equal(modern("tools/call", { name: "nope" }).error.code, -32602);
  // Without the envelope the method does not exist, which tells a probing client
  // to fall back to `initialize`.
  assert.equal(call("server/discover", {}).error.code, -32601);
});
