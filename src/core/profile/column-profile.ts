import * as z from "zod";

import { ColumnIdSchema } from "../model/dataset";

export const ColumnTypeSchema = z.enum([
  "integer",
  "decimal",
  "currency",
  "percentage",
  "date",
  "boolean",
  "email",
  "phone",
  "postal-code",
  "url",
  "identifier",
  "categorical",
  "text",
]);

const NumericSummarySchema = z.object({
  min: z.number(),
  q1: z.number(),
  median: z.number(),
  q3: z.number(),
  max: z.number(),
});

const IsoDate = z.iso.date();

const DateSummarySchema = z.object({
  min: IsoDate,
  q1: IsoDate,
  median: IsoDate,
  q3: IsoDate,
  max: IsoDate,
});

const CountSchema = z.int().positive();

/** A compact description of one column; this is what the model sees instead of the data. */
export const ColumnProfileSchema = z.object({
  columnId: ColumnIdSchema,
  inferredType: ColumnTypeSchema,
  /** Share of non-missing values that match the inferred type, from 0 to 1. */
  matchShare: z.number().min(0).max(1),
  valueCount: z.int().nonnegative(),
  missingCount: z.int().nonnegative(),
  distinctCount: z.int().nonnegative(),
  topValues: z.array(z.object({ value: z.string(), count: CountSchema })),
  numericSummary: NumericSummarySchema.nullable(),
  dateSummary: DateSummarySchema.nullable(),
  /** Formats of the values that match the inferred type, most frequent first. */
  formats: z.array(
    z.object({
      format: z.string(),
      count: CountSchema,
      /** The first value written in this format. */
      example: z.string(),
    }),
  ),
  dominantFormat: z.string().nullable(),
  dateOrder: z.enum(["month-first", "day-first"]).nullable(),
});

export type ColumnType = z.infer<typeof ColumnTypeSchema>;
export type ColumnProfile = z.infer<typeof ColumnProfileSchema>;

export const NUMERIC_COLUMN_TYPES: readonly ColumnType[] = [
  "integer",
  "decimal",
  "currency",
  "percentage",
];
