import "server-only";

import { type AnalysisTask, type TaskInput } from "@/core/analysis/tasks";

import { type AnalysisModel, type ModelResult } from "../ai/port";
import { PROMPTS } from "../ai/prompts";

/**
 * What a task run may log. Inputs, findings and prompts can hold cell values, so they never
 * appear here.
 */
export type TaskLogEntry = {
  readonly task: AnalysisTask;
  readonly promptVersion: string;
  readonly durationMs: number;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly errorCode: string | null;
};

export type TaskDependencies = {
  readonly model: AnalysisModel;
  readonly log: (entry: TaskLogEntry) => void;
  /** Milliseconds from any fixed point; only differences are used. */
  readonly now: () => number;
};

/** Runs one analysis task on the model and logs its outcome. */
export async function runAnalysisTask<T extends AnalysisTask>(
  task: T,
  input: TaskInput<T>,
  signal: AbortSignal,
  { model, log, now }: TaskDependencies,
): Promise<ModelResult<T>> {
  const started = now();
  const call: (
    input: TaskInput<T>,
    signal: AbortSignal,
  ) => Promise<ModelResult<T>> = model[task];
  const result = await call(input, signal);
  log({
    task,
    promptVersion: PROMPTS[task].version,
    durationMs: Math.round(now() - started),
    inputTokens: result.ok ? result.value.usage.inputTokens : null,
    outputTokens: result.ok ? result.value.usage.outputTokens : null,
    errorCode: result.ok ? null : result.error.code,
  });
  return result;
}

/** Writes a log entry as one JSON line, which hosting platforms index by field. */
export function logToConsole(entry: TaskLogEntry): void {
  console.info(JSON.stringify({ event: "analysis-task", ...entry }));
}
