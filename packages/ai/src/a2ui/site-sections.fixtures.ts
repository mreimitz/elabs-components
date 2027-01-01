import { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
import type { A2uiSurfaceSpec } from "./core/spec";

/** A page of all four marketing sections (#641), for the test and the story. */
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
