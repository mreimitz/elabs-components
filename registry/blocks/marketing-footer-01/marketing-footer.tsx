import type { HTMLAttributes } from "react";
import { AppIcon } from "@elabs-ai/components-icons";
import { SiteFooter } from "@elabs-ai/components-ui";

export interface FooterColumn {
  title: string;
  links: { label: string; href: string }[];
}

export interface MarketingFooterProps extends HTMLAttributes<HTMLElement> {
  productName?: string;
  tagline?: string;
  columns?: FooterColumn[];
  /** The legal line's owner. The year is passed in so the block renders the same every time. */
  company?: string;
  year?: number;
}

const DEFAULT_COLUMNS: FooterColumn[] = [
  {
    title: "Product",
    links: [
      { label: "Route planning", href: "#routes" },
      { label: "Driver app", href: "#drivers" },
      { label: "Customs", href: "#customs" },
      { label: "Pricing", href: "#pricing" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "#about" },
      { label: "Customers", href: "#customers" },
      { label: "Careers", href: "#careers" },
      { label: "Contact", href: "#contact" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Documentation", href: "#docs" },
      { label: "Changelog", href: "#changelog" },
      { label: "System status", href: "#status" },
      { label: "Security", href: "#security" },
    ],
  },
];

/** The site footer: what it is in one line, where things are, and the legal row. */
export function MarketingFooter({
  productName = "Acme",
  tagline = "Logistics software for the day nothing goes to plan.",
  columns = DEFAULT_COLUMNS,
  company = "Acme Logistics B.V.",
  year = 2026,
  ...props
}: MarketingFooterProps) {
  return (
    <SiteFooter
      brand={{ name: productName, tagline, logo: <AppIcon height={24} title={productName} /> }}
      columns={columns}
      legal={["Privacy", "Terms", "Cookies"].map((label) => ({
        label,
        href: `#${label.toLowerCase()}`,
      }))}
      note={`© ${year} ${company}`}
      {...props}
    />
  );
}
