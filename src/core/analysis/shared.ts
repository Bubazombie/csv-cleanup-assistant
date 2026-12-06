import * as z from "zod";

import { type AnalysisConfig } from "../config";
import {
  cellValue,
  type Column,
  type Dataset,
  type Row,
} from "../model/dataset";
import { cellKey, issueIdFor, suggestionIdFor } from "../model/ids";
import { ConfidenceSchema, type Issue, type IssueKind } from "../model/issue";
import { type ColumnProfile } from "../profile/column-profile";
import { missingKind } from "../values/missing";
import { parseNumber } from "../values/numbers";
import { normalizeWhitespace } from "../values/text";

/**
 * Structured outputs do not guarantee the letter case of enum values, so the schemas accept
 * any case and compare in lowercase. The generated JSON schema still lists the values.
 */
export function caseInsensitiveEnum<
  const T extends readonly [string, ...string[]],
>(values: T) {
  return z.preprocess(
    (value) => (typeof value === "string" ? value.toLowerCase() : value),
    z.enum(values),
  );
}

export const RationaleSchema = z.string().min(1).max(1000);

/** The model's own confidence in a finding, kept as the confidence of the Issue it becomes. */
export const FindingConfidenceSchema = ConfidenceSchema;

/** What converting one task's findings into Issues produced and left out. */
export type Conversion = {
  readonly issues: Issue[];
  /** Findings that named unknown columns, rows or values, or did not fit the column. */
  readonly dropped: number;
  /** Rules and derivations that the data itself contradicts. */
  readonly unreliable: number;
};

export type ConversionContext = {
  readonly dataset: Dataset;
  readonly profiles: readonly ColumnProfile[];
  readonly config: AnalysisConfig;
};

export function columnNamed(
  dataset: Dataset,
  name: string,
): Column | undefined {
  return dataset.columns.find((column) => column.name === name);
}

export function profileOf(
  profiles: readonly ColumnProfile[],
  column: Column,
): ColumnProfile | undefined {
  return profiles.find((profile) => profile.columnId === column.id);
}

/** The cell's value, or null when it is empty or a placeholder. */
export function presentText(
  row: Row,
  column: Column,
  config: AnalysisConfig,
): string | null {
  const value = cellValue(row, column.index);
  return missingKind(value, config.missing.placeholderTokens) === null
    ? normalizeWhitespace(value)
    : null;
}

/** The cell's value read as a number, or null when it is missing or not a number. */
export function numberIn(
  row: Row,
  column: Column,
  config: AnalysisConfig,
): number | null {
  const text = presentText(row, column, config);
  return text === null ? null : (parseNumber(text)?.value ?? null);
}

/** One Issue from a model finding. The first cell names the row and column in the message. */
export function modelIssue(args: {
  detector: string;
  kind: IssueKind;
  confidence: number;
  row: Row;
  columns: readonly [Column, ...Column[]];
  message: string;
  fix?: { from: string; to: string; rationale: string };
}): Issue {
  const cells = args.columns.map((column) => ({
    rowId: args.row.id,
    columnId: column.id,
  }));
  const id = issueIdFor(args.detector, cells.map(cellKey));
  const [first] = args.columns;
  const cell = { rowId: args.row.id, columnId: first.id };
  return {
    id,
    kind: args.kind,
    detector: args.detector,
    source: "ai",
    confidence: args.confidence,
    message: `Row ${args.row.line}, ${first.name}: ${args.message}`,
    rowIds: [args.row.id],
    cells,
    suggestion:
      args.fix === undefined
        ? null
        : {
            id: suggestionIdFor(id),
            change: {
              type: "set-cell",
              cell,
              from: args.fix.from,
              to: args.fix.to,
            },
            rationale: args.fix.rationale,
            source: "ai",
            confidence: args.confidence,
          },
  };
}

/** Shortens a value for a request, marking the cut so the model knows it saw only a part. */
export function shorten(value: string, maxLength: number): string {
  return value.length <= maxLength
    ? value
    : `${value.slice(0, maxLength - 1)}…`;
}
