import "server-only";

import {
  type AnalysisTask,
  type TaskFindings,
  type TaskInput,
  type TokenUsage,
} from "@/core/analysis/tasks";
import { type Result } from "@/lib/result";

/** Why a model call failed, in terms the route handlers map to HTTP statuses. */
export type ModelErrorCode =
  | "rate-limited"
  | "timeout"
  | "model-error"
  | "invalid-model-output"
  | "not-configured";

export type ModelError = { readonly code: ModelErrorCode };

export type ModelAnswer<T extends AnalysisTask> = {
  readonly findings: TaskFindings<T>;
  readonly usage: TokenUsage;
};

export type ModelResult<T extends AnalysisTask> = Result<
  ModelAnswer<T>,
  ModelError
>;

/**
 * The model behind the analysis, one method per task. Adapters return findings that already
 * passed the task's Zod schema; checking them against the dataset is left to core.
 */
export type AnalysisModel = {
  readonly [T in AnalysisTask]: (
    input: TaskInput<T>,
    signal: AbortSignal,
  ) => Promise<ModelResult<T>>;
};
