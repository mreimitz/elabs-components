export declare const RELEASE_NOTES_URL: string;
export declare function hasUnreleasedChanges(files: string[]): boolean;
export declare function versionLabel(
  version: string,
  unreleased: boolean,
): { text: string; name: string };
