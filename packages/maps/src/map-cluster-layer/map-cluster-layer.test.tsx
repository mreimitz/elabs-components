import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl", async () => {
  const { createMaplibreMock } = await import("../test-utils/maplibre-mock");
  return createMaplibreMock();
});

import { MockMap, MockSource, resetMaplibreMock } from "../test-utils/maplibre-mock";
import { MapCanvas } from "../map-canvas";
import { MapClusterLayer } from "./map-cluster-layer";

afterEach(() => {
  cleanup();
  resetMaplibreMock();
  vi.restoreAllMocks();
});

const DATA: GeoJSON.FeatureCollection<GeoJSON.Point> = { type: "FeatureCollection", features: [] };

const cluster = (id: number, count: number, lng: number) => ({
  geometry: { type: "Point", coordinates: [lng, 50] },
  properties: { cluster_id: id, point_count: count },
});
const point = (name: string, lng: number) => ({
  geometry: { type: "Point", coordinates: [lng, 40] },
  properties: { id: name },
});

/** Makes the map "draw" these features, the way a settled real map reports them. */
function draw(features: unknown[]) {
  const map = MockMap.instances.at(-1)!;
  map.queryRenderedFeaturesResult = features;
  act(() => map.emit("idle"));
  return map;
}

async function renderLayer(props: Partial<React.ComponentProps<typeof MapClusterLayer>> = {}) {
  const view = render(
    <MapCanvas>
      <MapClusterLayer data={DATA} {...props} />
    </MapCanvas>,
  );
  await waitFor(() => expect(MockMap.instances.at(-1)?.layers.size).toBe(3));
  return view;
}

const names = () =>
  [...document.querySelectorAll('[data-slot="map-cluster-layer-keyboard-list"] button')].map(
    (button) => button.textContent,
  );

describe("MapClusterLayer", () => {
  it("adds a clustered source with its three layers, and removes them on unmount", async () => {
    const { unmount } = await renderLayer({ clusterRadius: 30 });
    const map = MockMap.instances.at(-1)!;
    expect([...map.sources.values()][0]!.spec).toMatchObject({
      cluster: true,
      clusterRadius: 30,
    });
    unmount();
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
  });

  it("renders no list while nothing is in view", async () => {
    await renderLayer();
    expect(document.querySelector('[data-slot="map-cluster-layer-keyboard-list"]')).toBeNull();
  });

  it("lists each cluster once, west to east, and no point without onPointClick", async () => {
    await renderLayer();
    draw([cluster(2, 9, 20), cluster(1, 4, 10), cluster(1, 4, 10), point("a", 0)]);
    expect(names()).toEqual(["Cluster of 4 points", "Cluster of 9 points"]);
  });

  it("zooms into a cluster from its button, as a click does", async () => {
    await renderLayer();
    const map = draw([cluster(7, 12, 10)]);
    const easeTo = vi.spyOn(map, "easeTo");
    const expansion = vi.spyOn(MockSource.prototype, "getClusterExpansionZoom");
    fireEvent.click(screen.getByRole("button", { name: "Cluster of 12 points" }));
    await waitFor(() => expect(easeTo).toHaveBeenCalled());
    expect(expansion).toHaveBeenCalledWith(7);
  });

  it("calls onClusterClick and onPointClick, with localized names", async () => {
    const onClusterClick = vi.fn();
    const onPointClick = vi.fn();
    await renderLayer({
      onClusterClick,
      onPointClick,
      clusterLabel: ({ pointCount }) => `${pointCount} Punkte`,
      pointLabel: (feature) => `Ort ${feature.properties?.id}`,
    });
    draw([cluster(7, 12, 10), point("a", 0)]);

    fireEvent.click(screen.getByRole("button", { name: "12 Punkte" }));
    expect(onClusterClick).toHaveBeenCalledWith(7, [10, 50], 12);
    fireEvent.click(screen.getByRole("button", { name: "Ort a" }));
    expect(onPointClick).toHaveBeenCalledWith(expect.objectContaining(point("a", 0)), [0, 40]);
  });

  it("names a point by its id by default", async () => {
    await renderLayer({ onPointClick: vi.fn() });
    draw([point("a", 0)]);
    expect(names()).toEqual(["Point a"]);
  });

  it("keeps focus in the list when the focused cluster is replaced, then on the map", async () => {
    await renderLayer();
    const map = draw([cluster(1, 4, 10)]);
    const canvasFocus = vi.spyOn(map.canvas, "focus");
    screen.getByRole("button").focus();

    draw([cluster(2, 2, 10), cluster(3, 2, 11)]);
    expect(document.activeElement).toBe(screen.getAllByRole("button")[0]);

    draw([]);
    expect(canvasFocus).toHaveBeenCalled();
  });
});
