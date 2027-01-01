import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cn } from "./cn";

/** Every `--text-<role>` companion-key root declared by the token engine. */
function typeRolesFromThemesCss(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  const css = readFileSync(join(here, "../../../tokens/src/themes.css"), "utf8");
  const roles = new Set<string>();
  for (const m of css.matchAll(/^\s*--text-([a-z][a-z0-9-]*?)(?:--[a-z-]+)?:/gm))
    if (m[1]) roles.add(m[1]);
  return [...roles].sort();
}

describe("cn", () => {
  it("later utilities win for a genuine conflict (e.g. padding)", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
  });

  it("keeps semantic type-role and text-color independent (#187)", () => {
    expect(cn("text-kpi", "text-foreground")).toContain("text-kpi");
    expect(cn("text-kpi", "text-foreground")).toContain("text-foreground");
  });

  // #336: the CardDescription regression was NOT a tailwind-merge conflict — it
  // was an invalid, misspelled utility name that isn't a real Tailwind class,
  // which tailwind-merge's default `text-*` color group happily classified as
  // an unrecognized color and dropped in favor of whichever `text-<color>`
  // utility came later. `text-balance` is a real, already-registered Tailwind
  // utility that tailwind-merge groups under its own `text-wrap` conflict
  // group by default — no `cn.ts` registration is (or ever was) needed to
  // keep it independent from `text-<color>`.
  it("keeps text-balance and text-<color> independent regardless of order (#336)", () => {
    const colorFirst = cn("text-sm", "text-muted-foreground", "text-balance");
    expect(colorFirst).toContain("text-muted-foreground");
    expect(colorFirst).toContain("text-balance");

    const wrapFirst = cn("text-sm", "text-balance", "text-muted-foreground");
    expect(wrapFirst).toContain("text-muted-foreground");
    expect(wrapFirst).toContain("text-balance");
  });

  it("still dedupes conflicting text-wrap utilities against each other", () => {
    expect(cn("text-balance", "text-pretty")).toBe("text-pretty");
  });

  it("still dedupes conflicting text-<color> utilities against each other", () => {
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
  });

  it("keeps every type role beside a text colour, and lets a later role replace it", () => {
    for (const role of ["eyebrow", "kpi-sm", "display-lg", "heading-xs", "table-header"]) {
      expect(cn(`text-${role}`, "text-muted-foreground")).toBe(
        `text-${role} text-muted-foreground`,
      );
      expect(cn(`text-${role}`, "text-caption")).toBe("text-caption");
    }
  });

  // 2026-09-21 new-user test: the chart roles from RM-019 were never registered,
  // so `cn("text-chart-source", "text-chart-foreground-muted")` returned only the
  // colour and every ChartCard source row rendered at body size. The expected
  // list is read from themes.css so the next `--text-<role>` cannot drift either.
  it("registers every --text-<role> the token engine declares (chart roles included)", () => {
    const roles = typeRolesFromThemesCss();
    expect(roles).toContain("chart-source");
    expect(roles).toContain("chart-value");
    for (const role of roles) {
      expect(cn(`text-${role}`, "text-chart-foreground-muted"), role).toBe(
        `text-${role} text-chart-foreground-muted`,
      );
      expect(cn(`text-${role}`, "text-caption"), role).toBe("text-caption");
    }
  });

  it("lets a caller's utility replace a component-seam token default", () => {
    expect(cn("shadow-card", "shadow-none")).toBe("shadow-none");
    expect(cn("shadow-popover", "shadow-lg")).toBe("shadow-lg");
    expect(cn("shadow-dialog", "shadow-none")).toBe("shadow-none");
    expect(cn("rounded-badge", "rounded-md")).toBe("rounded-md");
    expect(cn("font-tabs-active", "font-bold")).toBe("font-bold");
    expect(cn("leading-(--card-title-leading)", "leading-tight")).toBe("leading-tight");
    expect(cn("tracking-(--table-header-tracking)", "tracking-wide")).toBe("tracking-wide");
    expect(cn("text-table-header-foreground", "text-foreground")).toBe("text-foreground");
  });

  // RM-207: tailwind-merge 2.x did not parse Tailwind v4's `(--var)` shorthand, so
  // `cn.ts` registered its own matcher for `leading` and `tracking`. 3.x knows the
  // shorthand for every utility. Both directions are asserted: as the loser the
  // class must go, as the winner it must remove what came before it.
  it("resolves leading-(--var) without a custom matcher (RM-207)", () => {
    expect(cn("leading-(--card-title-leading)", "leading-tight")).toBe("leading-tight");
    expect(cn("leading-tight", "leading-(--card-title-leading)")).toBe(
      "leading-(--card-title-leading)",
    );
  });

  it("resolves tracking-(--var) without a custom matcher (RM-207)", () => {
    expect(cn("tracking-(--table-header-tracking)", "tracking-wide")).toBe("tracking-wide");
    expect(cn("tracking-wide", "tracking-(--table-header-tracking)")).toBe(
      "tracking-(--table-header-tracking)",
    );
  });

  // The same gap outside leading/tracking, never worked around in `cn.ts` (2.x kept
  // both classes and stylesheet order picked the winner).
  it("resolves the (--var) shorthand and its typed form on other utilities (RM-207)", () => {
    expect(cn("w-3/4", "w-(--sidebar-width)")).toBe("w-(--sidebar-width)");
    expect(cn("text-(length:--x)", "text-caption", "text-foreground")).toBe(
      "text-caption text-foreground",
    );
  });

  // tailwind-merge 3 dropped `bg-gradient-to-*` from its background-image group,
  // so the class fell through to background colour and removed `bg-card` (the hero
  // BentoGridItem). `cn.ts` registers it again; colour and gradient must coexist.
  it("keeps a background colour beside a legacy bg-gradient-to-* class (RM-207)", () => {
    expect(cn("bg-card", "bg-gradient-to-br")).toBe("bg-card bg-gradient-to-br");
    expect(cn("bg-gradient-to-br from-primary/8", "bg-muted")).toBe(
      "bg-gradient-to-br from-primary/8 bg-muted",
    );
    expect(cn("bg-gradient-to-r", "bg-gradient-to-br")).toBe("bg-gradient-to-br");
    expect(cn("bg-gradient-to-r", "bg-linear-to-br")).toBe("bg-linear-to-br");
    expect(cn("bg-gradient-to-r", "bg-none")).toBe("bg-none");
  });
});
