// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import cliPackageJson from "../../../../packages/cli/package.json";
import {
  LATEST_RELEASE,
  RELEASES,
  componentHref,
  readNext,
  type NextRelease,
  type Release,
  type ReleaseNote,
} from "../../lib/releases";
import { parseBlocks } from "./note-text";
import { ReleaseHistory } from "./release-history";

const note = (id: string, over: Partial<ReleaseNote> = {}): ReleaseNote => ({
  id,
  kind: "fixed",
  lead: `Note ${id}.`,
  detail: "",
  packages: ["ui"],
  components: [],
  ...over,
});
const release = (version: string, over: Partial<Release> = {}): Release => ({
  version,
  date: "2027-01-01",
  title: null,
  summary: null,
  todo: [],
  includes: [],
  added: [],
  notes: [note("a")],
  ...over,
});
const NOTHING: NextRelease = {
  asOf: "2027-01-05",
  version: null,
  title: null,
  summary: null,
  todo: [],
  notes: [],
  planned: [],
};
const ids = (container: HTMLElement) =>
  [...container.querySelectorAll("article")].map((article) => article.id);

test("what comes next is on top, then the releases, newest first", () => {
  const { container } = render(
    <ReleaseHistory releases={[release("6.4.0"), release("6.2.0")]} next={NOTHING} />,
  );
  expect(ids(container)).toEqual(["next", "v6.4.0", "v6.2.0"]);
});

test("a release without words still has a heading", () => {
  render(<ReleaseHistory releases={[release("6.4.0")]} next={NOTHING} />);
  expect(screen.getByRole("article", { name: "Version 6.4.0" }).textContent).toContain(
    "1 change: 1 fixed.",
  );
});

test("with nothing waiting the page says so, and shows no list and no later heading", () => {
  render(<ReleaseHistory releases={[release("6.4.0")]} next={NOTHING} />);
  const next = within(screen.getByRole("article", { name: "Coming next" }));
  expect(next.getByText(/Nothing is waiting/)).toBeTruthy();
  expect(next.getByText("As of 5 January 2027.")).toBeTruthy();
  expect(next.queryByRole("list")).toBeNull();
  expect(screen.queryByText("Later, without a date")).toBeNull();
});

test("the later list links an issue only where it has one", () => {
  const planned = [
    { text: "First", issue: 12 },
    { text: "Second", issue: null },
  ];
  render(<ReleaseHistory releases={[release("6.4.0")]} next={{ ...NOTHING, planned }} />);
  expect(screen.getByRole("heading", { name: "Later, without a date" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Issue #12" }).getAttribute("href")).toMatch(
    /\/issues\/12$/,
  );
  expect(screen.queryByRole("link", { name: /null/ })).toBeNull();
});

test("a long release shows its first changes and keeps the rest, in the page, behind one fold", () => {
  const notes = Array.from({ length: 30 }, (_, index) => note(`n${index}`));
  const { container } = render(
    <ReleaseHistory releases={[release("6.4.0", { notes })]} next={NOTHING} />,
  );
  expect(screen.getByText("Show 24 more").closest("details")?.querySelectorAll("li")).toHaveLength(
    24,
  );
  expect(container.querySelectorAll("#v6\\.4\\.0 li")).toHaveLength(30);
});

test("a component leads to its page on this site, or in Storybook when the page is shown there", () => {
  const button = { name: "Button", docsId: "core-button--docs" };
  const releases = [release("6.4.0", { notes: [note("a", { components: [button] })] })];
  const href = () => screen.getByRole("link", { name: "Button" }).getAttribute("href");
  const { rerender } = render(<ReleaseHistory releases={releases} next={NOTHING} />);
  expect(href()).toBe("/components/ui/button");
  rerender(<ReleaseHistory releases={releases} next={NOTHING} docsBase="./?path=/docs/" />);
  expect(href()).toBe("./?path=/docs/core-button--docs");
});

test("the text of a note keeps its lists, headings and joined lines", () => {
  expect(
    parseBlocks("One\nline.\n\n### Head\n\n1. First\n   more\n   - Inner\n2. Second\n\nEnd."),
  ).toEqual([
    { type: "text", text: "One line." },
    { type: "heading", text: "Head" },
    {
      type: "list",
      ordered: true,
      items: [
        { text: "First more", nested: false },
        { text: "Inner", nested: true },
        { text: "Second", nested: false },
      ],
    },
    { type: "text", text: "End." },
  ]);
});

test("the real data renders, and every component it names has a page on this site", async () => {
  expect(LATEST_RELEASE.version).toBe(cliPackageJson.version);
  const next = await readNext();
  const named = [...RELEASES, next].flatMap((entry) => entry.notes.flatMap((n) => n.components));
  expect(named.filter((component) => !componentHref(component))).toEqual([]);
  const { container } = render(<ReleaseHistory releases={RELEASES} next={next} />);
  expect(ids(container)).toEqual(["next", ...RELEASES.map(({ version }) => `v${version}`)]);
});
