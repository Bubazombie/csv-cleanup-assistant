import { cellKey } from "../model/ids";
import { type Issue } from "../model/issue";

/**
 * Leaves out model Issues that add nothing to the rule Issues, and counts them. A model Issue
 * is redundant when a rule Issue already proposes the same change, when it only flags a cell
 * that a rule Issue already covers, or when another model Issue has its ID. A model
 * suggestion for a cell that a rule only flags, or a different value for a cell a rule fixes,
 * is kept: the first adds a fix and the second is a choice for the user.
 */
export function withoutRedundant(
  ruleIssues: readonly Issue[],
  modelIssues: readonly Issue[],
): { issues: Issue[]; redundant: number } {
  const flaggedCells = new Set(
    ruleIssues.flatMap((issue) => issue.cells.map(cellKey)),
  );
  const proposedChanges = new Set(ruleIssues.flatMap(changeKeys));
  const seenIds = new Set(ruleIssues.map((issue) => issue.id));

  const issues: Issue[] = [];
  for (const issue of modelIssues) {
    const repeats =
      seenIds.has(issue.id) ||
      (issue.suggestion === null
        ? issue.cells.some((cell) => flaggedCells.has(cellKey(cell)))
        : changeKeys(issue).some((key) => proposedChanges.has(key)));
    seenIds.add(issue.id);
    if (!repeats) issues.push(issue);
  }
  return { issues, redundant: modelIssues.length - issues.length };
}

function changeKeys(issue: Issue): string[] {
  const change = issue.suggestion?.change;
  if (change === undefined) return [];
  return change.type === "delete-row"
    ? [`delete:${change.rowId}`]
    : [`set:${cellKey(change.cell)}=${JSON.stringify(change.to)}`];
}
