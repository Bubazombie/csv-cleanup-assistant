import { columnIndexOf, rowIndexOf } from "../model/ids";
import { type Issue } from "../model/issue";

/**
 * Orders Issues as a reader meets them in the file: by row, then by column with row-level
 * Issues first. Issues at the same place keep their given order, so rule Issues stay ahead of
 * the model Issues merged after them.
 */
export function orderByPosition(issues: readonly Issue[]): Issue[] {
  const rank = (issue: Issue): [number, number] => {
    const [rowId] = issue.rowIds;
    const [cell] = issue.cells;
    return [
      rowId === undefined ? 0 : rowIndexOf(rowId),
      cell === undefined ? -1 : columnIndexOf(cell.columnId),
    ];
  };
  return issues
    .map((issue, order) => ({ issue, order, rank: rank(issue) }))
    .sort(
      (a, b) =>
        a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.order - b.order,
    )
    .map(({ issue }) => issue);
}
