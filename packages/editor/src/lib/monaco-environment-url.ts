/**
 * Monaco web-worker wiring for bundlers that understand the standard
 * `new Worker(new URL("…", import.meta.url))` form: Next.js (Turbopack and webpack)
 * and webpack itself. Opt-in, and the counterpart of `./monaco-environment`, which
 * uses Vite's `?worker` suffix. Import ONE of the two, once, before an editor mounts:
 *
 *   import "@elabs-ai/components-editor/monaco-environment-url";
 *
 * It holds no Monaco code itself, and the workers only need it in place before an
 * editor mounts, so it may load beside a lazily loaded editor. The exception is a page
 * that enforces Trusted Types: Monaco creates its policies while its modules evaluate,
 * so there this must have evaluated BEFORE Monaco is imported
 * (`docs/CSP-AND-NETWORK.md` §2.6).
 *
 * Each URL is a literal so the bundler emits one file per worker, fetched only when
 * its language is opened. An app that already set `getWorker`/`getWorkerUrl` keeps its
 * own.
 */
import type { Environment } from "monaco-editor";
import { createMemoizedTrustedTypesPolicy } from "./monaco-trusted-types";

const monacoEnvironment: Environment = {
  createTrustedTypesPolicy: createMemoizedTrustedTypesPolicy,

  getWorker(_workerId: string, label: string): Worker {
    switch (label) {
      case "json":
        return new Worker(
          new URL("monaco-editor/esm/vs/language/json/json.worker.js", import.meta.url),
          { type: "module" },
        );
      case "css":
      case "scss":
      case "less":
        return new Worker(
          new URL("monaco-editor/esm/vs/language/css/css.worker.js", import.meta.url),
          { type: "module" },
        );
      case "html":
      case "handlebars":
      case "razor":
        return new Worker(
          new URL("monaco-editor/esm/vs/language/html/html.worker.js", import.meta.url),
          { type: "module" },
        );
      case "typescript":
      case "javascript":
        return new Worker(
          new URL("monaco-editor/esm/vs/language/typescript/ts.worker.js", import.meta.url),
          { type: "module" },
        );
      default:
        return new Worker(
          new URL("monaco-editor/esm/vs/editor/editor.worker.js", import.meta.url),
          { type: "module" },
        );
    }
  },
};

const target = globalThis as unknown as { MonacoEnvironment?: Environment };
if (!target.MonacoEnvironment?.getWorker && !target.MonacoEnvironment?.getWorkerUrl) {
  target.MonacoEnvironment = { ...monacoEnvironment, ...target.MonacoEnvironment };
}
