import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import {
  TokenUsage,
  TokenUsageContent,
  TokenUsageContentBody,
  TokenUsageContentFooter,
  TokenUsageContentHeader,
  TokenUsageInput,
  TokenUsageOutput,
  TokenUsageTrigger,
} from "./token-usage";
const meta = {
  title: "AI/TokenUsage",
  component: TokenUsage,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "The context-WINDOW usage ring: a compact `usedTokens` / `maxTokens` dial that opens a hover card with the input/output token split and, when `modelId` is known, an estimated cost. It was called `Context` until it was renamed for exactly this reason — the chat workspace’s right rail is `AI/ContextPanel`, a different component with a confusingly similar old name. See [Choosing between similar components](?path=/docs/docs-choosing-between-similar-components--docs).",
      },
    },
  },
} satisfies Meta<typeof TokenUsage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  render: () => (
    <TokenUsage usedTokens={2400} maxTokens={8000}>
      <TokenUsageTrigger />
    </TokenUsage>
  ),
};

/** The card with the token split and the cost. Starts open, so axe checks its contents. */
export const OpenCard: Story = {
  render: () => (
    <TokenUsage
      defaultOpen
      usedTokens={2400}
      maxTokens={8000}
      modelId="openai:gpt-4o"
      usage={{
        inputTokens: 1800,
        inputTokenDetails: {
          noCacheTokens: 1800,
          cacheReadTokens: undefined,
          cacheWriteTokens: undefined,
        },
        outputTokens: 600,
        outputTokenDetails: { textTokens: 600, reasoningTokens: undefined },
        totalTokens: 2400,
      }}
    >
      <TokenUsageTrigger />
      <TokenUsageContent>
        <TokenUsageContentHeader />
        <TokenUsageContentBody>
          <TokenUsageInput />
          <TokenUsageOutput />
        </TokenUsageContentBody>
        <TokenUsageContentFooter />
      </TokenUsageContent>
    </TokenUsage>
  ),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const bar = await body.findByRole("progressbar");
    await expect(bar).toHaveAccessibleName("Model context usage");
    await waitFor(() => expect(body.getByText("Total cost")).toBeVisible());
  },
};
