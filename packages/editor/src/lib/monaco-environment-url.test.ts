import type { Environment } from "monaco-editor";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const target = globalThis as unknown as { MonacoEnvironment?: Environment };
const started: { url: string; type?: string }[] = [];

beforeEach(() => {
  vi.resetModules();
  started.length = 0;
  vi.stubGlobal(
    "Worker",
    class {
      constructor(url: URL, options?: WorkerOptions) {
        started.push({ url: String(url), type: options?.type });
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete target.MonacoEnvironment;
});

describe("monaco-environment-url", () => {
  it.each([
    ["json", "language/json/json.worker.js"],
    ["scss", "language/css/css.worker.js"],
    ["razor", "language/html/html.worker.js"],
    ["javascript", "language/typescript/ts.worker.js"],
    ["editorWorkerService", "editor/editor.worker.js"],
  ])("starts a module worker for %s", async (label, file) => {
    await import("./monaco-environment-url");
    void target.MonacoEnvironment!.getWorker!("id", label);
    expect(started).toHaveLength(1);
    // Vite may append its own query to the URL.
    expect(started[0]!.url).toContain(`monaco-editor/esm/vs/${file}`);
    expect(started[0]!.type).toBe("module");
  });

  it.each(["getWorker", "getWorkerUrl"] as const)("leaves an app's own %s alone", async (key) => {
    const own = { [key]: vi.fn() } as Environment;
    target.MonacoEnvironment = own;
    await import("./monaco-environment-url");
    expect(target.MonacoEnvironment).toBe(own);
  });

  it("keeps other settings the app made", async () => {
    target.MonacoEnvironment = { baseUrl: "/app" };
    await import("./monaco-environment-url");
    expect(target.MonacoEnvironment).toMatchObject({ baseUrl: "/app" });
    expect(target.MonacoEnvironment!.getWorker).toBeTypeOf("function");
  });
});
