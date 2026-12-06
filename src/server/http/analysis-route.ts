import "server-only";

import {
  TASK_SCHEMAS,
  type AnalysisTask,
  type TaskInput,
  type TaskResponse,
} from "@/core/analysis/tasks";
import { ANALYSIS_REQUEST_LIMITS } from "@/core/limits";
import {
  API_ERROR_STATUS,
  apiErrorBody,
  type ApiErrorCode,
} from "@/lib/api-error";
import { err, ok, type Result } from "@/lib/result";

import { AI_CONFIG } from "../ai/config";
import { analysisModel } from "../ai/provider";
import {
  logToConsole,
  runAnalysisTask,
  type TaskDependencies,
} from "../analysis/run-task";
import { type EnvError } from "../env";
import { type AnalysisModel } from "../ai/port";
import { PROMPTS } from "../ai/prompts";

export type RouteDependencies = Omit<TaskDependencies, "model"> & {
  readonly model: () => Result<AnalysisModel, EnvError>;
  readonly deadlineMs: number;
  readonly maxRequestBytes: number;
};

const DEFAULTS: RouteDependencies = {
  model: () => analysisModel(),
  log: logToConsole,
  now: () => performance.now(),
  deadlineMs: AI_CONFIG.taskDeadlineMs,
  maxRequestBytes: ANALYSIS_REQUEST_LIMITS.maxRequestBytes,
};

/**
 * The POST handler for one analysis task: validates the body, runs the task within a deadline
 * and returns the validated findings, or a typed error with a plain message.
 */
export function analysisRoute<T extends AnalysisTask>(
  task: T,
  overrides: Partial<RouteDependencies> = {},
): (request: Request) => Promise<Response> {
  const deps = { ...DEFAULTS, ...overrides };
  return async (request) => {
    const input = await readInput(task, request, deps.maxRequestBytes);
    if (!input.ok) return errorResponse(input.error);

    const model = deps.model();
    if (!model.ok) {
      deps.log({
        task,
        promptVersion: PROMPTS[task].version,
        durationMs: 0,
        inputTokens: null,
        outputTokens: null,
        errorCode: "not-configured",
      });
      return errorResponse("not-configured");
    }

    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(deps.deadlineMs),
    ]);
    const result = await runAnalysisTask(task, input.value, signal, {
      model: model.value,
      log: deps.log,
      now: deps.now,
    });
    if (!result.ok) return errorResponse(result.error.code);
    const body: TaskResponse<T> = {
      task,
      findings: result.value.findings,
      usage: result.value.usage,
    };
    return Response.json(body, { headers: NO_STORE });
  };
}

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(code: ApiErrorCode): Response {
  return Response.json(apiErrorBody(code), {
    status: API_ERROR_STATUS[code],
    headers: NO_STORE,
  });
}

async function readInput<T extends AnalysisTask>(
  task: T,
  request: Request,
  maxBytes: number,
): Promise<Result<TaskInput<T>, ApiErrorCode>> {
  // Requiring JSON makes browsers send a preflight for cross-site requests, so other sites cannot spend the quota.
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return err("invalid-request");
  const text = await readText(request, maxBytes);
  if (!text.ok) return err("too-large");
  let json: unknown;
  try {
    json = JSON.parse(text.value);
  } catch {
    return err("invalid-request");
  }
  const parsed = TASK_SCHEMAS[task].input.safeParse(json);
  if (parsed.success) return ok(parsed.data as TaskInput<T>);
  return err(
    parsed.error.issues.some((issue) => issue.code === "too_big")
      ? "too-large"
      : "invalid-request",
  );
}

/** Reads the body, stopping as soon as it passes the limit instead of buffering it all. */
async function readText(
  request: Request,
  maxBytes: number,
): Promise<Result<string, "too-large">> {
  const declared = Number(request.headers.get("content-length"));
  if (declared > maxBytes) return err("too-large");
  if (request.body === null) return ok("");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return err("too-large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return ok(new TextDecoder().decode(bytes));
}
