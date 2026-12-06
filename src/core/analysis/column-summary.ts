import * as z from "zod";

import { type Dataset } from "../model/dataset";
import { ANALYSIS_REQUEST_LIMITS, type AnalysisRequestLimits } from "../limits";
import {
  ColumnProfileSchema,
  type ColumnProfile,
} from "../profile/column-profile";
import { shorten } from "./shared";

const limits = ANALYSIS_REQUEST_LIMITS;

/** A column profile as the model sees it: named, without IDs, with short value lists. */
export const ColumnSummarySchema = ColumnProfileSchema.pick({
  inferredType: true,
  valueCount: true,
  missingCount: true,
  distinctCount: true,
  numericSummary: true,
  dateSummary: true,
  dominantFormat: true,
  dateOrder: true,
}).extend({
  name: z.string().min(1),
  topValues: z
    .array(
      z.object({
        value: z.string().max(limits.maxValueLength),
        count: z.int().positive(),
      }),
    )
    .max(limits.maxTopValues),
});

export type ColumnSummary = z.infer<typeof ColumnSummarySchema>;

export function summarizeColumns(
  dataset: Dataset,
  profiles: readonly ColumnProfile[],
  requestLimits: AnalysisRequestLimits = ANALYSIS_REQUEST_LIMITS,
): ColumnSummary[] {
  return dataset.columns
    .slice(0, requestLimits.maxColumns)
    .flatMap((column) => {
      const profile = profiles.find(
        (candidate) => candidate.columnId === column.id,
      );
      if (profile === undefined) return [];
      return [
        {
          name: column.name,
          inferredType: profile.inferredType,
          valueCount: profile.valueCount,
          missingCount: profile.missingCount,
          distinctCount: profile.distinctCount,
          topValues: profile.topValues
            .slice(0, requestLimits.maxTopValues)
            .map(({ value, count }) => ({
              value: shorten(value, requestLimits.maxValueLength),
              count,
            })),
          numericSummary: profile.numericSummary,
          dateSummary: profile.dateSummary,
          dominantFormat: profile.dominantFormat,
          dateOrder: profile.dateOrder,
        },
      ];
    });
}
