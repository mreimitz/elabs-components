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
 */
import type { ComponentType, ReactNode } from "react";

import { CTASection, type CTASectionProps } from "../cta-section";
import { FeatureGrid, type Feature, type FeatureGridProps } from "../feature-grid";
import { Hero, type HeroProps } from "../hero";
import { StatsBand, type StatsBandProps } from "../stats-band";
import { SITE_ICONS } from "./site-icons";

/** A slot may hold an empty list, which the sections would take for content. */
const filled = (slot: ReactNode) => (Array.isArray(slot) && slot.length === 0 ? undefined : slot);

function HeroBlock({ actions, media, ...props }: HeroProps) {
  return <Hero {...props} actions={filled(actions)} media={filled(media)} animate={false} />;
}

function drawnIcon(name: string | undefined) {
  const Icon = name !== undefined && Object.hasOwn(SITE_ICONS, name) ? SITE_ICONS[name] : undefined;
  return Icon ? <Icon aria-hidden="true" /> : undefined;
}

function FeatureGridBlock({
  features,
  ...props
}: Omit<FeatureGridProps, "features"> & {
  features: (Omit<Feature, "icon"> & { icon?: string })[];
}) {
  return (
    <FeatureGrid
      {...props}
      features={features.map((feature) => ({ ...feature, icon: drawnIcon(feature.icon) }))}
      animate={false}
    />
  );
}

function StatsBandBlock(props: StatsBandProps) {
  return <StatsBand {...props} animate={false} />;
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
