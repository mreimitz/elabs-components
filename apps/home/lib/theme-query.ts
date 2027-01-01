// The one reader of the site's `?theme=<family>&mode=<light|dark>` address. The page's
// pre-paint script (theme-state.ts) and the share image (app/opengraph-image/route.tsx) both
// use it, so one address always means one theme. No React here: a route handler imports it.
import { SITE_THEME_FAMILIES } from "../themes";

export type SiteThemeMode = "light" | "dark";
export type FamilyThemes = Record<string, { light: string; dark: string }>;

export const THEME_PARAM = "theme";
export const MODE_PARAM = "mode";

export const FAMILY_THEMES: FamilyThemes = Object.fromEntries(
  SITE_THEME_FAMILIES.map((f) => [f.id, f.themes]),
);

/**
 * `theme` accepts a family id (`ocean`) or a full theme value (`ocean-dark`); a valid `mode` wins
 * over the one in the theme value. Whatever the parameters do not say, or say wrongly, is null:
 * each caller has its own fallback. Self-contained (no imports, no helpers), because the page
 * serialises it into its inline script with `Function.prototype.toString`.
 */
export function readThemeQuery(
  map: FamilyThemes,
  theme: string | null,
  mode: string | null,
): { family: string | null; mode: SiteThemeMode | null } {
  let family: string | null = null;
  let resolved: SiteThemeMode | null = null;
  for (const id of Object.keys(map)) {
    const pair = map[id];
    if (!pair) continue;
    if (id === theme) family = id;
    if (pair.light === theme || pair.dark === theme) {
      family = id;
      resolved = pair.dark === theme ? "dark" : "light";
      break;
    }
  }
  if (mode === "light" || mode === "dark") resolved = mode;
  return { family, mode: resolved };
}
