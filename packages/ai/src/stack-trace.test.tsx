import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StackTrace, StackTraceContent, StackTraceFrames } from "./stack-trace";

afterEach(cleanup);

const TRACE = `TypeError: x is not a function
    at run (/app/src/run.ts:3:7)
    at Module._compile (node:internal/modules/cjs/loader:1105:14)`;

function renderFrames() {
  render(
    <StackTrace trace={TRACE} defaultOpen onFilePathClick={() => {}}>
      <StackTraceContent>
        <StackTraceFrames />
      </StackTraceContent>
    </StackTrace>,
  );
}

describe("StackTraceFrames (RM-223)", () => {
  it("does not alpha-dim internal frames", () => {
    renderFrames();
    const button = screen.getByRole("button", { name: "node:internal/modules/cjs/loader:1105:14" });
    expect(button.parentElement).toHaveClass("text-muted-foreground");
    expect(button.parentElement?.className).not.toMatch(/text-muted-foreground\//);
  });

  it("names each file link and gives it a 24 px tall hit area and focus ring", () => {
    renderFrames();
    const button = screen.getByRole("button", { name: "/app/src/run.ts:3:7" });
    expect(button).toHaveAccessibleName("/app/src/run.ts:3:7");
    expect(button).toHaveClass("focus-ring", "relative", "after:h-6");
  });
});
