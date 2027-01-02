import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

import { MapCanvas } from "../map-canvas";
import { MapMarker, MapMarkerContent, MapMarkerLabel } from "../map-marker";
import { MapRoute } from "./map-route";

// A short cycle route through central Berlin.
const routeCoordinates: [number, number][] = [
  [13.3777, 52.5163],
  [13.3841, 52.5186],
  [13.3903, 52.5209],
  [13.3976, 52.5211],
  [13.4049, 52.5216],
  [13.4132, 52.5219],
  [13.4213, 52.5205],
  [13.4266, 52.5196],
  [13.4318, 52.5211],
];

const meta = {
  title: "Maps/MapRoute",
  component: MapRoute,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MapRoute>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default paint follows the theme's `--primary` token. */
export const Default: Story = {
  render: () => (
    <div className="h-[480px]">
      <MapCanvas center={[13.4049, 52.5196]} zoom={13}>
        <MapRoute coordinates={routeCoordinates} />
        <MapMarker longitude={13.3777} latitude={52.5163}>
          <MapMarkerContent />
          <MapMarkerLabel>Start</MapMarkerLabel>
        </MapMarker>
        <MapMarker longitude={13.4318} latitude={52.5211}>
          <MapMarkerContent />
          <MapMarkerLabel>End</MapMarkerLabel>
        </MapMarker>
      </MapCanvas>
    </div>
  ),
};

export const Dashed: Story = {
  render: () => (
    <div className="h-[480px]">
      <MapCanvas center={[13.4049, 52.5196]} zoom={13}>
        <MapRoute coordinates={routeCoordinates} dashArray={[2, 2]} width={2} opacity={0.9} />
      </MapCanvas>
    </div>
  ),
};

function ClickableDemo() {
  const [hovered, setHovered] = useState(false);
  const [selected, setSelected] = useState(false);
  return (
    <div className="relative h-[480px]">
      <MapCanvas blank center={[13.4049, 52.5196]} zoom={13}>
        <MapRoute
          coordinates={routeCoordinates}
          label="Cycle route to Alexanderplatz"
          onClick={() => setSelected(true)}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          width={hovered ? 6 : 3}
        />
      </MapCanvas>
      <p className="absolute bottom-2 start-2 rounded-md border bg-card px-3 py-2 text-caption text-card-foreground">
        {selected ? "Route selected" : hovered ? "Route highlighted" : "No route selected"}
      </p>
    </div>
  );
}

/** A route with a handler is a button: focus highlights it, Enter selects it. */
export const KeyboardAccess: Story = {
  render: () => <ClickableDemo />,
  play: async ({ canvas }) => {
    const route = await canvas.findByRole(
      "button",
      { name: "Cycle route to Alexanderplatz" },
      { timeout: 10000 },
    );
    route.focus();
    await expect(await canvas.findByText("Route highlighted")).toBeVisible();
    await expect(route.getBoundingClientRect().width).toBeGreaterThan(20);
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByText("Route selected")).toBeVisible();
  },
};
