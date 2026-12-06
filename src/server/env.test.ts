// @vitest-environment node
import { describe, expect, it } from "vitest";

import { readAiEnv } from "./env";

describe("readAiEnv", () => {
  it("needs only the provider for the fake model, with defaults for the rest", () => {
    expect(readAiEnv({ AI_PROVIDER: "fake" })).toEqual({
      ok: true,
      value: {
        provider: "fake",
        model: "claude-sonnet-5-5",
        timeoutMs: 45_000,
      },
    });
  });

  it("reads the key, model and timeout for the model provider", () => {
    expect(
      readAiEnv({
        AI_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "test-key",
        AI_MODEL: "claude-opus-5-5",
        AI_TIMEOUT_MS: "30000",
      }),
    ).toEqual({
      ok: true,
      value: {
        provider: "anthropic",
        apiKey: "test-key",
        model: "claude-opus-5-5",
        timeoutMs: 30_000,
      },
    });
  });

  it("treats blank variables as unset", () => {
    const result = readAiEnv({
      AI_PROVIDER: "fake",
      AI_MODEL: "",
      AI_TIMEOUT_MS: "",
    });
    expect(result.ok && result.value.model).toBe("claude-sonnet-5-5");
  });

  it("names the variables that are missing or invalid, never their values", () => {
    expect(readAiEnv({})).toEqual({
      ok: false,
      error: { kind: "not-configured", variables: ["AI_PROVIDER"] },
    });
    expect(readAiEnv({ AI_PROVIDER: "openai" })).toEqual({
      ok: false,
      error: { kind: "not-configured", variables: ["AI_PROVIDER"] },
    });
    expect(
      readAiEnv({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "" }),
    ).toEqual({
      ok: false,
      error: { kind: "not-configured", variables: ["ANTHROPIC_API_KEY"] },
    });

    const invalidTimeout = readAiEnv({
      AI_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "secret-value",
      AI_TIMEOUT_MS: "soon",
    });
    expect(invalidTimeout).toEqual({
      ok: false,
      error: { kind: "not-configured", variables: ["AI_TIMEOUT_MS"] },
    });
    expect(JSON.stringify(invalidTimeout)).not.toContain("secret-value");
  });
});
