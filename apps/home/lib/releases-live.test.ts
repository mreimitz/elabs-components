import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { fetchNext } from "./releases-live";
import { renderReleasesText } from "./releases-text";
import { RELEASES } from "./releases";

const PREPARED = "/changeset-release/main/apps/home/content/generated/releases.json";
const HISTORY = "/main/docs/releases/history.json";
const PLANNED = "/main/docs/releases/planned.md";

const note = {
  id: "abc1234",
  kind: "new",
  lead: "A <script>alert(1)</script> note.",
  detail: "",
  packages: ["ui"],
  components: [{ name: "Card", docsId: "x" }],
};
const coming = { version: "6.5.0", title: "Soon", summary: null, todo: ["Look"], notes: [note] };
const file = (...releases: unknown[]) => JSON.stringify({ releases });

/** A stand-in for GitHub: path → body, status or a handler. Anything else is 404. */
type Answer = string | number | ((req: IncomingMessage, res: ServerResponse) => void);
let answers: Record<string, Answer>;
const server = createServer((req, res) => {
  const answer = answers[req.url!] ?? 404;
  if (typeof answer === "function") return answer(req, res);
  res.writeHead(typeof answer === "number" ? answer : 200, { "content-type": "text/plain" });
  res.end(typeof answer === "number" ? "" : answer);
});
let source: string;

beforeAll(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  source = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  answers = {
    [PREPARED]: file(coming, { version: "6.4.0" }),
    [HISTORY]: '{ "6.4.0": {}, "6.2.0": {} }',
    [PLANNED]: "<!-- how\n- Not this (#1)\n-->\n\n- Later thing (#12)\n",
  };
});
const load = (latest = "6.4.0") => fetchNext({ latest, source, patience: 300 });

test("the coming release, the later list, and the day the answer was sent", async () => {
  answers[HISTORY] = (_, res) => {
    res.setHeader("date", "Tue, 05 Jan 2027 10:00:00 GMT");
    res.end('{ "6.4.0": {} }');
  };
  expect(await load()).toEqual({
    version: "6.5.0",
    title: "Soon",
    summary: null,
    todo: ["Look"],
    notes: [note],
    planned: [{ text: "Later thing", issue: 12 }],
    asOf: "2027-01-05",
  });
});

test("without the branch nothing waits, and the later list still comes", async () => {
  delete answers[PREPARED];
  expect(await load()).toMatchObject({ version: null, notes: [], planned: [{ issue: 12 }] });
});

test("a version that is released is never next", async () => {
  // Merged, and the branch is still there; the site may not know the release yet, or know it first.
  answers[HISTORY] = '{ "6.5.0": {}, "6.4.0": {} }';
  expect(await load()).toMatchObject({ version: null, title: null, todo: [], notes: [] });
  answers[HISTORY] = '{ "6.4.0": {} }';
  expect(await load("6.5.0")).toMatchObject({ version: null, notes: [] });
  answers[HISTORY] = '{ "6.10.0": {} }';
  expect(await load()).toMatchObject({ version: null });
});

const html: Answer = (_, res) => {
  res.setHeader("content-type", "text/html");
  res.end("<p>Sorry</p>");
};
const stalls: Answer = (_, res) => void res.write("{");
test.each<[string, Record<string, Answer>]>([
  ["an error", { [PREPARED]: 500 }],
  ["too many requests", { [PLANNED]: 429 }],
  ["no answer", { [PREPARED]: () => {} }],
  ["an answer that never ends", { [HISTORY]: stalls }],
  ["a dropped connection", { [HISTORY]: (req) => req.socket.destroy() }],
  ["a web page", { [PLANNED]: html }],
  ["an empty file", { [PREPARED]: "" }],
  ["half a file", { [PREPARED]: file(coming).slice(0, 80) }],
  ["no releases", { [PREPARED]: file() }],
  ["another shape", { [PREPARED]: file({ ...coming, notes: [{ ...note, lead: { a: 1 } }] }) }],
  ["an unknown kind", { [PREPARED]: file({ ...coming, notes: [{ ...note, kind: "toString" }] }) }],
  ["a version that is none", { [PREPARED]: file({ ...coming, version: "next" }) }],
  ["a history that is none", { [HISTORY]: "[]" }],
  ["nothing at all", { [PREPARED]: 404, [HISTORY]: 404, [PLANNED]: 404 }],
])("%s: no answer, and soon", async (_, broken) => {
  Object.assign(answers, broken);
  const start = performance.now();
  expect(await load()).toBeNull();
  expect(performance.now() - start).toBeLessThan(2000);
});

test("nobody at the address: no answer", async () => {
  expect(await fetchNext({ latest: "6.4.0", source: "http://127.0.0.1:1" })).toBeNull();
});

test("the Markdown has every version and every change, what comes next on top", async () => {
  const text = renderReleasesText(RELEASES, (await load())!, "https://site.test");
  expect([...text.matchAll(/^## (.+?)(?::|$)/gm)].map((match) => match[1])).toEqual([
    "Coming next",
    ...RELEASES.map(({ version }) => version),
  ]);
  expect(text).toContain("1 change is finished for version 6.5.0.");
  expect(text).toContain("- Later thing (Issue #12)");
  for (const { lead } of RELEASES.flatMap(({ notes }) => notes)) expect(text).toContain(lead);
});
