/** `/releases.md` — the release notes as Markdown for agents; see `lib/releases-text.ts`. */
import { RELEASES, readNext } from "../../lib/releases";
import { renderReleasesText } from "../../lib/releases-text";

export async function GET() {
  return new Response(renderReleasesText(RELEASES, await readNext()), {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
}

// Made again at most once an hour, like the page (`app/releases/page.tsx`).
export const dynamic = "force-static";
export const revalidate = 3600;
