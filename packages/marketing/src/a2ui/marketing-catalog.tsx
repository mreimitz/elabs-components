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
import { useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import type { ComponentType, HTMLAttributes, ReactNode } from "react";

import { CTASection, type CTASectionProps } from "../cta-section";
import { FeatureGrid, type Feature, type FeatureGridProps } from "../feature-grid";
import { Faq } from "../faq";
import { Hero, type HeroProps } from "../hero";
import { PricingTable } from "../pricing-table";
import { StatsBand, type StatsBandProps } from "../stats-band";
import { Testimonial, type TestimonialProps } from "../testimonial";
import { SITE_ICONS } from "./site-icons";

/** A slot may hold an empty list, which the sections would take for content. */
const filled = (slot: ReactNode) => (Array.isArray(slot) && slot.length === 0 ? undefined : slot);

/**
 * The title has the two sizes of a level 1 `Heading`. No paper ground: a page is checked before
 * it goes out, and neither axe nor `checkDrawnColors` can read the contrast of text on a texture.
 */
const HERO =
  "bg-transparent py-16 sm:py-16 @2xl:py-24 [&_h1]:text-display @2xl:[&_h1]:text-display-lg";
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

function TestimonialBlock({ avatar, ...props }: TestimonialProps) {
  // Its own width decides the size of its type, also in a cell of a Grid.
  const large = props.size === "lg" ? "@container w-full" : undefined;
  return <Testimonial {...props} avatar={filled(avatar)} className={large} />;
}

/** A column as `resolveBindings` writes it, and as an author writes it beside inline rows. */
interface PricingColumn {
  key: string;
  label: string;
  format?: {
    style: "number" | "percent" | "currency";
    decimals?: number;
    currency?: string;
    abbreviate?: boolean;
  };
}
type PricingCell = string | number | boolean | null;

interface PricingTableBlockProps extends HTMLAttributes<HTMLDivElement> {
  columns?: PricingColumn[];
  /** One plan in each row, its name in the first cell. */
  rows?: PricingCell[][];
  highlight?: string;
  highlightLabel?: string;
  price?: string;
}

function PricingTableBlock({
  columns = [],
  rows = [],
  highlight,
  highlightLabel,
  price,
  ...props
}: PricingTableBlockProps) {
  const { t, formatNumber } = useLocale();
  const shown = (cell: PricingCell | undefined, format: PricingColumn["format"]) => {
    if (typeof cell !== "number") return cell;
    const { style, decimals, currency, abbreviate } = format ?? {};
    return formatNumber(cell, {
      // Without its currency an amount is a plain number: `Intl` would throw.
      ...(style === "currency" && currency ? { style, currency } : {}),
      ...(style === "percent" ? { style } : {}),
      ...(decimals === undefined
        ? {}
        : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
      ...(abbreviate ? { notation: "compact" } : {}),
    });
  };
  const priceAt = columns.findIndex(({ key }, at) => at > 0 && key === price);
  return (
    <PricingTable
      {...props}
      plans={rows.map((row) => ({
        name: String(shown(row[0], columns[0]?.format) ?? ""),
        featured: highlight !== undefined && row[0] === highlight,
        ...(priceAt > 0
          ? {
              price: shown(row[priceAt], columns[priceAt]!.format) ?? "—",
              // A price in words, such as "On request", is not "a month".
              period: typeof row[priceAt] === "number" ? columns[priceAt]!.label : undefined,
            }
          : {}),
      }))}
      groups={[
        {
          features: columns.flatMap(({ label, format }, at) =>
            at === 0 || at === priceAt
              ? []
              : [{ label, values: rows.map((row) => shown(row[at], format)) }],
          ),
        },
      ]}
      labels={{
        caption: t("marketing.pricingTable.caption"),
        feature: t("marketing.pricingTable.feature"),
        included: t("marketing.pricingTable.included"),
        notIncluded: t("marketing.pricingTable.notIncluded"),
        featured: highlightLabel ?? t("marketing.pricingTable.highlighted"),
      }}
    />
  );
}

/** One binding per `@elabs-ai/components-marketing` type of the `site-safe` profile. */
export const MARKETING_A2UI_BINDINGS: Record<
  string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- erased at the catalog boundary; props are validated against the schema
  ComponentType<any>
> = {
  CTASection: CTASectionBlock,
  Faq,
  FeatureGrid: FeatureGridBlock,
  Hero: HeroBlock,
  PricingTable: PricingTableBlock,
  StatsBand: StatsBandBlock,
  Testimonial: TestimonialBlock,
};
