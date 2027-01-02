import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { createMcpHttpHandler } from "../lib/mcp-http.mjs";
import { handleMessage } from "../lib/mcp.mjs";
import { findRepoRoot, loadManifest } from "../lib/core.mjs";

// The hosted brand-ui MCP (Streamable HTTP, stateless). The server gets an
// INJECTED manifest and no repo root — exactly how the Vercel function runs it.

const here = dirname(fileURLToPath(import.meta.url));
const root = findRepoRoot(here);
const manifest = root ? loadManifest(root) : null;
const handler = createMcpHttpHandler({ manifest });

const post = (body) =>
  handler(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const rpc = (method, params = {}, id = 1) => ({ jsonrpc: "2.0", id, method, params });

test("initialize negotiates a supported protocol version and falls back otherwise", async () => {
  const res = await post(rpc("initialize", { protocolVersion: "2025-06-18" }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  const body = await res.json();
  assert.equal(body.result.protocolVersion, "2025-06-18");
  assert.equal(body.result.serverInfo.name, "brand-ui");

  const old = await (await post(rpc("initialize", { protocolVersion: "1999-01-01" }))).json();
  assert.equal(old.result.protocolVersion, "2024-11-05");
});

test("hosted tools/list leaves out audit, which needs the caller's disk", async () => {
  const body = await (await post(rpc("tools/list"))).json();
  const names = body.result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["a2ui", "chart_for", "docs", "info", "search", "tokens"]);
});

test("hosted audit call is a tool-level error that points at the local server", async () => {
  const body = await (
    await post(rpc("tools/call", { name: "audit", arguments: { path: "." } }))
  ).json();
  assert.ok(body.result.isError);
  assert.match(body.result.content[0].text, /npx @elabs-ai\/components-cli mcp/);
});

test("hosted lookups answer from the injected manifest without a repo root", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const search = await (
    await post(rpc("tools/call", { name: "search", arguments: { query: "button" } }))
  ).json();
  assert.match(search.result.content[0].text, /Button/);

  const docs = await (
    await post(rpc("tools/call", { name: "docs", arguments: { component: "Button" } }))
  ).json();
  assert.match(docs.result.content[0].text, /# Button/);

  const info = await (await post(rpc("tools/call", { name: "info" }))).json();
  assert.match(info.result.content[0].text, /packages \(\d+\)/);
  assert.match(info.result.content[0].text, /hosted server/);
});

test("notifications get 202 with no body; batches get an array of the answers", async () => {
  const note = await post({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(note.status, 202);
  assert.equal(await note.text(), "");

  const batch = await (
    await post([
      rpc("ping", {}, 1),
      { jsonrpc: "2.0", method: "notifications/initialized" },
      rpc("tools/list", {}, 2),
    ])
  ).json();
  assert.deepEqual(
    batch.map((r) => r.id),
    [1, 2],
  );
});

test("bad JSON is a 400 parse error; GET is 405; OPTIONS is a CORS preflight", async () => {
  const bad = await post("{not json");
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, -32700);

  const get = await handler(new Request("http://localhost/mcp"));
  assert.equal(get.status, 405);
  assert.match(get.headers.get("allow"), /POST/);

  const pre = await handler(new Request("http://localhost/mcp", { method: "OPTIONS" }));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
});

test("local (non-hosted) mode still lists audit", () => {
  const res = handleMessage(rpc("tools/list"), { root });
  assert.ok(res.result.tools.some((t) => t.name === "audit"));
});

// ── What a REMOTE agent gets back (2026-09-17 review §4.2) ───────────────────
// The hosted server used to answer with repo-relative paths a caller on
// elabs-ai.com cannot open, a `docs` entry with no usage, and an `info` that
// never named the route. These pin the three fixes.

test("hosted search returns release-pinned raw URLs, not repo paths", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const body = await (
    await post(rpc("tools/call", { name: "search", arguments: { query: "dashboard" } }))
  ).json();
  const text = body.result.content[0].text;
  const raw = "https://raw.githubusercontent.com/mreimitz/elabs-components/";
  assert.match(
    text,
    new RegExp(`${raw}@elabs-ai/components-cli@[0-9.]+/docs/playbooks/dashboard\\.md`),
  );
  assert.match(text, /template https:\/\/raw\.githubusercontent\.com\/\S+\.tsx/);
  // No bare repo path survives in a hosted answer.
  assert.doesNotMatch(text, /^ {4}docs\/playbooks\//m);
  assert.doesNotMatch(text, /^ {4}templates\//m);
});

test("hosted docs prints the import line and the /?path= story URL (the default, Storybook-host shape)", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const body = await (
    await post(rpc("tools/call", { name: "docs", arguments: { component: "Button" } }))
  ).json();
  const text = body.result.content[0].text;
  assert.match(text, /^import: import \{ Button \} from "@elabs-ai\/components-ui";$/m);
  // The default (no `siteRoutes`) handler is what apps/docs/api/mcp.mjs runs, on the
  // Storybook host — answered directly at `/?path=`, not a `/storybook/` route that host
  // does not have. The website's own /mcp passes `siteRoutes: true` (test below).
  assert.match(text, /^story: https:\/\/elabs-ai\.com\/\?path=\/docs\/core-button--docs$/m);
});

// Was written against `DashboardSheet` on `@elabs-ai/components-charts/dashboard`;
// retargeted at `Form` on 2026-09-22 when the dashboard pack was parked
// (parked/README.md). The story-link half of the original assertion moved with it:
// no surviving subpath component carries a story, and the next test already locks
// the `/?path=` link shape for a component hit.
test("hosted docs uses the SUBPATH a component is actually exported from", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const body = await (
    await post(rpc("tools/call", { name: "docs", arguments: { component: "Form" } }))
  ).json();
  const text = body.result.content[0].text;
  assert.match(text, /^import: import \{ Form \} from "@elabs-ai\/components-ui\/form";$/m);
});

test("hosted search hands back a /?path= story link for a component hit (default)", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const body = await (
    await post(rpc("tools/call", { name: "search", arguments: { query: "button" } }))
  ).json();
  const text = body.result.content[0].text;
  assert.match(text, /^ {2}Button {2}\(@elabs-ai\/components-ui · component\)$/m);
  assert.match(text, /^ {4}story: https:\/\/elabs-ai\.com\/\?path=\/docs\/core-button--docs$/m);
});

test("info hands a fresh session the whole routine and the four DEFAULT hosted endpoints", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const body = await (await post(rpc("tools/call", { name: "info" }))).json();
  const text = body.result.content[0].text;
  assert.match(text, /the routine:/);
  for (const step of ["info", "search", "docs", "build", "audit"])
    assert.match(text, new RegExp(`^ {2}\\d\\. ${step}`, "m"), `routine names ${step}`);
  // Without `siteRoutes` the reported storybook endpoint is the bare origin (the shape a
  // Storybook host serves) and the registry is the authored `homepage` rather than a route
  // this server claims for itself.
  assert.match(
    text,
    /^endpoints: mcp https:\/\/elabs-ai\.com\/mcp · llms https:\/\/elabs-ai\.com\/llms\.txt · storybook https:\/\/elabs-ai\.com · registry https:\/\/elabs-ai\.com\/r$/m,
  );
});

test("siteRoutes opts a real site's own /storybook/ and /r routes back in", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const site = createMcpHttpHandler({ manifest, siteRoutes: true });
  const postSite = (body) =>
    site(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const docs = await (
    await postSite(rpc("tools/call", { name: "docs", arguments: { component: "Button" } }))
  ).json();
  assert.match(
    docs.result.content[0].text,
    /^story: https:\/\/elabs-ai\.com\/storybook\/\?path=\/docs\/core-button--docs$/m,
  );
  const info = await (await postSite(rpc("tools/call", { name: "info" }))).json();
  assert.match(
    info.result.content[0].text,
    /^endpoints: mcp https:\/\/elabs-ai\.com\/mcp · llms https:\/\/elabs-ai\.com\/llms\.txt · storybook https:\/\/elabs-ai\.com\/storybook\/ · registry https:\/\/elabs-ai\.com\/r$/m,
  );
});

test("SITE_ORIGIN + siteRoutes together override every hosted URL a preview reports about itself", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const preview = createMcpHttpHandler({
    manifest,
    siteOrigin: "https://rm-100.vercel.app",
    siteRoutes: true,
  });
  const postPreview = (body) =>
    preview(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const docs = await (
    await postPreview(rpc("tools/call", { name: "docs", arguments: { component: "Button" } }))
  ).json();
  assert.match(
    docs.result.content[0].text,
    /^story: https:\/\/rm-100\.vercel\.app\/storybook\/\?path=\/docs\/core-button--docs$/m,
  );
  const info = await (await postPreview(rpc("tools/call", { name: "info" }))).json();
  assert.match(info.result.content[0].text, /^endpoints: mcp https:\/\/rm-100\.vercel\.app\/mcp/m);
  const charts = await (
    await postPreview(
      rpc("tools/call", { name: "chart_for", arguments: { shape: "retention per cohort" } }),
    )
  ).json();
  assert.match(
    charts.result.content[0].text,
    /add https:\/\/rm-100\.vercel\.app\/r\/<block>\.json/,
  );
});

test("SITE_ORIGIN alone (no siteRoutes) still overrides the default /?path= form", async (t) => {
  if (!manifest) return t.skip("not inside the brand-ui monorepo");
  const preview = createMcpHttpHandler({ manifest, siteOrigin: "https://rm-100.vercel.app" });
  const docs = await (
    await preview(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          rpc("tools/call", { name: "docs", arguments: { component: "Button" } }),
        ),
      }),
    )
  ).json();
  assert.match(
    docs.result.content[0].text,
    /^story: https:\/\/rm-100\.vercel\.app\/\?path=\/docs\/core-button--docs$/m,
  );
});

test("over HTTP, 2026-07-28 is discovered and lists the hosted tools without a handshake", async () => {
  const _meta = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  const found = await (await post(rpc("server/discover", { _meta }))).json();
  assert.deepEqual(found.result.supportedVersions, ["2026-07-28"]);

  const list = await (await post(rpc("tools/list", { _meta }))).json();
  assert.equal(list.result.resultType, "complete");
  assert.ok(!list.result.tools.some((t) => t.name === "audit"));
});
