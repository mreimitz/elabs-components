/**
 * Flow / Recipes / Handover network — who hands work to whom, computed from raw event rows
 * and drawn with `@elabs-ai/components-flow` alone (docs/examples/handover-network).
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { computeHandoverPairs, HandoverNetwork, type HandoverEventRow } from "./handover-network";

/** Each case as the people who touched it, in order. Fictional. */
const CASES = [
  ["Intake", "Claims", "Finance"],
  ["Intake", "Claims", "Legal", "Claims", "Finance"],
  ["Intake", "Claims", "Claims", "Finance"],
  ["Intake", "Fraud", "Claims", "Finance"],
  ["Intake", "Claims", "Legal", "Finance"],
];

const ROWS: HandoverEventRow[] = CASES.flatMap((resources, caseIndex) =>
  resources.map((resource, step) => ({
    caseId: `case-${caseIndex + 1}`,
    activity: `Step ${step + 1}`,
    resource,
    timestamp: Date.UTC(2026, 0, caseIndex + 1, 9 + step),
  })),
);

const meta = {
  title: "Flow/Recipes/Handover network",
  component: HandoverNetwork,
  args: { rows: ROWS },
  parameters: { layout: "padded" },
} satisfies Meta<typeof HandoverNetwork>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const pairs = computeHandoverPairs(ROWS);
    // Two consecutive Claims steps are no handover; Claims → Finance happens four times.
    await expect(pairs.some((pair) => pair.from === pair.to)).toBe(false);
    await expect(pairs.find((p) => p.from === "Claims" && p.to === "Finance")?.count).toBe(4);
    // React Flow keeps nodes hidden until it has measured them; a slow CI runner can take
    // longer than the default 1000 ms, so allow more time before the boxes must be visible.
    await waitFor(
      () => {
        for (const resource of ["Intake", "Claims", "Finance", "Legal", "Fraud"])
          expect(canvas.getByText(resource)).toBeVisible();
        // The two busiest handovers skip a rank: their counts must not sit behind a box.
        const counts = canvas.getAllByText("4");
        expect(counts).toHaveLength(2);
        for (const count of counts) {
          const { left, top, width, height } = count.getBoundingClientRect();
          const onTop = document.elementFromPoint(left + width / 2, top + height / 2);
          expect(onTop && (count.contains(onTop) || onTop.contains(count))).toBe(true);
          expect(onTop?.closest(".react-flow__node")).toBeNull();
        }
      },
      { timeout: 10_000 },
    );
  },
};
