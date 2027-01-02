import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiSurfaceSpec } from "./core/spec";

/** Pages of the marketing sections (#641, #650), for the tests and the stories. */
const button = (page: string, label: string, variant?: string) => ({
  type: "SiteLink",
  props: { to: { page }, label, ...(variant ? { variant } : {}) },
});
const section = (props: object, child: object) => ({ type: "Section", props, children: [child] });

export const HERO = {
  type: "Hero",
  id: "top",
  props: {
    eyebrow: "For freight forwarders",
    title: "Arrival times you can plan with",
    description: "A forecast for every container you track, updated each hour.",
    actions: [
      button("sign-up", "Start free", "default"),
      button("plans", "Compare the plans", "outline"),
    ],
    media: {
      type: "Image",
      props: { src: { asset: "ws/landscape" }, alt: "Hills under a low sun", aspectRatio: 1.5 },
    },
  },
};
export const STATS = {
  type: "StatsBand",
  id: "figures",
  props: {
    stats: [
      { value: "412", label: "Customers in 2026" },
      { value: "98 %", label: "Forecasts within an hour" },
      { value: "61", label: "Ports covered" },
      { value: "24 h", label: "Notice of a delay" },
    ],
  },
};
export const FEATURES = {
  type: "FeatureGrid",
  id: "features",
  props: {
    columns: 3,
    features: [
      {
        title: "Hourly forecasts",
        description: "Every container gets a new arrival time each hour.",
        icon: "clock",
      },
      {
        title: "Alerts",
        description: "Your team hears of a delay before the customer does.",
        icon: "bell",
      },
      {
        title: "Port by port",
        description: "See where a ship waits, and for how long.",
        icon: "map-pin",
      },
    ],
  },
};
export const CTA = {
  type: "CTASection",
  id: "start",
  props: {
    title: "Start with a free month",
    description: "No card needed. Keep your data when you leave.",
    actions: [
      button("sign-up", "Start free", "secondary"),
      button("contact", "Talk to sales"), // a text link
    ],
  },
};

export const FAQ = {
  type: "Faq",
  id: "questions",
  props: {
    defaultOpen: 0,
    items: [
      {
        question: "Can I cancel at any time?",
        answer: "Yes, at the end of each month. See [the plans](page:plans).",
      },
      {
        question: "What do I need to start?",
        answer: "Two things:\n\n- the **numbers** of your containers\n- an address for the alerts",
      },
      { question: "Who sees our data?", answer: "Only the people you invite." },
    ],
  },
};
export const TESTIMONIAL = {
  type: "Testimonial",
  id: "quote",
  props: {
    quote: "This is where a customer says what changed, in one or two sentences.",
    name: "First Customer",
    role: "Role, name of the company",
  },
};
const portrait = {
  type: "Image",
  props: { src: { asset: "ws/landscape" }, decorative: true, aspectRatio: 1.5 },
};
/** The price list of a made-up product. */
export const PRICING = {
  type: "PricingTable",
  id: "plans",
  props: {
    price: "price",
    highlight: "Team",
    columns: [
      { key: "plan", label: "Plan" },
      {
        key: "price",
        label: "a month",
        format: { style: "currency", currency: "EUR", decimals: 0 },
      },
      { key: "containers", label: "Containers a month", format: { style: "number" } },
      { key: "alerts", label: "Alerts by e-mail" },
      { key: "history", label: "Shared history" },
      { key: "support", label: "Answer from support" },
    ] as object[],
    rows: [
      ["Free", 0, 10, true, false, null],
      ["Team", 40, 1000, true, true, "Within a day"],
      ["Company", "On request", 20000, true, true, "Within an hour"],
    ] as unknown[][],
  },
};

export const sitePage = (...children: object[]) =>
  ({
    a2ui: "1",
    profile: SITE_SAFE_PROFILE.profile,
    profileVersion: SITE_SAFE_PROFILE.profileVersion,
    title: "Arrival times",
    root: { type: "Page", props: { lang: "en" }, children },
  }) as unknown as A2uiSurfaceSpec;

export const inSection = (child: object) => section({ title: "A title" }, child);

export const WHOLE_PAGE = sitePage(
  HERO,
  section({ spacing: "sm", width: "wide" }, STATS),
  section({ title: "What you get", tone: "muted" }, FEATURES),
  section({ spacing: "lg" }, CTA),
);

/** The sections that answer and convince (#650). */
export const SECOND_PAGE = sitePage(
  section({ title: "Compare the plans" }, PRICING),
  {
    type: "Section",
    props: { title: "What customers say", tone: "muted" },
    children: [
      {
        type: "Grid",
        props: { columns: 2 },
        children: [
          TESTIMONIAL,
          {
            type: "Testimonial",
            props: { ...TESTIMONIAL.props, name: "Second Customer", avatar: [portrait] },
          },
        ],
      },
    ],
  },
  section(
    {},
    {
      type: "Testimonial",
      props: { ...TESTIMONIAL.props, name: "Third Customer", size: "lg", avatar: portrait },
    },
  ),
  section({ title: "Questions", width: "prose" }, FAQ),
);
