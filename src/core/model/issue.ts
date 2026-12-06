import * as z from "zod";

import { CellRefSchema, RowIdSchema } from "./dataset";

export const IssueKindSchema = z.enum([
  "duplicate",
  "inconsistent",
  "missing",
  "suspicious",
  "format",
]);

export const SourceSchema = z.enum(["rule", "ai"]);

/** 1 for exact checks, lower for heuristics. */
export const ConfidenceSchema = z.number().min(0).max(1);

export const ChangeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("set-cell"),
    cell: CellRefSchema,
    from: z.string(),
    to: z.string(),
  }),
  z.object({
    type: z.literal("delete-row"),
    rowId: RowIdSchema,
  }),
]);

export const SuggestionSchema = z.object({
  id: z.string().min(1),
  change: ChangeSchema,
  rationale: z.string().min(1),
  source: SourceSchema,
  confidence: ConfidenceSchema,
});

export const IssueSchema = z.object({
  id: z.string().min(1),
  kind: IssueKindSchema,
  /** The rule or model task that found the issue; part of the ID. */
  detector: z.string().min(1),
  source: SourceSchema,
  confidence: ConfidenceSchema,
  message: z.string().min(1),
  rowIds: z.array(RowIdSchema).min(1),
  cells: z.array(CellRefSchema),
  /** Null when the issue is flag-only: the user edits the cell or marks it as reviewed. */
  suggestion: SuggestionSchema.nullable(),
});

export type IssueKind = z.infer<typeof IssueKindSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type Change = z.infer<typeof ChangeSchema>;
export type SetCellChange = Extract<Change, { type: "set-cell" }>;
export type Suggestion = z.infer<typeof SuggestionSchema>;
export type Issue = z.infer<typeof IssueSchema>;
