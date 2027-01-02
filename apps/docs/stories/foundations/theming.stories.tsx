import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Database, LayoutDashboard, Users, Workflow } from "lucide-react";
import {
  BUILT_IN_THEME_DEFINITIONS,
  DECORATION_LEVELS,
  DEFAULT_DECORATION_LEVEL,
  DEFAULT_DENSITY,
  DEFAULT_MOTION_PREFERENCE,
  DEFAULT_THEME,
  defineTheme,
  DENSITIES,
  deriveTheme,
  groupThemeFamilies,
  type DecorationLevel,
  type DensityMode,
  type MotionPreference,
  MOTION_PREFERENCES,
  resolveThemeIsDark,
  ThemeProvider,
} from "@elabs-ai/components-tokens";
import {
  AppShell,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  NavUser,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ThemeSwitcher,
  TopNav,
  type Status,
} from "@elabs-ai/components-ui";
import { Bar, BarChart, BarXAxis, ChartCard, Grid } from "@elabs-ai/components-charts";
import { COMMUNITY_THEME_DEFINITIONS } from "../../.storybook/community-themes.generated";

/**
 * THEMING — how one set of components renders any number of different looks.
 *
 * A theme is a block of semantic token VALUES applied with the `data-theme`
 * attribute on a root element. `:root` is a neutral light base/fallback; each
 * theme is a `[data-theme="…"]` block. Components reference tokens
 * (`bg-background`, `text-muted-foreground`, `border-border`), never raw colors
 * — so re-theming is purely a token swap.
 *
 * **Theming is OPEN (ADR 0029).** `light` and `dark` are the two REFERENCE
 * themes shipped by `@elabs-ai/components-tokens`; they are the worked example, not
 * the menu. You author your own `[data-theme]` block, register it with
 * `<ThemeProvider themes={…}>`, and every component themes correctly with no
 * change to the library — see "Bring your own theme" below.
 *
 * Switch the shipped pair with the toolbar (the paint-roller control);
 * everything on the page re-colors because the same tokens resolve to new values.
 *
 * Orthogonal to color, three more dials live in the toolbar and write their own
 * root attributes: DECORATION (`data-decoration`, 0–10 reprographic texture),
 * DENSITY (`data-density`, spacing + type scale) and MOTION (`data-motion-pref`).
 */

const meta = {
  title: "Foundations/Theming",
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "How `data-theme` + semantic tokens give one component set any number of " +
          "looks — the two reference themes (light, dark), a theme you author " +
          "yourself, plus the orthogonal decoration / density / motion dials. Flip " +
          "the toolbar controls and watch the sample composition below adapt.",
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const DIALS = [
  {
    name: "Decoration",
    attr: "data-decoration",
    range: "0 – 10",
    blurb:
      "Reprographic drafting texture (grid / hatch / squared corners), hue-independent. 0 = plain; 8–10 = the full drawn look.",
  },
  {
    name: "Density",
    attr: "data-density",
    range: "compact · comfortable · spacious",
    blurb:
      "Rescales the spacing scale (`--spacing`) AND the type scale (`--type-factor`) together, so a surface tightens as a whole. Type moves at half spacing's rate, above a 13px body floor.",
  },
  {
    name: "Motion",
    attr: "data-motion-pref",
    range: "system · reduced · full",
    blurb:
      "Gates micro-interaction timing. Respects the OS reduce-motion request unless explicitly set to full.",
  },
] as const;

/**
 * A small but representative composition built ONLY from semantic token
 * utilities — a card on the page ground, with a heading, body, a muted caption,
 * a primary and secondary action, a status pill and a divider. Nothing here is
 * theme-specific: switch the toolbar theme (and try the decoration / density
 * dials) and every part re-skins automatically.
 */
function SampleComposition() {
  return (
    <div className="rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm">
      <div className="space-y-1">
        <h4 className="text-title text-foreground">Project overview</h4>
        <p className="m-0 text-body text-muted-foreground">
          A representative surface — card, text, actions and status — rendered entirely from
          semantic tokens.
        </p>
      </div>

      <div className="my-4 border-t border-border" />

      <div className="flex flex-wrap items-center gap-3">
        {/* Primary action — fill + paired foreground ink. */}
        <span className="inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-body font-medium text-primary-foreground">
          Primary action
        </span>
        {/* Secondary action — neutral fill. */}
        <span className="inline-flex items-center rounded-md bg-secondary px-3 py-1.5 text-body font-medium text-secondary-foreground">
          Secondary
        </span>
        {/* Outline control — border-strong is the sole structural cue (no fill). */}
        <span className="inline-flex items-center rounded-md border border-border-strong px-3 py-1.5 text-body text-foreground">
          Outline
        </span>
        {/* Status pill on a fill. Sits beside the primary action ON PURPOSE:
            --success and --primary are DIFFERENT roles and must not read as the
            same colour (#334). `data-status="complete"` is the same hook
            `StatusBadge` emits — under high decoration this is what
            lets decoration.css's [data-status] line-type channel (#391)
            distinguish it from the "Running" chip below once colour alone
            cannot (both are raw role fills, so the drawn-not-filled
            override collapses them to one identical appearance). */}
        <span
          data-status="complete"
          className="inline-flex items-center rounded-full bg-success px-2.5 py-0.5 text-meta font-medium text-success-foreground"
        >
          Active
        </span>
        {/* The other half of the #334 pair — an --info fill, next to the focus
            ring below, which must not read as the same colour either.
            `data-status="running"` — see the "Active" chip's comment above. */}
        <span
          data-status="running"
          className="inline-flex items-center rounded-full bg-info px-2.5 py-0.5 text-meta font-medium text-info-foreground"
        >
          Running
        </span>
        {/* On-surface status TEXT (uses the -text variant, not the fill). */}
        <span className="text-meta font-medium text-destructive-text">3 errors</span>
      </div>

      {/* A field carrying the focus ring at rest, so --ring can be compared with
          the "Running" (--info) chip above without holding focus (#334). The
          real control below it still shows the genuine focus-visible ring. */}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <span className="block text-meta text-muted-foreground">Focus ring (--ring)</span>
          <div className="h-9 w-40 rounded-md border border-input bg-background ring-2 ring-ring" />
        </div>
        <div className="space-y-1">
          <label htmlFor="theming-focus-demo" className="block text-meta text-muted-foreground">
            Tab into me
          </label>
          <input
            id="theming-focus-demo"
            name="theming-focus-demo"
            type="text"
            autoComplete="off"
            placeholder="Focus me…"
            className="h-9 w-40 rounded-md border border-input bg-background px-3 text-body text-foreground focus-ring"
          />
        </div>
      </div>

      <div className="mt-4 rounded-md bg-surface-muted p-3">
        <p className="m-0 text-caption text-muted-foreground">
          A recessed well (<code className="text-code">bg-surface-muted</code>) for secondary
          content.
        </p>
      </div>
    </div>
  );
}

export const Overview: Story = {
  name: "How theming works",
  render: () => (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2">
        <p className="m-0 text-body text-foreground">
          A theme is a set of semantic token <em>values</em> applied via the{" "}
          <code className="text-code">data-theme</code> attribute. Components reference tokens, so
          switching the theme re-colors everything below at once.
        </p>
        <p className="m-0 text-caption text-muted-foreground">
          Use the <strong>theme</strong> control in the toolbar to flip between themes, and the{" "}
          <strong>Decoration</strong> / <strong>Density</strong> / <strong>Motion</strong> dials to
          exercise the orthogonal axes.
        </p>
      </div>
      <SampleComposition />
    </div>
  ),
  // Rendered regression lock for #391 — "a role-fill collapse at high decoration
  // must ship a non-colour compensator". `getComputedStyle` DOES resolve
  // rendered background/border here (unlike the manual oklch→sRGB contrast
  // math elsewhere, which needs a canvas) because this asserts STRUCTURAL
  // inequality between two elements' resolved values, not a numeric contrast
  // ratio — the browser resolves both sides the same way, so a string
  // comparison stays valid even if the resolved format isn't literally oklch.
  //
  // Scoped to the "Active" (complete) / "Running" (running) chip pair —
  // the concrete, testable half of #391's acceptance criteria ("complete and
  // running are distinguishable without colour on the raw-fill surface"). A
  // "ring field vs info chip" comparison was considered (the RCA's evidence
  // table also names that pair) and deliberately left OUT of this hard
  // assertion: the ring-at-rest demo's `bg-background` and the info chip's
  // (decoration-overridden) `background-color: transparent` already differ
  // today, with or without this fix, so asserting "at least one property
  // differs" there would be vacuously true and would not exercise the
  // [data-status] channel at all — it would not catch a regression.
  //
  // MUST fail at pre-#391 high decoration — both chips are raw role
  // fills (`bg-success`/`bg-info`), so decoration.css's drawn-not-filled
  // override collapses them to one identical declaration set. MUST pass
  // after the fix (and at decoration 0, where colour alone
  // already separates them). Run under both theme globals via
  // `mcp__storybook__run-story-tests` / `pnpm --filter @elabs-ai/components-docs test-storybook`.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const completeChip = await canvas.findByText("Active");
    const runningChip = await canvas.findByText("Running");

    const completeStyle = getComputedStyle(completeChip);
    const runningStyle = getComputedStyle(runningChip);
    const completeBefore = getComputedStyle(completeChip, "::before");
    const runningBefore = getComputedStyle(runningChip, "::before");

    const differs =
      completeStyle.backgroundColor !== runningStyle.backgroundColor ||
      completeStyle.borderColor !== runningStyle.borderColor ||
      completeStyle.borderStyle !== runningStyle.borderStyle ||
      completeStyle.backgroundImage !== runningStyle.backgroundImage ||
      completeBefore.content !== runningBefore.content;

    await expect(
      differs,
      'the "Active" (complete) and "Running" (running) status chips must differ in at least one of background-color/border-color/border-style/background-image/::before-content — colour alone cannot carry this at high decoration (#391)',
    ).toBe(true);
  },
};

// ---------------------------------------------------------------------------
// Root setup — the four ThemeProvider props an app sets once, at the root
// ---------------------------------------------------------------------------

type RootSetupArgs = {
  theme: string;
  density: DensityMode;
  motionPref: MotionPreference;
  decoration: DecorationLevel;
};

/**
 * Mounts a REAL `ThemeProvider` from exactly these args, scoped to its own
 * wrapper (`attributeTarget`) so a control here never fights the Storybook
 * toolbar's own theme/density/motion/decoration globals. Remounted on every
 * args change (`key`) because all four props below are read once, at mount —
 * `defaultTheme` / `defaultDensity` / `defaultMotionPreference` /
 * `defaultDecoration` set the INITIAL value; after that the app owns it via
 * `useTheme()`, exactly like `BringYourOwnThemeDemo` above.
 */
function RootSetupDemo({ theme, density, motionPref, decoration }: RootSetupArgs) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setTarget} className="rounded-lg border border-border bg-background p-4">
      {target ? (
        <ThemeProvider
          key={`${theme}-${density}-${motionPref}-${decoration}`}
          attributeTarget={target}
          defaultTheme={theme}
          defaultDensity={density}
          defaultMotionPreference={motionPref}
          defaultDecoration={decoration}
          storageKey={null}
          motionStorageKey={null}
          decorationStorageKey={null}
          densityStorageKey={null}
          registerStorageKey={null}
        >
          <SampleComposition />
        </ThemeProvider>
      ) : null}
    </div>
  );
}

/**
 * The `ThemeProvider` root-mount props as a REAL story with Controls — not
 * only the toolbar switcher demo above, which drives Storybook's own globals
 * and never touches an actual `ThemeProvider` instance. Open the
 * **Controls** panel on this story and every value maps to a real prop on a
 * scoped `ThemeProvider` rendered below.
 */
export const RootSetup: StoryObj<RootSetupArgs> = {
  name: "Root setup",
  parameters: {
    docs: {
      description: {
        story:
          "The four props an app sets ONCE, at the root `<ThemeProvider>` — everything else " +
          "(the toolbar dials above, `ThemeSwitcher`, `useTheme()`) just calls the setters this " +
          "provider exposes at runtime. Flip a control below and it remounts a real, scoped " +
          "`ThemeProvider` with exactly those defaults. Pair with " +
          "[Foundations / Localization](?path=/docs/foundations-localization--docs) for the other " +
          "provider every app mounts at the same root.",
      },
    },
  },
  argTypes: {
    theme: {
      control: "select",
      options: BUILT_IN_THEME_DEFINITIONS.map((definition) => definition.value),
      description: "`defaultTheme` — the initial theme when nothing is persisted yet.",
      table: { category: "ThemeProvider", defaultValue: { summary: `"${DEFAULT_THEME}"` } },
    },
    density: {
      control: "select",
      options: DENSITIES,
      description: "`defaultDensity` — spacing AND the type scale move together (#340).",
      table: { category: "ThemeProvider", defaultValue: { summary: `"${DEFAULT_DENSITY}"` } },
    },
    motionPref: {
      control: "select",
      options: MOTION_PREFERENCES,
      description: "`defaultMotionPreference` — gates micro-interaction timing.",
      table: {
        category: "ThemeProvider",
        defaultValue: { summary: `"${DEFAULT_MOTION_PREFERENCE}"` },
      },
    },
    decoration: {
      control: { type: "select" },
      options: DECORATION_LEVELS,
      description: "`defaultDecoration` — reprographic drafting texture, 0 (plain) – 10 (full).",
      table: {
        category: "ThemeProvider",
        defaultValue: { summary: String(DEFAULT_DECORATION_LEVEL) },
      },
    },
  },
  args: {
    theme: DEFAULT_THEME,
    density: DEFAULT_DENSITY,
    motionPref: DEFAULT_MOTION_PREFERENCE,
    decoration: DEFAULT_DECORATION_LEVEL,
  },
  render: (args) => (
    <div className="space-y-4">
      <p className="m-0 max-w-prose text-caption text-muted-foreground">
        Every value below is a real <code className="text-code">ThemeProvider</code> prop — use the{" "}
        <strong>Controls</strong> panel to change them and watch the scoped region re-render.
      </p>
      <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-card p-4 text-code text-card-foreground">
        {`<ThemeProvider
  defaultTheme="${args.theme}"
  defaultDensity="${args.density}"
  defaultMotionPreference="${args.motionPref}"
  defaultDecoration={${args.decoration}}
>
  <App />
</ThemeProvider>`}
      </pre>
      <RootSetupDemo {...args} />
    </div>
  ),
  // Regression lock: each control genuinely reaches the scoped ThemeProvider
  // instance, not just the code sample above it.
  play: async ({ canvasElement }) => {
    const region = canvasElement.querySelector<HTMLElement>("[data-theme]");
    await waitFor(() => expect(region?.getAttribute("data-theme")).toBe(DEFAULT_THEME));
    // "comfortable" density and "system" motion are both the identity value —
    // the provider omits the attribute rather than writing it explicitly.
    await expect(region?.getAttribute("data-density")).toBeNull();
    await expect(region?.getAttribute("data-motion-pref")).toBeNull();
    // Decoration has no "unset" sentinel here (defaultDecoration={0} is an
    // explicit value, not the provider's own null/"follow theme" default), so
    // it's always written.
    await expect(region?.getAttribute("data-decoration")).toBe(String(DEFAULT_DECORATION_LEVEL));
  },
};

/*
 * ─── Shipped themes: one product screen per family ─────────────────────────
 *
 * Every registered family renders the SAME generic screen (top bar, left nav,
 * a chart, a small form, a table), built only from library components, so the
 * families are compared on shape and colour at once, not on swatches.
 *
 * The family list is the Storybook registry itself: the built-in Default pair
 * plus `COMMUNITY_THEME_DEFINITIONS`, which `pnpm gen` writes from repo-root
 * `themes/`. A new family therefore shows up here with no edit to this file.
 *
 * Each screen is its own frame with the theme on that frame's ROOT element,
 * exactly as an app applies it. A nested `[data-theme]` wrapper is not enough
 * for a faithful specimen: the radius, the shadow ramp and the type roles are
 * derived from theme values on `:root`, so a nested wrapper recolours but keeps
 * the page's shape.
 */

const SCREEN_NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "pipelines", label: "Pipelines", icon: Workflow },
  { id: "datasets", label: "Datasets", icon: Database },
  { id: "members", label: "Members", icon: Users },
] as const;

const SCREEN_RUNS_PER_DAY = [
  { day: "Mon", runs: 12 },
  { day: "Tue", runs: 18 },
  { day: "Wed", runs: 22 },
  { day: "Thu", runs: 21 },
  { day: "Fri", runs: 15 },
  { day: "Sat", runs: 6 },
  { day: "Sun", runs: 5 },
];

const SCREEN_RECENT_RUNS: readonly {
  id: string;
  pipeline: string;
  status: Status;
  owner: string;
  started: string;
  duration: string;
}[] = [
  {
    id: "r1",
    pipeline: "Nightly import",
    status: "complete",
    owner: "Alex Morgan",
    started: "02:00",
    duration: "4m 12s",
  },
  {
    id: "r2",
    pipeline: "Customer sync",
    status: "running",
    owner: "Sam Lee",
    started: "09:15",
    duration: "—",
  },
  {
    id: "r3",
    pipeline: "Usage rollup",
    status: "failed",
    owner: "Priya Shah",
    started: "08:40",
    duration: "1m 03s",
  },
  {
    id: "r4",
    pipeline: "Archive cleanup",
    status: "complete",
    owner: "Jordan Kim",
    started: "07:30",
    duration: "38s",
  },
  {
    id: "r5",
    pipeline: "Weekly report",
    status: "pending",
    owner: "Alex Morgan",
    started: "—",
    duration: "—",
  },
];

function ScreenSidebar({
  active,
  onNavigate,
}: {
  active: string;
  onNavigate: (id: string) => void;
}) {
  return (
    // A context-only provider: `Sidebar collapsible="none"` is a plain column
    // that sits in AppShell's `sidebar` slot, and NavUser still reads the
    // sidebar context it needs.
    <SidebarProvider frame="nested">
      <Sidebar collapsible="none" className="border-e border-sidebar-border">
        <SidebarHeader className="h-header justify-center border-b border-sidebar-border px-4">
          <span className="text-body font-semibold">Workspace</span>
        </SidebarHeader>
        <SidebarContent>
          <nav aria-label="Main">
            <SidebarGroup>
              <SidebarGroupLabel>Navigate</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {SCREEN_NAV.map((item) => (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        isActive={active === item.id}
                        aria-current={active === item.id ? "page" : undefined}
                        onClick={() => onNavigate(item.id)}
                      >
                        <item.icon aria-hidden="true" />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </nav>
        </SidebarContent>
        <SidebarFooter>
          <NavUser user={{ name: "Alex Morgan", email: "alex@example.com" }} />
        </SidebarFooter>
      </Sidebar>
    </SidebarProvider>
  );
}

function ScheduleRunForm() {
  const id = useId();
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Schedule a run</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(event) => event.preventDefault()}>
          <div className="space-y-2">
            <Label htmlFor={`${id}-pipeline`}>Pipeline</Label>
            <Input id={`${id}-pipeline`} placeholder="Nightly import" />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-frequency`}>Frequency</Label>
            <Select defaultValue="daily">
              <SelectTrigger id={`${id}-frequency`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hourly">Hourly</SelectItem>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="w-full">
            Schedule
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function RecentRunsTable() {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Recent runs</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Pipeline</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead className="text-end">Started</TableHead>
              <TableHead className="text-end">Duration</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SCREEN_RECENT_RUNS.map((run) => (
              <TableRow key={run.id}>
                <TableCell className="font-medium">{run.pipeline}</TableCell>
                <TableCell>
                  <StatusBadge status={run.status} />
                </TableCell>
                <TableCell>{run.owner}</TableCell>
                <TableCell className="text-end tabular-nums">{run.started}</TableCell>
                <TableCell className="text-end tabular-nums">{run.duration}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** The generic product screen every family renders. Brand-neutral on purpose. */
function ProductScreenSpecimen() {
  const [active, setActive] = useState<string>("pipelines");
  const title = SCREEN_NAV.find((item) => item.id === active)?.label ?? "";
  return (
    <AppShell
      sidebar={<ScreenSidebar active={active} onNavigate={setActive} />}
      topNav={
        <TopNav end={<Button size="sm">New pipeline</Button>}>
          <h1 className="text-subtitle font-semibold">{title}</h1>
        </TopNav>
      }
    >
      <div className="@container space-y-6 p-6">
        <div className="grid gap-6 @2xl:grid-cols-3">
          <ChartCard
            className="@2xl:col-span-2"
            titleAs="h2"
            title="Runs peak mid-week"
            description="Completed runs per day, last seven days."
            height={200}
          >
            <BarChart
              data={SCREEN_RUNS_PER_DAY}
              xDataKey="day"
              aspectRatio="auto"
              className="h-full"
              accessibleLabel="Completed runs per day"
            >
              <Grid horizontal />
              <Bar dataKey="runs" fill="var(--chart-1)" lineCap="round" />
              <BarXAxis />
            </BarChart>
          </ChartCard>
          <ScheduleRunForm />
        </div>
        <RecentRunsTable />
      </div>
    </AppShell>
  );
}

/** Built-in Default family first, then every generated community family. */
const SHOWCASE_FAMILIES = groupThemeFamilies([
  ...BUILT_IN_THEME_DEFINITIONS,
  ...COMMUNITY_THEME_DEFINITIONS,
]);

const SHOWCASE_SCREEN_EXPORT = "product-screen";

/**
 * The frame URL for one variant, or `undefined` outside the Storybook preview
 * page. Only `iframe.html` can render a story by id; the headless story runner
 * mounts stories elsewhere, and there an empty frame is the honest result.
 */
function specimenFrameSrc(storyId: string, globals: Record<string, string>): string | undefined {
  if (typeof window === "undefined" || !window.location.pathname.endsWith("/iframe.html")) {
    return undefined;
  }
  const encoded = Object.entries(globals)
    .filter(([, value]) => value !== "")
    .map(([key, value]) => `${key}:${value}`)
    .join(";");
  return `${window.location.pathname}?id=${encodeURIComponent(storyId)}&viewMode=story&globals=${encoded}`;
}

/**
 * The shared product screen on its own. `Shipped themes` below frames this
 * story once per family variant; with the toolbar it is also the quickest way
 * to look at a single family full size.
 */
export const ProductScreen: Story = {
  name: "Product screen",
  tags: ["!autodocs"],
  parameters: { layout: "fullscreen" },
  render: () => <ProductScreenSpecimen />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Pipelines");
    await expect(canvas.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
    await expect(canvas.getByRole("figure", { name: "Completed runs per day" })).toBeVisible();
    await expect(canvas.getByLabelText("Pipeline")).toBeInTheDocument();
    await expect(canvas.getByRole("combobox", { name: "Frequency" })).toBeInTheDocument();
    // Header row + one row per run.
    await expect(canvas.getAllByRole("row")).toHaveLength(SCREEN_RECENT_RUNS.length + 1);

    // The nav drives the page title, so the active row is real state.
    await userEvent.click(canvas.getByRole("button", { name: "Datasets" }));
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Datasets");
    await expect(canvas.getByRole("button", { name: "Datasets" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // Storybook runs this play function inside every "Shipped themes" frame
    // too, so it ends where the screen started.
    await userEvent.click(canvas.getByRole("button", { name: "Pipelines" }));
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Pipelines");
  },
};

export const ShippedThemes: Story = {
  name: "Shipped themes",
  render: (_args, context) => {
    const screenId = `${context.componentId}--${SHOWCASE_SCREEN_EXPORT}`;
    // Carry the other toolbar dials into every frame, so density and
    // decoration can be compared across families too.
    const dials = {
      density: String(context.globals.density ?? ""),
      decoration: String(context.globals.decoration ?? ""),
      motionPref: String(context.globals.motionPref ?? ""),
    };
    return (
      <div className="space-y-8">
        <p className="m-0 max-w-prose text-caption text-muted-foreground">
          Every registered family renders the same screen: the <strong>Default</strong> pair that
          ships in <code className="text-code">@elabs-ai/components-tokens</code>, then each
          downloadable family from the repo&rsquo;s <code className="text-code">themes/</code>{" "}
          folder, which <code className="text-code">pnpm gen</code> wires in. Each screen is its own
          frame with the theme on its root element, as an app applies it. Pass the variant value
          under each frame (the <code className="text-code">data-theme</code> value), never the
          display name, when setting a theme in code or through the Storybook globals.
        </p>
        {SHOWCASE_FAMILIES.map((family) => (
          <section key={family.id} className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="m-0 text-subtitle text-foreground">{family.label}</h2>
              <code className="text-meta text-muted-foreground">{family.id}</code>
            </div>
            {family.schemes.map((scheme) => {
              const variant = family[scheme]?.value ?? "";
              const schemeLabel = scheme === "dark" ? "Dark" : "Light";
              return (
                <figure key={variant} data-theme-variant={variant} className="m-0 space-y-2">
                  <iframe
                    title={`${family.label} ${schemeLabel}: product screen`}
                    src={specimenFrameSrc(screenId, { ...dials, theme: variant })}
                    loading="lazy"
                    className="block h-[40rem] w-full rounded-lg border border-border bg-background"
                  />
                  <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-meta text-muted-foreground">
                    <span>{schemeLabel}</span>
                    <code className="text-meta">{variant}</code>
                  </figcaption>
                </figure>
              );
            })}
          </section>
        ))}
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const variants = SHOWCASE_FAMILIES.flatMap((family) =>
      family.schemes.map((scheme) => family[scheme]?.value ?? ""),
    );
    // The Default pair plus every generated community family, light and dark.
    await expect(variants).toEqual(
      expect.arrayContaining([
        ...BUILT_IN_THEME_DEFINITIONS.map((definition) => definition.value),
        ...COMMUNITY_THEME_DEFINITIONS.map((definition) => definition.value),
      ]),
    );
    const frames = [...canvasElement.querySelectorAll("iframe")];
    await expect(frames).toHaveLength(variants.length);
    // One frame per variant, each with its own accessible name.
    await expect(new Set(frames.map((frame) => frame.title)).size).toBe(variants.length);
    for (const variant of variants) {
      await expect(
        canvasElement.querySelector(`[data-theme-variant="${variant}"] iframe`),
      ).not.toBeNull();
    }
  },
};

export const ShippingASubset: Story = {
  name: "Shipping a subset of the themes",
  render: () => (
    <div className="max-w-prose space-y-4">
      <p className="m-0 text-body text-foreground">
        A product that exposes only <em>some</em> of the shipped themes passes{" "}
        <code className="text-code">allowedThemes</code> to{" "}
        <code className="text-code">ThemeProvider</code>. One prop covers every path — don&rsquo;t
        hand-roll the filtering.
      </p>
      <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-card p-4 text-code text-card-foreground">
        {`<ThemeProvider allowedThemes={["light", "dark"]}>
  <App />
</ThemeProvider>`}
      </pre>
      <ul className="m-0 space-y-1.5 ps-5 text-caption text-muted-foreground">
        <li>
          <code className="text-code">useTheme().themes</code> lists only the allowed names — build
          switchers off that, never off a module-level constant.
        </li>
        <li>
          A persisted value for a now-hidden theme is rejected in the same mount pass that applies
          the theme, so it can never flash on boot.
        </li>
        <li>
          <code className="text-code">setTheme</code> with a disallowed name is a no-op that warns
          in development, and never writes it to storage.
        </li>
        <li>Omitting the prop is unchanged behaviour: the whole registry is available.</li>
      </ul>
      <p className="m-0 text-caption text-muted-foreground">
        <code className="text-code">ThemeSwitcher</code> renders the provider&rsquo;s registry, so
        it inherits the subset with <strong>no prop at all</strong>. Its own{" "}
        <code className="text-code">themes</code> prop is now purely an extra narrowing on top.
      </p>
      <p className="m-0 text-caption text-muted-foreground">
        <code className="text-code">allowedThemes</code> is the narrower of the two knobs. Prefer
        registering exactly the themes you ship via <code className="text-code">themes</code> —
        reach for <code className="text-code">allowedThemes</code> when one registry feeds several
        products that each surface a slice of it.
      </p>
    </div>
  ),
};

/**
 * The `[data-theme="sandstone"]` block for the demo below.
 *
 * DELIBERATELY PARTIAL, and it says so on the page: a real theme must define
 * every name in `THEME_TOKEN_NAMES` (123 of them), which is what
 * `pnpm check --rule theme-parity` holds the shipped themes to and what a consumer
 * asserts in their own test. What is declared here is the subset the sample
 * composition renders; anything omitted falls back to `:root` — the exact
 * failure mode a coverage assertion exists to catch, shown honestly rather than
 * hidden behind a hand-copied wall of 123 declarations that would go stale.
 */
const SANDSTONE_CSS = `
[data-theme="sandstone"] {
  color-scheme: light;

  --background: oklch(0.97 0.014 85);
  --foreground: oklch(0.28 0.03 60);
  --card: oklch(0.99 0.008 85);
  --card-foreground: oklch(0.28 0.03 60);
  --surface-muted: oklch(0.94 0.02 82);
  --muted: oklch(0.93 0.02 82);
  --muted-foreground: oklch(0.5 0.03 62);

  --primary: oklch(0.55 0.13 42);
  --primary-foreground: oklch(0.99 0.008 85);
  --primary-text: oklch(0.47 0.12 42);
  --secondary: oklch(0.92 0.025 80);
  --secondary-foreground: oklch(0.32 0.04 60);

  --border: oklch(0.88 0.02 80);
  --border-strong: oklch(0.7 0.03 72);
  --input: oklch(0.88 0.02 80);
  --ring: oklch(0.62 0.12 42);

  --success: oklch(0.52 0.13 150);
  --success-foreground: oklch(0.99 0.008 85);
  --info: oklch(0.52 0.12 240);
  --info-foreground: oklch(0.99 0.008 85);
  --destructive-text: oklch(0.48 0.17 28);
}
`;

/** A consumer theme, declared exactly as a consuming app would declare it. */
const sandstone = defineTheme({
  value: "sandstone",
  label: "Sandstone",
  dark: false,
  description: "A demo theme authored outside the library — warm clay on a sand ground.",
});

/**
 * Registers a third theme at runtime and renders it beside the reference pair.
 *
 * Scoped on purpose: `attributeTarget` points at this story's own wrapper, so
 * the demo writes `data-theme` on that element instead of `<html>` and never
 * fights the Storybook toolbar. Storage keys are disabled for the same reason —
 * a docs demo must not persist over the reader's real preference.
 *
 * The `target && …` guard is load-bearing, not defensive noise: `ThemeProvider`
 * applies the theme in a mount-once effect, and a ref is null on the first
 * render — so mounting the provider immediately would apply the theme to
 * `<html>` (the `attributeTarget = null` default) and never re-apply it to the
 * element once the ref lands. Mounting the provider on the second pass is the
 * pattern any scoped `attributeTarget` needs today.
 */
function BringYourOwnThemeDemo() {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);

  return (
    <>
      <style>{SANDSTONE_CSS}</style>
      <div ref={setTarget} className="rounded-lg border border-border bg-background p-4">
        {target ? (
          <ThemeProvider
            themes={[...BUILT_IN_THEME_DEFINITIONS, sandstone]}
            defaultTheme="sandstone"
            attributeTarget={target}
            storageKey={null}
            motionStorageKey={null}
            decorationStorageKey={null}
            densityStorageKey={null}
            registerStorageKey={null}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="m-0 text-caption text-muted-foreground">
                This region is themed by its own provider — one of its themes is authored here.
              </p>
              <ThemeSwitcher mode="dropdown" showSystem={false} />
            </div>
            <SampleComposition />
          </ThemeProvider>
        ) : null}
      </div>
    </>
  );
}

export const BringYourOwnTheme: Story = {
  name: "Bring your own theme",
  render: () => (
    <div className="space-y-5">
      <div className="max-w-prose space-y-2">
        <p className="m-0 text-body text-foreground">
          Theme names are <strong>open</strong> (ADR 0029). A theme is any{" "}
          <code className="text-code">[data-theme=&quot;…&quot;]</code> block covering the token
          contract, registered on the provider. Nothing in the library needs to know its name.
        </p>
        <p className="m-0 text-caption text-muted-foreground">
          Below, a <code className="text-code">sandstone</code> theme is defined in this story file
          and offered alongside the two reference themes. Pick it in the switcher — the whole region
          re-colors, and the switcher labels, iconography and &ldquo;System&rdquo; resolution all
          work with no library change.
        </p>
      </div>

      <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-card p-4 text-code text-card-foreground">
        {`/* 1. Author the block — every name in THEME_TOKEN_NAMES. */
[data-theme="sandstone"] {
  color-scheme: light;
  --background: oklch(0.97 0.014 85);
  /* … */
}

/* 2. Describe it. */
const sandstone = defineTheme({
  value: "sandstone", label: "Sandstone", dark: false,
});

/* 3. Register it. \`themes\` REPLACES the default registry —
      spread the built-ins to keep them. */
<ThemeProvider themes={[...BUILT_IN_THEME_DEFINITIONS, sandstone]}>
  <App />
</ThemeProvider>`}
      </pre>

      <BringYourOwnThemeDemo />

      <ul className="m-0 max-w-prose space-y-1.5 ps-5 text-caption text-muted-foreground">
        <li>
          <strong>Cover the contract.</strong> Assert your stylesheet defines every{" "}
          <code className="text-code">THEME_TOKEN_NAMES</code> entry in your own test — a missing
          token silently falls back to <code className="text-code">:root</code> and usually looks
          wrong. The <code className="text-code">sandstone</code> block above is deliberately
          partial, so a few values here come from that fallback.
        </li>
        <li>
          <strong>
            Declare <code className="text-code">color-scheme</code>.
          </strong>{" "}
          It is how the library answers &ldquo;is this theme dark&rdquo; for a theme it has never
          heard of — native scrollbars and controls follow it, and so do Monaco, map basemaps and
          toasts.
        </li>
        <li>
          <strong>
            Keep <code className="text-code">dark</code> in agreement
          </strong>{" "}
          with that declaration. The flag drives switcher iconography and which theme
          &ldquo;System&rdquo; picks.
        </li>
        <li>
          Ship <em>only</em> your themes by omitting the built-in spread — the registry is replaced,
          not extended.
        </li>
      </ul>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Radix portals the menu to <body>, outside the story canvas.
    const doc = within(canvasElement.ownerDocument.body);

    // The consumer theme is offered by a switcher that was given no `themes`
    // prop — i.e. it came from the PROVIDER's registry.
    await userEvent.click(canvas.getByRole("button", { name: "Theme" }));
    const menu = await doc.findByRole("menu");
    await expect(within(menu).getByText("Sandstone")).toBeInTheDocument();
    await expect(within(menu).getByText("Light")).toBeInTheDocument();

    // Picking a reference theme, then the consumer theme, applies each in turn —
    // on the SCOPED target, never the document root (which the toolbar owns).
    const region = canvasElement.querySelector<HTMLElement>("[data-theme]");
    await expect(region).not.toBeNull();
    const rootTheme = canvasElement.ownerDocument.documentElement.getAttribute("data-theme");

    // `waitFor`: the switch runs inside `document.startViewTransition`, so the
    // attribute write lands a frame later than the click.
    await userEvent.click(await doc.findByRole("menuitem", { name: /light/i }));
    await waitFor(() => expect(region?.getAttribute("data-theme")).toBe("light"));

    // `find`, not `get`: Radix keeps the page outside the menu `aria-hidden`
    // until the dismiss settles, and an aria-hidden subtree is invisible to
    // byRole — a synchronous read here is a flake, not an assertion.
    await userEvent.click(await canvas.findByRole("button", { name: "Theme" }));
    await userEvent.click(await doc.findByRole("menuitem", { name: /sandstone/i }));
    await waitFor(() => expect(region?.getAttribute("data-theme")).toBe("sandstone"));

    // The scoping actually held: the document root still carries whatever the
    // toolbar set. A provider that leaked to <html> would have overwritten it.
    await expect(canvasElement.ownerDocument.documentElement.getAttribute("data-theme")).toBe(
      rootTheme,
    );

    // Wait for Radix to unwind the `aria-hidden` it puts on the rest of the page
    // while the menu is open. axe runs AFTER the play function, and a wrapper
    // still carrying `aria-hidden` around focusable content is a real
    // `aria-hidden-focus` violation — it is the dismiss that is unfinished, not
    // the markup that is wrong, so the fix is to await it, never to exempt it.
    await waitFor(() =>
      expect(canvasElement.ownerDocument.querySelector("[data-aria-hidden]")).toBeNull(),
    );
  },
};

const REPO_URL = "https://github.com/mreimitz/elabs-components";

/** A plain external docs link, styled with tokens only. */
function DocLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="focus-ring rounded-sm text-primary-text underline underline-offset-2"
    >
      {children}
    </a>
  );
}

// The ways to get a theme beyond the reference pair, in the order most people want them.
const THEME_ROUTES = [
  {
    title: "Use a ready-made theme family",
    when: "A downloadable family already matches the brand (Ocean, Qlik, Snowflake).",
    how: "Copy its folder from themes/ into your app, import its stylesheets, spread its theme list into ThemeProvider.",
    link: { href: `${REPO_URL}/tree/main/themes#readme`, label: "Theme families" },
  },
  {
    title: "Create a theme from a brand (AI)",
    when: "You have a brand name, website links, brand guidelines, a logo or screenshots.",
    how: "In Claude Code, ask for the brand-ui-create-theme skill from the brand-ui plugin (/create-theme <name> <links, files> in this repo). It researches the sources and proposes a sourced light/dark family; nothing is written until you approve.",
    link: {
      href: `${REPO_URL}/blob/main/skills/brand-ui-create-theme/SKILL.md`,
      label: "brand-ui-create-theme skill",
    },
  },
  {
    title: "Update an existing theme family (AI)",
    when: "A family exists but the brand changed, or a value looks off.",
    how: "Ask for the brand-ui-update-theme skill (/update-theme <family> <links, files, what should change> in this repo). You get a per-token current → proposed diff with sources; edits land only after approval.",
    link: {
      href: `${REPO_URL}/blob/main/skills/brand-ui-update-theme/SKILL.md`,
      label: "brand-ui-update-theme skill",
    },
  },
  {
    title: "Scaffold a family by hand",
    when: "You want to author the token values yourself.",
    how: 'In this repo: pnpm theme:new <slug> --label "Name" [--hue 0-360] [--only light|dark] [--preset flat], then pnpm check --rule community-themes and pnpm gen.',
    link: { href: `${REPO_URL}/blob/main/themes/README.md`, label: "Authoring guide" },
  },
  {
    title: "Derive from one colour, or override at runtime",
    when: "Only a primary colour is known, or it arrives per tenant at runtime.",
    how: "deriveTheme(…) builds a full theme from one colour; ThemeProvider tokenOverrides patches tokens live. Both are shown further down this page.",
    link: null,
  },
] as const;

export const CreateOrUpdateATheme: Story = {
  name: "Create or update a theme",
  render: () => (
    <div className="space-y-4">
      <p className="m-0 max-w-prose text-body text-foreground">
        You rarely hand-write a <code className="text-code">[data-theme]</code> block from zero.
        Pick the route that matches what you start with.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {THEME_ROUTES.map((route) => (
          <div
            key={route.title}
            className="space-y-1.5 rounded-lg border border-border bg-card p-4"
          >
            <h4 className="m-0 text-subtitle text-card-foreground">{route.title}</h4>
            <p className="m-0 text-caption text-muted-foreground">
              <strong>When:</strong> {route.when}
            </p>
            <p className="m-0 text-caption text-card-foreground">{route.how}</p>
            {route.link ? (
              <p className="m-0 text-caption">
                <DocLink href={route.link.href}>{route.link.label}</DocLink>
              </p>
            ) : null}
          </div>
        ))}
      </div>
      <p className="m-0 max-w-prose text-caption text-muted-foreground">
        The AI routes ship in the brand-ui Claude plugin (
        <DocLink href={`${REPO_URL}/blob/main/docs/SKILLS.md`}>skills guide</DocLink>). Every route
        ends in the same contract: every token covered, a matching{" "}
        <code className="text-code">color-scheme</code>, and AA-contrast ink pairs.
      </p>
    </div>
  ),
};

/**
 * A tenant's runtime brand color — deliberately far from the shipped themes'
 * own `--primary` (a brand lime), so the swatch's color change is unambiguous
 * regardless of which reference theme the Storybook toolbar has active.
 */
const TENANT_COLORS = {
  acme: "oklch(0.55 0.18 250)", // blue
  globex: "oklch(0.62 0.2 25)", // red/orange
} as const;
type TenantId = keyof typeof TENANT_COLORS;

/**
 * Runtime `tokenOverrides` (#17, ADR 0031) driving a scoped brand patch — the
 * multi-tenant/white-label scenario the feature exists for: a tenant's brand
 * color is not known until an admin picks it or a lookup resolves, so it
 * can't live in a build-time `[data-theme]` block the way `BringYourOwnTheme`
 * above demonstrates.
 *
 * Deliberately mirrors the CALLBACK-REF pattern from `BringYourOwnThemeDemo`
 * — `attributeTarget` starts `null` until `ref={setTarget}` resolves — but,
 * UNLIKE that demo, mounts `ThemeProvider` from the very first render rather
 * than gating on `target &&`. That is intentional: it is exactly the shape
 * that used to leak the override onto `<html>` permanently, because the
 * effect's fallback to `document.documentElement` on the first (null-target)
 * run was never cleaned up once the ref resolved (ADR 0031 Amendment,
 * 2026-08-30). The play function below asserts the document root never
 * carries the override, in a REAL rendered browser — the "verified only
 * statically, never observed rendering" gap that fix round's review named.
 */
function RuntimeTokenOverridesDemo() {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [tenant, setTenant] = useState<TenantId | null>("acme");
  const [previewOpen, setPreviewOpen] = useState(true);

  const overrides = tenant ? { "--primary": TENANT_COLORS[tenant] } : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={tenant === "acme" ? "default" : "outline"}
          onClick={() => {
            setTenant("acme");
            setPreviewOpen(true);
          }}
        >
          Acme (blue)
        </Button>
        <Button
          size="sm"
          variant={tenant === "globex" ? "default" : "outline"}
          onClick={() => {
            setTenant("globex");
            setPreviewOpen(true);
          }}
        >
          Globex (red)
        </Button>
        <Button size="sm" variant="outline" onClick={() => setTenant(null)}>
          No override
        </Button>
        <Button size="sm" variant="outline" onClick={() => setPreviewOpen((open) => !open)}>
          {previewOpen ? "Close" : "Open"} tenant preview
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className="block text-meta text-muted-foreground">
            Reference — the theme&rsquo;s own <code className="text-code">--primary</code>,
            untouched
          </span>
          <div
            data-testid="reference-swatch"
            aria-hidden="true"
            className="h-12 w-full rounded-md bg-primary"
          />
        </div>

        {/*
         * `bg-background` is load-bearing, not decoration. The nested
         * `ThemeProvider` writes `data-theme` onto THIS element, so every token
         * inside it — including the caption's `--muted-foreground` — resolves
         * against that inner scope while the element itself would otherwise
         * keep showing the OUTER page's ground. Under a dark page that painted
         * light-theme caption ink on a dark ground and axe measured 2.95:1, a
         * real 1.4.3 failure. A region that installs its own token scope must
         * paint its own ground.
         */}
        <div
          ref={setTarget}
          className="space-y-1.5 rounded-lg border border-border bg-background p-2"
        >
          <span className="block text-meta text-muted-foreground">
            Tenant preview {previewOpen ? "(open)" : "(closed)"}
          </span>
          {previewOpen ? (
            <ThemeProvider
              attributeTarget={target}
              tokenOverrides={overrides}
              storageKey={null}
              motionStorageKey={null}
              decorationStorageKey={null}
              densityStorageKey={null}
              registerStorageKey={null}
            >
              <div
                data-testid="primary-swatch"
                aria-hidden="true"
                className="h-12 w-full rounded-md bg-primary"
              />
            </ThemeProvider>
          ) : (
            <div
              data-testid="primary-swatch"
              aria-hidden="true"
              className="h-12 w-full rounded-md bg-primary"
            />
          )}
        </div>
      </div>
    </div>
  );
}

export const RuntimeTokenOverrides: Story = {
  name: "Runtime token overrides",
  render: () => (
    <div className="space-y-5">
      <div className="max-w-prose space-y-2">
        <p className="m-0 text-body text-foreground">
          <code className="text-code">tokenOverrides</code> patches one or two tokens at{" "}
          <strong>runtime</strong> — for a value not known until the app boots (a tenant&rsquo;s
          brand color from a lookup, an admin-picked accent) — unlike{" "}
          <code className="text-code">BringYourOwnTheme</code> above, which needs the value at{" "}
          <strong>build</strong> time (issue #17, ADR 0031).
        </p>
        <p className="m-0 text-caption text-muted-foreground">
          It layers over whichever theme is active — no{" "}
          <code className="text-code">[data-theme]</code> block to author, no{" "}
          <code className="text-code">THEME_TOKEN_NAMES</code> coverage required. Pick a tenant
          below; only <code className="text-code">--primary</code> is forced, everything else keeps
          coming from the active reference theme.
        </p>
      </div>

      <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-card p-4 text-code text-card-foreground">
        {`<ThemeProvider tokenOverrides={{ "--primary": tenant.brandColor }}>
  <App />
</ThemeProvider>`}
      </pre>

      <RuntimeTokenOverridesDemo />

      <ul className="m-0 max-w-prose space-y-1.5 ps-5 text-caption text-muted-foreground">
        <li>
          <strong>Partial, not a replacement.</strong> Only the keys you pass are forced; every
          other token keeps coming from the active theme.
        </li>
        <li>
          <strong>
            Values are validated too (<code className="text-code">CSS.supports</code>)
          </strong>
          , not just keys — an invalid value is rejected with a console warning instead of silently
          resolving to <code className="text-code">unset</code>.
        </li>
        <li>
          <strong>Cleared when the target changes, and on unmount</strong> — closing the tenant
          preview above removes the override instead of leaving it stuck.
        </li>
      </ul>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const docRoot = canvasElement.ownerDocument.documentElement;

    const referenceColor = () =>
      getComputedStyle(canvas.getByTestId("reference-swatch")).backgroundColor;
    const primaryColor = () =>
      getComputedStyle(canvas.getByTestId("primary-swatch")).backgroundColor;

    // Initial state: Acme (blue) is active, so the tenant swatch reads
    // differently from the untouched reference.
    await waitFor(() => expect(primaryColor()).not.toBe(referenceColor()));
    // I2 regression lock, in a REAL rendered browser (static review alone
    // could not verify this): the override never lands on the document root,
    // even though `attributeTarget` started `null` on the first render — see
    // the component doc comment above for why that shape used to leak.
    await expect(docRoot.style.getPropertyValue("--primary")).toBe("");

    // "No override" restores the theme's own value — swatches match again.
    await userEvent.click(canvas.getByRole("button", { name: "No override" }));
    await waitFor(() => expect(primaryColor()).toBe(referenceColor()));

    // Globex (red) diverges again.
    await userEvent.click(canvas.getByRole("button", { name: "Globex (red)" }));
    await waitFor(() => expect(primaryColor()).not.toBe(referenceColor()));
    await expect(docRoot.style.getPropertyValue("--primary")).toBe("");

    // I3 regression lock: closing the preview UNMOUNTS the provider — the
    // override must be cleared, not left stuck on the target.
    await userEvent.click(canvas.getByRole("button", { name: "Close tenant preview" }));
    await waitFor(() => expect(primaryColor()).toBe(referenceColor()));

    // Reopening re-applies it.
    await userEvent.click(canvas.getByRole("button", { name: "Open tenant preview" }));
    await waitFor(() => expect(primaryColor()).not.toBe(referenceColor()));
    await expect(docRoot.style.getPropertyValue("--primary")).toBe("");
  },
};

/**
 * `deriveTheme` (issue #39) turns ONE brand colour into a coherent, AA-safe
 * `tokenOverrides` patch — for a tenant/white-label picker that only has a
 * brand colour, not a full set of hand-picked hover/active/focus values the
 * way `RuntimeTokenOverridesDemo` above hard-codes just `--primary`. Picking a
 * tenant recomputes `--primary-foreground`/`--accent`/`--accent-foreground`/
 * `--ring` from that one seed and hands the result straight to the same
 * `tokenOverrides` prop.
 *
 * **Scope note (issue #91):** this demo's own `ThemeProvider` below never sets
 * a `defaultTheme`, so it always renders on the `light` reference theme's own
 * background — the SAME background `deriveTheme` assumes when `background`
 * is omitted, which is why the two agree here. This demo intentionally does
 * NOT show the cross-theme case (deriving once and reusing the result while a
 * DIFFERENT theme is active) — `deriveTheme`'s 3:1 proof does not cover that;
 * see `docs/CONSUMING.md` §5.3 for the "derive again per background, swap the
 * result" pattern a theme-switching consumer needs. The derivation is wrapped
 * in `useMemo` below so it recomputes (and re-warns) only when `tenant`
 * actually changes, not on every render.
 */
function DeriveThemeDemo() {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [tenant, setTenant] = useState<TenantId>("acme");

  const overrides = useMemo(() => deriveTheme({ primary: TENANT_COLORS[tenant] }), [tenant]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={tenant === "acme" ? "default" : "outline"}
          onClick={() => setTenant("acme")}
        >
          Acme (blue)
        </Button>
        <Button
          size="sm"
          variant={tenant === "globex" ? "default" : "outline"}
          onClick={() => setTenant("globex")}
        >
          Globex (red)
        </Button>
      </div>

      {/*
       * `bg-background`: the nested `ThemeProvider` scopes its tokens to this
       * element, so it has to paint the ground those tokens assume — otherwise
       * the labels below render in the inner scope's ink on the outer page's
       * ground (measured at 2.95:1 under a dark page).
       */}
      <div ref={setTarget} className="rounded-lg border border-border bg-background p-4">
        {target ? (
          <ThemeProvider
            attributeTarget={target}
            tokenOverrides={overrides}
            storageKey={null}
            motionStorageKey={null}
            decorationStorageKey={null}
            densityStorageKey={null}
            registerStorageKey={null}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <span className="block text-meta text-muted-foreground">
                  <code className="text-code">--primary</code>
                </span>
                <div
                  data-testid="derived-primary-swatch"
                  className="flex h-12 w-full items-center justify-center rounded-md bg-primary text-caption text-primary-foreground"
                >
                  Primary
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="block text-meta text-muted-foreground">
                  <code className="text-code">--accent</code>
                </span>
                <div
                  data-testid="derived-accent-swatch"
                  className="flex h-12 w-full items-center justify-center rounded-md bg-accent text-caption text-accent-foreground"
                >
                  Accent
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="block text-meta text-muted-foreground">
                  <code className="text-code">--ring</code>
                </span>
                <div
                  data-testid="derived-ring-swatch"
                  className="h-12 w-full rounded-md bg-card ring-2 ring-ring ring-offset-2 ring-offset-background"
                />
              </div>
            </div>
          </ThemeProvider>
        ) : null}
      </div>
    </div>
  );
}

export const DeriveTheme: Story = {
  name: "Derive theme from one colour",
  render: () => (
    <div className="space-y-5">
      <div className="max-w-prose space-y-2">
        <p className="m-0 text-body text-foreground">
          <code className="text-code">deriveTheme({"{ primary, background }"})</code> derives a
          complete hover/active/focus patch from ONE seed colour — for a tenant who has only a brand
          colour, not a full palette (issue #39).
        </p>
        <p className="m-0 text-caption text-muted-foreground">
          Pick a tenant below: every swatch recomputes from that single{" "}
          <code className="text-code">primary</code> value. Every foreground value shown is provably
          AA-compliant against ANY background (see{" "}
          <code className="text-code">derive-theme.test.ts</code>), never merely assumed so —{" "}
          <code className="text-code">--ring</code> is provably ≥3:1 too, but only against the ONE{" "}
          <code className="text-code">background</code> this call used, not against every theme your
          app might switch to at runtime (issue #91; see below).
        </p>
      </div>

      <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-card p-4 text-code text-card-foreground">
        {`const overrides = deriveTheme({ primary: tenant.brandColor });
<ThemeProvider tokenOverrides={overrides}>
  <App />
</ThemeProvider>`}
      </pre>

      <DeriveThemeDemo />

      <ul className="m-0 max-w-prose space-y-1.5 ps-5 text-caption text-muted-foreground">
        <li>
          <strong>A patch, not a theme.</strong> Returns exactly five tokens (
          <code className="text-code">--primary</code>,{" "}
          <code className="text-code">--primary-foreground</code>,{" "}
          <code className="text-code">--accent</code>,{" "}
          <code className="text-code">--accent-foreground</code>,{" "}
          <code className="text-code">--ring</code>) — the same partial-patch shape{" "}
          <code className="text-code">tokenOverrides</code> itself uses (ADR 0031), not full{" "}
          <code className="text-code">THEME_TOKEN_NAMES</code> coverage.
        </li>
        <li>
          <strong>
            Fails loudly, never silently non-compliant — for the background this call used.
          </strong>{" "}
          If an AA-safe value genuinely cannot be found against that background, it throws instead
          of returning a token that quietly fails contrast.
        </li>
        <li>
          <strong>Not a theme-switching guarantee (issue #91).</strong> The{" "}
          <code className="text-code">--ring</code> proof above holds only against the background
          this call used — reusing the same result while a DIFFERENT theme is active is unproven: an
          independent sweep measured a <code className="text-code">--ring</code> proven ≥3:1 against
          one background fall as low as <strong>1.00:1</strong> (fully invisible) against another.
          If your app ships more than one theme, call <code className="text-code">deriveTheme</code>{" "}
          again for EACH background and swap which result you pass to{" "}
          <code className="text-code">tokenOverrides</code> when the active theme changes — a
          dev-only console warning restates this on every call. See{" "}
          <code className="text-code">docs/CONSUMING.md</code> §5.3.
        </li>
      </ul>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const primaryColor = () =>
      getComputedStyle(canvas.getByTestId("derived-primary-swatch")).backgroundColor;
    const accentColor = () =>
      getComputedStyle(canvas.getByTestId("derived-accent-swatch")).backgroundColor;

    // The derived --primary and --accent read as visually distinct fills —
    // not the same colour twice.
    const initialPrimary = primaryColor();
    await expect(accentColor()).not.toBe(initialPrimary);

    // Picking a different tenant recomputes the WHOLE derived set from its
    // seed colour — the primary swatch actually changes.
    await userEvent.click(canvas.getByRole("button", { name: "Globex (red)" }));
    await waitFor(() => expect(primaryColor()).not.toBe(initialPrimary));

    // Switching back re-derives the original tenant's palette.
    await userEvent.click(canvas.getByRole("button", { name: "Acme (blue)" }));
    await waitFor(() => expect(primaryColor()).toBe(initialPrimary));
  },
};

export const Dials: Story = {
  name: "Orthogonal dials",
  render: () => (
    <div className="space-y-4">
      <p className="m-0 max-w-prose text-caption text-muted-foreground">
        Independent of color, three dials adjust texture, rhythm and motion. Each is driven by a
        root attribute and surfaced in the Storybook toolbar.
      </p>
      <div className="space-y-3">
        {DIALS.map((d) => (
          <div key={d.name} className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-subtitle text-foreground">{d.name}</span>
              <code className="text-meta text-muted-foreground">{d.attr}</code>
            </div>
            <p className="m-0 mt-0.5 text-meta text-muted-foreground tabular-nums">{d.range}</p>
            <p className="m-0 mt-1 text-caption text-muted-foreground">{d.blurb}</p>
          </div>
        ))}
      </div>
    </div>
  ),
};

// ---------------------------------------------------------------------------
// Overlays inside a themed region
// ---------------------------------------------------------------------------

function RegionOverlaysDemo() {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [region, setRegion] = useState<"light" | "dark" | null>(null);
  // The opposite of the page, read a frame late: the toolbar theme is written in an effect.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setRegion(resolveThemeIsDark(document.documentElement) ? "light" : "dark"),
    );
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className="space-y-4">
      <Card data-testid="page-card">
        <CardHeader>
          <CardTitle>Workspace settings</CardTitle>
        </CardHeader>
        <CardContent className="text-body text-muted-foreground">
          This card follows the page theme.
        </CardContent>
      </Card>
      {/* `isolate overflow-hidden`: the worst case for an overlay rendered inside the region. */}
      <div
        ref={setTarget}
        data-testid="region"
        className="isolate overflow-hidden rounded-lg border border-border bg-background p-4 text-foreground"
      >
        {target && region ? (
          <ThemeProvider
            attributeTarget={target}
            defaultTheme={region}
            defaultDensity="compact"
            storageKey={null}
            motionStorageKey={null}
            decorationStorageKey={null}
            densityStorageKey={null}
            registerStorageKey={null}
          >
            <Card data-testid="region-card">
              <CardHeader>
                <CardTitle>Customer preview</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline">Filter</Button>
                  </PopoverTrigger>
                  <PopoverContent aria-label="Filter">
                    <p className="m-0 text-body">Show open orders only.</p>
                  </PopoverContent>
                </Popover>
                <Sheet>
                  <SheetTrigger asChild>
                    <Button>Order details</Button>
                  </SheetTrigger>
                  <SheetContent>
                    <SheetHeader>
                      <SheetTitle>Order details</SheetTitle>
                      <SheetDescription>Three items, ready to ship.</SheetDescription>
                    </SheetHeader>
                    <div className="mt-4 space-y-2">
                      <Label htmlFor="region-overlays-note">Note</Label>
                      <Input id="region-overlays-note" defaultValue="Leave at reception" />
                    </div>
                  </SheetContent>
                </Sheet>
              </CardContent>
            </Card>
          </ThemeProvider>
        ) : null}
      </div>
    </div>
  );
}

/** A dark region in a light page: what opens from the region keeps the region's look. */
export const RegionOverlays: Story = {
  name: "Overlays in a themed region",
  parameters: {
    docs: {
      description: {
        story:
          "A `ThemeProvider` with an `attributeTarget` themes one region of the page. Sheets, " +
          "dialogs, menus and popovers opened there render on the document body, so the region " +
          "cannot clip them, and keep the region's theme, density, decoration, token overrides " +
          "and direction. For content you portal yourself, spread `useThemeScope()` on it.",
      },
    },
  },
  // Keyed by the toolbar theme, so the region stays the opposite of the page.
  render: (_, { globals }) => <RegionOverlaysDemo key={`${globals.theme}-${globals.mode}`} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const token = (element: Element, name: string) =>
      getComputedStyle(element).getPropertyValue(name);
    const background = (element: Element) => getComputedStyle(element).backgroundColor;

    const regionCard = await canvas.findByTestId("region-card");
    const region = canvas.getByTestId("region");
    // The region's theme is written in an effect and the card's colour transitions to it, so
    // wait until the card shows the region's own colour before comparing anything with it.
    await waitFor(() => {
      expect(region).toHaveAttribute("data-theme");
      expect(background(regionCard)).not.toBe(background(canvas.getByTestId("page-card")));
      expect(regionCard.getAnimations()).toHaveLength(0);
    });

    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    const popover = await body.findByRole("dialog", { name: "Filter" });
    await expect(token(popover, "--popover")).toBe(token(region, "--popover"));
    await expect(token(popover, "--spacing")).toBe(token(region, "--spacing"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("dialog", { name: "Filter" })).toBeNull());

    await userEvent.click(canvas.getByRole("button", { name: "Order details" }));
    const sheet = await body.findByRole("dialog", { name: "Order details" });
    await expect(background(sheet)).toBe(background(regionCard));
    await expect(getComputedStyle(sheet).color).toBe(getComputedStyle(regionCard).color);
    await expect(getComputedStyle(sheet).colorScheme).toBe(getComputedStyle(region).colorScheme);
    // Not cut off by the region, and the page behind is hidden, locked and out of the tab order.
    await waitFor(() =>
      expect(Math.round(sheet.getBoundingClientRect().height)).toBe(window.innerHeight),
    );
    await expect(region.closest("[aria-hidden=true]")).not.toBeNull();
    await expect(getComputedStyle(document.body).overflow).toBe("hidden");
    for (let i = 0; i < 4; i++) {
      await userEvent.tab();
      await expect(sheet.contains(document.activeElement)).toBe(true);
    }
  },
};
