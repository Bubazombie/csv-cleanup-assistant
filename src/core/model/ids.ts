/*
 * IDs are derived only from positions in the file and from what a detector targets, never
 * from counters or randomness, so analysing the same file again yields the same IDs and a
 * saved session can be matched back to a fresh analysis.
 */

export type ColumnId = `c${number}`;
export type RowId = `r${number}`;

export const COLUMN_ID_PATTERN = /^c(0|[1-9]\d*)$/;
export const ROW_ID_PATTERN = /^r(0|[1-9]\d*)$/;

export function columnIdAt(index: number): ColumnId {
  return `c${index}`;
}

export function rowIdAt(index: number): RowId {
  return `r${index}`;
}

export function cellKey(cell: { rowId: RowId; columnId: ColumnId }): string {
  return `${cell.rowId}.${cell.columnId}`;
}

/** An issue ID names its detector and its targets, for example `whitespace:r4.c2`. */
export function issueIdFor(
  detector: string,
  targets: readonly string[],
): string {
  return [detector, ...targets].join(":");
}

export function suggestionIdFor(issueId: string): string {
  return `${issueId}/fix`;
}

/** The position a row ID was derived from. */
export function rowIndexOf(id: RowId): number {
  return Number(id.slice(1));
}

/** The position a column ID was derived from. */
export function columnIndexOf(id: ColumnId): number {
  return Number(id.slice(1));
}
