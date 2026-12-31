import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { ChartFrame } from "../../chart-frame/chart-frame";
import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import { BarValueAxis } from "../bar-value-axis";
import { BarYAxis } from "../bar-y-axis";
import { ChartConfigProvider } from "../chart-config-context";
import { ComposedChart } from "../composed-chart";
import { DumbbellChart } from "../dumbbell-chart";
import { Grid } from "../grid";
import { Line } from "../line";
import { LineChart } from "../line-chart";
import { SeriesBar } from "../series-bar";
import { XAxis } from "../x-axis";
import { YAxis } from "../y-axis";
import type { ChartAnnotation } from "./annotation-types";
import { ChartAnnotations } from "./chart-annotations";
import type { ChartPart } from "./chart-editing-context";

const meta = {
  title: "Charts/Editing",
  component: ChartAnnotations,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Two opt-in callbacks for an authoring surface. `onAnnotationChange` makes every annotation with an `id` movable by drag or arrow keys and reports its new position in data units on drop. `onPartSelect` reports which axis, series, legend entry, annotation or title was selected. Without them a chart's DOM is unchanged.",
      },
    },
  },
} satisfies Meta<typeof ChartAnnotations>;

export default meta;
type Story = StoryObj<typeof meta>;

const DAYS = Array.from({ length: 31 }, (_, i) => ({
  date: new Date(2024, 0, i + 1),
  signups: Math.round(40 + 18 * Math.sin(i / 4) + i),
  trials: Math.round(18 + 8 * Math.cos(i / 5) + i / 2),
}));

const LINE_ANNOTATIONS: ChartAnnotation[] = [
  { id: "freeze", kind: "range", x1: "2024-01-08", x2: "2024-01-13", label: "Code freeze" },
  { id: "goal", kind: "line", y: 60, label: "Goal", style: "dashed" },
  { id: "launch", kind: "text", x: "2024-01-17", y: 20, text: "Launch week" },
];

/** Writes each reported position back, and prints the last report of either callback. */
function Editable({
  initial,
  children,
}: {
  initial: ChartAnnotation[];
  children: (props: {
    annotations: ChartAnnotation[];
    onAnnotationChange: (id: string, position: object) => void;
    onPartSelect: (part: ChartPart) => void;
  }) => ReactNode;
}) {
  const [annotations, setAnnotations] = useState(initial);
  const [log, setLog] = useState<string[]>([]);
  return (
    <div className="flex flex-col gap-3">
      {children({
        annotations,
        onAnnotationChange: (id, position) => {
          setLog((all) => [...all, `move ${id} ${JSON.stringify(position)}`]);
          setAnnotations((all) =>
            all.map((a) => (a.id === id ? ({ ...a, ...position } as ChartAnnotation) : a)),
          );
        },
        onPartSelect: (part) => setLog((all) => [...all, `part ${JSON.stringify(part)}`]),
      })}
      <output className="text-caption text-muted-foreground" data-testid="log">
        {log.length === 0 ? "Drag an annotation or select a part." : log.join(" | ")}
      </output>
    </div>
  );
}

const annotationButton = (root: HTMLElement, id: string) =>
  root.querySelector(`[data-annotation-id="${id}"]`) as HTMLElement;

/** A real-coordinate drag from the middle of an element. */
async function dragBy(element: HTMLElement, dx: number, dy: number) {
  const rect = element.getBoundingClientRect();
  const from = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
  const pointer = { button: 0, pointerId: 1, pointerType: "mouse" };
  await fireEvent.pointerDown(element, { ...pointer, ...from });
  for (const part of [0.5, 1]) {
    await fireEvent.pointerMove(element, {
      ...pointer,
      clientX: from.clientX + dx * part,
      clientY: from.clientY + dy * part,
    });
  }
  await fireEvent.pointerUp(element, {
    ...pointer,
    clientX: from.clientX + dx,
    clientY: from.clientY + dy,
  });
}

/** A time axis: move the range, the goal line and the note, or select any part. */
export const MoveAndSelect: Story = {
  args: { annotations: [] },
  render: () => (
    <Editable initial={LINE_ANNOTATIONS}>
      {(props) => (
        <ChartFrame onPartSelect={props.onPartSelect} title="Signups pass the January goal">
          <LineChart accessibleLabel="Signups" data={DAYS} legend {...props}>
            <Grid horizontal />
            <Line dataKey="signups" name="Signups" />
            <Line dataKey="trials" name="Trials" stroke="var(--chart-2)" />
            <XAxis />
            <YAxis />
          </LineChart>
        </ChartFrame>
      )}
    </Editable>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const log = canvas.getByTestId("log");
    await waitFor(() => expect(annotationButton(canvasElement, "launch")).not.toBeNull());

    // Every handle is where its annotation is painted, and on top of the plot.
    const launch = annotationButton(canvasElement, "launch");
    const text = canvasElement
      .querySelector('[data-slot="chart-annotations-text"]')
      ?.getBoundingClientRect() as DOMRect;
    const at = launch.getBoundingClientRect();
    await expect(Math.abs(at.left - text.left)).toBeLessThan(4);

    await dragBy(launch, 90, -30);
    await waitFor(() => expect(log.textContent).toMatch(/move launch \{"x":"2024-01-\d\d","y":/));
    await dragBy(annotationButton(canvasElement, "goal"), 0, 25);
    await waitFor(() => expect(log.textContent).toMatch(/move goal \{"y":\d/));

    // The keyboard path, with real key events.
    annotationButton(canvasElement, "freeze").focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{Enter}");
    await waitFor(() =>
      expect(log.textContent).toContain('move freeze {"x1":"2024-01-10","x2":"2024-01-15"}'),
    );
    await userEvent.keyboard("{ArrowRight}{Escape}");
    await expect(log.textContent?.match(/move freeze/g)).toHaveLength(1);

    for (const [name, part] of [
      [/select x axis/i, '{"kind":"axis","key":"x"}'],
      [/select y axis/i, '{"kind":"axis","key":"y"}'],
      [/select chart title/i, '{"kind":"title"}'],
      [/^trials$/i, '{"kind":"legend-item","key":"trials"}'],
    ] as const) {
      await userEvent.click(canvas.getByRole("button", { name }));
      await expect(log.textContent).toContain(`part ${part}`);
    }
  },
};

const REGIONS = [
  { region: "North", now: 42 },
  { region: "South", now: 71 },
  { region: "West", now: 88 },
];

/** Horizontal bars: values run along x, and a row note moves from row to row. */
export const HorizontalBars: Story = {
  args: { annotations: [] },
  render: () => (
    <Editable
      initial={[
        { id: "target", kind: "line", x: 60, label: "Target" },
        { id: "note", kind: "row", category: "North", text: "New team" },
      ]}
    >
      {(props) => (
        <BarChart
          accessibleLabel="Units by region"
          data={REGIONS}
          orientation="horizontal"
          xDataKey="region"
          {...props}
        >
          <Bar dataKey="now" name="Now" />
          <BarYAxis />
          <BarValueAxis />
        </BarChart>
      )}
    </Editable>
  ),
  play: async ({ canvasElement }) => {
    const log = within(canvasElement).getByTestId("log");
    await waitFor(() => expect(annotationButton(canvasElement, "note")).not.toBeNull());
    await dragBy(annotationButton(canvasElement, "target"), 60, 0);
    await waitFor(() => expect(log.textContent).toMatch(/move target \{"x":\d/));
    annotationButton(canvasElement, "note").focus();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(log.textContent).toContain('move note {"category":"South"}'));
  },
};

const GROUPED_REGIONS = [
  { region: "North", before: 30, now: 42, area: "Home" },
  { region: "South", before: 52, now: 71, area: "Home" },
  { region: "Lisbon", before: 60, now: 88, area: "Abroad" },
  { region: "Oslo", before: 35, now: 47, area: "Abroad" },
];

/** Grouped rows: a row note moves past a group header to the next row. */
export const GroupedRows: Story = {
  args: { annotations: [] },
  render: () => (
    <Editable initial={[{ id: "note", kind: "row", category: "South", text: "New team" }]}>
      {(props) => (
        <DumbbellChart
          accessibleLabel="Units by region, before and now"
          category="region"
          data={GROUPED_REGIONS}
          endKey="now"
          groupBy="area"
          startKey="before"
          {...props}
        />
      )}
    </Editable>
  ),
  play: async ({ canvasElement }) => {
    const log = within(canvasElement).getByTestId("log");
    await waitFor(() => expect(annotationButton(canvasElement, "note")).not.toBeNull());
    annotationButton(canvasElement, "note").focus();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(log.textContent).toContain('move note {"category":"Lisbon"}'));
  },
};

/** Bars and a line in one chart: a click selects the series of the mark under it. */
export const SelectSeries: Story = {
  args: { annotations: [] },
  render: () => (
    <Editable initial={[]}>
      {({ onPartSelect }) => (
        <ComposedChart
          accessibleLabel="Trials and signups"
          data={DAYS.slice(0, 10)}
          onPartSelect={onPartSelect}
        >
          <SeriesBar dataKey="trials" fill="var(--chart-2)" />
          <Line dataKey="signups" name="Signups" />
          <XAxis />
        </ComposedChart>
      )}
    </Editable>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByRole("button", { name: "Select series signups" })).focus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByTestId("log").textContent).toContain(
      'part {"kind":"series","key":"signups"}',
    );
  },
};

/** At the narrow tier a note is a numbered marker; the marker is what moves. */
export const NarrowMarkers: Story = {
  args: { annotations: [] },
  render: () => (
    <div className="w-80">
      <ChartConfigProvider value={{ breakpoint: "narrow" }}>
        <Editable initial={LINE_ANNOTATIONS}>
          {(props) => (
            <LineChart accessibleLabel="Signups" data={DAYS} {...props}>
              <Line dataKey="signups" name="Signups" />
              <XAxis />
            </LineChart>
          )}
        </Editable>
      </ChartConfigProvider>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const log = within(canvasElement).getByTestId("log");
    await waitFor(() => expect(annotationButton(canvasElement, "launch")).not.toBeNull());
    await dragBy(annotationButton(canvasElement, "launch"), 30, 0);
    await waitFor(() => expect(log.textContent).toMatch(/move launch \{"x":"2024-01-/));
  },
};
