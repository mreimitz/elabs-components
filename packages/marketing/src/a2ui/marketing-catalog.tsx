/**
 * The marketing sections of a stored website page (#641): what the `site-safe` profile's
 * `@elabs-ai/components-marketing` types render as. The schema half is in the profile itself.
 *
 * `ai` may not import `marketing`, so an app merges the two:
 *
 * ```ts
 * import { createA2uiCatalog, SITE_SAFE_UI_BINDINGS } from "@elabs-ai/components-ai";
 * import { SITE_SAFE_PROFILE } from "@elabs-ai/components-ai/a2ui/core";
 * import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
 *
 * const catalog = createA2uiCatalog(
 *   { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS },
 *   SITE_SAFE_PROFILE.components,
 * );
 * ```
 *
 * A stored section never animates: its static HTML is what the reader sees.
 *
 * It collapses from the width of the `Page` or `Section` around it (both are `@container`s), and
 * not of the window, so a phone preview inside a desktop editor shows a phone (#661). The classes
 * here take the place of the window breakpoints of the components, which other callers keep.
 */
import { cn } from "@elabs-ai/components-ui/lib/cn";
import type { ComponentType, ReactNode } from "react";

import { CTASection, type CTASectionProps } from "../cta-section";
import { FeatureGrid, type Feature, type FeatureGridProps } from "../feature-grid";
import { Hero, type HeroProps } from "../hero";
import { StatsBand, type StatsBandProps } from "../stats-band";
import { SITE_ICONS } from "./site-icons";

/** A slot may hold an empty list, which the sections would take for content. */
const filled = (slot: ReactNode) => (Array.isArray(slot) && slot.length === 0 ? undefined : slot);

/** The title has the two sizes of a level 1 `Heading`. */
const HERO = "py-16 sm:py-16 @2xl:py-24 [&_h1]:text-display @2xl:[&_h1]:text-display-lg";
/** Text and media start and end where the content of a `Section` of the default width does. */
const HERO_SPLIT =
  "[&>div]:max-w-[calc(var(--container-5xl)-var(--spacing)*8)] [&>div]:grid-cols-1 @4xl:[&>div]:grid-cols-2";

function HeroBlock({ actions, media: slot, ...props }: HeroProps) {
  const media = filled(slot);
  return (
    <Hero
      {...props}
      actions={filled(actions)}
      media={media}
      className={cn(HERO, media && HERO_SPLIT)}
      animate={false}
    />
  );
}

function drawnIcon(name: string | undefined) {
  const Icon = name !== undefined && Object.hasOwn(SITE_ICONS, name) ? SITE_ICONS[name] : undefined;
  return Icon ? <Icon aria-hidden="true" /> : undefined;
}

const FEATURE_COLUMNS = {
  2: "sm:grid-cols-1 @xl:grid-cols-2",
  3: "sm:grid-cols-1 lg:grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3",
  4: "sm:grid-cols-1 lg:grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-4",
};

function FeatureGridBlock({
  features,
  columns = 3,
  ...props
}: Omit<FeatureGridProps, "features"> & {
  features: (Omit<Feature, "icon"> & { icon?: string })[];
}) {
  return (
    <FeatureGrid
      {...props}
      columns={columns}
      features={features.map((feature) => ({ ...feature, icon: drawnIcon(feature.icon) }))}
      className={FEATURE_COLUMNS[columns]}
      animate={false}
    />
  );
}

function StatsBandBlock(props: StatsBandProps) {
  return <StatsBand {...props} className="sm:grid-cols-1 @2xl:grid-cols-4" animate={false} />;
}

/** The panel fills the section, and a text link in it takes the ink of the panel. */
const PANEL = "w-full [--link:currentColor]";

function CTASectionBlock({ actions, ...props }: CTASectionProps) {
  return <CTASection {...props} actions={filled(actions)} className={PANEL} animate={false} />;
}

/** One binding per `@elabs-ai/components-marketing` type of the `site-safe` profile. */
export const MARKETING_A2UI_BINDINGS: Record<
  string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- erased at the catalog boundary; props are validated against the schema
  ComponentType<any>
> = {
  CTASection: CTASectionBlock,
  FeatureGrid: FeatureGridBlock,
  Hero: HeroBlock,
  StatsBand: StatsBandBlock,
};
