import * as z from "zod";

import { CellRefSchema, ColumnIdSchema, RowIdSchema } from "./dataset";
import { IssueKindSchema } from "./issue";

/** The user's answer to a Suggestion. `edited` applies the user's value instead. */
export const DecisionSchema = z.discriminatedUnion("status", [
  z.object({ suggestionId: z.string().min(1), status: z.literal("accepted") }),
  z.object({ suggestionId: z.string().min(1), status: z.literal("rejected") }),
  z.object({
    suggestionId: z.string().min(1),
    status: z.literal("edited"),
    value: z.string(),
  }),
]);

/** A value the user typed into a cell, with or without an Issue on it. */
export const ManualEditSchema = z.object({
  cell: CellRefSchema,
  value: z.string(),
});

/** Resolves a flag-only Issue without changing any data. */
export const ReviewMarkSchema = z.object({
  issueId: z.string().min(1),
});

export const ChangeLogEntrySchema = z.object({
  type: z.enum(["set-cell", "delete-row"]),
  rowId: RowIdSchema,
  /** The line where the row starts in the original file. */
  line: z.int().positive(),
  columnId: ColumnIdSchema.nullable(),
  columnName: z.string().nullable(),
  before: z.string(),
  after: z.string(),
  issueKind: IssueKindSchema.nullable(),
  source: z.enum(["rule", "ai", "manual"]),
  rationale: z.string(),
});

export const ChangeLogSchema = z.array(ChangeLogEntrySchema);

export type Decision = z.infer<typeof DecisionSchema>;
export type ManualEdit = z.infer<typeof ManualEditSchema>;
export type ReviewMark = z.infer<typeof ReviewMarkSchema>;
export type ChangeLogEntry = z.infer<typeof ChangeLogEntrySchema>;
export type ChangeLog = z.infer<typeof ChangeLogSchema>;
