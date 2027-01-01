import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { Button } from "@elabs-ai/components-ui";
import {
  VoiceSelector,
  VoiceSelectorAccent,
  VoiceSelectorAttributes,
  VoiceSelectorBullet,
  VoiceSelectorContent,
  VoiceSelectorDescription,
  VoiceSelectorEmpty,
  VoiceSelectorGender,
  VoiceSelectorGroup,
  VoiceSelectorInput,
  VoiceSelectorItem,
  VoiceSelectorList,
  VoiceSelectorName,
  VoiceSelectorTrigger,
} from "./voice-selector";

const VOICES = [
  { id: "ember", name: "Ember", note: "Warm, steady", gender: "female", accent: "american" },
  { id: "harbour", name: "Harbour", note: "Calm, low", gender: "male", accent: "british" },
  { id: "lark", name: "Lark", note: "Bright, quick", gender: "non-binary", accent: "irish" },
] as const;

const meta = {
  title: "AI/VoiceSelector",
  component: VoiceSelector,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A searchable list of voices in a dialog. The app supplies the voices and keeps the selected one.",
      },
    },
  },
} satisfies Meta<typeof VoiceSelector>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The voice list. Ends open, so the axe run after the play checks the dialog. */
export const Default: Story = {
  render: () => (
    <VoiceSelector>
      <VoiceSelectorTrigger asChild>
        <Button variant="outline">Choose a voice</Button>
      </VoiceSelectorTrigger>
      <VoiceSelectorContent title="Choose a voice">
        <VoiceSelectorInput placeholder="Search voices…" />
        <VoiceSelectorList>
          <VoiceSelectorEmpty>No voices found.</VoiceSelectorEmpty>
          <VoiceSelectorGroup heading="Voices">
            {VOICES.map((voice) => (
              <VoiceSelectorItem key={voice.id} value={voice.id} keywords={[voice.name]}>
                <VoiceSelectorName>{voice.name}</VoiceSelectorName>
                <VoiceSelectorDescription>{voice.note}</VoiceSelectorDescription>
                <VoiceSelectorAttributes className="gap-1">
                  <VoiceSelectorGender value={voice.gender} />
                  <VoiceSelectorBullet />
                  <VoiceSelectorAccent value={voice.accent} />
                </VoiceSelectorAttributes>
              </VoiceSelectorItem>
            ))}
          </VoiceSelectorGroup>
        </VoiceSelectorList>
      </VoiceSelectorContent>
    </VoiceSelector>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Choose a voice" }));
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Choose a voice" });
    await waitFor(() => expect(within(dialog).getByText("Harbour")).toBeVisible());
  },
};
