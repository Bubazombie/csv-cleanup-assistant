import { Button } from "@/components/ui/button";
import { ANALYSIS_TASKS, type AnalysisTask } from "@/core/analysis/tasks";
import { type CheckState } from "@/core/model/session";

import { CHECK_LABELS, checkResult, checksSummary } from "./review-copy";

const ICON = {
  width: 14,
  height: 14,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.25,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  className: "flex-none",
} as const;

/** Where the four AI checks stand, with Try again on one that failed. */
export function AiChecks({
  checks,
  onRetry,
}: {
  checks: Readonly<Record<AnalysisTask, CheckState>>;
  onRetry: (task: AnalysisTask) => void;
}) {
  const done = ANALYSIS_TASKS.filter(
    (task) => checks[task].status === "done",
  ).length;
  if (done === ANALYSIS_TASKS.length) {
    const added = ANALYSIS_TASKS.reduce((sum, task) => {
      const check = checks[task];
      return sum + (check.status === "done" ? check.found : 0);
    }, 0);
    return (
      <p className="m-0 flex enter items-center gap-2 text-13 text-muted">
        <svg {...ICON} className="flex-none text-ink">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
        {checksSummary(added)}
      </p>
    );
  }

  return (
    <div className="enter">
      <p className="mt-0 mb-2 text-13 text-muted">
        AI checks, {done} of {ANALYSIS_TASKS.length} done
      </p>
      <ul
        aria-label="AI checks"
        className="grid grid-cols-2 gap-x-4 gap-y-2 text-13"
      >
        {ANALYSIS_TASKS.map((task) => {
          const check = checks[task];
          return (
            <li
              key={task}
              className={`grid grid-cols-[14px_minmax(0,1fr)] items-center gap-x-2 ${check.status === "failed" ? "col-span-2" : ""}`}
            >
              <span className="flex h-4.5 w-3.5 items-center justify-center">
                {check.status === "running" && (
                  <span className="size-3 spinner" aria-hidden="true" />
                )}
                {check.status === "done" && (
                  <svg {...ICON} className="flex-none text-ink">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                )}
                {check.status === "failed" && (
                  <svg {...ICON} className="flex-none text-rule">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7.5v5.5" />
                    <path d="M12 16.5h.01" />
                  </svg>
                )}
              </span>
              <span className="leading-4.5 font-semibold">
                {CHECK_LABELS[task]}
              </span>
              <span className="col-start-2 flex flex-wrap items-center gap-x-2 leading-4.5 text-muted">
                {checkResult(check)}
                {check.status === "failed" && (
                  <Button
                    variant="link"
                    aria-label={`Try again: ${CHECK_LABELS[task]} check`}
                    className="min-h-11 px-0.5 text-13 md:min-h-6"
                    onClick={() => onRetry(task)}
                  >
                    Try again
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
