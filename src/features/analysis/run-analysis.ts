import { buildConsistencyInput } from "@/core/analysis/consistency";
import { buildDerivationsInput } from "@/core/analysis/derivations";
import { buildDuplicatesInput } from "@/core/analysis/duplicates";
import { withoutRedundant } from "@/core/analysis/merge";
import {
  ANALYSIS_TASKS,
  convertFindings,
  parseFindings,
  TokenUsageSchema,
  type AnalysisTask,
  type TaskFindings,
  type TaskInput,
  type TokenUsage,
} from "@/core/analysis/tasks";
import { buildValidationsInput } from "@/core/analysis/validations";
import { ANALYSIS_CONFIG, type AnalysisConfig } from "@/core/config";
import { type RuleAnalysis } from "@/core/detectors/run-rules";
import { type Dataset } from "@/core/model/dataset";
import { type Issue } from "@/core/model/issue";
import { findNearDuplicates } from "@/core/near-duplicates/find-near-duplicates";
import { ApiErrorBodySchema, type ApiErrorCode } from "@/lib/api-error";

export type TaskErrorCode =
  | ApiErrorCode
  /** The request never reached the server, or its answer never arrived. */
  | "network-error"
  /** The server answered with something the client cannot read. */
  | "unexpected-response";

export type TaskCounts = {
  /** Issues the task added after leaving out redundant ones. */
  readonly issues: number;
  readonly dropped: number;
  readonly unreliable: number;
  readonly redundant: number;
};

export type TaskOutcome =
  | {
      readonly status: "done";
      readonly counts: TaskCounts;
      readonly usage: TokenUsage;
    }
  /** Nothing in the dataset for this task, such as no near-duplicate pairs. */
  | { readonly status: "skipped" }
  | {
      readonly status: "failed";
      readonly error: {
        readonly code: TaskErrorCode;
        readonly message: string;
      };
    }
  | { readonly status: "cancelled" };

export type ProgressEvent = {
  readonly task: AnalysisTask;
  readonly outcome: TaskOutcome | { readonly status: "running" };
};

export type AnalysisOutcome = {
  /** The rule Issues followed by the model Issues that add something to them. */
  readonly issues: Issue[];
  readonly tasks: { readonly [T in AnalysisTask]: TaskOutcome };
  readonly dropped: number;
  readonly unreliable: number;
  readonly redundant: number;
};

export type RunAnalysisOptions = {
  readonly dataset: Dataset;
  readonly rules: RuleAnalysis;
  /** ISO date that validation rules treat as today. */
  readonly today: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly signal?: AbortSignal;
  readonly onProgress?: (event: ProgressEvent) => void;
  readonly config?: AnalysisConfig;
};

const CLIENT_ERROR_MESSAGES: Record<
  Exclude<TaskErrorCode, ApiErrorCode>,
  string
> = {
  "network-error":
    "Could not reach the analysis service. Check your connection and try again.",
  "unexpected-response":
    "The analysis service sent an answer this page could not read. Reload the page and try again.",
};

/**
 * Runs the four model tasks for a dataset, in parallel, after the rules. A failed task reports
 * its error and the others go on; aborting the signal cancels the tasks still running. The
 * findings are checked and converted by core, then merged with the rule Issues.
 */
export async function runAnalysis(
  options: RunAnalysisOptions,
): Promise<AnalysisOutcome> {
  const { dataset, rules, today } = options;
  const config = options.config ?? ANALYSIS_CONFIG;
  const inputs: { [T in AnalysisTask]: TaskInput<T> } = {
    consistency: buildConsistencyInput(dataset, rules.profiles, config),
    duplicates: buildDuplicatesInput(
      dataset,
      findNearDuplicates(dataset, config),
    ),
    derivations: buildDerivationsInput(dataset, rules.profiles),
    validations: buildValidationsInput(dataset, rules.profiles, today),
  };
  const context = { dataset, profiles: rules.profiles, config };

  const runTask = async <T extends AnalysisTask>(
    task: T,
  ): Promise<{ outcome: TaskOutcome; issues: Issue[] }> => {
    const report = (outcome: TaskOutcome) => {
      options.onProgress?.({ task, outcome });
      return outcome;
    };
    const input: TaskInput<T> = inputs[task];
    if (isEmpty(input))
      return { outcome: report({ status: "skipped" }), issues: [] };
    options.onProgress?.({ task, outcome: { status: "running" } });

    const answer = await request(task, input, options);
    if (!answer.ok) return { outcome: report(answer.outcome), issues: [] };

    const conversion = convertFindings(task, context, input, answer.findings);
    const merged = withoutRedundant(rules.issues, conversion.issues);
    const outcome = report({
      status: "done",
      usage: answer.usage,
      counts: {
        issues: merged.issues.length,
        dropped: conversion.dropped,
        unreliable: conversion.unreliable,
        redundant: merged.redundant,
      },
    });
    return { outcome, issues: merged.issues };
  };

  const results = await Promise.all(
    ANALYSIS_TASKS.map((task) => runTask(task)),
  );
  const tasks = Object.fromEntries(
    ANALYSIS_TASKS.map((task, index) => [task, results[index]?.outcome]),
  ) as AnalysisOutcome["tasks"];
  const counts = results.map(({ outcome }) =>
    outcome.status === "done" ? outcome.counts : null,
  );
  const total = (key: keyof TaskCounts) =>
    counts.reduce((sum, count) => sum + (count?.[key] ?? 0), 0);
  return {
    issues: [...rules.issues, ...results.flatMap(({ issues }) => issues)],
    tasks,
    dropped: total("dropped"),
    unreliable: total("unreliable"),
    redundant: total("redundant"),
  };
}

function isEmpty(input: TaskInput<AnalysisTask>): boolean {
  if ("pairs" in input) return input.pairs.length === 0;
  if ("columnsWithMissingValues" in input)
    return input.columnsWithMissingValues.length === 0;
  return input.columns.length === 0;
}

type Answer<T extends AnalysisTask> =
  | {
      ok: true;
      findings: TaskFindings<T>;
      usage: TokenUsage;
    }
  | { ok: false; outcome: TaskOutcome };

async function request<T extends AnalysisTask>(
  task: T,
  input: TaskInput<T>,
  options: RunAnalysisOptions,
): Promise<Answer<T>> {
  const fetch = options.fetch ?? globalThis.fetch;
  const failed = (code: TaskErrorCode, message: string): Answer<T> => ({
    ok: false,
    outcome: { status: "failed", error: { code, message } },
  });
  const clientFailure = (code: keyof typeof CLIENT_ERROR_MESSAGES) =>
    failed(code, CLIENT_ERROR_MESSAGES[code]);
  const cancelled: Answer<T> = { ok: false, outcome: { status: "cancelled" } };
  if (options.signal?.aborted) return cancelled;

  let body: unknown;
  let status: number;
  try {
    const response = await fetch(`/api/analysis/${task}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: options.signal,
    });
    status = response.status;
    body = await response.json().catch(() => undefined);
  } catch {
    return options.signal?.aborted ? cancelled : clientFailure("network-error");
  }

  if (status !== 200) {
    const error = ApiErrorBodySchema.safeParse(body);
    return error.success
      ? failed(error.data.error.code, error.data.error.message)
      : clientFailure("unexpected-response");
  }
  const parsed = parseResponse(task, body);
  return parsed === null ? clientFailure("unexpected-response") : parsed;
}

function parseResponse<T extends AnalysisTask>(
  task: T,
  body: unknown,
): Answer<T> | null {
  if (typeof body !== "object" || body === null) return null;
  const {
    task: answeredTask,
    findings,
    usage,
  } = body as Record<string, unknown>;
  const parsedFindings = parseFindings(task, findings);
  const parsedUsage = TokenUsageSchema.safeParse(usage);
  return answeredTask === task && parsedFindings.success && parsedUsage.success
    ? { ok: true, findings: parsedFindings.data, usage: parsedUsage.data }
    : null;
}
