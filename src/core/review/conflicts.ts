import { type CellRef } from "../model/dataset";
import { cellKey } from "../model/ids";
import { type Issue } from "../model/issue";

export type SuggestionConflict = {
  cell: CellRef;
  /** Every suggestion for the cell, in issue order. */
  suggestionIds: string[];
};

/** Cells for which suggestions propose different values, so the user has to choose one. */
export function findSuggestionConflicts(
  issues: readonly Issue[],
): SuggestionConflict[] {
  const byCell = new Map<
    string,
    { cell: CellRef; suggestionIds: string[]; values: Set<string> }
  >();
  for (const issue of issues) {
    const suggestion = issue.suggestion;
    if (suggestion?.change.type !== "set-cell") continue;
    const change = suggestion.change;
    const key = cellKey(change.cell);
    const group = byCell.get(key) ?? {
      cell: change.cell,
      suggestionIds: [],
      values: new Set<string>(),
    };
    group.suggestionIds.push(suggestion.id);
    group.values.add(change.to);
    byCell.set(key, group);
  }
  return [...byCell.values()]
    .filter((group) => group.values.size > 1)
    .map(({ cell, suggestionIds }) => ({ cell, suggestionIds }));
}
