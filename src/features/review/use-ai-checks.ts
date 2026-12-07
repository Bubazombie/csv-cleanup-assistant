import { useCallback, useEffect, useRef, type Dispatch } from "react";

import { ANALYSIS_TASKS, type AnalysisTask } from "@/core/analysis/tasks";
import { type Dataset } from "@/core/model/dataset";
import { type Issue } from "@/core/model/issue";
import { type NearDuplicatePair } from "@/core/near-duplicates/find-near-duplicates";
import { type ColumnProfile } from "@/core/profile/column-profile";

import {
  runAnalysis,
  type ProgressEvent,
} from "@/features/analysis/run-analysis";

import { type ReviewEvent } from "./review-state";

export type AiCheckInput = {
  readonly dataset: Dataset;
  readonly profiles: readonly ColumnProfile[];
  readonly ruleIssues: readonly Issue[];
  readonly nearDuplicates: readonly NearDuplicatePair[] | undefined;
  readonly today: string;
  readonly fetch: typeof globalThis.fetch;
};

/**
 * Runs the model checks for a review: all four once when a fresh review opens, and one again
 * on Try again. Leaving the review or the page aborts every request still running.
 */
export function useAiChecks(
  input: AiCheckInput,
  dispatch: Dispatch<ReviewEvent>,
  startNow: boolean,
) {
  const controllers = useRef(new Set<AbortController>());
  const latest = useRef(input);

  useEffect(() => {
    latest.current = input;
  });

  const run = useCallback(
    (tasks: readonly AnalysisTask[]) => {
      const controller = new AbortController();
      controllers.current.add(controller);
      const { dataset, profiles, ruleIssues, nearDuplicates, today, fetch } =
        latest.current;
      void runAnalysis({
        dataset,
        rules: { profiles: [...profiles], issues: [...ruleIssues] },
        nearDuplicates,
        today,
        fetch,
        tasks,
        signal: controller.signal,
        onProgress: (event) => {
          if (!controller.signal.aborted) dispatch(toReviewEvent(event));
        },
      }).finally(() => controllers.current.delete(controller));
    },
    [dispatch],
  );

  useEffect(() => {
    const active = controllers.current;
    const abortAll = () => {
      for (const controller of active) controller.abort();
      active.clear();
    };
    if (startNow) run(ANALYSIS_TASKS);
    window.addEventListener("pagehide", abortAll);
    return () => {
      window.removeEventListener("pagehide", abortAll);
      abortAll();
    };
  }, [run, startNow]);

  const retry = useCallback(
    (task: AnalysisTask) => {
      dispatch({ type: "check-running", task, again: true });
      run([task]);
    },
    [dispatch, run],
  );
  return { retry };
}

function toReviewEvent(event: ProgressEvent): ReviewEvent {
  const { task, outcome } = event;
  if (outcome.status === "running" || !("issues" in event))
    return { type: "check-running", task, again: false };
  switch (outcome.status) {
    case "done":
      return {
        type: "check-ended",
        task,
        state: { status: "done", found: event.issues.length },
        issues: event.issues,
      };
    case "skipped":
      return {
        type: "check-ended",
        task,
        state: { status: "done", found: 0 },
        issues: [],
      };
    case "failed":
    case "cancelled":
      return {
        type: "check-ended",
        task,
        state: {
          status: "failed",
          message:
            outcome.status === "failed"
              ? outcome.error.message
              : "This check was stopped. Try again.",
        },
        issues: [],
      };
  }
}
