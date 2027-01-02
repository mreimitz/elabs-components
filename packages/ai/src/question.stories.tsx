import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
  Question,
  QuestionOption,
  QuestionOptions,
  QuestionOther,
  QuestionPrompt,
  QuestionSubmit,
} from "./question";

const meta = {
  title: "AI/Question",
  component: Question,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A question the agent asks mid-run: one or several options, an optional free-text answer, and an answered state. Use `ApprovalCard` to allow or refuse a tool call, `MessageForm` for a form with several fields, and `Suggestion` for prompt shortcuts. The card never calls a model; the answer arrives in `onAnswer`.",
      },
    },
  },
  args: { onAnswer: fn() },
} satisfies Meta<typeof Question>;
export default meta;
type Story = StoryObj<typeof meta>;

const prompt = "Which database should the service use?";

const options = (
  <>
    <QuestionOption
      description="Relational, already run by your platform team."
      label="PostgreSQL"
      value="postgres"
    />
    <QuestionOption description="One file, nothing to operate." label="SQLite" value="sqlite" />
    <QuestionOption description="Documents with a flexible schema." label="MongoDB" value="mongo" />
  </>
);

export const Single: Story = {
  render: (args) => (
    <Question {...args}>
      <QuestionPrompt>{prompt}</QuestionPrompt>
      <QuestionOptions>{options}</QuestionOptions>
      <QuestionSubmit />
    </Question>
  ),
};

export const Multiple: Story = {
  args: { mode: "multiple" },
  render: (args) => (
    <Question {...args}>
      <QuestionPrompt>Which checks should run before each deploy?</QuestionPrompt>
      <QuestionOptions>
        <QuestionOption description="Fast, runs on every commit." label="Unit tests" value="unit" />
        <QuestionOption label="Type check" value="types" />
        <QuestionOption description="Slow, needs a preview." label="End to end" value="e2e" />
      </QuestionOptions>
      <QuestionSubmit />
    </Question>
  ),
};

export const WithOther: Story = {
  render: (args) => (
    <Question {...args}>
      <QuestionPrompt>{prompt}</QuestionPrompt>
      <QuestionOptions>
        {options}
        <QuestionOther label="Something else" placeholder="Name the database…" />
      </QuestionOptions>
      <QuestionSubmit />
    </Question>
  ),
};

export const Answered: Story = {
  args: {
    mode: "multiple",
    answeredLabel: "Answered",
    defaultAnswer: { values: ["postgres"], other: "Redis for the cache" },
  },
  render: WithOther.render,
};

export const Disabled: Story = {
  args: { disabled: true },
  render: WithOther.render,
};

/** Tab to the options, arrows to move, Enter or Space to choose, Tab to submit. */
export const KeyboardSingle: Story = {
  args: { answeredLabel: "Answered" },
  render: Single.render,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.tab();
    const postgres = canvas.getByRole("radio", { name: "PostgreSQL" });
    await expect(postgres).toHaveFocus();
    // Tab only focuses, so a checked radio here is Enter's doing.
    await expect(postgres).not.toBeChecked();
    await userEvent.keyboard("{Enter}");
    await expect(postgres).toBeChecked();
    await userEvent.keyboard("{ArrowDown}");
    const sqlite = canvas.getByRole("radio", { name: "SQLite" });
    await expect(sqlite).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(sqlite).toBeChecked();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Submit" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onAnswer).toHaveBeenCalledWith({ values: ["sqlite"] });
    await expect(canvas.getByText("Answered")).toBeVisible();
    await expect(canvas.queryByRole("radio")).toBeNull();
  },
};

export const KeyboardMultipleWithOther: Story = {
  args: { mode: "multiple" },
  render: WithOther.render,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await userEvent.tab();
    await userEvent.keyboard(" ");
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await userEvent.tab();
    await expect(canvas.getByRole("textbox", { name: "Something else" })).toHaveFocus();
    await userEvent.keyboard("Redis{Enter}");
    await expect(args.onAnswer).toHaveBeenCalledWith({
      values: ["postgres", "sqlite"],
      other: "Redis",
    });
  },
};
