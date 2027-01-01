/**
 * The share image (#502): readable in every theme, dark when asked for dark, and still a valid
 * image for a theme that does not exist. The PNG is really rendered; the colours are read from
 * the element tree handed to the renderer, which is where the route decides them.
 */
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { themes } from "../../lib/content";

const drawn = vi.hoisted(() => ({ root: null as unknown }));

vi.mock("next/og", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/og")>();
  return {
    ...actual,
    ImageResponse: class extends actual.ImageResponse {
      constructor(...args: ConstructorParameters<typeof actual.ImageResponse>) {
        super(...args);
        drawn.root = args[0];
      }
    },
  };
});

import { GET } from "./route";

interface Painted {
  background: string;
  text: string;
}

async function draw(query: string): Promise<{ colours: Painted; response: Response }> {
  const response = await GET(new Request(`https://example.com/opengraph-image${query}`));
  const { style } = (drawn.root as ReactElement<{ style: Record<string, string> }>).props;
  return { colours: { background: style.backgroundColor!, text: style.color! }, response };
}

/** WCAG relative luminance of an `rgb(r, g, b)` string. */
function luminance(colour: string): number {
  const channels = colour.match(/\d+/g)?.map(Number);
  if (channels?.length !== 3) throw new Error(`Not three colour channels: ${colour}`);
  const [r, g, b] = channels.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast({ background, text }: Painted): number {
  const [hi, lo] = [luminance(background), luminance(text)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

const everyTheme = themes.flatMap((family) =>
  family.modes.map((mode) => ({ slug: family.slug, mode: mode.mode, value: mode.value })),
);

beforeEach(() => {
  drawn.root = null;
});

describe("GET /opengraph-image", () => {
  it.each(everyTheme)("draws readable text in the $mode mode of $slug", async (theme) => {
    const { colours } = await draw(`?theme=${theme.slug}&mode=${theme.mode}`);
    expect(contrast(colours)).toBeGreaterThanOrEqual(4.5);
    // The ground really is the mode that was asked for.
    expect(luminance(colours.background) < 0.18).toBe(theme.mode === "dark");
  });

  it.each(everyTheme)("reads the full theme name $value as $slug, $mode", async (theme) => {
    const byName = await draw(`?theme=${theme.value}`);
    const byParts = await draw(`?theme=${theme.slug}&mode=${theme.mode}`);
    expect(byName.colours).toEqual(byParts.colours);
    expect(luminance(byName.colours.background) < 0.18).toBe(theme.mode === "dark");
  });

  it.each(["", "?theme=no-such-theme", "?theme=constructor", "?theme=&mode=sideways"])(
    "falls back to a valid default image for %j",
    async (query) => {
      const { colours, response } = await draw(query);
      expect(colours).toEqual((await draw("?theme=default&mode=light")).colours);
      expect(contrast(colours)).toBeGreaterThanOrEqual(4.5);

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      const png = Buffer.from(await response.arrayBuffer());
      expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    },
  );
});
