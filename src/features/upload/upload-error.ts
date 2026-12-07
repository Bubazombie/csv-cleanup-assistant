import { LIMITS, type Limits } from "@/core/limits";
import { type ParseError } from "@/core/parse/parse-csv";

import { formatCount, formatMegabytes } from "@/features/galley/format";

/** Why a file could not be opened, with what the message needs to say so. */
export type UploadError =
  | { kind: "not-csv"; fileName: string }
  | { kind: "too-large"; fileName: string; bytes: number; limit: number }
  | { kind: "too-many-rows"; fileName: string; rows: number; limit: number }
  | {
      kind: "too-many-columns";
      fileName: string;
      columns: number;
      limit: number;
    }
  | { kind: "no-data-rows"; fileName: string }
  | { kind: "unreadable"; fileName: string };

export function uploadErrorMessage(error: UploadError): string {
  const name = error.fileName;
  switch (error.kind) {
    case "not-csv":
      return `${name} is not a CSV file. Save it as CSV from your spreadsheet app, then try again.`;
    case "too-large":
      return `${name} is ${formatMegabytes(error.bytes)}. Galley opens files up to ${formatMegabytes(error.limit)}.`;
    case "too-many-rows":
      return `${name} has ${formatCount(error.rows)} rows. Galley opens up to ${formatCount(error.limit)}.`;
    case "too-many-columns":
      return `${name} has ${formatCount(error.columns)} columns. Galley opens up to ${formatCount(error.limit)}.`;
    case "no-data-rows":
      return `${name} has no data rows. Check that it has a header line and at least one row.`;
    case "unreadable":
      return `${name} could not be read. Try saving it again as CSV.`;
  }
}

export function fromParseError(
  fileName: string,
  error: ParseError,
): UploadError {
  switch (error.kind) {
    case "empty-file":
    case "no-data-rows":
      return { kind: "no-data-rows", fileName };
    case "unparseable":
      return { kind: "unreadable", fileName };
    case "file-too-large":
      return {
        kind: "too-large",
        fileName,
        bytes: error.actual,
        limit: error.limit,
      };
    case "too-many-rows":
      return {
        kind: "too-many-rows",
        fileName,
        rows: error.actual,
        limit: error.limit,
      };
    case "too-many-columns":
      return {
        kind: "too-many-columns",
        fileName,
        columns: error.actual,
        limit: error.limit,
      };
  }
}

/** The limits as the drop zone states them. */
export function limitsSummary(limits: Limits = LIMITS): string {
  return `CSV, up to ${formatMegabytes(limits.maxFileBytes)}, ${formatCount(limits.maxDataRows)} rows and ${formatCount(limits.maxColumns)} columns.`;
}
