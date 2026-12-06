import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import {
  type BetaMessage,
  type MessageCreateParamsNonStreaming,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";

import {
  ANALYSIS_TASKS,
  parseFindings,
  type AnalysisTask,
  type TaskInput,
} from "@/core/analysis/tasks";
import { err, ok } from "@/lib/result";

import { AI_CONFIG } from "./config";
import {
  type AnalysisModel,
  type ModelErrorCode,
  type ModelResult,
} from "./port";
import { PROMPTS } from "./prompts";

/** Opts in to a server-side retry on another model when the requested one declines. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** The one SDK call the adapter makes; tests pass a stub. */
export type CreateMessage = (
  body: MessageCreateParamsNonStreaming,
  options: { signal: AbortSignal; timeout: number },
) => Promise<BetaMessage>;

export type AnthropicSettings = {
  readonly model: string;
  readonly timeoutMs: number;
};

/** A client with the SDK's own retries for 429, 5xx and timeouts, and without SDK logging. */
export function createMessageWithSdk(apiKey: string): CreateMessage {
  const client = new Anthropic({
    apiKey,
    maxRetries: AI_CONFIG.maxRetries,
    logLevel: "off",
  });
  return (body, options) => client.beta.messages.create(body, options);
}

/**
 * Structured outputs accept a subset of JSON Schema. The SDK helper moves what they do not
 * accept, such as numeric ranges and string lengths, into descriptions; the findings schema
 * still checks those constraints on the answer.
 */
const OUTPUT_SCHEMAS = Object.fromEntries(
  ANALYSIS_TASKS.map((task) => [
    task,
    jsonSchemaOutputFormat(
      PROMPTS[task].jsonSchema as Parameters<typeof jsonSchemaOutputFormat>[0],
    ).schema,
  ]),
) as Record<AnalysisTask, Record<string, unknown>>;

export function outputSchemaFor(task: AnalysisTask): Record<string, unknown> {
  return OUTPUT_SCHEMAS[task];
}

export function createAnthropicModel(
  create: CreateMessage,
  settings: AnthropicSettings,
): AnalysisModel {
  const run =
    <T extends AnalysisTask>(task: T) =>
    (input: TaskInput<T>, signal: AbortSignal) =>
      runTask(create, settings, task, input, signal);
  return {
    consistency: run("consistency"),
    duplicates: run("duplicates"),
    derivations: run("derivations"),
    validations: run("validations"),
  };
}

export function requestFor<T extends AnalysisTask>(
  model: string,
  task: T,
  input: TaskInput<T>,
): MessageCreateParamsNonStreaming {
  const prompt = PROMPTS[task];
  return {
    model,
    max_tokens: AI_CONFIG.maxOutputTokens,
    system: prompt.system,
    messages: [{ role: "user", content: prompt.userMessage(input) }],
    output_config: {
      effort: AI_CONFIG.effort,
      format: { type: "json_schema", schema: OUTPUT_SCHEMAS[task] },
    },
    betas: [FALLBACK_BETA],
    fallbacks: "default",
  };
}

async function runTask<T extends AnalysisTask>(
  create: CreateMessage,
  settings: AnthropicSettings,
  task: T,
  input: TaskInput<T>,
  signal: AbortSignal,
): Promise<ModelResult<T>> {
  let message: BetaMessage;
  try {
    message = await create(requestFor(settings.model, task, input), {
      signal,
      timeout: settings.timeoutMs,
    });
  } catch (error) {
    return err({ code: errorCodeOf(error) });
  }
  if (message.stop_reason === "refusal") return err({ code: "model-error" });
  if (message.stop_reason === "max_tokens")
    return err({ code: "invalid-model-output" });

  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  const findings = parseFindings(task, parseJson(text));
  if (!findings.success) return err({ code: "invalid-model-output" });

  const usage = message.usage;
  return ok({
    findings: findings.data,
    usage: {
      inputTokens:
        usage.input_tokens +
        (usage.cache_creation_input_tokens ?? 0) +
        (usage.cache_read_input_tokens ?? 0),
      outputTokens: usage.output_tokens,
    },
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Maps SDK errors to the port's codes. The SDK has already retried what retrying can help.
 * Anything that is not an SDK error is a programming error and is thrown again.
 */
export function errorCodeOf(error: unknown): ModelErrorCode {
  if (
    error instanceof Anthropic.APIUserAbortError ||
    error instanceof Anthropic.APIConnectionTimeoutError
  )
    return "timeout";
  if (error instanceof Anthropic.RateLimitError) return "rate-limited";
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  )
    return "not-configured";
  if (error instanceof Anthropic.AnthropicError) return "model-error";
  throw error;
}
