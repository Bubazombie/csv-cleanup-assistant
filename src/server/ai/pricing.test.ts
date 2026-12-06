// @vitest-environment node
import { describe, expect, it } from "vitest";

import { AI_CONFIG } from "./config";
import { MODEL_PRICES, estimateCost } from "./pricing";

describe("estimateCost", () => {
  it("has a price for the default model", () => {
    expect(MODEL_PRICES[AI_CONFIG.defaultModel]).toEqual({
      inputPerMillion: 2,
      outputPerMillion: 10,
    });
  });

  it("prices input and output tokens per million", () => {
    expect(
      estimateCost("claude-sonnet-5-5", {
        inputTokens: 1_000_000,
        outputTokens: 100_000,
      }),
    ).toBe(3);
  });

  it("returns null for a model without a price", () => {
    expect(
      estimateCost("unknown-model", { inputTokens: 1, outputTokens: 1 }),
    ).toBeNull();
  });
});
