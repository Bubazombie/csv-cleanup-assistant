import * as z from "zod";

import {
  ConsistencyFindingsSchema,
  ConsistencyInputSchema,
  consistencyIssues,
} from "./consistency";
import {
  DerivationFindingsSchema,
  DerivationsInputSchema,
  derivationIssues,
} from "./derivations";
import {
  DuplicateFindingsSchema,
  DuplicatesInputSchema,
  duplicateIssues,
} from "./duplicates";
import { type Conversion, type ConversionContext } from "./shared";
import {
  ValidationFindingsSchema,
  ValidationsInputSchema,
  validationIssues,
} from "./validations";

/** The model analysis is split into these small requests, run one per task. */
export const ANALYSIS_TASKS = [
  "consistency",
  "duplicates",
  "derivations",
  "validations",
] as const;

export const AnalysisTaskSchema = z.enum(ANALYSIS_TASKS);
export type AnalysisTask = z.infer<typeof AnalysisTaskSchema>;

/** What each task sends and what the model returns, validated on both sides of the request. */
export const TASK_SCHEMAS = {
  consistency: {
    input: ConsistencyInputSchema,
    findings: ConsistencyFindingsSchema,
  },
  duplicates: {
    input: DuplicatesInputSchema,
    findings: DuplicateFindingsSchema,
  },
  derivations: {
    input: DerivationsInputSchema,
    findings: DerivationFindingsSchema,
  },
  validations: {
    input: ValidationsInputSchema,
    findings: ValidationFindingsSchema,
  },
} as const;

export type TaskInput<T extends AnalysisTask> = z.infer<
  (typeof TASK_SCHEMAS)[T]["input"]
>;
export type TaskFindings<T extends AnalysisTask> = z.infer<
  (typeof TASK_SCHEMAS)[T]["findings"]
>;

export const TokenUsageSchema = z.object({
  inputTokens: z.int().nonnegative(),
  outputTokens: z.int().nonnegative(),
});

export type TokenUsage = z.infer<typeof TokenUsageSchema>;

/** The body of a successful analysis response. */
export function taskResponseSchema<T extends AnalysisTask>(task: T) {
  return z.object({
    task: z.literal(task),
    findings: TASK_SCHEMAS[task].findings,
    usage: TokenUsageSchema,
  });
}

export type TaskResponse<T extends AnalysisTask> = {
  task: T;
  findings: TaskFindings<T>;
  usage: TokenUsage;
};

type Converter<T extends AnalysisTask> = (
  context: ConversionContext,
  input: TaskInput<T>,
  findings: TaskFindings<T>,
) => Conversion;

/** Turns each task's validated findings into Issues with source "ai". */
export const TASK_CONVERTERS: { [T in AnalysisTask]: Converter<T> } = {
  consistency: consistencyIssues,
  duplicates: duplicateIssues,
  derivations: derivationIssues,
  validations: validationIssues,
};

/**
 * Validates a task's findings. TypeScript cannot narrow a schema looked up by a generic task,
 * so the one cast that needs lives here.
 */
export function parseFindings<T extends AnalysisTask>(
  task: T,
  value: unknown,
): { success: true; data: TaskFindings<T> } | { success: false } {
  const result = TASK_SCHEMAS[task].findings.safeParse(value);
  return result.success
    ? { success: true, data: result.data as TaskFindings<T> }
    : { success: false };
}

export function convertFindings<T extends AnalysisTask>(
  task: T,
  context: ConversionContext,
  input: TaskInput<T>,
  findings: TaskFindings<T>,
): Conversion {
  const convert: Converter<T> = TASK_CONVERTERS[task];
  return convert(context, input, findings);
}
