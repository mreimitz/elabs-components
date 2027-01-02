import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { Check, Minus } from "lucide-react";
import { contentKeys } from "../lib/content-keys";

/** Included, not included, or the limit itself ("Up to 10"). Nothing, or `null`, is a dash. */
export type PricingTableCell = ReactNode;

export interface PricingTablePlan {
  name: string;
  /** Who the plan is for. */
  description?: ReactNode;
  price?: ReactNode;
  /** What the price is for, such as "a month". */
  period?: ReactNode;
  action?: { label: ReactNode; href: string };
  /** Framed, and marked with `labels.featured`. */
  featured?: boolean;
}

export interface PricingTableFeature {
  label: ReactNode;
  /** One line under the label, in the wide table. */
  hint?: ReactNode;
  /** One for each plan, in the order of `plans`. */
  values: readonly PricingTableCell[];
}

export interface PricingTableGroup {
  label?: ReactNode;
  features: readonly PricingTableFeature[];
}

export interface PricingTableLabels {
  /** The name of the table, for a screen reader. */
  caption: string;
  /** The heading of the first column, for a screen reader. */
  feature: string;
  included: string;
  notIncluded: string;
  featured: string;
}

export const DEFAULT_PRICING_TABLE_LABELS: PricingTableLabels = {
  caption: "Features by plan",
  feature: "Feature",
  included: "Included",
  notIncluded: "Not included",
  featured: "Most popular",
};

export interface PricingTableProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  plans: readonly PricingTablePlan[];
  groups: readonly PricingTableGroup[];
  /** Keep the plans in view while the rows scroll. They get the page's ground. @default false */
  stickyHeader?: boolean;
  labels?: Partial<PricingTableLabels>;
}

function Value({ value, labels }: { value: PricingTableCell; labels: PricingTableLabels }) {
  if (typeof value !== "boolean")
    return <span className="text-body tabular-nums">{value ?? "—"}</span>;
  const Icon = value ? Check : Minus;
  return (
    <span className="inline-flex items-center justify-center">
      <Icon
        aria-hidden="true"
        className={cn("size-4", value ? "text-success" : "text-muted-foreground")}
      />
      <span className="sr-only">{value ? labels.included : labels.notIncluded}</span>
    </span>
  );
}

function Action({ plan, size }: { plan: PricingTablePlan; size?: "sm" }) {
  return plan.action ? (
    <Button
      asChild
      className="normal-case tracking-normal"
      size={size}
      variant={plan.featured ? "default" : "outline"}
    >
      <a href={plan.action.href}>{plan.action.label}</a>
    </Button>
  ) : null;
}

/**
 * Plans compared feature by feature: one column for each plan, and in a narrow container one card
 * for each. Both are in the HTML and CSS shows one of them, so it needs no JavaScript.
 */
export const PricingTable = forwardRef<HTMLDivElement, PricingTableProps>(function PricingTable(
  { plans, groups, stickyHeader = false, labels: given, className, ...props },
  ref,
) {
  const labels = { ...DEFAULT_PRICING_TABLE_LABELS, ...given };
  const planKeys = contentKeys(plans.map((plan) => plan.name));
  const groupKeys = contentKeys(groups.map((group) => group.label));
  const featureKeys = groups.map((group) => contentKeys(group.features.map((f) => f.label)));
  const ground = stickyHeader ? "bg-background" : "bg-transparent";
  return (
    <div
      ref={ref}
      data-slot="pricing-table"
      className={cn("@container w-full min-w-0", className)}
      {...props}
    >
      {/*
        The ui Table PARTS in a plain <table>: the `Table` root is a scroll region, and a sticky
        header would stick to that instead of the page.
      */}
      <table
        className="hidden w-full border-separate border-spacing-0 caption-bottom text-body @3xl:table"
        data-slot="pricing-table-matrix"
      >
        <caption className="sr-only">{labels.caption}</caption>
        <TableHeader className={cn("[&_tr]:border-0", stickyHeader && "sticky top-0 z-10")}>
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead
              className={cn(
                "h-auto w-[28%] border-b border-border-strong px-3 pb-4 align-bottom",
                ground,
              )}
              scope="col"
            >
              <span className="sr-only">{labels.feature}</span>
            </TableHead>
            {plans.map((plan, i) => (
              <TableHead
                className={cn(
                  "h-auto border-b border-border-strong px-3 pb-4 pt-3 align-top",
                  ground,
                  plan.featured &&
                    "rounded-t-lg border-x-2 border-t-2 border-primary border-b-border-strong",
                )}
                key={planKeys[i]}
                scope="col"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 text-subtitle font-semibold normal-case tracking-normal wrap-anywhere text-foreground">
                      {plan.name}
                    </span>
                    {plan.featured ? <Badge>{labels.featured}</Badge> : null}
                  </div>
                  {plan.description != null ? (
                    <span className="text-meta font-normal normal-case tracking-normal text-muted-foreground">
                      {plan.description}
                    </span>
                  ) : null}
                  {plan.price != null ? (
                    <span className="flex flex-col normal-case tracking-normal">
                      <span className="text-title font-semibold tabular-nums wrap-anywhere text-foreground">
                        {plan.price}
                      </span>
                      {plan.period != null ? (
                        <span className="text-meta font-normal text-muted-foreground">
                          {plan.period}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  <Action plan={plan} size="sm" />
                </div>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        {groups.map((group, g) => (
          <TableBody key={groupKeys[g]}>
            {group.label != null ? (
              <TableRow className="border-0 hover:bg-transparent">
                <TableHead className="h-auto bg-transparent pb-2 pt-6" scope="rowgroup">
                  <span className="block text-subtitle font-semibold normal-case tracking-normal text-foreground">
                    {group.label}
                  </span>
                </TableHead>
                {plans.map((plan, i) => (
                  <TableCell
                    className={cn("py-0", plan.featured && "border-x-2 border-x-primary")}
                    key={planKeys[i]}
                  />
                ))}
              </TableRow>
            ) : null}
            {group.features.map((feature, f) => {
              const last = g === groups.length - 1 && f === group.features.length - 1;
              return (
                <TableRow className="border-0" key={featureKeys[g]![f]}>
                  <TableHead
                    className="h-auto border-b border-border-strong bg-transparent py-3 font-normal"
                    scope="row"
                  >
                    <span className="block text-body normal-case tracking-normal wrap-anywhere text-foreground">
                      {feature.label}
                    </span>
                    {feature.hint != null ? (
                      <span className="block text-meta normal-case tracking-normal text-muted-foreground">
                        {feature.hint}
                      </span>
                    ) : null}
                  </TableHead>
                  {plans.map((plan, i) => (
                    <TableCell
                      className={cn(
                        "border-b border-border-strong py-3 text-center wrap-anywhere",
                        plan.featured && "border-x-2 border-x-primary",
                        plan.featured && last && "rounded-b-lg border-b-2 border-b-primary",
                      )}
                      key={planKeys[i]}
                    >
                      <Value labels={labels} value={feature.values[i]} />
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        ))}
      </table>

      <ul className="flex flex-col gap-4 @3xl:hidden" data-slot="pricing-table-cards">
        {plans.map((plan, i) => (
          <li key={planKeys[i]}>
            <Card className={cn(plan.featured && "border-2 border-primary")}>
              <CardContent className="flex flex-col gap-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 text-subtitle font-semibold wrap-anywhere">
                        {plan.name}
                      </span>
                      {plan.featured ? <Badge>{labels.featured}</Badge> : null}
                    </span>
                    {plan.description != null ? (
                      <span className="text-meta text-muted-foreground">{plan.description}</span>
                    ) : null}
                  </div>
                  {plan.price != null ? (
                    <p className="flex min-w-0 flex-col items-end">
                      <span className="max-w-full text-title font-semibold tabular-nums wrap-anywhere">
                        {plan.price}
                      </span>
                      {plan.period != null ? (
                        <span className="text-meta text-muted-foreground">{plan.period}</span>
                      ) : null}
                    </p>
                  ) : null}
                </div>
                <Action plan={plan} />
                <div className="flex flex-col gap-4">
                  {groups.map((group, g) => (
                    <div className="flex flex-col gap-4" key={groupKeys[g]}>
                      {group.label != null ? (
                        <p className="border-b border-border-strong pb-1 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                          {group.label}
                        </p>
                      ) : null}
                      <dl className="flex flex-col gap-4">
                        {group.features.map((feature, f) => (
                          <div
                            className="flex items-start justify-between gap-4 text-body"
                            key={featureKeys[g]![f]}
                          >
                            <dt
                              className={cn(
                                "min-w-0 wrap-anywhere",
                                f === group.features.length - 1 && "pb-1",
                              )}
                            >
                              {feature.label}
                            </dt>
                            <dd className="max-w-1/2 shrink-0 text-end wrap-anywhere">
                              <Value labels={labels} value={feature.values[i]} />
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
});

PricingTable.displayName = "PricingTable";
