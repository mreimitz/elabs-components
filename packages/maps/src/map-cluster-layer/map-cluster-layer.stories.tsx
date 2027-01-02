import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor } from "storybook/test";

import { MapCanvas } from "../map-canvas";
import { MapClusterLayer } from "./map-cluster-layer";

// Deterministic pseudo-random points (seeded LCG, stable across renders).
function makePoints(count: number): GeoJSON.FeatureCollection<GeoJSON.Point, { id: number }> {
  let seed = 42;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const features: GeoJSON.Feature<GeoJSON.Point, { id: number }>[] = [];
  for (let i = 0; i < count; i += 1) {
    // Cluster the points around a handful of European hubs.
    const hubs: [number, number][] = [
      [13.4, 52.5],
      [2.35, 48.85],
      [-0.13, 51.51],
      [12.5, 41.9],
      [-3.7, 40.42],
    ];
    const hub = hubs[Math.floor(next() * hubs.length)]!;
    features.push({
      type: "Feature",
      properties: { id: i },
      geometry: {
        type: "Point",
        coordinates: [hub[0] + (next() - 0.5) * 6, hub[1] + (next() - 0.5) * 4],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

const points = makePoints(1200);

const meta = {
  title: "Maps/MapClusterLayer",
  component: MapClusterLayer,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MapClusterLayer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Cluster circles step through the status tokens as point counts grow; click a cluster to zoom in. */
export const Default: Story = {
  render: () => (
    <div className="h-[480px]">
      <MapCanvas center={[5, 47]} zoom={3.5}>
        <MapClusterLayer data={points} clusterThresholds={[50, 200]} />
      </MapCanvas>
    </div>
  ),
};

const HUBS: GeoJSON.FeatureCollection<GeoJSON.Point, { id: string }> = {
  type: "FeatureCollection",
  features: [
    ...[0, 1, 2].map((index) => hub(`Berlin ${index + 1}`, [13.4 + index * 0.02, 52.5])),
    hub("Madrid", [-3.7, 40.42]),
  ],
};

function hub(
  id: string,
  coordinates: [number, number],
): GeoJSON.Feature<GeoJSON.Point, { id: string }> {
  return { type: "Feature", properties: { id }, geometry: { type: "Point", coordinates } };
}

function KeyboardDemo() {
  const [picked, setPicked] = useState("Nothing picked");
  return (
    <div className="relative h-[480px]">
      <MapCanvas blank center={[5, 47]} zoom={3}>
        <MapClusterLayer
          clusterLabel={({ pointCount }) => `${pointCount} stations, zoom in`}
          data={HUBS}
          onPointClick={(feature) => setPicked(`Picked ${feature.properties.id}`)}
          pointLabel={(feature) => `Station ${feature.properties.id}`}
        />
      </MapCanvas>
      <p className="absolute bottom-2 start-2 rounded-md border bg-card px-3 py-2 text-caption text-card-foreground">
        {picked}
      </p>
    </div>
  );
}

/**
 * Every cluster and clickable point in view is a button: Tab to it, and the
 * focused one shows on the map. Enter zooms into a cluster or picks a point.
 */
export const KeyboardAccess: Story = {
  render: () => <KeyboardDemo />,
  play: async ({ canvas, canvasElement }) => {
    // At the start of a full test run any web worker can take 10 s to answer, and the map
    // loads its points in one.
    const station = await canvas.findByRole(
      "button",
      { name: "Station Madrid" },
      { timeout: 30000 },
    );
    const cluster = await canvas.findByRole("button", { name: "3 stations, zoom in" });

    station.focus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByText("Picked Madrid")).toBeVisible();

    // West to east, so the cluster is the next tab stop.
    await userEvent.tab();
    await expect(cluster).toHaveFocus();
    await expect(cluster.getBoundingClientRect().width).toBeGreaterThan(20);
    await userEvent.keyboard("{Enter}");

    // Zooming in splits the cluster; focus stays on the map's features.
    await waitFor(() => expect(cluster).not.toBeInTheDocument(), { timeout: 10000 });
    const list = canvasElement.querySelector('[data-slot="map-cluster-layer-keyboard-list"]');
    await waitFor(() => expect(list?.contains(document.activeElement)).toBe(true));
  },
};
