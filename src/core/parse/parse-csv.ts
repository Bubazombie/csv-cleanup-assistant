import Papa from "papaparse";

import { err, ok, type Result } from "@/lib/result";

import {
  LIMITS,
  checkColumnCount,
  checkFileSize,
  checkRowCount,
  type LimitError,
  type Limits,
} from "../limits";
import {
  type CellRef,
  type Column,
  type Dataset,
  type Row,
} from "../model/dataset";
import { columnIdAt, issueIdFor, rowIdAt, type ColumnId } from "../model/ids";
import { type Issue } from "../model/issue";

export type UnparseableReason =
  "unclosed-quote" | "malformed-quote" | "binary-content";

export type ParseError =
  | { kind: "empty-file" }
  | { kind: "no-data-rows" }
  | { kind: "unparseable"; line: number; reason: UnparseableReason }
  | LimitError;

export type HeaderWarning = {
  kind: "renamed-header";
  columnId: ColumnId;
  header: string;
  name: string;
  reason: "empty" | "duplicate";
};

export type ParsedCsv = {
  dataset: Dataset;
  /** Format issues for rows whose field count differs from the header. */
  issues: Issue[];
  warnings: HeaderWarning[];
  delimiter: string;
};

type RawRecord = { fields: string[]; line: number };

const BYTE_ORDER_MARK = "﻿";
const DELIMITER_SAMPLE_ROWS = 50;
const SHORT_ROW_DETECTOR = "short-row";
const EXTRA_FIELDS_DETECTOR = "extra-fields";

/**
 * Parses CSV text into a Dataset. Values are kept exactly as written: trimming or type
 * coercion here would hide the very problems the analysis has to find.
 */
export function parseCsv(
  text: string,
  limits: Limits = LIMITS,
): Result<ParsedCsv, ParseError> {
  const size = checkFileSize(new TextEncoder().encode(text).length, limits);
  if (!size.ok) return size;

  const content = text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text;
  const binaryAt = content.indexOf("\u0000");
  if (binaryAt >= 0) {
    return err({
      kind: "unparseable",
      line: countLineBreaks(content, 0, binaryAt) + 1,
      reason: "binary-content",
    });
  }

  const delimiter = guessDelimiter(content);
  const read = readRecords(content, delimiter);
  if (!read.ok) return read;

  const [header, ...dataRecords] = read.value;
  if (header === undefined) return err({ kind: "empty-file" });

  const columnCount = checkColumnCount(header.fields.length, limits);
  if (!columnCount.ok) return columnCount;
  if (dataRecords.length === 0) return err({ kind: "no-data-rows" });
  const rowCount = checkRowCount(dataRecords.length, limits);
  if (!rowCount.ok) return rowCount;

  const { columns, warnings } = buildColumns(header.fields);
  const rows = dataRecords.map((record, index) =>
    buildRow(record, index, columns.length),
  );
  const issues = dataRecords.flatMap((record, index) =>
    fieldCountIssues(record, rowIdAt(index), columns),
  );

  return ok({ dataset: { columns, rows }, issues, warnings, delimiter });
}

/** Papa Parse falls back to a comma when no delimiter is consistent, which suits one-column files. */
function guessDelimiter(content: string): string {
  return Papa.parse<string[]>(content, {
    skipEmptyLines: "greedy",
    preview: DELIMITER_SAMPLE_ROWS,
  }).meta.delimiter;
}

/**
 * Reads records with the line each one starts on. Blank lines are skipped here rather than by
 * Papa Parse so that line numbers stay true to the file.
 */
function readRecords(
  content: string,
  delimiter: string,
): Result<RawRecord[], ParseError> {
  const records: RawRecord[] = [];
  const quoteErrors: { line: number; reason: UnparseableReason }[] = [];
  let start = 0;
  let line = 1;

  Papa.parse<string[]>(content, {
    delimiter,
    skipEmptyLines: false,
    step: (step, parser) => {
      const end = step.meta.cursor;
      const quoteProblem = step.errors.find((error) => error.type === "Quotes");
      if (quoteProblem !== undefined) {
        quoteErrors.push({
          line,
          reason:
            quoteProblem.code === "MissingQuotes"
              ? "unclosed-quote"
              : "malformed-quote",
        });
        parser.abort();
        return;
      }
      if (content.slice(start, end).trim() !== "") {
        records.push({ fields: step.data, line });
      }
      line += countLineBreaks(content, start, end);
      start = end;
    },
  });

  const [quoteError] = quoteErrors;
  if (quoteError !== undefined)
    return err({ kind: "unparseable", ...quoteError });
  return ok(records);
}

function countLineBreaks(content: string, from: number, to: number): number {
  return content.slice(from, to).match(/\r\n|\r|\n/g)?.length ?? 0;
}

function buildColumns(headers: readonly string[]): {
  columns: Column[];
  warnings: HeaderWarning[];
} {
  const written = new Set(headers.filter((header) => header.trim() !== ""));
  const used = new Set<string>();
  const warnings: HeaderWarning[] = [];

  const columns = headers.map((header, index): Column => {
    const id = columnIdAt(index);
    const isBlank = header.trim() === "";
    if (!isBlank && !used.has(header)) {
      used.add(header);
      return { id, index, header, name: header };
    }
    const name = uniqueName(
      isBlank ? `Column ${index + 1}` : header,
      isBlank,
      used,
      written,
    );
    used.add(name);
    warnings.push({
      kind: "renamed-header",
      columnId: id,
      header,
      name,
      reason: isBlank ? "empty" : "duplicate",
    });
    return { id, index, header, name };
  });

  return { columns, warnings };
}

/** Generated names avoid every header written in the file, so a later real header keeps its name. */
function uniqueName(
  base: string,
  baseIsFree: boolean,
  used: ReadonlySet<string>,
  written: ReadonlySet<string>,
): string {
  const isTaken = (name: string) => used.has(name) || written.has(name);
  if (baseIsFree && !isTaken(base)) return base;
  let suffix = 2;
  while (isTaken(`${base} (${suffix})`)) suffix += 1;
  return `${base} (${suffix})`;
}

function buildRow(record: RawRecord, index: number, columnCount: number): Row {
  const values = Array.from(
    { length: columnCount },
    (_, column) => record.fields[column] ?? "",
  );
  return { id: rowIdAt(index), index, line: record.line, values };
}

function fieldCountIssues(
  record: RawRecord,
  rowId: Row["id"],
  columns: readonly Column[],
): Issue[] {
  const fieldCount = record.fields.length;
  if (fieldCount < columns.length) {
    const cells: CellRef[] = columns
      .slice(fieldCount)
      .map((column) => ({ rowId, columnId: column.id }));
    return [
      formatIssue(
        SHORT_ROW_DETECTOR,
        rowId,
        cells,
        `Row ${record.line} has ${fieldCount} of ${columns.length} fields. The missing fields at the end were left empty.`,
      ),
    ];
  }
  const extras = record.fields
    .slice(columns.length)
    .filter((field) => field !== "");
  if (extras.length > 0) {
    const listed = extras.map((field) => `"${field}"`).join(", ");
    return [
      formatIssue(
        EXTRA_FIELDS_DETECTOR,
        rowId,
        [],
        `Row ${record.line} has values after the last column: ${listed}. They belong to no column and are not exported.`,
      ),
    ];
  }
  return [];
}

function formatIssue(
  detector: string,
  rowId: Row["id"],
  cells: CellRef[],
  message: string,
): Issue {
  return {
    id: issueIdFor(detector, [rowId]),
    kind: "format",
    detector,
    source: "rule",
    confidence: 1,
    message,
    rowIds: [rowId],
    cells,
    suggestion: null,
  };
}
