"use client";

import { AssetFrame, Section } from "@elabs-ai/components-ui";
import type { ComponentType } from "react";

import { RichText } from "./rich-text";
import { SiteImage } from "./site-image";
import { SiteFooterBlock, SiteHeaderBlock } from "./site-frame";
import { SiteAlert, SiteCard, SiteHeading, SiteText } from "./site-layout";
import { SiteLink } from "./site-link";
import { SiteBreadcrumb, SiteTableOfContents } from "./site-wayfinding";

/**
 * What the `site-safe` profile's `@elabs-ai/components-ui` and `@elabs-ai/components-ai` types
 * render as. A page needs the bindings of the other packages it uses as well:
 *
 * ```ts
 * import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
 * import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
 * import { SITE_SAFE_PROFILE } from "@elabs-ai/components-ai/a2ui/core";
 *
 * const catalog = createA2uiCatalog(
 *   { ...SITE_SAFE_UI_BINDINGS, ...CHARTS_A2UI_BINDINGS, ...MARKETING_A2UI_BINDINGS },
 *   SITE_SAFE_PROFILE.components,
 * );
 * ```
 */
export const SITE_SAFE_UI_BINDINGS: Record<
  string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- erased at the catalog boundary; props are validated against the schema
  ComponentType<any>
> = {
  Alert: SiteAlert,
  AssetFrame,
  Breadcrumb: SiteBreadcrumb,
  Card: SiteCard,
  Heading: SiteHeading,
  Image: SiteImage,
  RichText,
  Section,
  SiteFooter: SiteFooterBlock,
  SiteHeader: SiteHeaderBlock,
  SiteLink,
  TableOfContents: SiteTableOfContents,
  Text: SiteText,
};
