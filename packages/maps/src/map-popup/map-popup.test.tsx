import { cleanup, render, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl", async () => {
  const { createMaplibreMock } = await import("../test-utils/maplibre-mock");
  return createMaplibreMock();
});

import { MockPopup, resetMaplibreMock } from "../test-utils/maplibre-mock";
import { MapCanvas } from "../map-canvas";
import { MapPopup } from "./map-popup";

afterEach(() => {
  cleanup();
  resetMaplibreMock();
});

describe("MapPopup close button (RM-223)", () => {
  it("is named and has a 24 px hit area around the 20 px box", async () => {
    render(
      <MapCanvas>
        <MapPopup longitude={0} latitude={0} closeButton>
          Berlin
        </MapPopup>
      </MapCanvas>,
    );
    await waitFor(() => expect(MockPopup.instances[0]?.content).toBeTruthy());
    const button = await waitFor(() =>
      within(MockPopup.instances[0]!.content!).getByRole("button"),
    );
    expect(button).toHaveAccessibleName("Close popup");
    expect(button).toHaveClass("size-5", "after:-inset-0.5");
  });
});
