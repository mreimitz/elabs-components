import { defineConfig } from "tsup";
import { moduleEntries } from "../../scripts/lib/tsup-modules.mjs";

// `./a2ui/static` is in the same pass as the barrel: it shares the React context the links read
// with the bindings a host imports from there.
const PUBLIC = { index: "src/index.ts", "a2ui-static": "src/a2ui/static.tsx" };

// Two passes, because `banner` applies to every file a pass emits. tsup runs them at the
// same time, so neither may `clean`: the build script removes `dist` first.
export default defineConfig([
  {
    // One output file per source module (RM-130, scripts/lib/tsup-modules.mjs), so an
    // app's bundler drops the modules it never reaches; types stay on the public entry.
    entry: moduleEntries(PUBLIC),
    format: ["esm"],
    dts: { entry: PUBLIC },
    sourcemap: true,
    clean: false,
    // esbuild strips per-module "use client" directives when it bundles, so the
    // 56 directives in src/ never reach dist/. Re-assert it for the whole bundle.
    banner: { js: '"use client";' },
    // Dependencies & peerDependencies are externalized by tsup automatically.
    external: ["react", "react-dom"],
  },
  {
    // `./a2ui/core`: the React-free validator, for a server. No "use client", which would
    // make it uncallable from a server component.
    entry: { "a2ui-core": "src/a2ui/core-entry.ts" },
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: false,
  },
]);
