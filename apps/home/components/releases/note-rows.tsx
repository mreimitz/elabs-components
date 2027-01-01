"use client";

/**
 * The rows of a release's changes. A client component for the size of the page only: what a server
 * component renders is sent twice, as HTML and as a description of every element, and with all
 * releases on one page that second copy was most of it. Like this the second copy is the bare text.
 */
import { Fragment, type SVGProps } from "react";
import { Badge } from "@elabs-ai/components-ui";
import { Bug, ChevronRight, Sparkles, TriangleAlert, Wrench } from "lucide-react";
import { releasesCopy as copy } from "../../content/copy";
import type { NoteKind, ReleaseNote } from "../../lib/release-links";
import { InlineText, NoteDetail } from "./note-text";

export interface NoteRowData extends Pick<ReleaseNote, "id" | "kind" | "lead" | "detail"> {
  /** The pages of the components it names. */
  links: { name: string; href: string }[];
}

const KIND = {
  breaking: { variant: "destructive", icon: TriangleAlert },
  new: { variant: "success", icon: Sparkles },
  improved: { variant: "info", icon: Wrench },
  fixed: { variant: "secondary", icon: Bug },
} as const;

/** The drawings, once per page: every row only points at them. */
export const NoteIcons = () => (
  <svg aria-hidden="true" className="hidden">
    {Object.entries({
      open: ChevronRight,
      ...Object.fromEntries(Object.entries(KIND).map(([kind, { icon }]) => [kind, icon])),
    }).map(([name, Drawing]) => (
      <symbol key={name} id={`note-${name}`} viewBox="0 0 24 24">
        <Drawing />
      </symbol>
    ))}
  </svg>
);

const NoteIcon = ({ name, ...props }: { name: NoteKind | "open" } & SVGProps<SVGSVGElement>) => (
  <svg aria-hidden="true" {...props}>
    <use href={`#note-${name}`} />
  </svg>
);

function KindBadge({ kind }: { kind: NoteKind }) {
  return (
    <Badge
      appearance="tint"
      variant={KIND[kind].variant}
      className="w-24 shrink-0 justify-center self-start"
    >
      <NoteIcon name={kind} className="size-3" />
      {copy.kinds[kind]}
    </Badge>
  );
}

function ComponentLinks({ links }: Pick<NoteRowData, "links">) {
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

function NoteRow({ note }: { note: NoteRowData }) {
  return (
    <li className="flex flex-col gap-1.5 @2xl:flex-row @2xl:gap-3">
      <KindBadge kind={note.kind} />
      {note.detail ? (
        <details className="group/note min-w-0 flex-1">
          <summary className="flex list-none items-start gap-2 rounded-sm text-body focus-ring [&::-webkit-details-marker]:hidden">
            {/* A note can open with a whole list of names; closed, it stays four lines. */}
            <span className="line-clamp-4 min-w-0 flex-1 text-pretty break-words group-open/note:line-clamp-none">
              <InlineText text={note.lead} />
            </span>
            <NoteIcon
              name="open"
              data-rtl-flip
              className="mt-0.5 size-4 shrink-0 text-muted-foreground group-open/note:rotate-90"
            />
          </summary>
          <div className="flex flex-col gap-2 pt-2 pb-3">
            <NoteDetail text={note.detail} />
            <ComponentLinks links={note.links} />
          </div>
        </details>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-1 pe-6">
          <p className="text-body text-pretty break-words">
            <InlineText text={note.lead} />
          </p>
          <ComponentLinks links={note.links} />
        </div>
      )}
    </li>
  );
}

export const NoteRows = ({ notes }: { notes: NoteRowData[] }) => (
  <ul className="flex flex-col gap-3">
    {notes.map((note) => (
      <NoteRow key={note.id} note={note} />
    ))}
  </ul>
);
