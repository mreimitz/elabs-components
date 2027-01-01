/* eslint-disable conventions/i18n-strings -- docs-site chrome, like the Intent block. */
/** One line under a component page's title: what changed in the component lately. */
import { useContext } from "react";
import { DocsContext, Unstyled } from "@storybook/addon-docs/blocks";
import { Badge } from "@elabs-ai/components-ui";
import { recent } from "virtual:release-notes";
import { CODE_STYLE, InlineText } from "../../home/components/releases/note-text";
import { RELEASE_NOTES_URL } from "./version-label.mjs";

function useDocsId(): string {
  const context = useContext(DocsContext);
  try {
    return `${context.storyById().id.split("--")[0]}--docs`;
  } catch {
    return "";
  }
}

export function RecentChanges() {
  const change = recent[useDocsId()];
  if (!change) return null;
  const { version, lead, more } = change;
  return (
    <Unstyled>
      <p
        data-slot="docs-recent-changes"
        className={`my-4 border-s-2 border-s-primary ps-3 text-body text-foreground ${CODE_STYLE}`}
      >
        <span className="text-muted-foreground">Recently changed</span>{" "}
        <Badge variant="outline" className="border-border-strong tabular-nums">
          {version ?? "Coming next"}
        </Badge>{" "}
        <InlineText text={lead} />{" "}
        <a
          href={`${RELEASE_NOTES_URL}#${version ? `v${version}` : "next"}`}
          target="_top"
          className="rounded-sm underline underline-offset-2 focus-ring"
        >
          {more > 0 ? `Release notes, ${more} more` : "Release notes"}
        </a>
      </p>
    </Unstyled>
  );
}
