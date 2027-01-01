/**
 * The release notes on one time line: what comes next, then every release, newest first. A server
 * component; everything that opens is a native `<details>`, so the page works without JavaScript.
 * Storybook's release notes page shows the same component (apps/docs/.storybook/release-notes.tsx).
 */
import type { ReactNode } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  TimelineItem,
  TimelineRoot,
} from "@elabs-ai/components-ui";
import { ListChecks } from "lucide-react";
import { releasesCopy as copy, shellCopy } from "../../content/copy";
import { offsiteProps } from "../../lib/offsite";
import { formatDay, type NextRelease, type NoteKind, type Release } from "../../lib/release-links";
import { NoteList } from "./note-list";
import { NoteIcons } from "./note-rows";
import { CODE_STYLE, InlineText } from "./note-text";

const KINDS: NoteKind[] = ["breaking", "new", "improved", "fixed"];
const LINK = "rounded-sm underline underline-offset-2 hover:text-foreground focus-ring";

/** "9 new · 1 improved · 17 fixed" */
const tally = (release: Release) =>
  KINDS.map((kind) => [release.notes.filter((note) => note.kind === kind).length, kind] as const)
    .filter(([count]) => count > 0)
    .map(([count, kind]) => `${count} ${copy.kinds[kind].toLowerCase()}`)
    .join(" · ");

function Label({ children }: { children: ReactNode }) {
  return (
    <span className="flex flex-wrap items-center gap-2 @2xl:flex-col @2xl:items-start @2xl:gap-1.5">
      {children}
    </span>
  );
}

function Head({
  id,
  title,
  summary,
  children,
}: {
  id: string;
  title: string;
  summary: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 id={id} className="text-title font-semibold text-balance">
        <InlineText text={title} />
      </h2>
      {summary ? (
        <p className="text-body text-pretty text-muted-foreground">
          <InlineText text={summary} />
        </p>
      ) : null}
      <p className="text-meta text-muted-foreground tabular-nums">{children}</p>
    </div>
  );
}

function Todo({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <Alert role="note" variant="warning">
      <ListChecks aria-hidden="true" />
      <AlertTitle as="h3">{copy.todo}</AlertTitle>
      <AlertDescription>
        <ul className="flex list-disc flex-col gap-1 ps-4">
          {items.map((item) => (
            <li key={item}>
              <InlineText text={item} />
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function Planned({ items }: { items: NextRelease["planned"] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 pt-2">
      <h3 className="text-body font-semibold">{copy.later}</h3>
      <ul className="flex flex-col divide-y divide-border-strong border-y border-border-strong">
        {items.map(({ text, issue }) => {
          const href = `${shellCopy.links.github}/issues/${issue}`;
          return (
            <li key={text} className="flex items-baseline justify-between gap-4 py-2.5 text-body">
              <span className="min-w-0 text-pretty break-words">
                <InlineText text={text} />
              </span>
              {issue ? (
                <a
                  href={href}
                  {...offsiteProps(href)}
                  className={`shrink-0 text-meta text-muted-foreground tabular-nums ${LINK}`}
                >
                  {copy.issue(issue)}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface ReleaseHistoryProps {
  releases: Release[];
  next: NextRelease;
  /** Storybook only: see `componentHref`. */
  docsBase?: string;
}

export function ReleaseHistory({ releases, next, docsBase }: ReleaseHistoryProps) {
  const latest = releases[0];
  return (
    <div className={`flex flex-col gap-8 ${CODE_STYLE}`}>
      <NoteIcons />
      <TimelineRoot
        aria-label={copy.listLabel}
        variant="plain"
        className="[--timeline-label-width:--spacing(38)]"
      >
        <TimelineItem
          className="pb-12 [&>[data-slot=timeline-item-node]]:border-dashed"
          label={
            <Label>
              {copy.notReleased}
              <Badge variant="outline" className="border-dashed border-border-strong">
                {copy.comingNext}
              </Badge>
            </Label>
          }
          detail={
            <article
              id="next"
              aria-labelledby="next-title"
              className="flex min-w-0 scroll-mt-6 flex-col gap-4"
            >
              <Head
                id="next-title"
                title={
                  next.title ?? (next.version ? copy.releaseTitle(next.version) : copy.comingNext)
                }
                summary={next.summary}
              >
                {next.version ? copy.waiting(next.notes.length, next.version) : copy.nothingWaiting}{" "}
                <time dateTime={next.asOf}>{copy.asOf(formatDay(next.asOf))}</time>
              </Head>
              <Todo items={next.todo} />
              <NoteList notes={next.notes} first={6} docsBase={docsBase} />
              <Planned items={next.planned} />
            </article>
          }
        />
        {releases.map((release) => {
          const id = `v${release.version}`;
          const isLatest = release === latest;
          return (
            <TimelineItem
              key={release.version}
              className="pb-12"
              current={isLatest}
              label={
                <Label>
                  <time dateTime={release.date}>{formatDay(release.date)}</time>
                  <span className="flex items-center gap-1.5">
                    <Badge
                      variant={isLatest ? "default" : "outline"}
                      className="font-mono tabular-nums"
                    >
                      {release.version}
                    </Badge>
                    {isLatest ? (
                      <span className="font-medium text-foreground">{copy.latest}</span>
                    ) : null}
                  </span>
                </Label>
              }
              detail={
                <article
                  id={id}
                  aria-labelledby={`${id}-title`}
                  className="flex min-w-0 scroll-mt-6 flex-col gap-4"
                >
                  <Head
                    id={`${id}-title`}
                    title={release.title ?? copy.releaseTitle(release.version)}
                    summary={release.summary}
                  >
                    {copy.count(release.notes.length)}
                    {release.notes.length > 0 ? `: ${tally(release)}.` : "."}
                    {release.includes.length > 0 ? ` ${copy.includes(release.includes)}` : null}
                  </Head>
                  <Todo items={release.todo} />
                  <NoteList notes={release.notes} first={isLatest ? 6 : 3} docsBase={docsBase} />
                </article>
              }
            />
          );
        })}
      </TimelineRoot>
      <p className="text-body text-muted-foreground">
        <a
          href={shellCopy.links.githubReleases}
          {...offsiteProps(shellCopy.links.githubReleases)}
          className={LINK}
        >
          {copy.older}
        </a>
      </p>
    </div>
  );
}
