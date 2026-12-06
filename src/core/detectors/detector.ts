import { type AnalysisConfig } from "../config";
import {
  cellValue,
  type Column,
  type Dataset,
  type Row,
} from "../model/dataset";
import { cellKey, issueIdFor, suggestionIdFor } from "../model/ids";
import { type Issue, type IssueKind } from "../model/issue";
import { type ColumnProfile } from "../profile/column-profile";
import { missingKind } from "../values/missing";

export type DetectorInput = {
  readonly dataset: Dataset;
  readonly profiles: readonly ColumnProfile[];
  readonly config: AnalysisConfig;
};

export type Detector = {
  readonly name: string;
  readonly detect: (input: DetectorInput) => Issue[];
};

type Fix = { readonly to: string; readonly rationale: string };

/** One issue on one cell, with a set-cell suggestion when a fix is given. */
export function cellIssue(args: {
  detector: string;
  kind: IssueKind;
  confidence: number;
  row: Row;
  column: Column;
  from: string;
  message: string;
  fix?: Fix;
}): Issue {
  const cell = { rowId: args.row.id, columnId: args.column.id };
  const id = issueIdFor(args.detector, [cellKey(cell)]);
  return {
    id,
    kind: args.kind,
    detector: args.detector,
    source: "rule",
    confidence: args.confidence,
    message: `Row ${args.row.line}, ${args.column.name}: ${args.message}`,
    rowIds: [args.row.id],
    cells: [cell],
    suggestion:
      args.fix === undefined
        ? null
        : {
            id: suggestionIdFor(id),
            change: {
              type: "set-cell",
              cell,
              from: args.from,
              to: args.fix.to,
            },
            rationale: args.fix.rationale,
            source: "rule",
            confidence: args.confidence,
          },
  };
}

/** Pairs each column with its profile; profiles are produced in column order. */
export function profiledColumns(
  input: DetectorInput,
): { column: Column; profile: ColumnProfile }[] {
  return input.dataset.columns.flatMap((column) => {
    const profile = input.profiles.find(
      (candidate) => candidate.columnId === column.id,
    );
    return profile === undefined ? [] : [{ column, profile }];
  });
}

/** Quotes a value for a message; tabs and line breaks are escaped so they stay visible. */
export function quoted(value: string): string {
  return JSON.stringify(value);
}

/** The non-missing cells of a column, with their trimmed text. */
export function presentCells(
  input: DetectorInput,
  column: Column,
): { row: Row; value: string; text: string }[] {
  return input.dataset.rows.flatMap((row) => {
    const value = cellValue(row, column.index);
    return missingKind(value, input.config.missing.placeholderTokens) === null
      ? [{ row, value, text: value.trim() }]
      : [];
  });
}
