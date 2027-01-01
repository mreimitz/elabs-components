// The version of the component packages as this Storybook words it, for the sidebar (manager.tsx)
// and the start page (version-note.tsx). main.ts reads the facts from disk; this file stays free
// of Node and DOM APIs because the browser bundles it too.

/** Where the label leads. Change it here when the release notes get a page of their own. */
export const RELEASE_NOTES_URL = "https://github.com/mreimitz/elabs-components/releases";

/**
 * Changes waiting for the next release, judged as release.yml does: any note in `.changeset`
 * except its README. Production is built from a release, which has none.
 * @param {string[]} files names in `.changeset`
 */
export const hasUnreleasedChanges = (files) =>
  files.some((file) => file.endsWith(".md") && file !== "README.md");

/**
 * Only a Storybook without unreleased changes may call its version the latest.
 * @param {string} version
 * @param {boolean} unreleased
 */
export const versionLabel = (version, unreleased) =>
  unreleased
    ? { text: `v${version} + unreleased`, name: `v${version} + unreleased changes` }
    : { text: `Latest v${version}`, name: `Latest v${version}` };
