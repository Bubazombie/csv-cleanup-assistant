import { type Column, type Dataset, type Row } from "@/core/model/dataset";
import {
  cellKey,
  rowIndexOf,
  type ColumnId,
  type RowId,
} from "@/core/model/ids";
import { type Issue, type IssueKind } from "@/core/model/issue";
import { type IssueStatus } from "@/core/review/issue-status";

/** Finds a row by ID; IDs follow positions, so the lookup is direct for an unedited dataset. */
export function rowById(dataset: Dataset, rowId: RowId): Row | undefined {
  const direct = dataset.rows[rowIndexOf(rowId)];
  return direct?.id === rowId
    ? direct
    : dataset.rows.find((row) => row.id === rowId);
}

/** The line of the row the Issue is about; for a duplicate, the row it would remove. */
export function issueLine(dataset: Dataset, issue: Issue): number | null {
  const [rowId] = issue.rowIds;
  return rowId === undefined ? null : (rowById(dataset, rowId)?.line ?? null);
}

/** The single column an Issue is about, or null when it is about a row or several cells. */
export function issueColumn(dataset: Dataset, issue: Issue): Column | null {
  const change = issue.suggestion?.change;
  const columnId =
    change?.type === "set-cell"
      ? change.cell.columnId
      : issue.cells.length === 1
        ? issue.cells[0]?.columnId
        : undefined;
  return columnId === undefined
    ? null
    : (dataset.columns.find((column) => column.id === columnId) ?? null);
}

export function isRowRemoval(issue: Issue): boolean {
  return issue.suggestion?.change.type === "delete-row";
}

/** The other row of a duplicate pair, the one that stays. */
export function keptLine(dataset: Dataset, issue: Issue): number | null {
  const change = issue.suggestion?.change;
  if (change?.type !== "delete-row") return null;
  const kept = issue.rowIds.find((rowId) => rowId !== change.rowId);
  return kept === undefined ? null : (rowById(dataset, kept)?.line ?? null);
}

/** The value an Issue shows as its current value: the suggestion's old value or the cell's. */
export function originalValue(dataset: Dataset, issue: Issue): string {
  const change = issue.suggestion?.change;
  if (change?.type === "set-cell") return change.from;
  const [cell] = issue.cells;
  if (cell === undefined) return "";
  const row = rowById(dataset, cell.rowId);
  const column = dataset.columns.find((c) => c.id === cell.columnId);
  return row === undefined || column === undefined
    ? ""
    : (row.values[column.index] ?? "");
}

/** The cells an Issue marks in the table: the cell it changes, or every cell it flags. */
export function markedCells(issue: Issue): string[] {
  const change = issue.suggestion?.change;
  if (change?.type === "delete-row") return [];
  if (change?.type === "set-cell") return [cellKey(change.cell)];
  return issue.cells.map(cellKey);
}

export type TableIndex = {
  /** Rows that have at least one Issue, in file order. */
  readonly rows: readonly Row[];
  /** Issues by the cell they mark, in list order. */
  readonly byCell: ReadonlyMap<string, readonly Issue[]>;
  /** Row removals by the row they would remove. */
  readonly removals: ReadonlyMap<RowId, readonly Issue[]>;
  /** Issues by row, for telling which rows hold the selected Issue. */
  readonly byRow: ReadonlyMap<RowId, readonly Issue[]>;
};

export function indexForTable(
  dataset: Dataset,
  issues: readonly Issue[],
): TableIndex {
  const byCell = new Map<string, Issue[]>();
  const removals = new Map<RowId, Issue[]>();
  const byRow = new Map<RowId, Issue[]>();
  const push = <K>(map: Map<K, Issue[]>, key: K, issue: Issue) => {
    const list = map.get(key);
    if (list === undefined) map.set(key, [issue]);
    else list.push(issue);
  };
  for (const issue of issues) {
    const change = issue.suggestion?.change;
    const rowIds =
      change?.type === "delete-row" ? [change.rowId] : issue.rowIds;
    for (const rowId of rowIds) push(byRow, rowId, issue);
    if (change?.type === "delete-row") push(removals, change.rowId, issue);
    for (const key of markedCells(issue)) push(byCell, key, issue);
  }
  const rows = dataset.rows.filter((row) => byRow.has(row.id));
  return { rows, byCell, removals, byRow };
}

/** Open Issues per column, with the first one, for the column header buttons. */
export function openByColumn(
  issues: readonly Issue[],
  statuses: ReadonlyMap<string, IssueStatus>,
): Map<ColumnId, number> {
  const counts = new Map<ColumnId, number>();
  for (const issue of issues) {
    if (statuses.get(issue.id) !== "open") continue;
    const columns = new Set(issue.cells.map((cell) => cell.columnId));
    for (const columnId of columns)
      counts.set(columnId, (counts.get(columnId) ?? 0) + 1);
  }
  return counts;
}

export function countByKind(
  issues: readonly Issue[],
): Record<IssueKind | "all", number> {
  const counts = {
    all: issues.length,
    duplicate: 0,
    inconsistent: 0,
    missing: 0,
    suspicious: 0,
    format: 0,
  };
  for (const issue of issues) counts[issue.kind] += 1;
  return counts;
}
