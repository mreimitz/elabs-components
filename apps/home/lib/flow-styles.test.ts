import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Locks issue 539: React Flow's stylesheet travels with the canvases, not with every page. A
 * source scan, like `component-tiles.test.ts`: every dynamic `import()` of a registry block that
 * reaches a React Flow package must be wrapped in `withFlowStyles`, or its canvas would render
 * unstyled.
 */
const HOME = fileURLToPath(new URL("..", import.meta.url));
const FLOW_PACKAGE = /from\s+["']@elabs-ai\/components-(?:flow|process)["']/;

const read = (file: string) => readFileSync(file, "utf8");

function resolveModule(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  return [`${base}.tsx`, `${base}.ts`, join(base, "index.ts")].find((f) => existsSync(f)) ?? null;
}

/** Whether a module, or anything it statically imports by relative path, uses React Flow. */
function reachesFlow(file: string, seen = new Set<string>()): boolean {
  if (seen.has(file)) return false;
  seen.add(file);
  const source = read(file).replace(/import\s+type\s[^;]+;/g, "");
  if (FLOW_PACKAGE.test(source)) return true;
  return [...source.matchAll(/from\s+["'](\.[^"']+)["']/g)].some(([, spec]) => {
    const next = resolveModule(file, spec!);
    return next !== null && reachesFlow(next, seen);
  });
}

const sources = ["app", "components"].flatMap((dir) =>
  readdirSync(join(HOME, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
    .map((f) => join(HOME, dir, f)),
);

const flowImports = sources.flatMap((file) =>
  [
    ...read(file).matchAll(/(withFlowStyles\(\s*)?import\(\s*["'](\.[^"']*\/blocks\/[^"']+)["']/g),
  ].flatMap(([, wrapped, spec]) => {
    const target = resolveModule(file, spec!);
    return target && reachesFlow(target)
      ? [{ label: `${relative(HOME, file)} → ${spec}`, wrapped: Boolean(wrapped) }]
      : [];
  }),
);

describe("React Flow's stylesheet — issue 539", () => {
  it("is not in the stylesheet every page loads", () => {
    expect(read(join(HOME, "app/globals.css"))).not.toContain("@xyflow/react");
  });

  it("travels with every block that draws a canvas", () => {
    expect(flowImports.length).toBeGreaterThan(0);
    expect(flowImports.filter((i) => !i.wrapped).map((i) => i.label)).toEqual([]);
  });
});
