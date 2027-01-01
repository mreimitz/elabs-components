import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { RevealGroup } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";

export interface Stat {
  value: ReactNode;
  label: ReactNode;
}

export interface StatsBandProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  stats: Stat[];
  /** Stagger the stat blocks in on mount. Motion-gated. Defaults to true. */
  animate?: boolean;
}

/** Band of headline numbers: one column on a phone, four from the `sm` breakpoint. */
export const StatsBand = forwardRef<HTMLDivElement, StatsBandProps>(function StatsBand(
  { stats, animate = true, className, ...props },
  ref,
) {
  const bandClassName = cn(
    "grid grid-cols-1 gap-8 rounded-2xl border bg-surface px-8 py-10 sm:grid-cols-4",
    className,
  );
  const blocks = stats.map((s, i) => (
    <div key={i} className="min-w-0 text-center break-words">
      <div className="text-3xl font-semibold tracking-tight text-foreground">{s.value}</div>
      <div className="mt-1 text-sm text-muted-foreground">{s.label}</div>
    </div>
  ));

  if (!animate) {
    return (
      <div ref={ref} className={bandClassName} {...props}>
        {blocks}
      </div>
    );
  }

  return (
    <RevealGroup
      ref={ref}
      appear="up"
      speed="base"
      staggerMs={80}
      className={bandClassName}
      {...props}
    >
      {blocks}
    </RevealGroup>
  );
});

StatsBand.displayName = "StatsBand";
