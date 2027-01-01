import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Transcription, TranscriptionSegment } from "./transcription";

afterEach(cleanup);

const SEGMENTS = [
  { text: "past", startSecond: 0, endSecond: 1 },
  { text: "active", startSecond: 1, endSecond: 2 },
  { text: "upcoming", startSecond: 2, endSecond: 3 },
];

function renderTranscription(onSeek = vi.fn()) {
  render(
    <Transcription segments={SEGMENTS} currentTime={1.5} onSeek={onSeek}>
      {(segment, index) => <TranscriptionSegment key={index} segment={segment} index={index} />}
    </Transcription>,
  );
  return onSeek;
}

describe("TranscriptionSegment (RM-223)", () => {
  it("keeps three readable states without alpha dimming", () => {
    renderTranscription();
    expect(screen.getByRole("button", { name: "past" })).toHaveClass("text-foreground");
    expect(screen.getByRole("button", { name: "active" })).toHaveClass("text-primary-text");
    const upcoming = screen.getByRole("button", { name: "upcoming" });
    expect(upcoming).toHaveClass("text-muted-foreground");
    expect(upcoming.className).not.toMatch(/text-muted-foreground\//);
  });

  it("takes a Tab stop with a 24 px tall hit area and the house focus ring", async () => {
    const user = userEvent.setup();
    const onSeek = renderTranscription();
    await user.tab();
    const first = screen.getByRole("button", { name: "past" });
    expect(first).toHaveFocus();
    expect(first).toHaveAccessibleName("past");
    expect(first).toHaveClass("focus-ring", "relative", "after:h-6");
    await user.keyboard("{Enter}");
    expect(onSeek).toHaveBeenCalledWith(0);
  });
});
