/**
 * The page's pre-paint script, run the way the browser runs it: as text, with nothing in scope
 * but the browser's own globals. Guards the reader it shares with the share image (#502).
 */
import { describe, expect, it, vi } from "vitest";

// Only `useSiteTheme` needs it; the script does not.
vi.mock("@elabs-ai/components-ui", () => ({ useThemeTransition: () => () => {} }));

import { siteThemeInitScript } from "./theme-state";

function openPage(search: string, stored: string | null = null, osDark = false): string | null {
  let applied: string | null = null;
  const window = {
    location: { search },
    localStorage: { getItem: () => stored, setItem: () => {} },
    matchMedia: () => ({ matches: osDark }),
  };
  const document = {
    documentElement: {
      setAttribute: (_name: string, value: string) => {
        applied = value;
      },
    },
  };
  new Function("window", "document", siteThemeInitScript())(window, document);
  return applied;
}

describe("siteThemeInitScript", () => {
  it.each([
    ["?theme=ocean&mode=dark", null, false, "ocean-dark"],
    ["?theme=ocean-dark", null, false, "ocean-dark"],
    ["?theme=ocean-dark&mode=light", null, true, "ocean-light"],
    ["?theme=ocean", null, true, "ocean-dark"],
    ["?theme=ocean", "claude-dark", false, "ocean-dark"],
    ["?mode=light", "claude-dark", true, "claude-light"],
    ["", "claude-dark", false, "claude-dark"],
    ["?theme=no-such-theme", null, false, "light"],
    ["?theme=constructor", null, true, "dark"],
    ["", "ocean", false, "light"],
  ])("opens %j (saved: %j, OS dark: %j) in %s", (search, stored, osDark, expected) => {
    expect(openPage(search, stored, osDark)).toBe(expected);
  });
});
