import type { ReactNode } from "react";
import { RELEASE_NOTES_URL, versionLabel } from "./version-label.mjs";

/** The start page's version line, in the same words as the label in the sidebar; `children` names the link. */
export function VersionNote({ children }: { children: ReactNode }) {
  const { name } = versionLabel(
    import.meta.env.STORYBOOK_LIBRARY_VERSION,
    import.meta.env.STORYBOOK_UNRELEASED === "true",
  );
  return (
    <p>
      <strong>{name}</strong> ·{" "}
      <a href={RELEASE_NOTES_URL} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    </p>
  );
}
