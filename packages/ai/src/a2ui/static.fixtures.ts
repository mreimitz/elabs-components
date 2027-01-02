import { CTA, FEATURES, HERO, sitePage, STATS } from "./site-sections.fixtures";

/** A whole stored site page and its frame (#644), for the tests and the story. */
const toPage = (label: string, page: string) => ({ label, to: { page } });

export const STATIC_PAGE = sitePage(
  HERO,
  { type: "Section", props: { spacing: "sm", width: "wide" }, children: [STATS] },
  { type: "Section", props: { title: "What you get", tone: "muted" }, children: [FEATURES] },
  {
    type: "Section",
    id: "volume",
    props: { title: "Most customers track under 500 containers" },
    children: [
      {
        type: "RichText",
        props: {
          subset: "site-markdown-1",
          text: "The **middle plan** covers them. It has:\n\n- the *hourly* forecast\n- a record of [every delay](page:customers)\n\nRead [what a container counts as](https://example.com/help).",
        },
      },
      {
        type: "AssetFrame",
        props: { caption: "Customers by containers a month", state: "ready" },
        children: [
          {
            type: "AutoChart",
            id: "sizes",
            props: {
              spec: {
                type: "bar",
                x: "size",
                series: [{ key: "customers", label: "Customers" }],
                data: [
                  { size: "Under 100", customers: 212 },
                  { size: "100 to 500", customers: 148 },
                  { size: "Over 500", customers: 41 },
                ],
              },
            },
          },
        ],
      },
    ],
  },
  { type: "Section", props: { spacing: "lg" }, children: [CTA] },
);

export const STATIC_FRAME = {
  ...STATIC_PAGE,
  title: undefined,
  root: {
    type: "SiteFrame",
    props: {
      header: {
        type: "SiteHeader",
        props: {
          brand: { name: "Harbourline", to: { page: "home" } },
          items: [
            toPage("Forecasts", "forecasts"),
            toPage("Plans", "plans"),
            {
              label: "Resources",
              items: [
                { label: "Documentation", to: { external: "https://example.com/docs" } },
                toPage("Customers", "customers"),
              ],
            },
          ],
          actions: [toPage("Sign in", "sign-in"), toPage("Start free", "sign-up")],
        },
      },
      footer: {
        type: "SiteFooter",
        props: {
          brand: { name: "Harbourline", tagline: "Arrival times you can plan with." },
          columns: [
            {
              title: "Product",
              links: [toPage("Forecasts", "forecasts"), toPage("Plans", "plans")],
            },
            {
              title: "Company",
              links: [{ label: "Write to us", to: { mailto: "hello@example.com" } }],
            },
          ],
          legal: [toPage("Privacy", "privacy")],
          note: "© 2027 Harbourline",
        },
      },
    },
  },
};
