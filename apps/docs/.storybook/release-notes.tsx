/** The website's release notes, for this Storybook's own page: same component, same data. */
import { Unstyled } from "@storybook/addon-docs/blocks";
import { next } from "virtual:release-notes";
import { ReleaseHistory } from "../../home/components/releases/release-history";
import releasesJson from "../../home/content/generated/releases.json";
import type { Release } from "../../../scripts/lib/releases.mjs";

export function ReleaseNotes() {
  return (
    <Unstyled>
      <div className="@container pt-6 text-foreground">
        <ReleaseHistory
          releases={releasesJson.releases as Release[]}
          next={next}
          docsBase="./?path=/docs/"
        />
      </div>
    </Unstyled>
  );
}
