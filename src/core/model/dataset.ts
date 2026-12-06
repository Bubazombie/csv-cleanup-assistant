import * as z from "zod";

import {
  COLUMN_ID_PATTERN,
  ROW_ID_PATTERN,
  columnIdAt,
  rowIdAt,
  type ColumnId,
  type RowId,
} from "./ids";

export const ColumnIdSchema = z.custom<ColumnId>(
  (value) => typeof value === "string" && COLUMN_ID_PATTERN.test(value),
  { message: "Expected a column ID such as c0" },
);

export const RowIdSchema = z.custom<RowId>(
  (value) => typeof value === "string" && ROW_ID_PATTERN.test(value),
  { message: "Expected a row ID such as r0" },
);

export const CellRefSchema = z.object({
  rowId: RowIdSchema,
  columnId: ColumnIdSchema,
});

export const ColumnSchema = z.object({
  id: ColumnIdSchema,
  /** Position among the columns, starting at 0. */
  index: z.int().nonnegative(),
  /** The header exactly as written in the file, possibly empty or repeated. */
  header: z.string(),
  /** A unique, non-empty name for display and export. */
  name: z.string().min(1),
});

export const RowSchema = z.object({
  id: RowIdSchema,
  /** Position among the data rows, starting at 0. */
  index: z.int().nonnegative(),
  /** The line where the record starts in the file; the header is line 1. */
  line: z.int().positive(),
  /** One value per column, exactly as written. */
  values: z.array(z.string()),
});

export const DatasetSchema = z
  .object({
    columns: z.array(ColumnSchema),
    rows: z.array(RowSchema),
  })
  .superRefine((dataset, context) => {
    dataset.columns.forEach((column, index) => {
      if (column.index !== index || column.id !== columnIdAt(index)) {
        context.addIssue({
          code: "custom",
          message: "Column IDs must follow column positions",
          path: ["columns", index],
        });
      }
    });
    if (
      new Set(dataset.columns.map((column) => column.name)).size !==
      dataset.columns.length
    ) {
      context.addIssue({
        code: "custom",
        message: "Column names must be unique",
        path: ["columns"],
      });
    }
    // Rows keep their original IDs after deletions, so IDs ascend but may have gaps.
    dataset.rows.forEach((row, index) => {
      const previous = dataset.rows[index - 1];
      if (
        row.id !== rowIdAt(row.index) ||
        (previous !== undefined && previous.index >= row.index)
      ) {
        context.addIssue({
          code: "custom",
          message: "Row IDs must match their positions in the file and ascend",
          path: ["rows", index],
        });
      }
      if (row.values.length !== dataset.columns.length) {
        context.addIssue({
          code: "custom",
          message: "Every row needs one value per column",
          path: ["rows", index, "values"],
        });
      }
    });
  });

export type CellRef = z.infer<typeof CellRefSchema>;
export type Column = z.infer<typeof ColumnSchema>;
export type Row = z.infer<typeof RowSchema>;
export type Dataset = z.infer<typeof DatasetSchema>;

/** Reads a cell; a missing value means the Dataset invariant was broken by the caller. */
export function cellValue(row: Row, columnIndex: number): string {
  const value = row.values[columnIndex];
  if (value === undefined) {
    throw new RangeError(
      `Row ${row.id} has no value at column index ${columnIndex}`,
    );
  }
  return value;
}
