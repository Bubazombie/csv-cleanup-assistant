import "server-only";

/** Where the prices below come from, and when they were last checked there. */
export const PRICING_SOURCE = {
  url: "https://platform.claude.com/docs/en/about-claude/pricing",
  checkedOn: "2026-12-06",
} as const;

/**
 * Prices in USD per million tokens, from the model provider's pricing page.
 * Used only by the manual live check to estimate what a run costs.
 */
export const MODEL_PRICES: Readonly<
  Record<string, { inputPerMillion: number; outputPerMillion: number }>
> = {
  "claude-sonnet-5-5": { inputPerMillion: 2, outputPerMillion: 10 },
  "claude-opus-5-5": { inputPerMillion: 4, outputPerMillion: 20 },
  /** The rate for prompts up to 100,000 tokens, far above what one task sends. */
  "claude-haiku-5-5": { inputPerMillion: 0.1, outputPerMillion: 0.5 },
};

export function estimateCost(
  model: string,
  usage: { inputTokens: number; outputTokens: number },
): number | null {
  const price = MODEL_PRICES[model];
  return price === undefined
    ? null
    : (usage.inputTokens * price.inputPerMillion +
        usage.outputTokens * price.outputPerMillion) /
        1_000_000;
}
