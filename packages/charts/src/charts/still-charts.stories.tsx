"use client";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, waitFor } from "storybook/test";
import { AutoChart } from "../auto-chart";
import type { ChartSpec } from "../auto-chart";
import { StaticChartPreviewProvider } from "./static-chart-preview-provider";

const revenue = [
  { month: "2024-01-01", revenue: 42, cost: 30 },
  { month: "2024-02-01", revenue: 51, cost: 33 },
  { month: "2024-03-01", revenue: 47, cost: 31 },
  { month: "2024-04-01", revenue: 63, cost: 38 },
];

const SPECS: ChartSpec[] = [
  {
    type: "line",
    title: "Revenue and cost",
    data: revenue,
    x: "month",
    series: ["revenue", "cost"],
  },
  {
    type: "bar",
    title: "Tickets by region",
    data: [
      { region: "North", tickets: 42 },
      { region: "South", tickets: 31 },
      { region: "West", tickets: 18 },
    ],
    x: "region",
    series: ["tickets"],
  },
  {
    type: "pie",
    title: "Traffic source",
    data: [
      { source: "Direct", visits: 320 },
      { source: "Organic", visits: 280 },
      { source: "Referral", visits: 90 },
    ],
    x: "source",
    series: ["visits"],
  },
  {
    type: "funnel",
    title: "Signup funnel",
    data: [
      { stage: "Visitors", count: 1200 },
      { stage: "Signups", count: 480 },
      { stage: "Paid", count: 90 },
    ],
    x: "stage",
    series: ["count"],
  },
];

function Charts() {
  return (
    <div className="grid gap-6">
      {SPECS.map((spec) => (
        <AutoChart key={spec.title} spec={spec} />
      ))}
    </div>
  );
}

const meta: Meta = {
  title: "Charts/Still",
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Inside `StaticChartPreviewProvider` every chart draws its final state in its first " +
          "render: no entrance, no reveal, nothing that waits for a measurement. Use it for " +
          "server-rendered HTML, screenshots and email.",
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj;

/** In the page: finished from the first frame, and as wide as the container. */
export const InThePage: Story = {
  render: () => (
    <StaticChartPreviewProvider>
      <Charts />
    </StaticChartPreviewProvider>
  ),
  play: async ({ canvasElement }) => {
    expect(canvasElement.querySelector(".animate-in")).toBeNull();
    expect(canvasElement.querySelectorAll("[data-chart-breakpoint] svg").length).toBeGreaterThan(0);
  },
};

/**
 * Narrower than the 640 px of the first render: once measured, a chart takes its container's
 * width, also in a grid track that sizes to its content.
 */
export const NarrowContainer: Story = {
  render: () => (
    <div style={{ width: 300 }}>
      <StaticChartPreviewProvider>
        <Charts />
      </StaticChartPreviewProvider>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const plots = [...canvasElement.querySelectorAll("[data-chart-breakpoint]")];
      expect(plots).toHaveLength(SPECS.length);
      // The box and the drawing in it (the funnel's stages have no svg `width`).
      const drawings = [...canvasElement.querySelectorAll("[data-chart-breakpoint] svg[width]")];
      expect(drawings.length).toBeGreaterThanOrEqual(3);
      for (const element of [...plots, ...drawings]) {
        expect(element.getBoundingClientRect().width).toBeCloseTo(300, 0);
      }
    });
  },
};

/** The HTML string `react-dom/server` returns, shown as it is: no React runs on it. */
export const ServerHtml: Story = {
  render: () => (
    <div
      dangerouslySetInnerHTML={{
        __html: renderToStaticMarkup(
          <StaticChartPreviewProvider width={320}>
            <Charts />
          </StaticChartPreviewProvider>,
        ),
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    for (const root of canvasElement.querySelectorAll("[data-chart-breakpoint]")) {
      expect(root.querySelector("svg path, svg rect")).not.toBeNull();
    }
    expect(canvasElement).toHaveTextContent("North");
  },
};
