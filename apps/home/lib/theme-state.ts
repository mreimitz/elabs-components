// Theme state for the site (RM-091): `?theme=<family>&mode=<light|dark>` in the URL is the
// shareable source of truth; localStorage (ThemeProvider's key) is the fallback, then the OS
// colour scheme, then `default`/`light`. Deliberately NOT a client module: the root layout
// renders `siteThemeInitScript()` on the server so the theme is on <html> before first paint.
import { useTheme } from "@elabs-ai/components-tokens";
import { useThemeTransition } from "@elabs-ai/components-ui";
import { SITE_THEME_FAMILIES, type SiteThemeFamily } from "../themes";
import {
  FAMILY_THEMES,
  MODE_PARAM,
  readThemeQuery,
  THEME_PARAM,
  type FamilyThemes,
  type SiteThemeMode,
} from "./theme-query";

export type { SiteThemeMode };

/** ThemeProvider's default storage key — the init script and the provider must agree on it. */
export const THEME_STORAGE_KEY = "brand-ui-theme";

/** A `data-theme` value → its family and mode (`qlik-dark` → qlik/dark, `light` → default/light). */
export function familyOfTheme(theme: string): { family: string; mode: SiteThemeMode } | null {
  for (const f of SITE_THEME_FAMILIES) {
    if (f.themes.light === theme) return { family: f.id, mode: "light" };
    if (f.themes.dark === theme) return { family: f.id, mode: "dark" };
  }
  return null;
}

/**
 * Runs in the browser before first paint. Self-contained (it is serialised with
 * `Function.prototype.toString`; `read` is `readThemeQuery`, passed in for the same reason) and
 * every storage access is guarded.
 * It also writes the resolved theme to storage, so ThemeProvider's mount effect hydrates to the
 * SAME theme instead of re-applying its default (which would flash).
 */
function applyInitialTheme(
  map: FamilyThemes,
  themeParam: string,
  modeParam: string,
  key: string,
  read: typeof readThemeQuery,
) {
  const root = document.documentElement;
  const query = new URLSearchParams(window.location.search);
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(key);
  } catch {
    stored = null;
  }
  const saved = read(map, stored, null);
  const asked = read(map, query.get(themeParam), query.get(modeParam));
  // Storage holds full theme values only, so a saved value without a mode is not one of ours.
  const family = asked.family ?? (saved.mode ? saved.family : null) ?? "default";
  const mode =
    asked.mode ??
    saved.mode ??
    (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const pair = map[family];
  if (!pair) return;
  const theme = pair[mode];
  root.setAttribute("data-theme", theme);
  try {
    window.localStorage.setItem(key, theme);
  } catch {
    // Storage blocked (private mode, sandboxed iframe): the attribute alone still paints.
  }
}

/** The inline pre-hydration script (rendered raw in <head> by the root layout). */
export function siteThemeInitScript(): string {
  const args = [FAMILY_THEMES, THEME_PARAM, MODE_PARAM, THEME_STORAGE_KEY].map((a) =>
    JSON.stringify(a),
  );
  return `(${applyInitialTheme.toString()})(${args.join(",")},${readThemeQuery.toString()});`;
}

/** Keep the URL shareable: `?theme=<family>&mode=<mode>`, other params untouched. */
export function writeThemeToUrl(family: string, mode: SiteThemeMode) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set(THEME_PARAM, family);
  url.searchParams.set(MODE_PARAM, mode);
  window.history.replaceState(null, "", url);
}

export interface SiteThemeState {
  family: string;
  mode: SiteThemeMode;
  setFamily: (family: string) => void;
  setMode: (mode: SiteThemeMode) => void;
  families: readonly SiteThemeFamily[];
}

/** The site's family/mode over ThemeProvider, with the URL kept in sync. Client-only. */
export function useSiteTheme(): SiteThemeState {
  const { theme } = useTheme();
  // The same animated setter `ThemeSwitcher` uses, so a theme card switches exactly like the menu.
  const setTheme = useThemeTransition();
  const current = familyOfTheme(theme) ?? { family: "default", mode: "light" as const };
  const apply = (family: string, mode: SiteThemeMode) => {
    const next = FAMILY_THEMES[family]?.[mode];
    if (!next) return;
    setTheme(next);
    writeThemeToUrl(family, mode);
  };
  return {
    family: current.family,
    mode: current.mode,
    setFamily: (family) => apply(family, current.mode),
    setMode: (mode) => apply(current.family, mode),
    families: SITE_THEME_FAMILIES,
  };
}
