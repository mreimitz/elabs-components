"use client";

import { useState, type ReactNode } from "react";
import { PricingTable } from "@elabs-ai/components-marketing";
import { SectionHeader, ToggleGroup, ToggleGroupItem } from "@elabs-ai/components-ui";

/** A cell of the matrix: included, not included, or a limit in words ("Up to 10"). */
export type CompareCell = boolean | string;

export interface ComparePlan {
  id: string;
  name: string;
  audience: string;
  /** Monthly price when billed monthly, or `null` for "talk to us". */
  monthly: number | null;
  cta: string;
  href: string;
  /** Marked "Most popular" in words and with a border — never colour alone. */
  featured?: boolean;
}

export interface CompareFeature {
  id: string;
  label: string;
  /** One line under the label for a feature that needs explaining. */
  hint?: string;
  /** One value per plan, in the plans' order. */
  values: CompareCell[];
}

export interface CompareGroup {
  id: string;
  label: string;
  features: CompareFeature[];
}

export interface MarketingPricingCompareProps {
  eyebrow?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  plans?: ComparePlan[];
  groups?: CompareGroup[];
  /** Share taken off when billed yearly, 0–1. */
  yearlyDiscount?: number;
  currency?: string;
  locale?: string;
  /** Under the matrix: what every plan has in common. */
  footnote?: ReactNode;
}

const DEFAULT_PLANS: ComparePlan[] = [
  {
    id: "starter",
    name: "Starter",
    audience: "One depot",
    monthly: 290,
    cta: "Start free",
    href: "#register",
  },
  {
    id: "business",
    name: "Business",
    audience: "A regional network",
    monthly: 890,
    cta: "Start free",
    href: "#register",
    featured: true,
  },
  {
    id: "scale",
    name: "Scale",
    audience: "Several countries",
    monthly: 2400,
    cta: "Start free",
    href: "#register",
  },
  {
    id: "enterprise",
    name: "Enterprise",
    audience: "One control tower",
    monthly: null,
    cta: "Talk to sales",
    href: "#contact",
  },
];

const DEFAULT_GROUPS: CompareGroup[] = [
  {
    id: "core",
    label: "Core",
    features: [
      {
        id: "parcels",
        label: "Parcels a month",
        values: ["Up to 5,000", "Up to 50,000", "Up to 500,000", "Unlimited"],
      },
      { id: "depots", label: "Depots", values: ["1", "Up to 10", "Up to 60", "Unlimited"] },
      { id: "routing", label: "Route planning and driver app", values: [true, true, true, true] },
      {
        id: "replanning",
        label: "Live re-planning",
        hint: "Routes rebuild when a stop slips or a vehicle drops out.",
        values: [false, true, true, true],
      },
      { id: "customs", label: "Customs module", values: [false, true, true, true] },
      {
        id: "forecast",
        label: "Demand forecast",
        hint: "Twelve weeks ahead, per depot, from your own history.",
        values: [false, false, true, true],
      },
    ],
  },
  {
    id: "collaboration",
    label: "Collaboration",
    features: [
      { id: "seats", label: "Seats", values: ["5", "25", "150", "Unlimited"] },
      { id: "portal", label: "Customer tracking portal", values: [true, true, true, true] },
      { id: "carriers", label: "Shared views for carriers", values: [false, true, true, true] },
      { id: "api", label: "API and webhooks", values: ["Read only", true, true, true] },
      { id: "workspaces", label: "Workspaces per region", values: [false, false, true, true] },
    ],
  },
  {
    id: "security",
    label: "Security",
    features: [
      { id: "sso", label: "Single sign-on (SAML)", values: [false, true, true, true] },
      { id: "scim", label: "SCIM provisioning", values: [false, false, true, true] },
      { id: "roles", label: "Custom roles", values: [false, false, true, true] },
      {
        id: "audit",
        label: "Audit log retention",
        values: ["30 days", "1 year", "3 years", "7 years"],
      },
      { id: "residency", label: "Data residency by region", values: [false, false, false, true] },
    ],
  },
  {
    id: "support",
    label: "Support",
    features: [
      {
        id: "email",
        label: "Email support",
        values: ["Next business day", "4 hours", "1 hour", "1 hour"],
      },
      { id: "phone", label: "Phone and chat", values: [false, true, true, true] },
      {
        id: "onboarding",
        label: "Guided onboarding",
        values: [false, "2 sessions", "Unlimited", "Unlimited"],
      },
      { id: "csm", label: "Named success manager", values: [false, false, true, true] },
      { id: "sla", label: "Uptime SLA", values: ["—", "99.9%", "99.95%", "99.99%"] },
    ],
  },
];

/**
 * The full feature matrix — three or four plans across the top with price and a button
 * that stay in view while the rows scroll, feature groups as row groups, and cells that say
 * "included", "not included" or the limit in words. The billing toggle recomputes every
 * price; the popular plan is named as such and framed. Below `@3xl` the same data stacks
 * into one card per plan so nothing scrolls sideways on a phone.
 */
export function MarketingPricingCompare({
  eyebrow = "Compare plans",
  title = "Everything in every plan, side by side",
  description = "Start on any plan and move up when the network grows. Prices exclude tax.",
  plans = DEFAULT_PLANS,
  groups = DEFAULT_GROUPS,
  yearlyDiscount = 0.2,
  currency = "USD",
  locale = "en-US",
  footnote = "Every plan includes unlimited tracking pages, two-factor sign-in and daily exports. Fourteen days free on Starter, Business and Scale.",
}: MarketingPricingCompareProps) {
  const [billing, setBilling] = useState<"monthly" | "yearly">("yearly");
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  });
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  const priceOf = (plan: ComparePlan) =>
    plan.monthly === null
      ? null
      : billing === "yearly"
        ? Math.round(plan.monthly * (1 - yearlyDiscount))
        : plan.monthly;
  const period = billing === "yearly" ? "a month, billed yearly" : "a month, billed monthly";

  return (
    <section
      className="@container mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-16"
      data-slot="marketing-pricing-compare"
    >
      <SectionHeader
        actions={
          <ToggleGroup
            aria-label="Billing period"
            onValueChange={(value) => value && setBilling(value as "monthly" | "yearly")}
            type="single"
            value={billing}
            variant="segmented"
          >
            <ToggleGroupItem value="monthly">Monthly</ToggleGroupItem>
            <ToggleGroupItem value="yearly">
              Yearly, save {percent.format(yearlyDiscount)}
            </ToggleGroupItem>
          </ToggleGroup>
        }
        as="h2"
        description={description}
        eyebrow={eyebrow}
        title={title}
      />

      <PricingTable
        groups={groups}
        plans={plans.map((plan) => {
          const price = priceOf(plan);
          return {
            name: plan.name,
            description: plan.audience,
            price: price === null ? "Custom" : money.format(price),
            period: price === null ? "Volume pricing" : period,
            action: { label: plan.cta, href: plan.href },
            featured: plan.featured,
          };
        })}
        stickyHeader
      />

      {footnote ? (
        <p
          className="text-meta text-muted-foreground text-pretty"
          data-slot="marketing-pricing-compare-footnote"
        >
          {footnote}
        </p>
      ) : null}
    </section>
  );
}
