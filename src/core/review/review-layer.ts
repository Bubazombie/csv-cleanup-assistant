import { cellKey } from "../model/ids";
import { type Issue } from "../model/issue";
import {
  type Decision,
  type ManualEdit,
  type ReviewMark,
} from "../model/review";
import { err, ok, type Result } from "@/lib/result";

import { findSuggestionConflicts, type SuggestionConflict } from "./conflicts";
import { issueStatuses, type IssueStatus } from "./issue-status";

/** Everything the user decided, kept apart from the immutable dataset. */
export type ReviewLayer = {
  readonly decisions: readonly Decision[];
  readonly manualEdits: readonly ManualEdit[];
  readonly reviewMarks: readonly ReviewMark[];
};

export const EMPTY_REVIEW: ReviewLayer = {
  decisions: [],
  manualEdits: [],
  reviewMarks: [],
};

/** What the user does with one Issue. */
export type ReviewAction =
  | { type: "accept" }
  | { type: "reject" }
  | { type: "edit"; value: string }
  | { type: "mark-reviewed" };

export type ReviewActionError =
  "no-suggestion" | "has-suggestion" | "not-editable" | "unknown-issue";

export type Resolved = {
  readonly review: ReviewLayer;
  /** The Issue acted on first, then any alternatives the action settled with it. */
  readonly issueIds: readonly string[];
};

/** How an Issue was resolved, for saying so in the review. */
export type Resolution =
  | { kind: "accepted" }
  | { kind: "rejected" }
  /** Rejected because the user chose another suggestion for the same cell. */
  | { kind: "superseded" }
  | { kind: "edited"; value: string }
  | { kind: "reviewed" };

/**
 * Records the user's action on an Issue. Accepting or editing a suggestion for a cell that
 * other suggestions propose different values for rejects those that are still undecided: the
 * cell can hold only one value, so choosing one answers the others.
 */
export function resolveIssue(
  issues: readonly Issue[],
  review: ReviewLayer,
  issueId: string,
  action: ReviewAction,
): Result<Resolved, ReviewActionError> {
  const issue = issues.find((candidate) => candidate.id === issueId);
  if (issue === undefined) return err("unknown-issue");
  const suggestion = issue.suggestion;

  if (action.type === "mark-reviewed") {
    if (suggestion !== null) return err("has-suggestion");
    return ok({
      review: {
        ...review,
        reviewMarks: [
          ...review.reviewMarks.filter((mark) => mark.issueId !== issue.id),
          { issueId: issue.id },
        ],
      },
      issueIds: [issue.id],
    });
  }

  if (suggestion === null) {
    if (action.type !== "edit") return err("no-suggestion");
    const [cell, ...others] = issue.cells;
    if (cell === undefined || others.length > 0) return err("not-editable");
    return ok({
      review: {
        ...review,
        manualEdits: [...review.manualEdits, { cell, value: action.value }],
      },
      issueIds: [issue.id],
    });
  }

  if (action.type === "edit" && suggestion.change.type === "delete-row")
    return err("not-editable");
  const decision: Decision =
    action.type === "edit"
      ? { suggestionId: suggestion.id, status: "edited", value: action.value }
      : {
          suggestionId: suggestion.id,
          status: action.type === "accept" ? "accepted" : "rejected",
        };
  const settled =
    decision.status === "rejected"
      ? []
      : undecidedAlternatives(issues, review, suggestion.id);
  const replaced = new Set([
    suggestion.id,
    ...settled.map((alternative) => alternative.suggestionId),
  ]);
  return ok({
    review: {
      ...review,
      decisions: [
        ...review.decisions.filter(
          (existing) => !replaced.has(existing.suggestionId),
        ),
        decision,
        ...settled.map((alternative): Decision => ({
          suggestionId: alternative.suggestionId,
          status: "rejected",
        })),
      ],
    },
    issueIds: [issue.id, ...settled.map((alternative) => alternative.issueId)],
  });
}

/** Removes whatever resolved the Issue, so it is open again. */
export function reopenIssue(
  issues: readonly Issue[],
  review: ReviewLayer,
  issueId: string,
): ReviewLayer {
  const issue = issues.find((candidate) => candidate.id === issueId);
  if (issue === undefined) return review;
  const cells = new Set(issue.cells.map(cellKey));
  return {
    decisions: review.decisions.filter(
      (decision) => decision.suggestionId !== issue.suggestion?.id,
    ),
    manualEdits: review.manualEdits.filter(
      (edit) => !cells.has(cellKey(edit.cell)),
    ),
    reviewMarks: review.reviewMarks.filter((mark) => mark.issueId !== issue.id),
  };
}

/**
 * The open Issues among the given ones whose suggestion can be accepted together. Suggestions
 * that compete for a cell with another open suggestion are left for the user to choose. Pass
 * the statuses and conflicts when they are already at hand: computing them again is the
 * costly part on a large file.
 */
export function bulkAcceptable(
  issues: readonly Issue[],
  review: ReviewLayer,
  shownIds: readonly string[],
  statuses: ReadonlyMap<string, IssueStatus> = issueStatuses(issues, review),
  conflicts: readonly SuggestionConflict[] = findSuggestionConflicts(issues),
): string[] {
  const decided = new Set(review.decisions.map((d) => d.suggestionId));
  const contested = new Set(
    conflicts.flatMap(({ suggestionIds }) => {
      const open = suggestionIds.filter((id) => !decided.has(id));
      return open.length > 1 ? open : [];
    }),
  );
  const byId = new Map(issues.map((issue) => [issue.id, issue]));
  return shownIds.filter((id) => {
    const issue = byId.get(id);
    const suggestion = issue?.suggestion;
    return (
      suggestion !== undefined &&
      suggestion !== null &&
      statuses.get(id) === "open" &&
      !contested.has(suggestion.id)
    );
  });
}

/** The resolution of every Issue, or null for those still open; statuses as for bulkAcceptable. */
export function issueResolutions(
  issues: readonly Issue[],
  review: ReviewLayer,
  statuses: ReadonlyMap<string, IssueStatus> = issueStatuses(issues, review),
): Map<string, Resolution | null> {
  const decisions = new Map(
    review.decisions.map((decision) => [decision.suggestionId, decision]),
  );
  const editByCell = new Map(
    review.manualEdits.map((edit) => [cellKey(edit.cell), edit.value]),
  );
  const chosenCells = new Set(
    (review.decisions.length === 0 ? [] : issues).flatMap(({ suggestion }) => {
      if (suggestion?.change.type !== "set-cell") return [];
      const decision = decisions.get(suggestion.id);
      return decision === undefined || decision.status === "rejected"
        ? []
        : [cellKey(suggestion.change.cell)];
    }),
  );

  return new Map(
    issues.map((issue): [string, Resolution | null] => {
      const status = statuses.get(issue.id);
      const decision =
        issue.suggestion === null
          ? undefined
          : decisions.get(issue.suggestion.id);
      if (status === "decided" && decision !== undefined) {
        if (decision.status === "edited")
          return [issue.id, { kind: "edited", value: decision.value }];
        if (decision.status === "accepted")
          return [issue.id, { kind: "accepted" }];
        const change = issue.suggestion?.change;
        const superseded =
          change?.type === "set-cell" && chosenCells.has(cellKey(change.cell));
        return [issue.id, { kind: superseded ? "superseded" : "rejected" }];
      }
      if (status === "edited") {
        const value = issue.cells
          .map((cell) => editByCell.get(cellKey(cell)))
          .find((edited) => edited !== undefined);
        return [issue.id, { kind: "edited", value: value ?? "" }];
      }
      if (status === "reviewed") return [issue.id, { kind: "reviewed" }];
      return [issue.id, null];
    }),
  );
}

function undecidedAlternatives(
  issues: readonly Issue[],
  review: ReviewLayer,
  suggestionId: string,
): { suggestionId: string; issueId: string }[] {
  const decided = new Set(review.decisions.map((d) => d.suggestionId));
  const conflict = findSuggestionConflicts(issues).find(({ suggestionIds }) =>
    suggestionIds.includes(suggestionId),
  );
  if (conflict === undefined) return [];
  const issueBySuggestion = new Map(
    issues.flatMap((issue) =>
      issue.suggestion === null ? [] : [[issue.suggestion.id, issue.id]],
    ),
  );
  return conflict.suggestionIds.flatMap((id) => {
    const issueId = issueBySuggestion.get(id);
    return id === suggestionId || decided.has(id) || issueId === undefined
      ? []
      : [{ suggestionId: id, issueId }];
  });
}
