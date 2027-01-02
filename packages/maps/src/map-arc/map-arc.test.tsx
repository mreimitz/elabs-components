import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl", async () => {
  const { createMaplibreMock } = await import("../test-utils/maplibre-mock");
  return createMaplibreMock();
});

import { MockMap, resetMaplibreMock } from "../test-utils/maplibre-mock";
import { MapCanvas } from "../map-canvas";
import { MapArc } from "./map-arc";

afterEach(() => {
  cleanup();
  resetMaplibreMock();
});

describe("MapArc", () => {
  it("adds its source and layers, and removes them on unmount", async () => {
    const { unmount } = render(
      <MapCanvas>
        <MapArc data={[{ id: "a", from: [0, 0], to: [10, 10] }]} />
      </MapCanvas>,
    );
    await waitFor(() => expect(MockMap.instances.at(-1)?.layers.size).toBeGreaterThan(0));
    const map = MockMap.instances.at(-1)!;
    unmount();
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
  });
});
