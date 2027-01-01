/** The changes of one release: the first few, then the rest behind one fold. */
import { Fragment } from "react";
import { Badge } from "@elabs-ai/components-ui";
import { Bug, ChevronRight, Sparkles, TriangleAlert, Wrench } from "lucide-react";
import { releasesCopy as copy } from "../../content/copy";
import { componentHref } from "../../lib/release-links";
import type { NoteKind, ReleaseNote } from "../../lib/releases";
import { InlineText, NoteDetail } from "./note-text";

const KIND = {
  breaking: { variant: "destructive", icon: TriangleAlert },
  new: { variant: "success", icon: Sparkles },
  improved: { variant: "info", icon: Wrench },
  fixed: { variant: "secondary", icon: Bug },
} as const;

/** A native marker and the browser's own triangle would sit beside the chevron. */
const SUMMARY = "list-none rounded-sm focus-ring [&::-webkit-details-marker]:hidden";

function KindBadge({ kind }: { kind: NoteKind }) {
  const { variant, icon: Icon } = KIND[kind];
  return (
    <Badge appearance="tint" variant={variant} className="w-24 shrink-0 justify-center self-start">
      <Icon aria-hidden="true" className="size-3" />
      {copy.kinds[kind]}
    </Badge>
  );
}

/** The pages of the components a note names. */
function ComponentLinks({ note, docsBase }: { note: ReleaseNote; docsBase?: string }) {
  const links = note.components.flatMap((component) => {
    const href = componentHref(component, docsBase);
    return href ? [{ name: component.name, href }] : [];
  });
  if (links.length === 0) return null;
  return (
    <p className="text-meta text-muted-foreground">
      {copy.components}{" "}
      {links.map((link, index) => (
        <Fragment key={link.name}>
          {index > 0 ? ", " : null}
          <a
            href={link.href}
            className="rounded-sm text-foreground underline underline-offset-2 focus-ring"
          >
            {link.name}
          </a>
        </Fragment>
      ))}
    </p>
  );
}

function NoteRow({ note, docsBase }: { note: ReleaseNote; docsBase?: string }) {
  return (
    <li className="flex flex-col gap-1.5 @2xl:flex-row @2xl:gap-3">
      <KindBadge kind={note.kind} />
      {note.detail ? (
        <details className="group/note min-w-0 flex-1">
          <summary className={`flex items-start gap-2 text-body ${SUMMARY}`}>
            {/* A note can open with a whole list of names; closed, it stays four lines. */}
            <span className="line-clamp-4 min-w-0 flex-1 text-pretty break-words group-open/note:line-clamp-none">
              <InlineText text={note.lead} />
            </span>
            <ChevronRight
              aria-hidden="true"
              data-rtl-flip
              className="mt-0.5 size-4 shrink-0 text-muted-foreground group-open/note:rotate-90"
            />
          </summary>
          <div className="flex flex-col gap-2 pt-2 pb-3">
            <NoteDetail text={note.detail} />
            <ComponentLinks note={note} docsBase={docsBase} />
          </div>
        </details>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-1 pe-6">
          <p className="text-body text-pretty break-words">
            <InlineText text={note.lead} />
          </p>
          <ComponentLinks note={note} docsBase={docsBase} />
        </div>
      )}
    </li>
  );
}

const Rows = ({ notes, docsBase }: { notes: ReleaseNote[]; docsBase?: string }) => (
  <ul className="flex flex-col gap-3">
    {notes.map((note) => (
      <NoteRow key={note.id} note={note} docsBase={docsBase} />
    ))}
  </ul>
);

interface NoteListProps {
  notes: ReleaseNote[];
  first: number;
  /** Storybook only: see `componentHref`. */
  docsBase?: string;
}

export function NoteList({ notes, first, docsBase }: NoteListProps) {
  if (notes.length === 0) return null;
  // Never a fold for a single row.
  const shown = notes.length <= first + 1 ? notes.length : first;
  const rest = notes.slice(shown);
  return (
    <div className="flex flex-col gap-3">
      <Rows notes={notes.slice(0, shown)} docsBase={docsBase} />
      {rest.length > 0 ? (
        <details className="group/all">
          <summary
            className={`inline-flex min-h-8 items-center border border-border-strong px-3 text-meta font-medium hover:bg-accent hover:text-accent-foreground pointer-coarse:min-h-11 ${SUMMARY}`}
          >
            <span className="group-open/all:hidden">{copy.more(rest.length)}</span>
            <span className="hidden group-open/all:inline">{copy.fewer}</span>
          </summary>
          <div className="pt-3">
            <Rows notes={rest} docsBase={docsBase} />
          </div>
        </details>
      ) : null}
    </div>
  );
}
