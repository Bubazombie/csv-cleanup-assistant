// @vitest-environment node
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { type BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ANALYSIS_TASKS,
  TASK_SCHEMAS,
  type AnalysisTask,
  type TaskInput,
} from "@/core/analysis/tasks";

import {
  createAnthropicModel,
  createMessageWithSdk,
  errorCodeOf,
  outputSchemaFor,
  requestFor,
  type CreateMessage,
} from "./anthropic-adapter";
import { type ModelResult } from "./port";
import { PROMPTS } from "./prompts";

const SETTINGS = { model: "claude-sonnet-5-5", timeoutMs: 30_000 };

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(
      new URL(`./prompts/fixtures/${name}`, import.meta.url),
      "utf8",
    ),
  );
}

function inputFor<T extends AnalysisTask>(task: T): TaskInput<T> {
  return TASK_SCHEMAS[task].input.parse(
    fixture(`${task}.input.json`),
  ) as TaskInput<T>;
}

function recorded(task: AnalysisTask): BetaMessage {
  return fixture(`${task}.response.json`) as BetaMessage;
}

function withText(text: string, overrides: Partial<BetaMessage> = {}) {
  const message = recorded("consistency");
  return {
    ...message,
    content: [{ type: "text", text, citations: null }],
    ...overrides,
  } as BetaMessage;
}

async function run<T extends AnalysisTask>(
  task: T,
  create: CreateMessage,
  signal = new AbortController().signal,
): Promise<ModelResult<T>> {
  const call: (
    input: TaskInput<T>,
    signal: AbortSignal,
  ) => Promise<ModelResult<T>> = createAnthropicModel(create, SETTINGS)[task];
  return call(inputFor(task), signal);
}

/** Walks a JSON schema and returns every keyword path that structured outputs do not accept. */
function unsupportedKeywords(schema: unknown, path = "$"): string[] {
  if (Array.isArray(schema))
    return schema.flatMap((item, index) =>
      unsupportedKeywords(item, `${path}[${index}]`),
    );
  if (typeof schema !== "object" || schema === null) return [];
  const node = schema as Record<string, unknown>;
  const unsupported = [
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "multipleOf",
    "minLength",
    "maxLength",
    "maxItems",
    "oneOf",
    "not",
  ].filter((keyword) => keyword in node);
  if (typeof node.minItems === "number" && node.minItems > 1)
    unsupported.push("minItems");
  if (node.type === "object" && node.additionalProperties !== false)
    unsupported.push("additionalProperties");
  if ("properties" in node && node.type !== "object")
    unsupported.push("properties without type object");
  return [
    ...unsupported.map((keyword) => `${path}.${keyword}`),
    ...Object.entries(node).flatMap(([key, value]) =>
      key === "description" ? [] : unsupportedKeywords(value, `${path}.${key}`),
    ),
  ];
}

describe("the request", () => {
  it("sends the prompt, the structured output schema, low effort and the fallback opt-in", () => {
    const input = inputFor("consistency");
    const request = requestFor("claude-sonnet-5-5", "consistency", input);

    expect(request).toEqual({
      model: "claude-sonnet-5-5",
      max_tokens: 16_000,
      system: PROMPTS.consistency.system,
      messages: [
        {
          role: "user",
          content: PROMPTS.consistency.userMessage(input),
        },
      ],
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: outputSchemaFor("consistency") },
      },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  });

  it("passes the abort signal and the per-attempt timeout to the SDK", async () => {
    const create = vi
      .fn<CreateMessage>()
      .mockResolvedValue(recorded("duplicates"));
    const signal = new AbortController().signal;
    await run("duplicates", create, signal);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ model: "claude-sonnet-5-5" }),
      { signal, timeout: 30_000 },
    );
  });

  it.each(ANALYSIS_TASKS)(
    "describes the %s output with only JSON Schema that structured outputs accept",
    (task) => {
      const schema = outputSchemaFor(task);
      expect(unsupportedKeywords(schema)).toEqual([]);
      expect(JSON.stringify(schema)).not.toContain("$schema");
    },
  );

  it("keeps the constraints structured outputs drop as descriptions, which the schema checks again", () => {
    const schema = JSON.stringify(outputSchemaFor("consistency"));
    expect(schema).toContain("{minimum: 0, maximum: 1}");
    expect(schema).toContain("maxItems: 200");
  });
});

describe("the response", () => {
  it.each(ANALYSIS_TASKS)(
    "parses the recorded %s response into findings and token usage",
    async (task) => {
      const result = await run(
        task,
        vi.fn<CreateMessage>().mockResolvedValue(recorded(task)),
      );
      const message = recorded(task);
      expect(result).toEqual({
        ok: true,
        value: {
          findings: expect.any(Object),
          usage: {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
          },
        },
      });
    },
  );

  it("counts cached input tokens as input", async () => {
    const message = recorded("derivations");
    const result = await run(
      "derivations",
      vi.fn<CreateMessage>().mockResolvedValue({
        ...message,
        usage: {
          ...message.usage,
          input_tokens: 100,
          cache_creation_input_tokens: 20,
          cache_read_input_tokens: 5,
        },
      }),
    );
    expect(result.ok && result.value.usage.inputTokens).toBe(125);
  });

  it.each([
    ["text that is not JSON", withText("Here are the groups: none")],
    ["JSON that misses the schema", withText('{"groups":[{"column":"a"}]}')],
    [
      "an answer cut off at max_tokens",
      withText('{"groups":[', { stop_reason: "max_tokens" }),
    ],
  ])("reports %s as invalid model output", async (_, message) => {
    expect(
      await run(
        "consistency",
        vi.fn<CreateMessage>().mockResolvedValue(message),
      ),
    ).toEqual({ ok: false, error: { code: "invalid-model-output" } });
  });

  it("reports a refusal as a model error", async () => {
    const message = withText("", { stop_reason: "refusal" });
    expect(
      await run(
        "consistency",
        vi.fn<CreateMessage>().mockResolvedValue(message),
      ),
    ).toEqual({ ok: false, error: { code: "model-error" } });
  });
});

describe("errorCodeOf", () => {
  const headers = new Headers();
  it.each([
    [
      new Anthropic.RateLimitError(429, {}, "rate limited", headers),
      "rate-limited",
    ],
    [
      new Anthropic.InternalServerError(500, {}, "server error", headers),
      "model-error",
    ],
    [
      new Anthropic.BadRequestError(400, {}, "schema too complex", headers),
      "model-error",
    ],
    [
      new Anthropic.AuthenticationError(401, {}, "bad key", headers),
      "not-configured",
    ],
    [
      new Anthropic.PermissionDeniedError(403, {}, "no access", headers),
      "not-configured",
    ],
    [new Anthropic.APIConnectionTimeoutError(), "timeout"],
    [new Anthropic.APIUserAbortError(), "timeout"],
    [new Anthropic.APIConnectionError({ message: "offline" }), "model-error"],
  ])("maps %s to %s", (error, code) => {
    expect(errorCodeOf(error)).toBe(code);
  });

  it("throws anything that is not an SDK error again", () => {
    const bug = new TypeError("undefined is not a function");
    expect(() => errorCodeOf(bug)).toThrow(bug);
  });

  it("returns the mapped error from a failed call", async () => {
    const create = vi
      .fn<CreateMessage>()
      .mockRejectedValue(
        new Anthropic.RateLimitError(429, {}, "slow", headers),
      );
    expect(await run("validations", create)).toEqual({
      ok: false,
      error: { code: "rate-limited" },
    });
  });
});

describe("createMessageWithSdk", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries 429 and 5xx responses with the SDK's own retries, then answers", async () => {
    const failure = (status: number) =>
      new Response(
        JSON.stringify({ type: "error", error: { type: "x", message: "x" } }),
        {
          status,
          headers: {
            "content-type": "application/json",
            "retry-after-ms": "1",
          },
        },
      );
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(failure(429))
      .mockResolvedValueOnce(failure(529))
      .mockResolvedValueOnce(
        Response.json(recorded("consistency"), {
          headers: { "request-id": "req_fixture" },
        }),
      );
    vi.stubGlobal("fetch", fetch);

    const create = createMessageWithSdk("test-key");
    const result = await run("consistency", create);

    expect(result.ok).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(3);
    const [url, init] = fetch.mock.calls[2] ?? [];
    expect(String(url)).toMatch(/\/v1\/messages$/);
    const sent = new Headers(init?.headers);
    expect(sent.get("anthropic-beta")).toBe("server-side-fallback-2026-07-01");
    expect(sent.get("authorization")).toBe("Bearer test-key");
    expect(sent.get("x-stainless-retry-count")).toBe("2");
  });

  it("stops after two retries and reports the last error", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response("{}", {
          status: 503,
          headers: {
            "content-type": "application/json",
            "retry-after-ms": "1",
          },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetch);

    const result = await run("consistency", createMessageWithSdk("test-key"));
    expect(result).toEqual({ ok: false, error: { code: "model-error" } });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
