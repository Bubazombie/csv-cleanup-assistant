// @vitest-environment node
import { describe, expect, it } from "vitest";

import { analysisModel, modelFor } from "./provider";

describe("modelFor", () => {
  it("builds the fake model without a key", async () => {
    const model = modelFor({ AI_PROVIDER: "fake" });
    if (!model.ok) throw new Error("The fake model was not built");
    const answer = await model.value.derivations(
      { columns: [], columnsWithMissingValues: [] },
      new AbortController().signal,
    );
    expect(answer).toEqual({
      ok: true,
      value: {
        findings: { derivations: [] },
        usage: { inputTokens: 0, outputTokens: 0 },
      },
    });
  });

  it("builds the provider's model when the key is set, without calling it", () => {
    const model = modelFor({
      AI_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "test-key",
    });
    expect(model.ok && Object.keys(model.value)).toEqual([
      "consistency",
      "duplicates",
      "derivations",
      "validations",
    ]);
  });

  it("reports which variables are missing", () => {
    expect(modelFor({ AI_PROVIDER: "anthropic" })).toEqual({
      ok: false,
      error: { kind: "not-configured", variables: ["ANTHROPIC_API_KEY"] },
    });
  });
});

describe("analysisModel", () => {
  it("reads the environment once and keeps the result", () => {
    const first = analysisModel({ AI_PROVIDER: "fake" });
    expect(first.ok).toBe(true);
    expect(analysisModel({})).toBe(first);
  });
});
