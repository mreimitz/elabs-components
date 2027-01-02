/** The changes of one release: the first few, then the rest behind one fold. */
import { releasesCopy as copy } from "../../content/copy";
import { componentHref, type ReleaseNote } from "../../lib/release-links";
import { NoteRows, type NoteRowData } from "./note-rows";

const toRow = (
  { id, kind, lead, detail, components }: ReleaseNote,
  docsBase?: string,
): NoteRowData => ({
  id,
  kind,
  lead,
  detail,
  links: components.flatMap((component) => {
    const href = componentHref(component, docsBase);
    return href ? [{ name: component.name, href }] : [];
  }),
});

interface NoteListProps {
  notes: ReleaseNote[];
  first: number;
  /** Storybook only: see `componentHref`. */
  docsBase?: string;
}

export function NoteList({ notes, first, docsBase }: NoteListProps) {
  if (notes.length === 0) return null;
  const rows = notes.map((note) => toRow(note, docsBase));
  // Never a fold for a single row.
  const shown = rows.length <= first + 1 ? rows.length : first;
  const rest = rows.slice(shown);
  return (
    <div className="flex flex-col gap-3">
      <NoteRows notes={rows.slice(0, shown)} />
      {rest.length > 0 ? (
        <details className="group/all">
          {/* A native marker and the browser's own triangle would sit beside the text. */}
          <summary className="inline-flex min-h-8 list-none items-center rounded-sm border border-border-strong px-3 text-meta font-medium focus-ring hover:bg-accent hover:text-accent-foreground pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
            <span className="group-open/all:hidden">{copy.more(rest.length)}</span>
            <span className="hidden group-open/all:inline">{copy.fewer}</span>
          </summary>
          <div className="pt-3">
            <NoteRows notes={rest} />
          </div>
        </details>
      ) : null}
    </div>
  );
}
