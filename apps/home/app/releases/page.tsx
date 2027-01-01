import type { Metadata } from "next";
import { SectionHeader } from "@elabs-ai/components-ui";
import { Band } from "../../components/band";
import { PageBand } from "../../components/page-band";
import { ReleaseHistory } from "../../components/releases/release-history";
import { releasesCopy } from "../../content/copy";
import { RELEASES, readNext } from "../../lib/releases";

export const metadata: Metadata = {
  title: releasesCopy.title,
  description: releasesCopy.description,
  alternates: { canonical: "/releases" },
};

// Made while the site is built, and made again when a visit finds it older than an hour: that visit
// still gets the old page at once, the next one gets "coming next" as it is then.
export const dynamic = "force-static";
export const revalidate = 3600;

export default async function ReleasesPage() {
  return (
    <>
      <PageBand width="4xl">
        <SectionHeader
          as="h1"
          size="lg"
          title={releasesCopy.title}
          description={releasesCopy.description}
        />
      </PageBand>
      <Band width="4xl">
        <div className="@container mx-auto w-full max-w-4xl px-6 py-10">
          <ReleaseHistory releases={RELEASES} next={await readNext()} />
        </div>
      </Band>
    </>
  );
}
