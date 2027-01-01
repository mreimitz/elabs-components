/**
 * @elabs-ai/components-tokens
 *
 * Token-driven theming for the brand-ui design system.
 *
 * Consumers MUST import the stylesheet once at the app root:
 *   import "@elabs-ai/components-tokens/styles.css";
 *
 * Then wrap the app in <ThemeProvider> and switch themes with useTheme().
 */
export {
  ThemeProvider,
  useTheme,
  useMotionPreference,
  useReducedMotion,
  useDecoration,
  useDensity,
  useTasteProfile,
  useThemeScope,
  type ThemeProviderProps,
  type ThemeScope,
} from "./theme-provider";

export { DecorationProvider, type DecorationProviderProps } from "./decoration-provider";

export {
  labToHex,
  oklchToHex,
  resolveTokenColor,
  type ResolveTokenColorOptions,
} from "./resolve-token-color";

export {
  BUILT_IN_THEMES,
  BUILT_IN_THEME_META,
  BUILT_IN_THEME_DEFINITIONS,
  DEFAULT_THEME,
  defineTheme,
  isBuiltInThemeName,
  resolveThemeIsDark,
  type ThemeName,
  type BuiltInThemeName,
  type ThemeDefinition,
  groupThemeFamilies,
  resolveThemeVariant,
  themeFamilyIdOf,
  themeSchemeOf,
  type ThemeFamily,
  type ThemeScheme,
  MOTION_PREFERENCES,
  MOTION_PREFERENCE_META,
  DEFAULT_MOTION_PREFERENCE,
  isMotionPreference,
  type MotionPreference,
  type MotionPreferenceMeta,
  DECORATION_LEVELS,
  DEFAULT_DECORATION_LEVEL,
  isDecorationLevel,
  type DecorationLevel,
  DENSITIES,
  DENSITY_META,
  DEFAULT_DENSITY,
  isDensity,
  type DensityMode,
  type DensityMeta,
  TASTE_REGISTERS,
  TASTE_REGISTER_META,
  DEFAULT_TASTE_REGISTER,
  isTasteRegister,
  type TasteRegister,
  type TasteRegisterMeta,
  DEFAULT_TASTE_PROFILE,
  type TasteProfile,
} from "./theme-types";

/**
 * The token contract every theme must cover (ADR 0029) — GENERATED from
 * `themes.css`, kept fresh by `pnpm check` (command `token-contract`). Assert your own
 * theme's stylesheet against it so a missing token fails your build instead of
 * falling back to `:root` and rendering wrong.
 */
export { THEME_TOKEN_NAMES, type ThemeTokenName } from "./theme-token-names.generated";

/**
 * Derive a coherent, AA-safe `tokenOverrides` patch (`--primary`,
 * `--primary-foreground`, `--accent`, `--accent-foreground`, `--ring`) from
 * one or two seed colours — for a tenant/brand picker that only has a single
 * brand colour, not a full theme. See `docs/CONSUMING.md` §5.3.
 */
export { deriveTheme, type DeriveThemeOptions, type DerivedThemeTokens } from "./derive-theme";
