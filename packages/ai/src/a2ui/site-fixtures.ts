import type { A2uiSurfaceSpec } from "./core/spec";
import {
  CTA,
  FAQ,
  FEATURES,
  HERO,
  inSection,
  PRICING,
  sitePage,
  STATS,
  TESTIMONIAL,
} from "./site-sections.fixtures";
import { STATIC_FRAME, STATIC_PAGE } from "./static.fixtures";

/**
 * Stored trees of the `site-safe` profile, shared by the tests that look at every block: parity of
 * the two renderers (#660), phone width (#661) and templates (#654). Data only, not exported from
 * the package. A new block of the profile needs ONE entry in `SITE_BLOCK_FIXTURES`, which shows
 * every form the block can take.
 */
const block = (type: string, props: object, ...children: object[]) => ({
  type,
  props,
  ...(children.length ? { children } : {}),
});
const section = (props: object, ...children: object[]) => block("Section", props, ...children);
const rich = (text: string) => block("RichText", { subset: "site-markdown-1", text });
const link = (to: object, label: string, variant?: string) =>
  block("SiteLink", { to, label, ...(variant ? { variant } : {}) });
const image = (asset: string, alt: string, aspectRatio = 1.5) =>
  block("Image", { src: { asset }, alt, aspectRatio });
const chart = (spec: object, props: object = {}) => block("AutoChart", { spec, ...props });
const frame = (props: object) =>
  ({ ...STATIC_FRAME, root: { type: "SiteFrame", props } }) as unknown as A2uiSurfaceSpec;

const DELAYS = {
  type: "line",
  title: "Average delay in hours",
  x: "month",
  series: [
    { key: "rotterdam", label: "Rotterdam" },
    { key: "hamburg", label: "Hamburg" },
  ],
  data: [
    { month: "2026-07-01", rotterdam: 9, hamburg: 12 },
    { month: "2026-08-01", rotterdam: 11, hamburg: 15 },
    { month: "2026-09-01", rotterdam: 8, hamburg: 11 },
    { month: "2026-10-01", rotterdam: 7, hamburg: 9 },
  ],
};
const PORTS = {
  type: "bar",
  x: "port",
  series: [{ key: "ships", label: "Ships a week" }],
  data: [
    { port: "Rotterdam", ships: 148 },
    { port: "Hamburg", ships: 96 },
    { port: "Antwerp", ships: 121 },
  ],
};
const SHARES = {
  type: "pie",
  x: "cause",
  series: [{ key: "share", label: "Share" }],
  data: [
    { cause: "Weather", share: 46 },
    { cause: "Port queue", share: 38 },
    { cause: "Customs", share: 16 },
  ],
};

/** The frame of the site, for the pages below. */
export const SITE_FRAME_FIXTURE = STATIC_FRAME as unknown as A2uiSurfaceSpec;

/** One stored tree for each block of the profile, by the name of the block. */
export const SITE_BLOCK_FIXTURES: Record<string, A2uiSurfaceSpec> = {
  Page: {
    ...sitePage(rich("A page with words only.")),
    root: {
      type: "Page",
      props: {
        lang: "de",
        description: "Was ein Container kostet, der zu spät kommt.",
        image: { asset: "ws/landscape" },
        noindex: true,
      },
      children: [rich("Ein Absatz ohne Abschnitt."), section({ title: "Kosten" }, rich("Viel."))],
    },
  } as unknown as A2uiSurfaceSpec,
  AssetFrame: sitePage(
    section(
      { title: "Assets" },
      block(
        "AssetFrame",
        {
          caption: "The port at dawn",
          alt: "A photo of the port",
          asOf: "1 December 2026",
          aspectRatio: 1.5,
          state: "ready",
          source: "Harbour authority",
        },
        image("ws/port", "Cranes over the quay"),
      ),
      block("AssetFrame", { caption: "Delays this year", state: "unavailable" }),
      block("AssetFrame", { caption: "Costs", state: "not-permitted" }),
      block("AssetFrame", { caption: "Forecast", state: "loading" }),
    ),
  ),
  AutoChart: sitePage(
    section(
      { title: "Charts" },
      { ...chart(DELAYS), id: "delays" },
      chart(PORTS, { plotHeight: 180 }),
      chart(SHARES),
    ),
  ),
  SiteLink: sitePage(
    link({ page: "plans" }, "Compare the plans", "default"),
    link({ page: "plans", anchor: "team" }, "The team plan", "secondary"),
    link({ asset: "ws/price-list" }, "Download the price list", "outline"),
    link({ external: "https://example.com/status" }, "Service status", "ghost"),
    link({ external: "https://example.com/docs" }, "Read the documentation"),
    link({ mailto: "hello@example.com" }, "Write to us", "link"),
  ),
  Image: sitePage(
    section(
      { title: "Pictures" },
      image("ws/landscape", "Hills under a low sun"),
      block("Image", {
        src: { asset: "ws/pattern" },
        decorative: true,
        aspectRatio: 4,
        fit: "cover",
      }),
    ),
  ),
  RichText: sitePage(
    section(
      { title: "Running text" },
      rich(
        "Plain & **strong**, *em* and ***both***.\n\nA second paragraph with a [page](page:plans), an [outside address](https://example.com/a?b=1&c=2) and an [e-mail](mailto:hello@example.com).\n\n- one\n- **two**\n- [three](page:customers)\n\n3. third\n4. fourth",
      ),
    ),
  ),
  Heading: sitePage(
    block("Heading", { text: "How a forecast is made", level: 1 }),
    block("Heading", { text: "Where the data comes from", level: 2 }),
    block("Heading", { text: "Ships", level: 3 }),
    block("Heading", { text: "Position", level: 4 }),
    block("Heading", { text: "Satellite", level: 5 }),
    block("Heading", { text: "Coverage", level: 6 }),
  ),
  Text: sitePage(
    section(
      { title: "Short texts" },
      block("Text", { text: "A ship that reports its position is never lost." }),
      block("Text", { text: "Prices without tax.", variant: "caption" }),
    ),
  ),
  Alert: sitePage(
    section(
      { title: "Callouts" },
      block("Alert", { title: "New prices" }, rich("They start on 1 March.")),
      block("Alert", { variant: "success", title: "All ports are open" }),
      block(
        "Alert",
        { variant: "warning" },
        rich("Hamburg is slow."),
        link({ page: "ports" }, "See the ports"),
      ),
      block("Alert", { variant: "destructive", title: "Antwerp is closed" }, rich("Until Friday.")),
    ),
  ),
  Card: sitePage(
    section(
      { title: "Cards" },
      block("Card", { title: "Free", description: "For one person." }),
      block(
        "Card",
        { title: "Team", level: 4, description: "For up to ten people." },
        rich("Everything in Free."),
        link({ page: "team" }, "About the team plan"),
      ),
      block("Card", {}, block("Text", { text: "A card without a title." })),
    ),
  ),
  Grid: sitePage(
    section(
      { title: "Columns", width: "wide" },
      block("Grid", {}, rich("Left."), rich("Right.")),
      block("Grid", { columns: 1, gap: "sm" }, rich("Alone.")),
      block(
        "Grid",
        { columns: 3 },
        block("Card", { title: "One" }),
        image("ws/port", "Cranes over the quay"),
        chart(PORTS),
      ),
      block("Grid", { columns: 4, gap: "lg" }, rich("1"), rich("2"), rich("3"), rich("4")),
    ),
  ),
  Stack: sitePage(
    section(
      { title: "Stacks" },
      block(
        "Stack",
        { gap: "lg" },
        block("Heading", { text: "Two ways to start", level: 3 }),
        block(
          "Stack",
          { direction: "row", gap: "sm" },
          link({ page: "sign-up" }, "Start free", "default"),
          link({ page: "contact" }, "Talk to sales", "outline"),
        ),
      ),
    ),
  ),
  Section: sitePage(
    section(
      {
        eyebrow: "Forecasts",
        title: "Know the hour",
        description: "Each forecast says how sure it is.",
        actions: [link({ page: "forecasts" }, "How it works"), link({ page: "plans" }, "Plans")],
      },
      rich("Words."),
    ),
    section({ tone: "surface", width: "prose", spacing: "sm" }, rich("No title.")),
    section({ title: "Muted", tone: "muted", width: "wide", spacing: "lg" }, rich("Wide.")),
    section({ title: "Brand", tone: "brand" }, rich("Loud.")),
  ),
  // One page has one hero, so the one without a picture is on the page of `CTASection`.
  Hero: sitePage(HERO),
  FeatureGrid: sitePage(
    section({ title: "What you get" }, FEATURES),
    section(
      { title: "And also" },
      block("FeatureGrid", {
        columns: 2,
        ruled: true,
        features: [
          { title: "Export", description: "Every table as a file." },
          { title: "Roles", description: "Who sees which port.", icon: "users" },
        ],
      }),
    ),
  ),
  StatsBand: sitePage(inSection(STATS)),
  CTASection: sitePage(
    block("Hero", { title: "Two plans, one price each", description: "Change at any time." }),
    section({ spacing: "lg" }, CTA),
    section({}, block("CTASection", { title: "Ask us first" })),
  ),
  Faq: sitePage(
    inSection(FAQ),
    inSection(
      block("Faq", {
        single: true,
        items: [{ question: "Is there a trial?", answer: "1. Sign up\n2. Add a *container*" }],
      }),
    ),
  ),
  Testimonial: sitePage(
    section(
      { title: "Customers" },
      block(
        "Grid",
        {},
        TESTIMONIAL,
        block("Testimonial", {
          quote: "A quote with a portrait.",
          name: "Second Customer",
          avatar: image("ws/landscape", "Hills", 1.5),
        }),
      ),
    ),
    section(
      {},
      block("Testimonial", { quote: "One large quote.", name: "Third Customer", size: "lg" }),
    ),
  ),
  PricingTable: sitePage(
    inSection(PRICING),
    inSection(
      block("PricingTable", {
        highlight: "Large",
        highlightLabel: "For teams",
        columns: [
          { key: "plan", label: "Plan" },
          { key: "users", label: "Users" },
        ],
        rows: [
          ["Small", 1],
          ["Large", "Any number"],
        ],
      }),
    ),
  ),
  Breadcrumb: sitePage(
    section(
      { spacing: "sm" },
      block("Breadcrumb", {
        items: [{ label: "Home", to: { page: "home" } }],
        current: "Customers",
      }),
      block("Breadcrumb", {
        items: [
          { label: "Harbourline Group", to: { external: "https://example.com/" } },
          { label: "UK", to: { page: "uk" } },
          { label: "Guides for freight forwarders and importers", to: { page: "guides" } },
          { label: "Ports", to: { page: "ports" } },
          { label: "Rotterdam", to: { page: "rotterdam", anchor: "fees" } },
          { label: "Fees", to: { page: "fees" } },
        ],
        current: "What a container that arrives two days late really costs at the port",
      }),
    ),
  ),
  TableOfContents: sitePage(
    section(
      { title: "A long page", width: "prose" },
      block("TableOfContents", {
        items: [
          {
            label: "The fees nobody plans for, and who has to pay them in the end",
            anchor: "fees",
          },
          { label: "Help", anchor: "help" },
        ],
      }),
      block("TableOfContents", {
        title: "In this guide",
        items: [
          { label: "Fees", anchor: "fees" },
          { label: "Help", anchor: "help" },
        ],
      }),
    ),
    { ...section({ title: "Fees" }, rich("Words.")), id: "fees" },
    section({}, { ...block("Heading", { text: "Help", level: 2 }), id: "help" }, rich("Words.")),
  ),
  SiteFrame: SITE_FRAME_FIXTURE,
  SiteHeader: frame({
    header: block("SiteHeader", {
      brand: { name: "Harbourline" },
      sticky: false,
      items: [
        { label: "Plans", to: { page: "plans" } },
        { label: "Status", to: { external: "https://example.com/status" } },
        { label: "Help", items: [{ label: "Write to us", to: { mailto: "hello@example.com" } }] },
      ],
    }),
  }),
  SiteFooter: frame({
    footer: block("SiteFooter", {
      brand: { name: "Harbourline" },
      columns: [],
      legal: [{ label: "Terms", to: { page: "terms" } }],
    }),
  }),
};

/** Whole pages as an author would store them, by name. Each goes into `SITE_FRAME_FIXTURE`. */
export const SITE_PAGE_FIXTURES: Record<string, A2uiSurfaceSpec> = {
  landing: {
    ...sitePage(
      HERO,
      section({ spacing: "sm", width: "wide" }, STATS),
      section({ title: "What you get", tone: "muted" }, FEATURES),
      section(
        {
          title: "Plans",
          description: "Every plan has the hourly forecast.",
          actions: [link({ page: "plans" }, "Compare the plans")],
        },
        block(
          "Grid",
          { columns: 3 },
          ...["Starter", "Team", "Company"].map((title, i) =>
            block(
              "Card",
              { title, description: `Up to ${[100, 500, 5000][i]} containers a month.` },
              rich(
                "- Hourly forecasts\n- Alerts by e-mail\n- A [record of delays](page:customers)",
              ),
              link({ page: "sign-up" }, `Start with ${title}`, "outline"),
            ),
          ),
        ),
      ),
      section({ spacing: "lg" }, CTA),
    ),
    title: "Arrival times you can plan with",
  },
  article: {
    ...sitePage(
      section(
        { width: "prose" },
        block("Heading", { text: "What a late container really costs", level: 1 }),
        block("Text", {
          text: "The fee at the port is the small part. The empty shelf is the large one.",
        }),
        block("Text", { text: "1 December 2026, by the Harbourline team", variant: "caption" }),
        rich(
          "A container that arrives **two days late** is paid for three times: at the port, at the warehouse, and by the customer who went elsewhere.\n\nWe looked at [412 customers](page:customers) to see which of the three weighs most.",
        ),
        block(
          "AssetFrame",
          { caption: "Rotterdam in October", source: "Harbour authority", state: "ready" },
          image("ws/port", "Cranes over a quay full of containers", 1.78),
        ),
        block("Heading", { text: "The fees nobody plans for", level: 2 }),
        rich(
          "Demurrage/detention starts after the free days:\n\n1. the port charges for the space\n2. the carrier charges for the box\n3. the truck is paid for waiting",
        ),
        block(
          "Alert",
          { variant: "warning", title: "Free days differ by port" },
          rich(
            "Check the [tariff of your port](https://example.com/tariffs/rotterdam) before you book.",
          ),
        ),
        block("Heading", { text: "What helps", level: 2 }),
        block("Heading", { text: "Know it earlier", level: 3 }),
        rich("A delay that is known *a day before* costs half as much."),
        block(
          "Stack",
          { direction: "row" },
          link({ page: "forecasts" }, "How forecasts work", "default"),
          link({ asset: "ws/checklist" }, "Download the checklist", "outline"),
        ),
      ),
    ),
    title: "What a late container really costs",
  },
  /** A page deep in the site, long enough for a menu of its parts. */
  guide: {
    ...sitePage(
      section(
        { spacing: "sm", width: "prose" },
        block("Breadcrumb", {
          items: [
            { label: "Home", to: { page: "home" } },
            { label: "Guides", to: { page: "guides" } },
            { label: "Costs", to: { page: "costs" } },
          ],
          current: "Late containers",
        }),
      ),
      section(
        { spacing: "sm", width: "prose" },
        block("Heading", { text: "A guide to late containers", level: 1 }),
        block("Text", { text: "What they cost, who pays, and what to do before they are late." }),
        block("TableOfContents", {
          items: [
            { label: "Who pays the fees", anchor: "fees" },
            { label: "What to do today", anchor: "today" },
            { label: "What to agree on next year", anchor: "next-year" },
          ],
        }),
      ),
      ...(
        [
          ["fees", "Who pays the fees at the port"],
          ["today", "What to do today"],
          ["next-year", "What to agree on next year"],
        ] as const
      ).map(([id, title]) => ({
        ...section(
          { title, width: "prose" },
          rich(
            "The port charges for the space and the carrier for the box. Both start when the free days are over, also when the delay is not yours.\n\nAsk for the free days of each port, and write them into the order. A day that is agreed on costs nothing.",
          ),
          rich("- Ask for the free days\n- Book the truck for the new time\n- Tell the customer"),
        ),
        id,
      })),
    ),
    title: "A guide to late containers",
  },
  report: {
    ...sitePage(
      section(
        { width: "wide" },
        block("Heading", { text: "Delays in the autumn of 2026", level: 1 }),
        block("Text", { text: "Both ports are faster than in the summer." }),
        block(
          "AssetFrame",
          {
            caption: "Average delay by month",
            source: "Harbourline",
            asOf: "31 October 2026",
            state: "ready",
          },
          { ...chart(DELAYS), id: "delay-by-month" },
        ),
        block(
          "Grid",
          { columns: 2, gap: "lg" },
          block(
            "Card",
            { title: "Ships", level: 2 },
            { ...chart(PORTS, { plotHeight: 220 }), id: "ships" },
          ),
          block("Card", { title: "Causes", level: 2 }, { ...chart(SHARES), id: "causes" }),
        ),
      ),
    ),
    title: "Delays in the autumn of 2026",
  },
  /** The page of the static renderer's own tests, which has an anchor and a chart in its text. */
  overview: STATIC_PAGE,
};
