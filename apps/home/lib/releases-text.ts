/**
 * `/releases.md` — the same notes as `/releases`, as Markdown for an agent that upgrades an app.
 * Newest first, and in each version "What to do" before the changes, so a reader can stop at the
 * version it comes from. Linked from `/llms.txt` and named by the MCP tool `info`.
 */
import { HOSTED_DOCS_URL } from "@elabs-ai/components-cli/lib/render-docs.mjs";
import { releasesCopy as copy } from "../content/copy";
import type { NextRelease, Release, ReleaseNote } from "./releases";

const indent = (text: string) => text.replace(/^(?=.)/gm, "  ");

const change = ({ kind, packages, lead, detail }: ReleaseNote) =>
  `- **${copy.kinds[kind]}** (${packages.join(", ")}): ${lead}${detail ? `\n\n${indent(detail)}\n` : ""}`;

function section(heading: string, facts: string, entry: Release | NextRelease): string[] {
  const list = (title: string, items: string[]) =>
    items.length > 0 ? [`### ${title}`, items.join("\n")] : [];
  return [
    `## ${heading}${entry.title ? `: ${entry.title}` : ""}`,
    facts,
    ...(entry.summary ? [entry.summary] : []),
    ...list(
      copy.todo,
      entry.todo.map((item) => `- ${item}`),
    ),
    ...list("Changes", entry.notes.map(change)),
  ];
}

export function renderReleasesText(
  releases: Release[],
  next: NextRelease,
  origin = HOSTED_DOCS_URL,
): string {
  const facts = next.version ? copy.waiting(next.notes.length, next.version) : copy.nothingWaiting;
  return [
    "# brand-ui release notes",
    `> Every \`@elabs-ai/components-*\` package shares one version. Newest first: to upgrade, read down to the version you come from. The same notes for people: ${origin}/releases`,
    ...section(copy.comingNext, `${copy.notReleased}. ${facts} As of ${next.asOf}.`, next),
    ...(next.planned.length > 0
      ? [
          `### ${copy.later}`,
          next.planned
            .map(({ text, issue }) => `- ${text}${issue ? ` (${copy.issue(issue)})` : ""}`)
            .join("\n"),
        ]
      : []),
    ...releases.flatMap((release) =>
      section(
        release.version,
        [
          `Released ${release.date}.`,
          ...(release.includes.length > 0 ? [copy.includes(release.includes)] : []),
        ].join(" "),
        release,
      ),
    ),
  ]
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .concat("\n");
}
