/**
 * releases-live.ts — what comes next, read from the public repository while the site is online. The
 * site is deployed at a release, when nothing waits, so its own copy stays empty until the next one.
 *
 * Three files, no token, and not the GitHub API, which allows an address few requests:
 *   changeset-release/main   releases.json   the Version PR's branch: the coming release on top
 *   main                     history.json    what is released, so a merged version is never "next"
 *   main                     planned.md      the hand-picked list; right after a release the branch
 *                                            above is gone
 *
 * `null` means "could not tell", and the caller shows its own copy. Everything that arrives is
 * checked for its shape here, and the page renders it as text.
 */
import {
  compareVersions,
  parsePlanned,
  type NoteKind,
  type Release,
  type ReleaseNote,
  type Upcoming,
} from "../../../scripts/lib/releases.mjs";

export interface NextRelease extends Upcoming {
  /** The day it was read, `YYYY-MM-DD`. */
  asOf: string;
}

const SOURCE = "https://raw.githubusercontent.com/mreimitz/elabs-components";
/** Seconds an answer is kept. The routes that show it repeat the number: Next reads it there. */
const KEEP = 3600;
const PATIENCE_MS = 3000;

const KINDS: Record<NoteKind, true> = { breaking: true, new: true, improved: true, fixed: true };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isListOf = (value: unknown, is: (item: unknown) => boolean) =>
  Array.isArray(value) && value.every(is);
const isVersion = (value: unknown) => isText(value) && /^\d+\.\d+\.\d+$/.test(value);

const isNote = (value: unknown): value is ReleaseNote =>
  isObject(value) &&
  isText(value.id) &&
  isText(value.kind) &&
  Object.hasOwn(KINDS, value.kind) &&
  isText(value.lead) &&
  isText(value.detail) &&
  isListOf(value.packages, isText) &&
  isListOf(value.components, (item) => isObject(item) && isText(item.name));

const isRelease = (value: unknown): value is Release =>
  isObject(value) &&
  isVersion(value.version) &&
  (value.title === null || isText(value.title)) &&
  (value.summary === null || isText(value.summary)) &&
  isListOf(value.todo, isText) &&
  isListOf(value.notes, isNote);

export async function fetchNext({
  latest,
  source = process.env.RELEASES_SOURCE ?? SOURCE,
  patience = PATIENCE_MS,
}: {
  /** The newest release this site knows. */
  latest: string;
  /** Another address and a shorter wait, for tests. */
  source?: string;
  patience?: number;
}): Promise<NextRelease | null> {
  const signal = AbortSignal.timeout(patience);
  /** A file and when it was sent, or null when there is no such file. */
  const read = async (path: string) => {
    const response = await fetch(`${source}/${path}`, { signal, next: { revalidate: KEEP } });
    if (response.status === 404) return null;
    if (!response.ok || response.headers.get("content-type")?.includes("html"))
      throw new Error(`${path}: unexpected answer (${response.status})`);
    return { text: await response.text(), sent: response.headers.get("date") };
  };
  try {
    const [prepared, released, planned] = await Promise.all([
      read("changeset-release/main/apps/home/content/generated/releases.json"),
      read("main/docs/releases/history.json"),
      read("main/docs/releases/planned.md"),
    ]);
    const history: unknown = JSON.parse(released?.text ?? "null");
    if (!isObject(history) || !isListOf(Object.keys(history), isVersion))
      throw new Error("history.json: unexpected shape");

    let coming: Release | null = null;
    if (prepared) {
      const file: unknown = JSON.parse(prepared.text);
      const first: unknown =
        isObject(file) && Array.isArray(file.releases) ? file.releases[0] : null;
      if (!isRelease(first)) throw new Error("releases.json: unexpected shape");
      const isNewer = [latest, ...Object.keys(history)].every(
        (version) => compareVersions(first.version, version) < 0,
      );
      if (isNewer) coming = first;
    }
    // An answer that was kept says when it was sent, not when this page was made.
    const sent = new Date(released?.sent ?? Number.NaN);
    return {
      version: coming?.version ?? null,
      title: coming?.title ?? null,
      summary: coming?.summary ?? null,
      todo: coming?.todo ?? [],
      notes: coming?.notes ?? [],
      planned: parsePlanned(planned?.text ?? ""),
      asOf: (Number.isNaN(sent.getTime()) ? new Date() : sent).toISOString().slice(0, 10),
    };
  } catch (error) {
    console.warn(`Release notes: showing the built-in "coming next". ${String(error)}`);
    return null;
  }
}
