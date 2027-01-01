import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";
import {
  MicSelector,
  MicSelectorContent,
  MicSelectorEmpty,
  MicSelectorInput,
  MicSelectorItem,
  MicSelectorLabel,
  MicSelectorList,
  MicSelectorTrigger,
  MicSelectorValue,
} from "./mic-selector";

/** Fixed devices, so the list reads the same on every machine. */
const DEVICES = [
  { deviceId: "built-in", label: "Built-in microphone" },
  { deviceId: "desk", label: "Desk microphone (1a2b:3c4d)" },
].map((device) => ({
  ...device,
  groupId: "",
  kind: "audioinput" as const,
  toJSON: () => device,
}));

const meta = {
  title: "AI/MicSelector",
  component: MicSelector,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A searchable list of the microphones the browser reports. Opening it asks for microphone permission, because browsers hide device names until it is granted.",
      },
    },
  },
} satisfies Meta<typeof MicSelector>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The microphone list. Ends open, so the axe run after the play checks the popover. */
export const Default: Story = {
  beforeEach: () => {
    const list = spyOn(navigator.mediaDevices, "enumerateDevices").mockResolvedValue(DEVICES);
    const ask = spyOn(navigator.mediaDevices, "getUserMedia").mockResolvedValue(new MediaStream());
    return () => {
      list.mockRestore();
      ask.mockRestore();
    };
  },
  render: () => (
    <MicSelector>
      <MicSelectorTrigger className="w-72">
        <MicSelectorValue />
      </MicSelectorTrigger>
      <MicSelectorContent>
        <MicSelectorInput />
        <MicSelectorList>
          {(devices) => (
            <>
              <MicSelectorEmpty />
              {devices.map((device) => (
                <MicSelectorItem key={device.deviceId} value={device.deviceId}>
                  <MicSelectorLabel device={device} />
                </MicSelectorItem>
              ))}
            </>
          )}
        </MicSelectorList>
      </MicSelectorContent>
    </MicSelector>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /select microphone/i }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("dialog")).toHaveAccessibleName("Search microphones...");
    await waitFor(() => expect(body.getByText("Built-in microphone")).toBeVisible());
  },
};
