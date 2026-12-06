import * as z from "zod";

import { type AnalysisConfig } from "../config";
import { ANALYSIS_REQUEST_LIMITS, type AnalysisRequestLimits } from "../limits";
import { cellValue, type Dataset } from "../model/dataset";
import { type Issue } from "../model/issue";
import { type ColumnProfile } from "../profile/column-profile";
import { countOccurrences } from "../profile/statistics";
import { quoted } from "../detectors/detector";
import { missingKind } from "../values/missing";
import {
  FindingConfidenceSchema,
  RationaleSchema,
  columnNamed,
  modelIssue,
  type Conversion,
  type ConversionContext,
} from "./shared";

export const CONSISTENCY_DETECTOR = "ai-consistency";

const limits = ANALYSIS_REQUEST_LIMITS;

/** Each categorical column with its distinct values as written, most frequent first. */
export const ConsistencyInputSchema = z.object({
  columns: z
    .array(
      z.object({
        name: z.string().min(1),
        values: z
          .array(
            z.object({
              value: z.string().min(1).max(limits.maxValueLength),
              count: z.int().positive(),
            }),
          )
          .min(2)
          .max(limits.maxDistinctValues),
      }),
    )
    .max(limits.maxColumns),
});

export const ConsistencyFindingsSchema = z.object({
  groups: z
    .array(
      z.object({
        column: z.string().describe("The column name, exactly as given."),
        canonical: z
          .string()
          .describe("The spelling to keep; one of the column's values."),
        variants: z
          .array(z.string())
          .describe("Other values of the column that mean the same."),
        rationale: RationaleSchema,
        confidence: FindingConfidenceSchema,
      }),
    )
    .max(limits.maxFindings),
});

export type ConsistencyInput = z.infer<typeof ConsistencyInputSchema>;
export type ConsistencyFindings = z.infer<typeof ConsistencyFindingsSchema>;

export function buildConsistencyInput(
  dataset: Dataset,
  profiles: readonly ColumnProfile[],
  config: AnalysisConfig,
  requestLimits: AnalysisRequestLimits = ANALYSIS_REQUEST_LIMITS,
): ConsistencyInput {
  const columns = dataset.columns.flatMap((column) => {
    const profile = profiles.find(
      (candidate) => candidate.columnId === column.id,
    );
    if (profile?.inferredType !== "categorical") return [];
    const present = dataset.rows
      .map((row) => cellValue(row, column.index))
      .filter(
        (value) =>
          missingKind(value, config.missing.placeholderTokens) === null &&
          value.length <= requestLimits.maxValueLength,
      );
    const values = countOccurrences(present).slice(
      0,
      requestLimits.maxDistinctValues,
    );
    return values.length < 2 ? [] : [{ name: column.name, values }];
  });
  return { columns: columns.slice(0, requestLimits.maxColumns) };
}

/**
 * One Issue for every cell holding a variant, suggesting the canonical value. A group is
 * dropped when its column was not sent or any of its values is not one of the column's
 * values, so the model can only map existing values onto other existing values.
 */
export function consistencyIssues(
  { dataset }: ConversionContext,
  input: ConsistencyInput,
  findings: ConsistencyFindings,
): Conversion {
  let dropped = 0;
  const issues = findings.groups.flatMap((group): Issue[] => {
    const sent = input.columns.find((column) => column.name === group.column);
    const column = columnNamed(dataset, group.column);
    const counts = new Map(
      sent?.values.map(({ value, count }) => [value, count]),
    );
    const canonicalCount = counts.get(group.canonical);
    const variants = [...new Set(group.variants)].filter(
      (variant) => variant !== group.canonical,
    );
    if (
      column === undefined ||
      canonicalCount === undefined ||
      variants.length === 0 ||
      variants.some((variant) => !counts.has(variant))
    ) {
      dropped += 1;
      return [];
    }
    return dataset.rows.flatMap((row) => {
      const value = cellValue(row, column.index);
      if (!variants.includes(value)) return [];
      return [
        modelIssue({
          detector: CONSISTENCY_DETECTOR,
          kind: "inconsistent",
          confidence: group.confidence,
          row,
          columns: [column],
          message: `${quoted(value)} means the same as ${quoted(group.canonical)}, the spelling used in ${canonicalCount} rows.`,
          fix: {
            from: value,
            to: group.canonical,
            rationale: group.rationale,
          },
        }),
      ];
    });
  });
  return { issues, dropped, unreliable: 0 };
}
