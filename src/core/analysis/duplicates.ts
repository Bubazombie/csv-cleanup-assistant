import * as z from "zod";

import { ANALYSIS_REQUEST_LIMITS, type AnalysisRequestLimits } from "../limits";
import { RowIdSchema, cellValue, type Dataset } from "../model/dataset";
import { issueIdFor, suggestionIdFor } from "../model/ids";
import { type Issue } from "../model/issue";
import { type NearDuplicatePair } from "../near-duplicates/find-near-duplicates";
import {
  FindingConfidenceSchema,
  RationaleSchema,
  shorten,
  type Conversion,
  type ConversionContext,
} from "./shared";

export const DUPLICATES_DETECTOR = "ai-duplicate";

const limits = ANALYSIS_REQUEST_LIMITS;

const PairRowSchema = z.object({
  rowId: RowIdSchema,
  /** One value per column, in the order of `columns`. */
  values: z.array(z.string().max(limits.maxValueLength)),
});

/** Candidate pairs from the rules, each with only the values of its two rows. */
export const DuplicatesInputSchema = z
  .object({
    columns: z.array(z.string().min(1)).max(limits.maxColumns),
    pairs: z
      .array(z.object({ rows: z.tuple([PairRowSchema, PairRowSchema]) }))
      .max(limits.maxPairs),
  })
  .superRefine((input, context) => {
    input.pairs.forEach((pair, index) => {
      if (pair.rows.some((row) => row.values.length !== input.columns.length))
        context.addIssue({
          code: "custom",
          message: "Every row needs one value per column",
          path: ["pairs", index],
        });
    });
  });

export const DuplicateFindingsSchema = z.object({
  judgements: z
    .array(
      z.object({
        firstRowId: z.string().describe("The first row ID of the pair."),
        secondRowId: z.string().describe("The second row ID of the pair."),
        sameRecord: z.boolean(),
        keepRowId: z
          .string()
          .describe("The row to keep: one of the two row IDs of the pair."),
        rationale: RationaleSchema,
        confidence: FindingConfidenceSchema,
      }),
    )
    .max(limits.maxFindings),
});

export type DuplicatesInput = z.infer<typeof DuplicatesInputSchema>;
export type DuplicateFindings = z.infer<typeof DuplicateFindingsSchema>;

export function buildDuplicatesInput(
  dataset: Dataset,
  pairs: readonly NearDuplicatePair[],
  requestLimits: AnalysisRequestLimits = ANALYSIS_REQUEST_LIMITS,
): DuplicatesInput {
  const columns = dataset.columns.slice(0, requestLimits.maxColumns);
  const rowValues = (rowId: string) => {
    const row = dataset.rows.find((candidate) => candidate.id === rowId);
    return row === undefined
      ? null
      : {
          rowId: row.id,
          values: columns.map((column) =>
            shorten(cellValue(row, column.index), requestLimits.maxValueLength),
          ),
        };
  };
  return {
    columns: columns.map((column) => column.name),
    pairs: pairs.slice(0, requestLimits.maxPairs).flatMap((pair) => {
      const first = rowValues(pair.rowIds[0]);
      const second = rowValues(pair.rowIds[1]);
      return first === null || second === null
        ? []
        : [{ rows: [first, second] as const }];
    }),
  };
}

/**
 * One Issue for each pair judged to be the same record, suggesting the deletion of the row
 * the model did not keep. Judgements about pairs that were not sent, or that keep a row
 * outside the pair, are dropped.
 */
export function duplicateIssues(
  { dataset }: ConversionContext,
  input: DuplicatesInput,
  findings: DuplicateFindings,
): Conversion {
  let dropped = 0;
  const sentPairs = new Set(
    input.pairs.map(({ rows }) => pairKey(rows[0].rowId, rows[1].rowId)),
  );
  const issues = findings.judgements.flatMap((judgement): Issue[] => {
    const { firstRowId, secondRowId, keepRowId } = judgement;
    const keep = dataset.rows.find((row) => row.id === keepRowId);
    const removeRowId = keepRowId === firstRowId ? secondRowId : firstRowId;
    const remove = dataset.rows.find((row) => row.id === removeRowId);
    if (
      !sentPairs.has(pairKey(firstRowId, secondRowId)) ||
      (keepRowId !== firstRowId && keepRowId !== secondRowId) ||
      keep === undefined ||
      remove === undefined
    ) {
      dropped += 1;
      return [];
    }
    if (!judgement.sameRecord) return [];
    const id = issueIdFor(DUPLICATES_DETECTOR, [remove.id]);
    return [
      {
        id,
        kind: "duplicate",
        detector: DUPLICATES_DETECTOR,
        source: "ai",
        confidence: judgement.confidence,
        message: `Row ${remove.line} describes the same record as row ${keep.line}.`,
        rowIds: [remove.id, keep.id],
        cells: [],
        suggestion: {
          id: suggestionIdFor(id),
          change: { type: "delete-row", rowId: remove.id },
          rationale: `Keeps row ${keep.line} and deletes this one. ${judgement.rationale}`,
          source: "ai",
          confidence: judgement.confidence,
        },
      },
    ];
  });
  return { issues, dropped, unreliable: 0 };
}

function pairKey(first: string, second: string): string {
  return [first, second].sort().join("|");
}
