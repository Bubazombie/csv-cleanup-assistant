import { cellKey } from "../model/ids";
import { type Issue } from "../model/issue";
import {
  type Decision,
  type ManualEdit,
  type ReviewMark,
} from "../model/review";

/**
 * Where an Issue stands in the review: `decided` once its Suggestion has a Decision, `edited`
 * once one of its cells has a ManualEdit, `reviewed` once a flag-only Issue has a ReviewMark.
 */
export type IssueStatus = "open" | "decided" | "edited" | "reviewed";

export function issueStatuses(
  issues: readonly Issue[],
  review: {
    decisions: readonly Decision[];
    manualEdits: readonly ManualEdit[];
    reviewMarks: readonly ReviewMark[];
  },
): Map<string, IssueStatus> {
  const decided = new Set(
    review.decisions.map((decision) => decision.suggestionId),
  );
  const editedCells = new Set(
    review.manualEdits.map((edit) => cellKey(edit.cell)),
  );
  const marked = new Set(review.reviewMarks.map((mark) => mark.issueId));

  return new Map(
    issues.map((issue): [string, IssueStatus] => {
      if (issue.suggestion !== null && decided.has(issue.suggestion.id))
        return [issue.id, "decided"];
      if (
        editedCells.size > 0 &&
        issue.cells.some((cell) => editedCells.has(cellKey(cell)))
      )
        return [issue.id, "edited"];
      if (issue.suggestion === null && marked.has(issue.id))
        return [issue.id, "reviewed"];
      return [issue.id, "open"];
    }),
  );
}
