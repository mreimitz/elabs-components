import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "tsup";
import { moduleEntries } from "../../scripts/lib/tsup-modules.mjs";

const PUBLIC = { index: "src/index.ts" };

const DIST = fileURLToPath(new URL("dist/", import.meta.url as string));

/**
 * The worker URL literal, in source and in the built output.
 *
 * `createProcessWorker` constructs its worker with
 * `new Worker(new URL("./process-worker.ts", import.meta.url), { type: "module" })` —
 * the shape Vite and webpack recognize and rewrite when they compile OUR SOURCE. They do
 * not rewrite the `.ts` name inside a `dist` they merely consume, so every built file that
 * carries the literal has to point at the real worker file the third pass emits
 * (`dist/core/process-worker.js`), RELATIVE TO THAT FILE'S OWN LOCATION in `dist/`.
 *
 * Exactly two files carry it: `dist/core/index.js` (the `./core` pass bundles into one
 * file) and, in the per-module root pass, the one file that owns `createProcessWorker`.
 * esbuild names that file by content hash when the module is shared, so it is found by
 * its content, not by name.
 *
 * The rewrite is a byte-level string replace, so a wrong target does not fail
 * `pnpm build`; a real consumer's bundler build against the packed tarball
 * (`pnpm consumer:check`) is what proves it resolves. A replacement longer than the
 * source literal shifts the sourcemap columns after it on that one line; that drift is
 * accepted.
 */
const WORKER_SPECIFIER_SOURCE = '"./process-worker.ts"';
const BUILT_WORKER = join(DIST, "core/process-worker.js");
const CORE_BUNDLE = join(DIST, "core/index.js");

async function pointAtBuiltWorker(files: string[], pass: string): Promise<void> {
  const owners: { file: string; text: string }[] = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    const count = text.split(WORKER_SPECIFIER_SOURCE).length - 1;
    for (let i = 0; i < count; i++) owners.push({ file, text });
  }
  const [owner] = owners;
  if (!owner || owners.length !== 1) {
    throw new Error(
      `${pass}: expected exactly 1 ${WORKER_SPECIFIER_SOURCE} worker specifier, found ${owners.length}. ` +
        "createProcessWorker's `new URL(…, import.meta.url)` must stay a single literal, in one " +
        "built file, so it can be pointed at dist/core/process-worker.js.",
    );
  }
  const path = relative(dirname(owner.file), BUILT_WORKER).replace(/\\/g, "/");
  const specifier = path.startsWith(".") ? path : `./${path}`;
  await writeFile(
    owner.file,
    owner.text.replace(WORKER_SPECIFIER_SOURCE, `"${specifier}"`),
    "utf8",
  );
}

/** The `./core` bundle owns its own copy of `createProcessWorker`. */
const pointCoreBundleAtBuiltWorker = () => pointAtBuiltWorker([CORE_BUNDLE], "core pass");

/** The root pass: every built module except the `./core` bundle (its own pass). */
async function pointRootModulesAtBuiltWorker(): Promise<void> {
  const files = (await readdir(DIST, { recursive: true }))
    .filter((name) => name.endsWith(".js"))
    .map((name) => join(DIST, name))
    .filter((file) => file !== CORE_BUNDLE);
  await pointAtBuiltWorker(files, "root pass");
}

// Four passes, because `./core` is the FRAMEWORK-FREE leaf (ADR 0034 / ADR 0006):
// event-log types, directly-follows derivation, variant/conformance math — no React,
// no React Flow, no visx. Bundling it in the same pass as the main barrel would let
// esbuild emit a shared chunk that drags the rendering engines into the core entry,
// which is exactly the dependency edge the subpath exists to prevent. The charts and
// editor packages carry the same warning: entries use the OBJECT form so output paths
// are explicit (tsup derives the out-dir from the common base of a pass's entries, so
// an array would emit dist/index.js for both and silently break
// publishConfig.exports["./core"]).
export default defineConfig([
  {
    // One output file per source module (RM-130, scripts/lib/tsup-modules.mjs), so an
    // app's bundler drops the modules it never reaches; types stay on the public entry.
    // `core/index` is the next pass's entry (no "use client"); never emit it here too.
    entry: moduleEntries(PUBLIC, { exclude: ["core/index"] }),
    format: ["esm"],
    dts: { entry: PUBLIC },
    sourcemap: true,
    // NOTE: no pass cleans. tsup runs the four configs concurrently, so a
    // `clean: true` here races the other passes' output and non-deterministically
    // wipes their .d.ts — tsup's declaration build has its own unscoped clean that
    // the outer clean (which deliberately excludes *.d.ts) does not share, so
    // whichever pass rolls its declarations up LAST deletes every one written
    // before it. The build script does `rm -rf dist` up front instead. Passing an
    // array to `clean` does not help: the dts-side clean only tests it for truthiness.
    clean: false,
    // esbuild strips per-module "use client" directives when it bundles, so the
    // directives in src/ never reach dist/. Re-assert it for the whole bundle.
    banner: { js: '"use client";' },
    // Dependencies & peerDependencies are externalized by tsup automatically.
    external: ["react", "react-dom"],
    onSuccess: pointRootModulesAtBuiltWorker,
  },
  {
    // The framework-free core leaf — no React, so NO "use client" banner: a consumer
    // must be able to import it from a server module.
    entry: { "core/index": "src/core/index.ts" },
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: false, // see the NOTE on the first pass — no pass cleans.
    external: ["react", "react-dom"],
    onSuccess: pointCoreBundleAtBuiltWorker,
  },
  {
    // The worker script, as a real file the built bundle's `new URL(…)` can resolve.
    // Its own pass, with splitting OFF, so it is self-contained: a worker that had to
    // fetch a shared chunk would turn one URL that must resolve into two. It costs a
    // duplicated copy of the derivation code in a file that is only ever fetched inside
    // a worker, which is the cheaper side of that trade.
    //
    // Deliberately NOT a `publishConfig.exports` subpath — nothing imports it by name;
    // it is fetched by URL, so it needs to EXIST in dist, not to be addressable.
    entry: { "core/process-worker": "src/core/worker/process-worker.ts" },
    format: ["esm"],
    dts: false,
    splitting: false,
    sourcemap: true,
    clean: false,
    external: ["react", "react-dom"],
  },
  {
    // The `./test` jsdom-safe double subpath (RM-053, mirrors `@elabs-ai/components-charts`'s
    // identical third pass) — React-based (the doubles are `forwardRef` components), so it
    // DOES carry the "use client" banner, unlike the core pass above.
    entry: { "test/index": "src/test/index.ts" },
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: false,
    banner: { js: '"use client";' },
    external: ["react", "react-dom"],
  },
]);
