import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { StorybookConfig } from "@storybook/react-vite";
import tailwindcss from "@tailwindcss/vite";
import remarkGfm from "remark-gfm";
import { hasUnreleasedChanges } from "./version-label.mjs";

const require = createRequire(import.meta.url);

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/**
 * Story globs for every workspace package that has a `package.json`.
 *
 * This enumerates the directories instead of using a `packages/*` wildcard so
 * the set is explicit and a stray directory cannot silently join the sidebar.
 */
function packageStoryGlobs(): string[] {
  const packagesDir = join(REPO_ROOT, "packages");
  return readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => {
      if (!entry.isDirectory()) return false;
      try {
        readFileSync(join(packagesDir, entry.name, "package.json"), "utf8");
        return true;
      } catch {
        return false;
      }
    })
    .map((entry) => `../../../packages/${entry.name}/src/**/*.stories.@(ts|tsx)`)
    .sort();
}

const config: StorybookConfig = {
  // Intro docs live here; component stories are co-located in every package.
  // apps/docs/stories also holds cross-package COMPOSITION demos (e.g. the
  // interactive ChartFrame + DataTable flip) that no single library package may
  // own under the one-way dep rule — apps compose siblings freely.
  stories: ["../stories/**/*.mdx", "../stories/**/*.stories.@(ts|tsx)", ...packageStoryGlobs()],
  addons: [
    getAbsolutePath("@storybook/addon-a11y"),
    {
      name: getAbsolutePath("@storybook/addon-docs"),
      // Storybook's MDX compiler is CommonMark-only; without remark-gfm every
      // pipe table in the Docs/* pages renders as literal `| --- |` text
      // (2026-09-17 review, P0). GFM also brings task lists, strikethrough
      // and autolinks, which the generated contract pages use.
      options: { mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } } },
    },
    getAbsolutePath("@chromatic-com/storybook"),
    // Testing + agent surface: addon-vitest runs stories as tests; addon-mcp
    // exposes Storybook to coding agents over MCP (see test-storybook setup).
    getAbsolutePath("@storybook/addon-vitest"),
    getAbsolutePath("@storybook/addon-mcp"),
  ],
  framework: { name: getAbsolutePath("@storybook/react-vite"), options: {} },
  core: { disableTelemetry: true },
  // Hide the "Become an expert" onboarding-checklist widget at the top of the
  // sidebar (official Storybook feature flag; default true).
  features: { sidebarOnboardingChecklist: false },
  // The packages' shared version, read at start so it follows every release by itself. Both the
  // sidebar and the pages see it (version-label.mjs words it).
  env: (existing) => ({
    ...existing,
    STORYBOOK_LIBRARY_VERSION: JSON.parse(
      readFileSync(join(REPO_ROOT, "packages/cli/package.json"), "utf8"),
    ).version,
    STORYBOOK_UNRELEASED: String(hasUnreleasedChanges(readdirSync(join(REPO_ROOT, ".changeset")))),
  }),
  staticDirs: ["../public"],
  managerHead: (head) =>
    `${head}
    <link rel="icon" type="image/svg+xml" href="./brand-favicon.svg" />
    <!-- Page metadata for the hosted docs (elabs-ai.com). Storybook's default
         gives shared links the title "Storybook" and no description; these tags
         are what link unfurls and search engines read (2026-09-17 review). -->
    <meta name="description" content="brand-ui — a source-owned, token-driven React component system: app UI, data grids, AI chat, charts, dashboards, flow canvases, maps, editors and terminals on one semantic token system. Themeable to any brand, legible to coding agents through a CLI and a hosted MCP server." />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="brand-ui" />
    <meta property="og:title" content="brand-ui — the component system built for AI coding projects" />
    <meta property="og:description" content="React 19 + Tailwind v4 components for dashboards, data apps, AI assistants, flow canvases, maps and editors — one token system, every theme, and a hosted MCP server so coding agents use the real API." />
    <meta property="og:url" content="https://elabs-ai.com/" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="brand-ui — the component system built for AI coding projects" />
    <meta name="twitter:description" content="Token-driven React components for real applications, with a hosted MCP server for coding agents." />
    <link rel="alternate" type="text/plain" href="https://elabs-ai.com/llms.txt" title="llms.txt" />
    <style>
      /* Hide the addon-vitest "Run tests" testing-module bar at the sidebar
         bottom. UI-only: the CLI test-storybook script and the MCP
         run-story-tests tool drive Vitest directly, so this does not disable
         any testing — it only removes the in-manager button. */
      #storybook-testing-module { display: none !important; }

      /* The brand and version stay on screen while the story list scrolls under them. */
      .sidebar-container div:has(> .sidebar-header) {
        position: sticky;
        top: 0;
        z-index: 2;
        margin-top: -16px;
        padding-top: 16px;
      }
      /* Hand the sidebar's own ground down to that band, or the list shows through it. */
      .sidebar-container :has(.sidebar-header) { background: inherit; }
      /* And scroll the selected entry clear of it. */
      .sidebar-container [data-radix-scroll-area-viewport] { scroll-padding-top: 74px !important; }
      .brand-ui-brand { display: flex; align-items: center; gap: 8px; }
      .brand-ui-brand a { border-radius: 3px; color: inherit; text-decoration: none; }
      .brand-ui-brand a:focus-visible { outline: 2px solid #D0E268; outline-offset: 2px; }
      .brand-ui-brand img { display: block; }
      .brand-ui-brand .brand-ui-version {
        padding: 3px 8px;
        border: 1px solid currentColor;
        border-radius: 999px;
        font-size: 12px;
        line-height: 16px;
        white-space: nowrap;
      }
      .brand-ui-brand .brand-ui-version:hover { text-decoration: underline; }
    </style>`,
  async viteFinal(viteConfig) {
    viteConfig.plugins = viteConfig.plugins ?? [];
    viteConfig.plugins.push(tailwindcss());

    // Trusted-Types safety — resolve two transitive markdown deps to their
    // DOM-FREE builds (their `browser` condition points at `innerHTML`/
    // `DOMParser` builds, which blank content under Trusted Types). Absolute
    // paths via the CJS resolver: neither package exposes `./index.js` as a
    // subpath. This mirrors apps/playground/vite.config.ts and the snippet in
    // docs/CSP-AND-NETWORK.md §2.2, so we dogfood what we publish.
    viteConfig.resolve = viteConfig.resolve ?? {};
    viteConfig.resolve.alias = {
      ...(viteConfig.resolve.alias as Record<string, string> | undefined),
      "decode-named-character-reference": require.resolve("decode-named-character-reference"),
      "hast-util-from-html-isomorphic": require.resolve("hast-util-from-html-isomorphic"),
      // Registry blocks are copy-own code: their source tree MIRRORS the tree
      // `shadcn add` writes, so a block references a sibling block through the
      // consumer-side `@/components/<item>/…` alias (shadcn rewrites it at
      // install; a relative import may not cross an item boundary — see
      // the `registry-resolve` check rule). Mapping the same alias here is what
      // lets a story render the SHIPPED file instead of a copy of it.
      "@/components": join(REPO_ROOT, "registry/blocks"),
    };

    // Package source carries `"use client"` for RSC consumers (the
    // `use-client-source` rule). Rollup drops it when bundling the static
    // Storybook and warns once per module, plus a follow-up SOURCEMAP_ERROR for
    // the same line — hundreds of harmless lines that CI log viewers paint red.
    viteConfig.build = viteConfig.build ?? {};
    viteConfig.build.rollupOptions = viteConfig.build.rollupOptions ?? {};
    const userOnwarn = viteConfig.build.rollupOptions.onwarn;
    viteConfig.build.rollupOptions.onwarn = (warning, defaultHandler) => {
      if (warning.code === "MODULE_LEVEL_DIRECTIVE" || warning.code === "SOURCEMAP_ERROR") return;
      if (userOnwarn) userOnwarn(warning, defaultHandler);
      else defaultHandler(warning);
    };
    return viteConfig;
  },
};

export default config;

// Resolves an addon/framework package to an absolute path so Storybook works in
// pnpm's strict node_modules layout (added by the SB10 upgrade automigration).
function getAbsolutePath(value: string): string {
  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}
