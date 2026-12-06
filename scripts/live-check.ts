/*
 * Manual check of the real model on the sample listings, outside CI and the test suite. It calls
 * the model provider and costs money, so it runs only when asked: npm run ai:live-check.
 * For each task it prints the findings, token usage, duration and estimated cost.
 */
import { readFileSync } from "node:fs";

import { buildConsistencyInput } from "@/core/analysis/consistency";
import { buildDerivationsInput } from "@/core/analysis/derivations";
import { buildDuplicatesInput } from "@/core/analysis/duplicates";
import {
  ANALYSIS_TASKS,
  convertFindings,
  type AnalysisTask,
  type TaskInput,
} from "@/core/analysis/tasks";
import { buildValidationsInput } from "@/core/analysis/validations";
import { ANALYSIS_CONFIG } from "@/core/config";
import { runRules } from "@/core/detectors/run-rules";
import { findNearDuplicates } from "@/core/near-duplicates/find-near-duplicates";
import { parseCsv } from "@/core/parse/parse-csv";
import { SAMPLE_PATH } from "@/core/samples/listings-manifest";
import {
  createAnthropicModel,
  createMessageWithSdk,
} from "@/server/ai/anthropic-adapter";
import { AI_CONFIG } from "@/server/ai/config";
import { type ModelResult } from "@/server/ai/port";
import { PRICING_SOURCE, estimateCost } from "@/server/ai/pricing";
import { readAiEnv } from "@/server/env";

async function main(): Promise<number> {
  const env = readAiEnv({ ...process.env, AI_PROVIDER: "anthropic" });
  if (!env.ok || env.value.provider !== "anthropic") {
    console.error(
      [
        "The live check needs the model provider's API key, and it is not set.",
        "Set ANTHROPIC_API_KEY in .env.local (see .env.example) or in your shell, then run npm run ai:live-check again.",
        "The check calls the real model on the sample file and costs a few cents.",
      ].join("\n"),
    );
    return 1;
  }
  const { apiKey, model: modelName, timeoutMs } = env.value;

  const parsed = parseCsv(readFileSync(SAMPLE_PATH, "utf8"));
  if (!parsed.ok) {
    console.error(`The sample did not parse: ${parsed.error.kind}`);
    return 1;
  }
  const dataset = parsed.value.dataset;
  const { profiles, issues: ruleIssues } = runRules(dataset);
  const context = { dataset, profiles, config: ANALYSIS_CONFIG };
  const today = new Date().toISOString().slice(0, 10);
  const inputs: { [T in AnalysisTask]: TaskInput<T> } = {
    consistency: buildConsistencyInput(dataset, profiles, ANALYSIS_CONFIG),
    duplicates: buildDuplicatesInput(dataset, findNearDuplicates(dataset)),
    derivations: buildDerivationsInput(dataset, profiles),
    validations: buildValidationsInput(dataset, profiles, today),
  };
  const model = createAnthropicModel(createMessageWithSdk(apiKey), {
    model: modelName,
    timeoutMs,
  });

  async function checkTask<T extends AnalysisTask>(
    task: T,
  ): Promise<number | null> {
    const input: TaskInput<T> = inputs[task];
    const call: (
      input: TaskInput<T>,
      signal: AbortSignal,
    ) => Promise<ModelResult<T>> = model[task];
    const started = performance.now();
    const result = await call(
      input,
      AbortSignal.timeout(AI_CONFIG.taskDeadlineMs),
    );
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    if (!result.ok) {
      console.log(
        `${task}: failed with ${result.error.code} after ${seconds} s`,
      );
      return null;
    }
    const { findings, usage } = result.value;
    const conversion = convertFindings(task, context, input, findings);
    const findingCount = Object.values(findings)
      .map((items) => (Array.isArray(items) ? items.length : 0))
      .reduce((sum, count) => sum + count, 0);
    const cost = estimateCost(modelName, usage);
    console.log(
      [
        `${task}:`,
        `${findingCount} findings (${conversion.issues.length} issues, ${conversion.dropped} dropped, ${conversion.unreliable} unreliable),`,
        `${usage.inputTokens} input and ${usage.outputTokens} output tokens,`,
        `${seconds} s,`,
        cost === null
          ? `cost unknown (no price for ${modelName} in src/server/ai/pricing.ts)`
          : `$${cost.toFixed(4)}`,
      ].join(" "),
    );
    return cost ?? 0;
  }

  console.log(
    `Model ${modelName}, sample ${SAMPLE_PATH}: ${dataset.rows.length} rows, ${ruleIssues.length} rule issues.\n`,
  );
  let totalCost = 0;
  let failures = 0;
  for (const task of ANALYSIS_TASKS) {
    const cost = await checkTask(task);
    if (cost === null) failures += 1;
    else totalCost += cost;
  }
  console.log(
    `\nEstimated total cost: $${totalCost.toFixed(4)}, at the prices on ${PRICING_SOURCE.url} as of ${PRICING_SOURCE.checkedOn}.`,
  );
  return failures === 0 ? 0 : 1;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  },
);
