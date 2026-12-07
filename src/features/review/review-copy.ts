import { type AnalysisTask } from "@/core/analysis/tasks";
import { type Dataset } from "@/core/model/dataset";
import { type Issue, type IssueKind } from "@/core/model/issue";
import { type CheckState } from "@/core/model/session";
import { type Resolution, type ReviewAction } from "@/core/review/review-layer";

import { countOf } from "@/features/galley/format";

import { issueColumn, issueLine, isRowRemoval } from "./review-model";

export const CHECK_LABELS: Record<AnalysisTask, string> = {
  consistency: "Variants",
  duplicates: "Near duplicates",
  derivations: "Missing values",
  validations: "Impossible values",
};

export const KIND_LABELS: Record<IssueKind, string> = {
  duplicate: "Duplicate",
  inconsistent: "Inconsistent",
  missing: "Missing",
  suspicious: "Suspicious",
  format: "Format",
};

export const FILTERS: readonly { key: "all" | IssueKind; label: string }[] = [
  { key: "all", label: "All" },
  { key: "duplicate", label: "Duplicates" },
  { key: "inconsistent", label: "Inconsistent" },
  { key: "missing", label: "Missing" },
  { key: "suspicious", label: "Suspicious" },
  { key: "format", label: "Format" },
];

/** "Line 5, status", or "Line 33" for an Issue about a whole row. */
export function whereIs(dataset: Dataset, issue: Issue): string {
  const line = issueLine(dataset, issue);
  const column = issueColumn(dataset, issue);
  const place = line === null ? "This row" : `Line ${line}`;
  return column === null ? place : `${place}, ${column.name}`;
}

export function resolvedMessage(
  dataset: Dataset,
  issue: Issue,
  action: ReviewAction,
): string {
  const removal = isRowRemoval(issue);
  const said = {
    accept: removal ? "row removed" : "change accepted",
    reject: removal ? "both rows kept" : "original value kept",
    "mark-reviewed": "marked as correct",
    edit: action.type === "edit" ? `changed to ${shown(action.value)}` : "",
  }[action.type];
  return `${whereIs(dataset, issue)}: ${said}.`;
}

export function doneLabel(issue: Issue, resolution: Resolution): string {
  const removal = isRowRemoval(issue);
  switch (resolution.kind) {
    case "accepted":
      return removal ? "Row removed" : "Change accepted";
    case "rejected":
      return removal ? "Both rows kept" : "Original value kept";
    case "superseded":
      return "Another value was chosen";
    case "reviewed":
      return "Marked as correct";
    case "edited":
      return `Changed to ${shown(resolution.value)}`;
  }
}

export function checkEndedMessage(
  task: AnalysisTask,
  check: Exclude<CheckState, { status: "running" }>,
): string {
  const label = CHECK_LABELS[task];
  if (check.status === "failed")
    return `${label} check could not finish. ${check.message}`;
  return check.found === 0
    ? `${label} check done: nothing found.`
    : `${label} check done: ${countOf(check.found, "issue", "issues")} added.`;
}

export function checkResult(check: CheckState): string {
  if (check.status === "running") return "Checking";
  if (check.status === "failed") return check.message;
  return check.found === 0 ? "None found" : `${check.found} found`;
}

export function checksSummary(added: number): string {
  return added === 0
    ? "AI checks done. They added no issues."
    : `AI checks done. They added ${countOf(added, "issue", "issues")}.`;
}

/**
 * Words read before and after a mark's visible values, so its accessible name names the source
 * and still contains the text it shows (WCAG 2.5.3).
 */
export function markWords(args: {
  line: number;
  column: string;
  issue: Issue;
  others: number;
}): { lead: string; tail: string } {
  const what =
    args.issue.suggestion === null
      ? "needs review"
      : args.issue.source === "ai"
        ? "change suggested by AI"
        : "change suggested by a rule";
  const more =
    args.others === 0
      ? ""
      : `, and ${countOf(args.others, "more issue", "more issues")}`;
  return {
    lead: `Line ${args.line}, ${args.column}: ${what}${more}. `,
    tail:
      args.issue.suggestion === null
        ? ". Show details."
        : ", new value then old. Show details.",
  };
}

export function columnTip(open: number): string {
  return open === 1
    ? "1 issue in this column still needs a decision. Click to see it."
    : `${open} issues in this column still need a decision. Click to see the first one.`;
}

export function columnButtonLabel(open: number, column: string): string {
  return `Show the ${countOf(open, "open issue", "open issues")} in ${column}`;
}

export function exportMessage(
  cleanName: string,
  logName: string,
  open: number,
): string {
  const kept =
    open === 0
      ? ""
      : open === 1
        ? " 1 open issue kept its original value."
        : ` ${open} open issues kept their original values.`;
  return `Downloaded ${cleanName} and ${logName}.${kept}`;
}

/** An empty value written so it can be seen. */
function shown(value: string): string {
  return value === "" ? "an empty value" : value;
}
