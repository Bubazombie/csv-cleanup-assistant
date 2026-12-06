import "server-only";

import { err, ok, type Result } from "@/lib/result";

import { readAiEnv, type EnvError } from "../env";
import {
  createAnthropicModel,
  createMessageWithSdk,
} from "./anthropic-adapter";
import { createFakeModel } from "./fake-adapter";
import { type AnalysisModel } from "./port";

/** The configured model, built from the environment on first use and kept for later requests. */
let configured: Result<AnalysisModel, EnvError> | undefined;

export function analysisModel(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Result<AnalysisModel, EnvError> {
  configured ??= modelFor(env);
  return configured;
}

export function modelFor(
  env: Readonly<Record<string, string | undefined>>,
): Result<AnalysisModel, EnvError> {
  const settings = readAiEnv(env);
  if (!settings.ok) return err(settings.error);
  const value = settings.value;
  return ok(
    value.provider === "fake"
      ? createFakeModel()
      : createAnthropicModel(createMessageWithSdk(value.apiKey), {
          model: value.model,
          timeoutMs: value.timeoutMs,
        }),
  );
}
