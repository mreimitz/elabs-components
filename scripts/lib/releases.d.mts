export type NoteKind = "breaking" | "new" | "improved" | "fixed";

export interface ComponentRef {
  name: string;
  /** Its Storybook docs page. */
  docsId: string;
}

export interface ReleaseNote {
  /** The commit of a released note, the file name of a waiting one. */
  id: string;
  kind: NoteKind;
  /** The first sentence. `code` and **bold** markup, like `detail`. */
  lead: string;
  /** Everything after it: paragraphs, lists and `###` headings in Markdown, or "". */
  detail: string;
  /** Short names: `ui`, `charts`. */
  packages: string[];
  components: ComponentRef[];
}

export interface ReleaseWords {
  title: string | null;
  summary: string | null;
  /** "What to do when you upgrade". */
  todo: string[];
}

export interface Release extends ReleaseWords {
  version: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** Versions that were prepared but never published; their notes are in this release. */
  includes: string[];
  /** Components with a docs page that first shipped here. */
  added: ComponentRef[];
  notes: ReleaseNote[];
}

export interface Upcoming extends ReleaseWords {
  /** The number the next release will get, or null when nothing waits. */
  version: string | null;
  notes: ReleaseNote[];
  /** The hand-picked list, `docs/releases/planned.md`. */
  planned: { text: string; issue: number | null }[];
}

interface Sources {
  /** The repository root. */
  root: string;
  /** `brand-ui.manifest.json`. */
  manifest: unknown;
  /** `apps/home/content/generated/story-ids.json`. */
  storyIds: Record<string, string>;
}

export declare function buildReleases(sources: Sources): { releases: Release[] };
export declare function parsePlanned(source: string): Upcoming["planned"];
/** Newest first. */
export declare function compareVersions(a: string, b: string): number;
export declare function readUpcoming(sources: Pick<Sources, "root">): Upcoming;
