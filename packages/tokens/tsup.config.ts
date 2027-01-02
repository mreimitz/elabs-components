import { defineConfig } from "tsup";

// Two passes, because `banner` applies to every file a pass emits. tsup runs them at the
// same time, so neither may `clean`: the build script removes `dist` first.
export default defineConfig([
  {
    entry: ["src/index.ts"],
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: false,
    // esbuild strips per-module "use client" directives when it bundles. ThemeProvider
    // /useTheme are client-only, so re-assert it once for the whole bundle.
    banner: { js: '"use client";' },
    external: ["react", "react-dom"],
  },
  {
    // `./drawn-colors`: no React and no "use client", for a rendering worker or a route handler.
    entry: ["src/drawn-colors.ts"],
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: false,
  },
]);
