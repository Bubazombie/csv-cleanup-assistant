import { type Dataset } from "../model/dataset";
import { type ChangeLog } from "../model/review";

const LINE_BREAK = "\r\n";
const NEEDS_QUOTES = /[",\r\n]/;

export const CHANGE_LOG_HEADERS = [
  "row",
  "column",
  "before",
  "after",
  "issue_kind",
  "source",
  "rationale",
] as const;

/** RFC 4180: comma-separated fields, CRLF line breaks, and quotes doubled inside quoted fields. */
export function serializeCsv(records: readonly (readonly string[])[]): string {
  return records
    .map((record) => `${serializeRecord(record)}${LINE_BREAK}`)
    .join("");
}

export function serializeRecord(values: readonly string[]): string {
  // A lone blank field would read back as a blank line and be skipped, so it is quoted.
  const isLoneBlank = values.length === 1 && values[0]?.trim() === "";
  return values
    .map((value) =>
      isLoneBlank || NEEDS_QUOTES.test(value) ? quote(value) : value,
    )
    .join(",");
}

function quote(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

/** Writes the dataset with its column names as the header, in column order. */
export function toCsv(dataset: Dataset): string {
  return serializeCsv([
    dataset.columns.map((column) => column.name),
    ...dataset.rows.map((row) => row.values),
  ]);
}

export function changeLogToCsv(changeLog: ChangeLog): string {
  return serializeCsv([
    CHANGE_LOG_HEADERS,
    ...changeLog.map((entry) => [
      String(entry.line),
      entry.columnName ?? "",
      entry.before,
      entry.after,
      entry.issueKind ?? "",
      entry.source,
      entry.rationale,
    ]),
  ]);
}
