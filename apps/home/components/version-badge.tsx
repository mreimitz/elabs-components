/**
 * The latest version of the component packages, beside the brand on every page. It links to the
 * release notes (`shellCopy.links.changelog`, the one place to change when they move).
 *
 * The link's name says what the number is; a screen reader would otherwise hear only digits. The
 * number is passed in from the server, so the CLI manifest stays out of the client.
 */
import { Badge } from "@elabs-ai/components-ui";
import { shellCopy, siteShellCopy } from "../content/copy";
import { offsiteProps } from "../lib/offsite";

const copy = siteShellCopy;

export function VersionBadge({ version, className = "" }: { version: string; className?: string }) {
  const href = shellCopy.links.changelog;
  return (
    <a
      href={href}
      data-slot="version-badge"
      aria-label={copy.latestVersion(version)}
      title={copy.latestVersion(version)}
      {...offsiteProps(href)}
      className={`inline-flex min-h-6 shrink-0 items-center rounded-badge focus-ring pointer-coarse:min-h-11 ${className}`}
    >
      {/* Inherits its ink: the rail's ground is dark in the light theme too. */}
      <Badge
        variant="outline"
        className="whitespace-nowrap border-current/40 text-inherit tabular-nums hover:bg-current/10"
      >
        {/* A phone's top bar has room for the number only; the link's name keeps the word. */}
        <span className="max-sm:hidden">{copy.latest} </span>v{version}
      </Badge>
    </a>
  );
}
